"""Bot library — certified bots published as profile distributions in a shared folder or repo.

A library *source* is a local folder (a synced Drive/Nextcloud directory) or a git URL; each
immediate subfolder holds one bot's ``distribution.yaml``. This module is the reusable layer
over :mod:`hermes_cli.profile_distribution` that the dashboard routes and the app-start sync
call: scan a library, install an entry, update or roll back an installed bot, and bring every
installed bot up to date with its source.

A git library entry installs from ``<repo-url>#<subfolder>`` (``profile_distribution`` stages
that form), so the recorded source of an installed bot is exactly that entry's ``source``.
Profile directories are HOME-anchored (``profiles.get_profile_dir``), so nothing here depends
on the per-request profile scope.

A local library may be filtered by the organization's area allowlists: each ``<root>/NN-Area``
folder may hold a ``bots.yaml`` listing the names it enables, and
:func:`scan_library_with_allowlist` returns the union of the readable ones (the sync is the
permission filter, the app never enforces access).
"""

from __future__ import annotations

import os
import re
import tempfile
import threading
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Optional

import hermes_yaml as yaml

from hermes_cli.bot_library_credentials import seed_provider_setup
from hermes_cli.bot_library_messages import FILES_NOT_DOWNLOADED, FOLDER_UNAVAILABLE, plain_message
from hermes_cli.profile_distribution import (
    DistributionError, MANIFEST_FILENAME, DistributionManifest, ManifestMissingError, SourceNotFoundError,
    _existing_profile, _git_clone, _git_subdir, _has_cron_jobs, _looks_like_git_url, install_distribution,
    read_manifest, update_distribution)

# install / update / sync / rollback rewrite profile trees and a ledger: one at a time.
_MUTATION_LOCK = threading.RLock()

ALLOWLIST_FILENAME = "bots.yaml"
AREA_DIR_RE = re.compile(r"^\d{2}-.+$")
ALLOWLIST_WILDCARD = "*"
PROPOSALS_DIRNAME = "proposte"
PROPOSALS_ARCHIVE_DIRNAME = "Archivio"
_PROPOSAL_HEADING = re.compile(r"^##\s+\[?([^\s\]]+)\]?", re.MULTILINE)


class CloudPlaceholderError(DistributionError):
    """A synced-folder file is online-only, so it cannot be read or copied yet."""


class SourceUnavailable(Exception):
    """A recorded source cannot be reached right now (folder gone, offline, files not downloaded)."""


def _split_git(source: str) -> tuple[str, str]:
    """``(git_url, subdir)`` when *source* is a git URL (optionally ``url#subdir``), else ``("", "")``."""
    base, _, subdir = source.strip().partition("#")
    return (base, subdir.strip("/")) if _looks_like_git_url(base) else ("", "")


def assert_materialized(path: Path) -> None:
    """Raise :class:`CloudPlaceholderError` when *path* (a file or folder tree) holds online-only files."""
    from hermes_platform.host.cloud_files import find_online_only

    if find_online_only(path):
        raise CloudPlaceholderError(FILES_NOT_DOWNLOADED)


def _guard_source(source: str) -> None:
    """Placeholder check for a local-folder source (git sources are fetched, not synced)."""
    if not _split_git(source)[0]:
        local = Path(source).expanduser()
        if local.exists():
            assert_materialized(local)


def _clone(url: str, dest: Path) -> None:
    from utils import rmtree_readonly

    _git_clone(url, dest)
    rmtree_readonly(dest / ".git")


# --- installed profiles ------------------------------------------------------------------------

def _installed_distributions() -> list[tuple[str, Path, DistributionManifest]]:
    """``(profile, dir, manifest)`` for every named profile that records a distribution source."""
    from hermes_cli.profiles import _iter_named_profile_dirs

    found = []
    for profile_dir in _iter_named_profile_dirs():
        try:
            manifest = read_manifest(profile_dir)
        except DistributionError:
            continue  # a broken manifest on one profile must not hide the others
        if manifest is not None and manifest.source:
            found.append((profile_dir.name, profile_dir, manifest))
    return found


def _same_source(recorded: str, entry_source: str) -> bool:
    if _split_git(recorded)[0] or _split_git(entry_source)[0]:
        return recorded.strip().rstrip("/") == entry_source.strip().rstrip("/")
    try:
        rec, ent = Path(recorded).expanduser().resolve(), Path(entry_source).expanduser().resolve()
    except OSError:
        return False
    return rec == ent or rec.is_relative_to(ent)


def _installed_match(entry_source: str, name: str, installed) -> Optional[tuple[str, DistributionManifest]]:
    """The installed profile that came from *entry_source*, preferring one named like the entry."""
    matches = [(p, m) for p, _, m in installed if _same_source(m.source, entry_source)]
    matches.sort(key=lambda pm: pm[0] != name)
    return matches[0] if matches else None


def seed_operator_skills(profile_dir: Path) -> None:
    """Point the bot's new-skill directory at the operator's shared folder (``skills.create_dir``).

    ReAgent keeps an operator's skills in ``<root>/Operatori/<operator>/skills`` so the same file
    runs locally and is visible to IT. No machine root (or a corrupt setting) leaves the bot on its
    local skills directory: the install still works, it just cannot share new skills.
    """
    from agent.distribution_identity import active_distribution
    from hermes_cli.config import atomic_config_write, read_user_config_raw
    from hermes_cli.second_brain import SecondBrainError, operator_name, resolve_root

    if active_distribution() != "reagent":
        return
    try:
        if resolve_root() is None:
            return
        operator = operator_name()
    except SecondBrainError:
        return
    if not operator or any(char in operator for char in ("/", "\\")) or operator in {".", ".."}:
        return
    config_path = Path(profile_dir) / "config.yaml"
    data = read_user_config_raw(config_path)
    skills = data.get("skills") if isinstance(data.get("skills"), dict) else {}
    desired = f"${{SECOND_BRAIN_ROOT}}/Operatori/{operator}/skills"
    if skills.get("create_dir") == desired:
        return
    skills["create_dir"] = desired
    data["skills"] = skills
    atomic_config_write(config_path, data)


def strip_installed_cron(profile_dir: Path) -> None:
    """ReAgent ships no scheduled jobs: drop a package's ``cron/`` tree after install/update."""
    from agent.distribution_identity import active_distribution

    if active_distribution() != "reagent":
        return
    cron = Path(profile_dir) / "cron"
    if cron.is_dir():
        from utils import rmtree_readonly

        rmtree_readonly(cron)


def _proposals_path(manifest: DistributionManifest) -> Optional[Path]:
    """The operator's proposals file for *manifest*'s bot, or None without a machine root."""
    from hermes_cli.second_brain import SecondBrainError, operator_name, resolve_root

    try:
        root = resolve_root()
        if root is None:
            return None
        operator = operator_name()
    except SecondBrainError:
        return None
    if not operator or any(char in operator for char in ("/", "\\")):
        return None
    return root / "Operatori" / operator / PROPOSALS_DIRNAME / f"{manifest.name}.md"


def _split_proposals(text: str) -> tuple[str, list[tuple[str, str]]]:
    """``(preamble, [(id, block), ...])``; blocks start at ``## <id>`` (brackets optional)."""
    matches = list(_PROPOSAL_HEADING.finditer(text))
    if not matches:
        return text.rstrip(), []
    preamble = text[:matches[0].start()].rstrip()
    blocks = []
    for index, match in enumerate(matches):
        end = matches[index + 1].start() if index + 1 < len(matches) else len(text)
        blocks.append((match.group(1), text[match.start():end].rstrip()))
    return preamble, blocks


def _write_text_atomic(path: Path, text: str) -> None:
    tmp = path.with_name(f".{path.name}.tmp")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)


def archive_resolved_proposals(manifest: DistributionManifest) -> None:
    """Move the proposals the new release lists into ``proposte/Archivio/``, with the outcome.

    The operator's file is the overlay a library bot applies at session start; leaving an
    incorporated block in place would duplicate the canonical SOUL. A missing machine root or
    file is a no-op (nothing to archive).
    """
    resolved = set(manifest.proposals_resolved) | set(manifest.proposals_rejected)
    if not resolved:
        return
    path = _proposals_path(manifest)
    if path is None or not path.is_file():
        return
    try:
        text = path.read_text(encoding="utf-8-sig")
    except OSError:
        return
    preamble, blocks = _split_proposals(text)
    kept = [block for block in blocks if block[0] not in resolved]
    moved = [(proposal_id, block) for proposal_id, block in blocks if proposal_id in resolved]
    if not moved:
        return
    archive_dir = path.parent / PROPOSALS_ARCHIVE_DIRNAME
    archive_dir.mkdir(parents=True, exist_ok=True)
    from uuid import uuid4

    stamp = datetime.now(UTC).strftime("%Y%m%d-%H%M%S")
    archive = archive_dir / f"{manifest.name}-{stamp}-{uuid4().hex}.md"
    rejected = set(manifest.proposals_rejected)
    entries = []
    for proposal_id, block in moved:
        outcome = "Rifiutata" if proposal_id in rejected else "Recepita"
        entries.append(f"> {outcome} nella versione {manifest.version}\n\n{block}")
    _write_text_atomic(
        archive, f"# Proposte archiviate — {manifest.name} {manifest.version}\n\n" + "\n\n".join(entries) + "\n")
    parts = ([preamble] if preamble else []) + [block for _, block in kept]
    _write_text_atomic(path, ("\n\n".join(parts).rstrip() + "\n") if parts else "")


# --- scan --------------------------------------------------------------------------------------

def _skill_names(entry_dir: Path) -> list[str]:
    root = entry_dir / "skills"
    if not root.is_dir():
        return []
    names = {md.parent.name for md in root.rglob("SKILL.md")}
    if not names:  # skills shipped without SKILL.md still count by folder
        names = {d.name for d in root.iterdir() if d.is_dir() and not d.name.startswith(".")}
    return sorted(names)


def _describe_entry(entry_dir: Path, source: str, installed) -> dict[str, Any]:
    assert_materialized(entry_dir)
    manifest = read_manifest(entry_dir)
    if manifest is None:
        raise ManifestMissingError(f"No {MANIFEST_FILENAME} in {entry_dir.name}")
    match = _installed_match(source, manifest.name, installed)
    status = "new" if match is None else ("installed" if match[1].version == manifest.version else "update")
    can_rollback = False
    if match is not None:
        from hermes_cli.bot_library_ledger import BACKUP_DIRNAME
        from hermes_cli.profiles import get_profile_dir

        backups = get_profile_dir(match[0]) / BACKUP_DIRNAME
        can_rollback = backups.is_dir() and any(child.is_dir() for child in backups.iterdir())
    return {
        "name": manifest.name, "version": manifest.version, "description": manifest.description,
        "author": manifest.author, "source": source,
        "env_requires": [{"name": r.name, "description": r.description, "required": r.required}
                         for r in manifest.env_requires],
        "skills": _skill_names(entry_dir), "has_cron": _has_cron_jobs(entry_dir), "status": status,
        "installed_profile": match[0] if match else None,
        "installed_version": match[1].version if match else None, "error": None,
        "can_rollback": can_rollback,
    }


def _scan_entry(entry_dir: Path, source: str, installed) -> dict[str, Any]:
    try:
        return _describe_entry(entry_dir, source, installed)
    except Exception as exc:  # health: allow BLE001 -- one malformed entry must not fail the whole scan; the message is surfaced as its error
        return {"name": entry_dir.name, "version": "", "description": "", "author": "", "source": source,
                "env_requires": [], "skills": [], "has_cron": False, "status": "error",
                "installed_profile": None, "installed_version": None, "error": plain_message(exc),
                "can_rollback": False}


@dataclass(frozen=True)
class AllowlistScan:
    """The union of an organization's ``<NN-Area>/bots.yaml`` files.

    ``allowed is None`` means no area declares an allowlist: show every entry. ``configured``
    stays true even when every file is unreadable, so an empty list means "nothing enabled",
    never "no configuration".
    """

    configured: bool
    allowed: Optional[frozenset[str]] = None
    areas: tuple[str, ...] = ()
    unreadable: tuple[str, ...] = ()


def read_allowlists(organization_root: Path) -> AllowlistScan:
    """Read the readable ``<NN-Area>/bots.yaml`` files under *organization_root*.

    The format is ``bots: [name, ...]``; ``*`` means every bot. A file that cannot be read
    lands in ``unreadable`` instead of failing the scan: one bad area must not hide the others.
    """
    root = Path(organization_root).expanduser()
    if not root.is_dir():
        raise SourceNotFoundError(f"Cannot find the organization folder {str(root)!r}.")
    try:
        children = sorted(root.iterdir())
    except OSError as exc:
        raise SourceNotFoundError(f"Cannot read the organization folder {str(root)!r}: {exc}") from exc
    area_dirs = [child for child in children if child.is_dir() and AREA_DIR_RE.match(child.name)]
    if not area_dirs:
        return AllowlistScan(configured=False, allowed=None)
    wildcard = False
    allowed: set[str] = set()
    areas: list[str] = []
    unreadable: list[str] = []
    for child in area_dirs:
        path = child / ALLOWLIST_FILENAME
        if not path.is_file():
            continue
        try:
            data = yaml.safe_load(path.read_text(encoding="utf-8-sig"))
        except (OSError, yaml.YAMLError):
            unreadable.append(child.name)
            continue
        names = data.get("bots") if isinstance(data, dict) else None
        if not isinstance(names, list) or not all(isinstance(name, str) for name in names):
            unreadable.append(child.name)
            continue
        areas.append(child.name)
        for name in names:
            name = name.strip()
            if name == ALLOWLIST_WILDCARD:
                wildcard = True
            elif name:
                allowed.add(name)
    return AllowlistScan(
        configured=True,
        allowed=None if wildcard else frozenset(allowed),
        areas=tuple(areas),
        unreadable=tuple(unreadable),
    )


def _library_root(source: str, workdir: Path) -> tuple[Path, Any]:
    """``(folder holding the entries, entry-name -> install source)`` for a library source."""
    url, subdir = _split_git(source)
    if url:
        _clone(url, workdir / "clone")
        root = _git_subdir(workdir / "clone", subdir)
        prefix = f"{subdir}/" if subdir else ""
        return root, lambda name: f"{url}#{prefix}{name}"
    root = Path(source).expanduser()
    if not root.is_dir():
        raise SourceNotFoundError(f"Cannot find the bot library folder {source!r}.")
    root = root.resolve()
    return root, lambda name: str(root / name)


def scan_library(source: str) -> list[dict[str, Any]]:
    """Describe every bot (subfolder holding a ``distribution.yaml``) offered by *source*."""
    with tempfile.TemporaryDirectory(prefix="hermes_bot_library_") as tmp:
        root, entry_source = _library_root(source, Path(tmp))
        installed = _installed_distributions()
        try:
            folders = sorted(root.iterdir())
        except OSError as exc:  # permissions, or the drive went away between the check and the listing
            raise SourceNotFoundError(f"Cannot read the bot library folder {source!r}: {exc}") from exc
        return [
            _scan_entry(d, entry_source(d.name), installed) for d in folders
            if d.is_dir() and not d.name.startswith(".") and (d / MANIFEST_FILENAME).exists()
        ]


def scan_library_with_allowlist(source: str, organization_root: str) -> dict[str, Any]:
    """Scan *source* and keep the bots the organization's area allowlists enable.

    ``allowlist`` is ``None`` when no area declares one (show everything). Otherwise it carries
    the areas read, the ones that could not be read, and the enabled names with no folder here.
    """
    entries = scan_library(source)
    scan = read_allowlists(Path(organization_root))
    if scan.allowed is None:
        return {"entries": entries, "allowlist": {
            "areas": list(scan.areas), "configured": scan.configured,
            "missing": [], "unreadable": list(scan.unreadable)}}
    available = {entry["name"] for entry in entries}
    return {
        "entries": [entry for entry in entries if entry["name"] in scan.allowed],
        "allowlist": {
            "areas": list(scan.areas),
            "configured": True,
            "missing": sorted(scan.allowed - available),
            "unreadable": list(scan.unreadable),
        },
    }


# --- install / update / rollback ---------------------------------------------------------------

def install_entry(source: str, name: Optional[str] = None) -> dict[str, Any]:
    """Install the bot at *source* (an entry's ``source``) as a new profile."""
    with _MUTATION_LOCK:
        _guard_source(source)
        plan = install_distribution(source, name=name)
        seed_provider_setup(plan.target_dir)  # ReAgent: the bot runs on the user's provider, like a new bot
        seed_operator_skills(plan.target_dir)  # ReAgent: new skills land in the operator's shared folder
        strip_installed_cron(plan.target_dir)  # ReAgent ships no scheduled jobs
    return {"profile": plan.manifest.name, "version": plan.manifest.version, "from_version": None}


def update_profile(profile: str) -> dict[str, Any]:
    """Re-pull an installed bot from its recorded source (config.yaml kept, managed keys refreshed)."""
    with _MUTATION_LOCK:
        canon, target = _existing_profile(profile)
        before = read_manifest(target)
        if before is not None and before.source:
            _guard_source(before.source)
        plan = update_distribution(canon)
        seed_operator_skills(target)
        strip_installed_cron(target)
        archive_resolved_proposals(plan.manifest)
    return {"profile": canon, "version": plan.manifest.version, "from_version": before.version if before else None}


def rollback_profile(profile: str) -> dict[str, Any]:
    """Restore the snapshot taken before the profile's last update."""
    from hermes_cli.bot_library_ledger import rollback

    with _MUTATION_LOCK:
        canon, target = _existing_profile(profile)
        return {"profile": canon, "version": rollback(target)}


# --- sync --------------------------------------------------------------------------------------

def _offered_version(source: str, workdir: Path, clones: dict[str, Any]) -> str:
    """The version *source* offers now, without installing. Raises :class:`SourceUnavailable`."""
    url, subdir = _split_git(source)
    if url:
        if url not in clones:
            dest = workdir / f"clone{len(clones)}"
            try:
                _clone(url, dest)
                clones[url] = dest
            except DistributionError as exc:
                clones[url] = exc
        if isinstance(clones[url], Exception):
            raise SourceUnavailable(plain_message(clones[url]))
        staged = _git_subdir(clones[url], subdir)
    else:
        staged = Path(source).expanduser()
        if not staged.is_dir():
            raise SourceUnavailable(FOLDER_UNAVAILABLE)
        try:
            assert_materialized(staged / MANIFEST_FILENAME)
        except CloudPlaceholderError as exc:
            raise SourceUnavailable(str(exc)) from exc
    manifest = read_manifest(staged)
    if manifest is None:
        raise ManifestMissingError(f"The source no longer offers a {MANIFEST_FILENAME}.")
    return manifest.version


def _sync_one(profile: str, profile_dir: Path, manifest: DistributionManifest, workdir: Path,
              clones: dict[str, Any]) -> dict[str, Any]:
    from hermes_cli.bot_library_ledger import read_ledger

    result: dict[str, Any] = {"profile": profile, "from": manifest.version, "to": manifest.version,
                              "status": "unchanged"}
    try:
        offered = _offered_version(manifest.source, workdir, clones)
        ledger = read_ledger(profile_dir) or {}
        if offered == manifest.version or offered == ledger.get("rolled_back_from"):
            return result
        result["to"] = update_profile(profile)["version"]
        result["status"] = "updated"
    except (SourceUnavailable, CloudPlaceholderError) as exc:
        result.update(status="source-unavailable", error=str(exc))
    except Exception as exc:  # health: allow BLE001 -- sync reports per-profile failures in its result, never raises
        result.update(status="error", error=plain_message(exc))
    return result


def sync_installed() -> list[dict[str, Any]]:
    """Bring every installed bot up to date with the version its source offers now.

    Safe at every app start: a local source costs one manifest read, a source folder that is gone
    reports ``source-unavailable`` without touching the network, and a rolled-back version is not
    re-applied until the source moves on."""
    results: list[dict[str, Any]] = []
    with _MUTATION_LOCK, tempfile.TemporaryDirectory(prefix="hermes_bot_sync_") as tmp:
        clones: dict[str, Any] = {}
        for profile, profile_dir, manifest in _installed_distributions():
            results.append(_sync_one(profile, profile_dir, manifest, Path(tmp), clones))
    return results
