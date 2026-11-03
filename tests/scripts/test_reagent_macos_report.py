"""The release report smokes the enclosing app, not nested helper bundles."""

import json
from types import SimpleNamespace

import pytest

from scripts import reagent_macos_report as report


def _app(root):
    app = root / "mac-arm64" / "ReAgent.app"
    payload = app / "Contents" / "Resources" / "agent-payload"
    runtime = {"repoDir": "source", "toolsDir": "tools", "storePython": "tools/python",
               "sitePackages": "venv/site", "commands": {"hermes": "bin/reagent"}}
    for name in ("source", "tools", "venv/site", "bin"):
        (payload / name).mkdir(parents=True, exist_ok=True)
    for name in ("tools/python", "bin/reagent"):
        path = payload / name
        path.write_bytes(b"binary fixture")
        path.chmod(0o700)
    (payload / "manifest.json").write_text(json.dumps({"runtime": runtime}), encoding="utf-8")
    return app, payload


def test_smoke_uses_declared_runtime_and_isolated_home(tmp_path, monkeypatch):
    app, payload = _app(tmp_path)
    calls = []
    monkeypatch.setattr(report.subprocess, "run", lambda args, **kwargs: calls.append((args, kwargs)))
    home = tmp_path / "isolated"
    components, total = report.smoke(app, home)
    assert total > 0 and {name for name, _ in components} >= {"tools", "venv"}
    assert calls[0][0] == [str(payload / "bin/reagent"), "second-brain", "--help"]
    assert calls[1][0][0] == str(payload / "tools/python")
    assert calls[1][0][1:5] == ["-I", "-S", "-B", "-c"]
    assert calls[0][1]["env"]["PYTHONDONTWRITEBYTECODE"] == "1"
    assert all(call[1]["env"]["HERMES_HOME"] == str(home) for call in calls)


def test_smoke_rejects_paths_outside_payload(tmp_path):
    app, payload = _app(tmp_path)
    path = payload / "manifest.json"
    manifest = json.loads(path.read_text(encoding="utf-8"))
    manifest["runtime"]["storePython"] = "../../outside"
    path.write_text(json.dumps(manifest), encoding="utf-8")
    with pytest.raises(RuntimeError, match="escapes agent-payload"):
        report.smoke(app, tmp_path / "home")


@pytest.mark.parametrize("signature_ok", [True, False])
def test_report_checks_enclosing_app_and_blocks_invalid_signatures(tmp_path, monkeypatch, signature_ok):
    app, _ = _app(tmp_path)
    (app / "Contents" / "Frameworks" / "Helper.app").mkdir(parents=True)
    dmg = tmp_path / "ReAgent.dmg"
    dmg.write_bytes(b"dmg fixture")
    summary = tmp_path / "summary.md"
    seen = []
    monkeypatch.setattr(report, "smoke", lambda candidate, _: (seen.append(candidate) or ([("tools", 5)], 5)))
    monkeypatch.setattr(report.subprocess, "run", lambda *a, **kw: SimpleNamespace(returncode=0 if signature_ok else 1, stdout="signature fixture"))
    monkeypatch.setattr(report.sys, "argv", ["report", "--release", str(tmp_path), "--summary", str(summary), "--arch", "arm64"])
    assert report.main() == (0 if signature_ok else 1)
    assert seen == [app]
    text = summary.read_text(encoding="utf-8")
    assert "not notarized" in text
    assert ("PASS" if signature_ok else "FAIL") in text
    assert "ReAgent.dmg" in text and "installed app" in text
