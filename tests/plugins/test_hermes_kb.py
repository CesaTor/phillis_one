"""The bundled KB validates the share seen by the operator before writing any state."""

import hashlib
import json
import shutil
from pathlib import Path

import pytest
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from hermes_cli.plugin_isolation import import_user_code
from hermes_cli.plugins import PluginManager
from hermes_cli.web_server_dashboard import _discover_dashboard_plugins


@pytest.fixture
def kb(tmp_path, monkeypatch):
    home = tmp_path / "requrv"
    home.mkdir()
    monkeypatch.setenv("HERMES_HOME", str(home))
    monkeypatch.setenv("HERMES_DISTRIBUTION", "reagent")
    share = tmp_path / "KB"
    area = share / "Commerciale" / "_azienda_"
    bot = area / "bots" / "vendite"
    bot.mkdir(parents=True)
    (area / "reparto.yaml").write_text("reparto_id: vendite\n", encoding="utf-8")
    (bot / "distribution.yaml").write_text(
        'name: vendite\nversion: "1.0.0"\n', encoding="utf-8"
    )
    soul = bot / "SOUL.md"
    soul.write_text("Bot vendite\n", encoding="utf-8")
    files = {
        path.name: hashlib.sha256(path.read_bytes()).hexdigest()
        for path in bot.iterdir()
    }
    (bot / "release.json").write_text(
        json.dumps({"version": "1.0.0", "files": files}), encoding="utf-8"
    )
    personal = share / "nome-cartella"
    personal.mkdir(parents=True)
    (personal / "operatore.yaml").write_text(
        "operatore_id: martina\n", encoding="utf-8"
    )

    plugin = next(
        entry for entry in _discover_dashboard_plugins() if entry["name"] == "hermes-kb"
    )
    assert plugin["source"] == "bundled"
    api = import_user_code(
        Path(plugin["_dir"]) / plugin["_api_file"], "hermes_kb_test_dashboard"
    )
    app = FastAPI()

    @app.middleware("http")
    async def principal(request: Request, call_next):
        # The gateway authenticates the native ticket before invoking the plugin.
        if identity := request.headers.get("test-authenticated-home"):
            request.state.native_http_principal = {"profile_id": identity}
        return await call_next(request)

    app.include_router(api.router)
    with TestClient(app, headers={"test-authenticated-home": str(home)}) as client:
        yield client, home, soul, {"path": str(share)}


def test_preview_is_read_only_and_save_revalidates_current_files(kb):
    client, home, soul, body = kb
    preview = client.post("/validate", json=body)
    assert preview.status_code == 200
    report = preview.json()
    assert report["valid"] is True
    assert report["connection"]["operator"] == "martina"
    assert report["departments"] == ["vendite"]
    assert report["bots"] == ["vendite"]
    assert report["warnings"]  # Missing history does not prevent setup.
    assert list(home.iterdir()) == []

    soul.write_text("File changed after preview\n", encoding="utf-8")
    assert client.post("/connect", json=body).json()["report"]["valid"] is False
    invalid = client.post("/validate", json=body).json()
    assert invalid["valid"] is False
    assert "SOUL.md" in invalid["errors"][0]
    assert list(home.iterdir()) == []

    soul.write_text("Bot vendite\n", encoding="utf-8")
    collision = home / "profiles" / "vendite"
    collision.mkdir(parents=True)
    conflict = client.post("/validate", json=body).json()
    assert conflict["valid"] is False
    assert "profilo omonimo" in conflict["errors"][0]
    collision.rmdir()
    collision.parent.rmdir()
    assert client.post("/connect", json=body).status_code == 200
    saved = client.get("/state").json()["connection"]
    assert saved["operator"] == "martina"
    assert saved["kb"] == body["path"]
    assert saved["departments"] == ["vendite"]
    assert saved["personal"] == str(Path(body["path"]) / "nome-cartella")
    assert not (home / "profiles").exists()

    replacement = home.parent / "nuova-kb"
    shutil.copytree(body["path"], replacement)
    (replacement / "altra-cartella").mkdir()
    (replacement / "altra-cartella" / "operatore.yaml").write_text(
        "operatore_id: luca\n", encoding="utf-8"
    )
    rejected = client.post("/connect", json={"path": str(replacement)}).json()
    assert rejected["report"]["valid"] is False
    assert client.get("/state").json()["connection"] == saved
    shutil.rmtree(replacement / "altra-cartella")
    assert (
        client.post("/connect", json={"path": str(replacement)}).json()["report"][
            "valid"
        ]
        is True
    )
    assert client.get("/state").json()["connection"]["kb"] == str(replacement)


def test_disabling_the_bundled_kb_keeps_the_existing_connection(kb):
    client, home, _, body = kb
    assert client.post("/connect", json=body).json()["report"]["valid"]
    path = home / "plugin-data" / "hermes-kb" / "connection.json"
    initial = path.read_bytes()

    (home / "config.yaml").write_text("plugins:\n  disabled: [hermes-kb]\n", encoding="utf-8")
    manager = PluginManager(owner_home=home)
    manager.discover_and_load()

    assert not manager._plugins["hermes-kb"].enabled
    assert path.read_bytes() == initial


def test_kb_is_local_and_coordinator_owned(kb, monkeypatch):
    client, home, _, body = kb
    assert (
        client.post(
            "/validate", json=body, headers={"test-authenticated-home": ""}
        ).status_code
        == 403
    )
    headers = {"test-authenticated-home": str(home / "profiles" / "other")}
    assert client.post("/validate", json=body, headers=headers).status_code == 403
    assert (
        client.post("/connect", json={**body, "personal": "/manual"}).status_code == 422
    )
    invalid = client.post("/validate", json={"path": str(home.parent / "missing")})
    assert invalid.status_code == 200 and invalid.json()["valid"] is False

    base = Path(body["path"])
    biblioteca = base / "01-Biblioteca"
    biblioteca.mkdir()
    (base / "Commerciale").rename(biblioteca / "01-Commerciale")
    legacy = biblioteca / "01-Commerciale" / "_azienda_"
    for child in legacy.iterdir():
        child.rename(legacy.parent / child.name)
    legacy.rmdir()
    operators = base / "20-Operatori"
    operators.mkdir()
    (base / "nome-cartella").rename(operators / "nome-cartella")
    it = client.post("/connect", json=body).json()
    assert it["report"]["valid"] is True
    assert it["connection"]["operators"] == str(operators)
    assert it["connection"]["roots"] == [str(biblioteca)]
    assert "operator" not in it["connection"]
    monkeypatch.delenv("HERMES_DISTRIBUTION")
    assert client.post("/validate", json=body).status_code == 404
