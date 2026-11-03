"""Machine-scope Second Brain root: where the organization's shared folder lives on this PC.

The absolute path differs per machine (Drive/Nextcloud sync roots carry the account in the path),
so it cannot live in a profile's ``config.yaml`` — profiles are islands and every bot would need
its own copy. It is not a secret either, so ``.env`` is the wrong home. One YAML file at the
install root holds it; ``SECOND_BRAIN_ROOT`` is the env projection that config expansion
(``skills.create_dir``), skills and terminal commands read.

The command is the write path for both the desktop app and a bot in chat: a bot that cannot find
the folder runs ``reagent second-brain root`` (``hermes`` in a source checkout), asks the user for
the path, then ``reagent second-brain set <path>``. ``check`` is the read-only validation, and it
is also what ``root``/``set`` use to refuse a folder that is not the organization root.
"""

from __future__ import annotations

import argparse
import getpass
import json
import logging
import os
import sys
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Optional

import hermes_yaml as yaml

from hermes_constants import get_default_hermes_root

logger = logging.getLogger(__name__)

SETTINGS_FILENAME = "second-brain.yaml"
ROOT_ENV = "SECOND_BRAIN_ROOT"
LIBRARY_DIRNAME = "Biblioteca-Agenti"
SYSTEM_DIRNAME = "90-Sistema"
OPERATORS_DIRNAME = "Operatori"


class SecondBrainError(ValueError):
    """The machine setting, or the folder it names, cannot be used."""


@dataclass(frozen=True)
class RootCheck:
    """The validated folder: ``problems`` block use, ``warnings`` do not."""

    path: Path
    problems: tuple[str, ...] = ()
    warnings: tuple[str, ...] = ()

    @property
    def ok(self) -> bool:
        return not self.problems


def settings_path(*, home: str | Path | None = None) -> Path:
    """``<install root>/second-brain.yaml`` (``~/.reagent`` for ReAgent, ``~/.hermes`` upstream)."""
    return get_default_hermes_root(home=home) / SETTINGS_FILENAME


def read_settings(*, home: str | Path | None = None) -> dict[str, Any]:
    """The ``second_brain`` section, empty when the file or section is absent.

    An unreadable file raises: a corrupt setting must be reported, not silently replaced.
    """
    path = settings_path(home=home)
    if not path.exists():
        return {}
    try:
        data = yaml.safe_load(path.read_text(encoding="utf-8-sig"))
    except (OSError, yaml.YAMLError) as exc:
        raise SecondBrainError(f"Cannot read {path}: {exc}") from exc
    if data is None:
        return {}
    if not isinstance(data, dict):
        raise SecondBrainError(f"{path} must contain a mapping")
    section = data.get("second_brain")
    if section is None:
        return {}
    if not isinstance(section, dict):
        raise SecondBrainError(f"{path}: second_brain must be a mapping")
    return section


def normalize_path(raw: str) -> Path:
    """Quote-stripped, ``~``/``$VAR`` expanded, absolute path; symlinks resolved when possible."""
    text = raw.strip()
    if len(text) >= 2 and text[0] == text[-1] and text[0] in {'"', "'"}:
        text = text[1:-1].strip()
    if not text:
        raise SecondBrainError("The folder path is empty.")
    expanded = os.path.expandvars(os.path.expanduser(text))
    path = Path(expanded)
    if not path.is_absolute():
        raise SecondBrainError(f"Use an absolute path, not {raw!r}.")
    try:
        return path.resolve()
    except OSError:
        return path


def validate_root(path: Path, *, deep: bool = True) -> RootCheck:
    """Check that *path* is the organization root the library and bots expect.

    ``deep`` also looks for online-only files (``reagent second-brain check`` and a folder pick);
    a startup read only needs the folder shape.
    """
    if not path.exists():
        return RootCheck(path, (f"{path} does not exist.",))
    if not path.is_dir():
        return RootCheck(path, (f"{path} is not a folder.",))
    problems: list[str] = []
    warnings: list[str] = []
    if not (path / LIBRARY_DIRNAME).is_dir():
        problems.append(
            f"{path} has no {LIBRARY_DIRNAME}/ folder — pick the organization root, not an area."
        )
    if not (path / SYSTEM_DIRNAME).is_dir():
        warnings.append(f"No {SYSTEM_DIRNAME}/ folder: the permissions table and guide will be missing.")
    if not (path / OPERATORS_DIRNAME).is_dir():
        warnings.append(f"No {OPERATORS_DIRNAME}/ folder: operators cannot keep skills and proposals yet.")
    if deep:
        from hermes_platform.host.cloud_files import find_online_only

        online = find_online_only(path, limit=1)
        if online:
            problems.append(
                f"{online[0]} is online-only. Make the folder available offline (mirror) and retry."
            )
    return RootCheck(path, tuple(problems), tuple(warnings))


def default_operator() -> str:
    """The OS account name, the default owner of ``Operatori/<nome>/``."""
    return getpass.getuser().strip()


def _validated_operator(raw: str) -> str:
    """Return a safe single directory name on both POSIX and Windows."""
    owner = raw.strip()
    windows_reserved = {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1, 10)),
                        *(f"LPT{i}" for i in range(1, 10))}
    if (not owner or owner in {".", ".."} or owner.endswith((".", " "))
            or any(ord(char) < 32 or char in '<>:"/\\|?*' for char in owner)
            or owner.split(".", 1)[0].upper() in windows_reserved):
        raise SecondBrainError("The operator name must be a valid single folder name.")
    return owner


def operator_name(*, home: str | Path | None = None) -> str:
    """The configured operator, else the OS account name."""
    raw = read_settings(home=home).get("operator")
    if isinstance(raw, str) and raw.strip():
        return _validated_operator(raw)
    return _validated_operator(default_operator())


def resolve_root(*, home: str | Path | None = None) -> Optional[Path]:
    """``SECOND_BRAIN_ROOT`` when set, else the machine file; ``None`` when neither names a folder."""
    env = os.environ.get(ROOT_ENV, "").strip()
    if env:
        return normalize_path(env)
    raw = read_settings(home=home).get("root")
    if not isinstance(raw, str) or not raw.strip():
        return None
    return normalize_path(raw)


def set_root(raw: str, *, operator: str | None = None, home: str | Path | None = None) -> RootCheck:
    """Validate *raw* and save it as this PC's root; raises :class:`SecondBrainError` on refusal."""
    path = normalize_path(raw)
    check = validate_root(path)
    if not check.ok:
        raise SecondBrainError("\n".join(check.problems))
    section = read_settings(home=home)
    owner = operator or section.get("operator") or default_operator()
    if not isinstance(owner, str):
        raise SecondBrainError("The operator name must be a valid single folder name.")
    owner = _validated_operator(owner)
    data = {
        "second_brain": {
            "root": str(path),
            "operator": owner,
            "set_at": datetime.now(UTC).isoformat(timespec="seconds"),
        }
    }
    from utils import atomic_yaml_write

    atomic_yaml_write(settings_path(home=home), data, sort_keys=False)
    os.environ[ROOT_ENV] = str(path)
    return check


def export_env(*, home: str | Path | None = None) -> Optional[Path]:
    """Project the machine setting into ``SECOND_BRAIN_ROOT`` for this process and its children.

    Fail-soft on purpose: a missing or corrupt setting leaves the variable unset so the CLI still
    starts; ``check`` reports the corruption. An explicit env value always wins.
    """
    if os.environ.get(ROOT_ENV, "").strip():
        try:
            return normalize_path(os.environ[ROOT_ENV])
        except SecondBrainError:
            return None
    try:
        root = resolve_root(home=home)
    except SecondBrainError as exc:
        logger.debug("second-brain root not exported: %s", exc)
        return None
    if root is not None:
        os.environ[ROOT_ENV] = str(root)
    return root


# --- CLI ---------------------------------------------------------------------------------------

def _print_check(check: RootCheck, *, as_json: bool) -> None:
    if as_json:
        print(json.dumps({
            "root": str(check.path),
            "ok": check.ok,
            "problems": list(check.problems),
            "warnings": list(check.warnings),
        }))
        return
    print(check.path)
    for problem in check.problems:
        print(f"✗ {problem}")
    for warning in check.warnings:
        print(f"! {warning}")
    if check.ok:
        print("OK")


def _cli_name() -> str:
    """The product CLI's name: ``reagent`` in the ReAgent build, ``hermes`` upstream/source."""
    from agent.distribution_identity import active_distribution

    return "reagent" if active_distribution() == "reagent" else "hermes"


def _resolved_or_report(*, as_json: bool) -> Optional[Path]:
    try:
        root = resolve_root()
    except SecondBrainError as exc:
        if as_json:
            print(json.dumps({"root": None, "ok": False, "problems": [str(exc)]}))
        else:
            print(f"second-brain: {exc}", file=sys.stderr)
        return None
    if root is None:
        message = f"No second-brain root set. Run: {_cli_name()} second-brain set <folder>"
        if as_json:
            print(json.dumps({"root": None, "ok": False, "problems": [message]}))
        else:
            print(message)
    return root


def cmd_root(args) -> int:
    as_json = bool(getattr(args, "json", False))
    root = _resolved_or_report(as_json=as_json)
    if root is None:
        return 1
    if as_json:
        print(json.dumps({"root": str(root), "ok": True}))
    else:
        print(root)
    return 0


def cmd_check(args) -> int:
    as_json = bool(getattr(args, "json", False))
    root = _resolved_or_report(as_json=as_json)
    if root is None:
        return 1
    check = validate_root(root)
    _print_check(check, as_json=as_json)
    return 0 if check.ok else 1


def cmd_set(args) -> int:
    try:
        check = set_root(args.path, operator=getattr(args, "operator", None))
    except SecondBrainError as exc:
        print(f"second-brain: {exc}", file=sys.stderr)
        return 1
    print(f"Second-brain root set to {check.path}")
    for warning in check.warnings:
        print(f"! {warning}")
    print("Restart the app (or the bot) so the new folder applies.")
    return 0


def register_cli(parser: argparse.ArgumentParser) -> None:
    """Wire ``root`` / ``set`` / ``check`` onto the ``second-brain`` parser."""
    parser.set_defaults(func=cmd_root)
    subs = parser.add_subparsers(dest="second_brain_action", metavar="COMMAND")

    root_parser = subs.add_parser("root", help="Print the folder configured on this PC")
    root_parser.add_argument("--json", action="store_true", help="Machine-readable output")
    root_parser.set_defaults(func=cmd_root)

    set_parser = subs.add_parser("set", help="Validate and save the folder for this PC")
    set_parser.add_argument("path", help="Absolute path to the SecondBrain-Azienda folder")
    set_parser.add_argument("--operator", help="Operator name (default: current OS user)")
    set_parser.set_defaults(func=cmd_set)

    check_parser = subs.add_parser("check", help="Validate the configured folder")
    check_parser.add_argument("--json", action="store_true", help="Machine-readable output")
    check_parser.set_defaults(func=cmd_check)
