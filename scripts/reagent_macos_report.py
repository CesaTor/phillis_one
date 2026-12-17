#!/usr/bin/env python3
"""Smoke-test and summarize ReAgent macOS app bundles in a release directory."""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path


def tree_size(path: Path) -> int:
    total = 0
    for root, dirs, files in os.walk(path, followlinks=False):
        dirs[:] = [name for name in dirs if not (Path(root) / name).is_symlink()]
        for name in files:
            item = Path(root) / name
            if not item.is_symlink():
                total += item.stat().st_size
    return total


def mib(size: int) -> str:
    return f"{size / 1048576:.1f} MiB"


def payload_for(app: Path) -> Path:
    payload = app / "Contents" / "Resources" / "agent-payload"
    if not (payload / "manifest.json").is_file():
        raise RuntimeError(f"{app}: agent-payload manifest is missing")
    return payload


def smoke(app: Path, home: Path) -> tuple[list[tuple[str, int]], int]:
    payload = payload_for(app)
    manifest = json.loads((payload / "manifest.json").read_text(encoding="utf-8-sig"))
    runtime = manifest.get("runtime", {})
    commands = runtime.get("commands", {})
    declared = {
        "repoDir": runtime.get("repoDir"),
        "toolsDir": runtime.get("toolsDir"),
        "storePython": runtime.get("storePython"),
        "sitePackages": runtime.get("sitePackages"),
        "hermes": commands.get("hermes"),
    }
    for name, relative in declared.items():
        if not isinstance(relative, str) or not relative:
            raise RuntimeError(f"{app}: runtime.{name} is missing or invalid")
        target = payload / relative
        if not target.resolve().is_relative_to(payload.resolve()):
            raise RuntimeError(f"{app}: runtime path escapes agent-payload: {name}={relative}")
        if not target.exists():
            raise RuntimeError(f"{app}: declared runtime path does not exist: {name}={relative}")
    executable = payload / declared["hermes"]
    if not os.access(executable, os.X_OK):
        raise RuntimeError(f"{app}: runtime.commands.hermes is not executable: {executable}")
    env = os.environ.copy()
    env["HERMES_HOME"] = str(home)
    env["PYTHONDONTWRITEBYTECODE"] = "1"
    env.pop("HERMES_API_KEY", None)
    env.pop("OPENAI_API_KEY", None)
    subprocess.run([str(executable), "second-brain", "--help"], check=True, env=env,
                   stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, timeout=120)
    import_probe = (
        "import site, sys; "
        "sys.path.insert(0, sys.argv[1]); "
        "site.addsitedir(sys.argv[2]); "
        "import run_agent, model_tools, hermes_state, tools.file_tools"
    )
    subprocess.run([str(payload / declared["storePython"]), "-I", "-S", "-B", "-c", import_probe,
                    str(payload / declared["repoDir"]), str(payload / declared["sitePackages"])],
                   check=True, cwd=payload, env=env, stdout=subprocess.PIPE,
                   stderr=subprocess.STDOUT, text=True, timeout=120)
    components = []
    for name in sorted(path.name for path in payload.iterdir() if path.is_dir()):
        components.append((name, tree_size(payload / name)))
    return components, tree_size(payload)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--release", type=Path, required=True)
    parser.add_argument("--summary", type=Path, required=True)
    parser.add_argument("--arch", required=True)
    args = parser.parse_args()
    apps = [app for app in sorted(args.release.glob("**/*.app"))
            if not any(parent.suffix == ".app" for parent in app.relative_to(args.release).parents)]
    if not apps:
        raise SystemExit(f"No .app bundles found in {args.release}")
    dmgs = sorted(args.release.glob("*.dmg"))
    rows = [f"### ReAgent macOS {args.arch} packaged payload", "",
            "Download contains a single DMG plus its SHA256 sums. Apps use ad-hoc development signatures and are **not notarized**.", ""]
    signature_failed = False
    for app in apps:
        with tempfile.TemporaryDirectory(prefix="reagent-smoke-") as temp:
            components, total = smoke(app, Path(temp) / "hermes-home")
        sig = subprocess.run(["codesign", "--verify", "--deep", "--strict", str(app)],
                             stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, check=False, timeout=120)
        rows += [f"**{app.name}** — installed app {mib(tree_size(app))}; packaged payload {mib(total)}", "",
                 "| Payload component | Size |", "| --- | ---: |"]
        rows += [f"| `{name}` | {mib(size)} |" for name, size in components]
        rows += [f"| **Total** | **{mib(total)}** |", "",
                 f"Code-sign integrity (`codesign --verify --deep --strict`): **{'PASS' if sig.returncode == 0 else 'FAIL'}**.", ""]
        if sig.returncode:
            signature_failed = True
            print(f"codesign integrity failure for {app}: {sig.stdout.strip()}")
    rows += ["| DMG | Size |", "| --- | ---: |"]
    rows += [f"| `{dmg.name}` | {mib(dmg.stat().st_size)} |" for dmg in dmgs]
    with args.summary.open("a", encoding="utf-8") as summary:
        summary.write("\n".join(rows) + "\n")
    return 1 if signature_failed else 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except subprocess.CalledProcessError as exc:
        print(exc.stdout or "Packaged runtime smoke failed without output.", file=sys.stderr)
        raise
