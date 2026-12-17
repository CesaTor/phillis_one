"""The bundled KB validates the share seen by the operator before writing any state."""

import hashlib
import importlib.util
import json
import shutil
import stat
import sys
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


def test_preview_is_read_only_and_save_revalidates_current_files(kb, monkeypatch):
    client, home, soul, body = kb
    # Exercise reconnect without racing the separate background provisioning job.
    endpoint = next(route.endpoint for route in client.app.routes if getattr(route, "path", None) == "/connect")
    checks = []
    monkeypatch.setitem(endpoint.__globals__, "start_check", checks.append)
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
    assert checks == [home, home]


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


def make_kb2(base):
    def sealed(path):
        files = {
            f.relative_to(path).as_posix(): hashlib.sha256(f.read_bytes()).hexdigest()
            for f in path.rglob("*") if f.is_file() and f.name != "release.json"
        }
        (path / "release.json").write_text(json.dumps({"version": "1.0.0", "files": files}), encoding="utf-8")

    sales = base / "Commerciale"
    legacy = sales / "_azienda_"
    for child in legacy.iterdir():
        child.rename(sales / child.name)
    legacy.rmdir()
    common = base / "Comune"
    common.mkdir()
    (common / "reparto.yaml").write_text("reparto_id: sistema\n", encoding="utf-8")
    for folder, skill in [(common, "testi"), (sales, "listino")]:
        (folder / "conoscenza").mkdir()
        dest = folder / "skills" / skill
        dest.mkdir(parents=True)
        (dest / "SKILL.md").write_text(f"---\nname: {skill}\ndescription: Esempio\n---\n", encoding="utf-8")
        sealed(folder / "skills")
    profile = base / "Ricevuta da IT"
    profile.mkdir()
    (profile / "operatore.yaml").write_text(json.dumps({
        "schema": 1, "operatore_id": "martina", "revisione": 1,
        "bots": {"vendite": {"reparto": "vendite", "skills": ["testi", "listino"]}},
    }), encoding="utf-8")
    sealed(profile)
    return profile


def test_kb2_single_folder_and_partial_sync(kb, monkeypatch):
    client, home, _, body = kb
    base = Path(body["path"])
    profile = make_kb2(base)
    endpoint = next(route.endpoint for route in client.app.routes if getattr(route, "path", None) == "/connect")
    calls = []
    monkeypatch.setitem(endpoint.__globals__, "start_check", calls.append)
    preview = client.post("/validate", json=body).json()
    assert preview["valid"], preview
    assert preview["bots"] == ["vendite"]
    assert preview["departments"] == ["vendite"]
    assert preview["connection"]["assignment"] == str(profile)
    assert list(home.iterdir()) == []
    saved = client.post("/connect", json=body).json()["connection"]
    assert saved["kb"] == str(base) and saved["operator"] == "martina"
    assert calls == [home]
    library = endpoint.__globals__["library"]
    monkeypatch.setattr(library.hybrid, "align", lambda cfg: cfg["operator"])
    assert library.reconcile() == "martina"
    shutil.rmtree(profile)
    assert not client.post("/connect", json=body).json()["report"]["valid"]
    with pytest.raises(ValueError):
        library.reconcile()
    assert client.get("/state").json()["connection"] == saved
    assert calls == [home]


def test_kb2_does_not_replace_an_existing_classic_connection(kb, monkeypatch):
    client, _, _, body = kb
    endpoint = next(route.endpoint for route in client.app.routes if getattr(route, "path", None) == "/connect")
    monkeypatch.setitem(endpoint.__globals__, "start_check", lambda _: False)
    classic = client.post("/connect", json=body).json()["connection"]
    make_kb2(Path(body["path"]))
    assert not client.post("/validate", json=body).json()["valid"]
    assert not client.post("/connect", json=body).json()["report"]["valid"]
    assert client.get("/state").json()["connection"] == classic


def test_kb2_never_installs_catalog_with_missing_assignment(kb):
    client, home, _, body = kb
    base = Path(body["path"])
    profile = make_kb2(base)
    shutil.rmtree(profile)
    assert not client.post("/validate", json=body).json()["valid"]
    assert not client.post("/connect", json=body).json()["report"]["valid"]
    assert list(home.iterdir()) == []


def test_kb2_classic_explicit_roots_cannot_bypass_assignment(kb):
    client, _, _, body = kb
    base = Path(body["path"])
    make_kb2(base)
    endpoint = next(route.endpoint for route in client.app.routes if getattr(route, "path", None) == "/connect")
    library = endpoint.__globals__["library"]
    with pytest.raises(ValueError, match="KB"):
        library.inspect_connection([str(base / "Commerciale")], personal=str(base / "nome-cartella"))


def make_classic(base, operator="martina"):
    area = base / "Commerciale" / "_azienda_"
    bot = area / "bots" / "vendite"
    bot.mkdir(parents=True)
    (area / "reparto.yaml").write_text("reparto_id: vendite\n", encoding="utf-8")
    (bot / "distribution.yaml").write_text('name: vendite\nversion: "1.0.0"\n', encoding="utf-8")
    (bot / "SOUL.md").write_text("Bot vendite\n", encoding="utf-8")
    files = {path.name: hashlib.sha256(path.read_bytes()).hexdigest() for path in bot.iterdir()}
    (bot / "release.json").write_text(json.dumps({"version": "1.0.0", "files": files}), encoding="utf-8")
    personal = base / "nome-cartella"
    personal.mkdir(parents=True)
    (personal / "operatore.yaml").write_text(f"operatore_id: {operator}\n", encoding="utf-8")


def connect_endpoint(client):
    return next(route.endpoint for route in client.app.routes if getattr(route, "path", None) == "/connect")


def test_kb2_partial_profile_without_skills_or_deposit_never_falls_back(kb):
    client, home, _, body = kb
    base = Path(body["path"])
    profile = make_kb2(base)
    shutil.rmtree(base / "nome-cartella")
    for area in (base / "Commerciale", base / "Comune"):
        shutil.rmtree(area / "skills")
    preview = client.post("/validate", json=body).json()
    assert preview["valid"] is False
    assert "KB" in preview["errors"][0]
    assert not client.post("/connect", json=body).json()["report"]["valid"]
    assert list(home.iterdir()) == []
    library = connect_endpoint(client).__globals__["library"]
    for roots in ([str(base)], [str(base / "Commerciale")]):
        with pytest.raises(ValueError, match="KB") as raised:
            library.inspect_connection(roots, personal=str(profile))
        assert "--kb" in str(raised.value)
        assert "<cartella dell’operatore>" in str(raised.value)


def test_kb2_root_marker_without_library_seals_rejects_explicit_roots(kb):
    client, home, _, body = kb
    base = Path(body["path"])
    profile = make_kb2(base)
    (base / "kb2.yaml").write_text("version: 1\n", encoding="utf-8")
    for area in (base / "Commerciale", base / "Comune"):
        (area / "skills" / "release.json").unlink()
    assert not client.post("/validate", json=body).json()["valid"]
    assert not client.post("/connect", json=body).json()["report"]["valid"]
    assert list(home.iterdir()) == []
    library = connect_endpoint(client).__globals__["library"]
    for root in (base, base / "Commerciale"):
        with pytest.raises(ValueError, match="KB") as raised:
            library.inspect_connection([str(root)], personal=str(profile))
        assert "--kb" in str(raised.value)


def test_kb2_reconcile_keeps_the_registered_format_on_partial_sync(kb, monkeypatch):
    client, _, _, body = kb
    base = Path(body["path"])
    make_kb2(base)
    endpoint = connect_endpoint(client)
    monkeypatch.setitem(endpoint.__globals__, "start_check", lambda _: False)
    saved = client.post("/connect", json=body).json()["connection"]
    assert saved["assignment"] == str(base / "Ricevuta da IT")
    library = endpoint.__globals__["library"]
    aligned = []
    monkeypatch.setattr(library.hybrid, "align", lambda cfg: aligned.append(cfg))
    for area in (base / "Commerciale", base / "Comune"):
        for skill in (area / "skills").iterdir():
            if skill.is_dir():
                shutil.rmtree(skill)
    with pytest.raises(ValueError) as raised:
        library.reconcile()
    assert "Copia incompleta" in str(raised.value)
    assert "cartella personale" not in str(raised.value)
    assert aligned == []
    assert client.get("/state").json()["connection"] == saved


def test_classic_close_is_not_misrouted_as_it_view(kb, monkeypatch):
    client, _, _, body = kb
    endpoint = connect_endpoint(client)
    monkeypatch.setitem(endpoint.__globals__, "start_check", lambda _: False)
    saved = client.post("/connect", json=body).json()["connection"]
    assert "kb" in saved and "assignment" not in saved
    response = client.post(
        "/close",
        json={
            "operator": "martina",
            "bot": "vendite",
            "skill": "testi",
            "rev": "a" * 32,
            "expected_version": "1.0.0",
            "digest": "x",
            "official_digest": "y",
            "publish_change": False,
        },
    )
    assert response.status_code == 400 and "Operatori" in response.json()["detail"]


def test_classic_operator_with_revision_stays_classic(kb):
    client, _, _, body = kb
    personal = Path(body["path"]) / "nome-cartella" / "operatore.yaml"
    personal.write_text("operatore_id: martina\nrevisione: 1\n", encoding="utf-8")
    preview = client.post("/validate", json=body).json()
    assert preview["valid"] is True, preview
    assert preview["connection"]["operator"] == "martina"
    assert "assignment" not in preview["connection"]
    library = connect_endpoint(client).__globals__["library"]
    explicit = library.inspect_connection(
        [str(Path(body["path"]) / "Commerciale")],
        personal=str(Path(body["path"]) / "nome-cartella"),
    )
    assert explicit["valid"] is True and "assignment" not in explicit["connection"]
    saved = client.post("/connect", json=body).json()["connection"]
    assert "assignment" not in saved and saved["operator"] == "martina"


def test_classic_root_with_unsealed_skills_is_not_kb2(kb):
    client, _, _, body = kb
    base = Path(body["path"])
    skills = base / "00-Sistema" / "skills" / "testi"
    skills.mkdir(parents=True)
    (skills / "SKILL.md").write_text(
        "---\nname: testi\ndescription: Esempio\n---\n", encoding="utf-8"
    )
    preview = client.post("/validate", json=body).json()
    assert preview["valid"] is True, preview
    assert "assignment" not in preview["connection"]
    assert preview["connection"]["operator"] == "martina"


def test_kb2_transition_from_classic_is_refused_without_mutation(kb, monkeypatch):
    client, home, _, body = kb
    endpoint = connect_endpoint(client)
    calls = []
    monkeypatch.setitem(endpoint.__globals__, "start_check", calls.append)
    classic = client.post("/connect", json=body).json()["connection"]
    make_kb2(Path(body["path"]))
    preview = client.post("/validate", json=body).json()
    assert preview["valid"] is False
    assert "formato" in preview["errors"][0] and "separata" in preview["errors"][0]
    result = client.post("/connect", json=body).json()
    assert result["report"]["valid"] is False
    assert "formato" in result["report"]["errors"][0]
    assert client.get("/state").json()["connection"] == classic
    assert calls == [home]


def test_classic_transition_from_kb2_is_refused_without_mutation(kb, monkeypatch):
    client, home, _, body = kb
    endpoint = connect_endpoint(client)
    calls = []
    monkeypatch.setitem(endpoint.__globals__, "start_check", calls.append)
    make_kb2(Path(body["path"]))
    saved = client.post("/connect", json=body).json()["connection"]
    assert saved["assignment"] and saved["operator"] == "martina"
    classic = Path(body["path"]).parent / "Classic"
    make_classic(classic)
    preview = client.post("/validate", json={"path": str(classic)}).json()
    assert preview["valid"] is False
    assert "formato" in preview["errors"][0] and "separata" in preview["errors"][0]
    result = client.post("/connect", json={"path": str(classic)}).json()
    assert result["report"]["valid"] is False
    assert "formato" in result["report"]["errors"][0]
    assert client.get("/state").json()["connection"] == saved
    assert calls == [home]


def _make_it_tree(base):
    make_kb2(base)
    biblioteca = base / "01-Biblioteca"
    biblioteca.mkdir()
    (base / "Commerciale").rename(biblioteca / "05-Vendite")
    (base / "Comune").rename(biblioteca / "00-Sistema")
    profili = base / "20-Profili"
    profili.mkdir()
    (base / "Ricevuta da IT").rename(profili / "Profilo-martina")
    depositi = base / "30-Depositi"
    depositi.mkdir()
    (base / "nome-cartella").rename(depositi / "Deposito-martina")
    (base / "kb2.yaml").write_text("formato: KB\nschema: 1\nvista: IT\n", encoding="utf-8")
    return base


def _kb_proposal(base, rev="a" * 32):
    folder = base / "nome-cartella" / "storico" / "vendite" / "skills" / "listino" / rev
    folder.mkdir(parents=True)
    (folder / "SKILL.md").write_text(
        "---\nname: listino\ndescription: Nuovo listino\n---\n", encoding="utf-8"
    )
    files = {
        path.relative_to(folder).as_posix(): hashlib.sha256(path.read_bytes()).hexdigest()
        for path in folder.rglob("*")
        if path.is_file()
    }
    meta = {
        "operator": "martina",
        "bot": "vendite",
        "skill": "listino",
        "revision": rev,
        "previous": "",
        "base": "1.0.0",
        "files": files,
    }
    (folder / "revision.json").write_text(json.dumps(meta), encoding="utf-8")
    return folder, meta


def test_kb_proposals_review_and_close_use_the_operator_view(kb, monkeypatch):
    client, _, _, body = kb
    base = Path(body["path"])
    make_kb2(base)
    endpoint = connect_endpoint(client)
    monkeypatch.setitem(endpoint.__globals__, "start_check", lambda _: False)
    saved = client.post("/connect", json=body).json()["connection"]
    assert saved.get("assignment") and saved.get("personal") and saved["operator"] == "martina"
    proposal, meta = _kb_proposal(base)
    library = endpoint.__globals__["library"]
    journal = library.store("vendite") / "journal" / "listino" / ("a" * 32)
    journal.parent.mkdir(parents=True)
    shutil.copytree(proposal, journal)

    rows = client.get("/proposals").json()
    assert rows["warnings"] == [] and [row["revision"] for row in rows["proposals"]] == ["a" * 32]

    ref = {"operator": "martina", "bot": "vendite", "skill": "listino", "rev": "a" * 32}
    review = client.post("/review", json=ref).json()
    # The diff compares against the sealed library skill, not an empty bot folder.
    diff = "\n".join(item["diff"] for item in review["files"])
    assert "-description: Esempio" in diff and "+description: Nuovo listino" in diff

    decision = {
        **ref,
        "expected_version": review["version"],
        "digest": review["digest"],
        "official_digest": review["official_digest"],
        "publish_change": True,
    }
    refused = client.post("/close", json=decision)
    assert refused.status_code == 400 and "biblioteca" in refused.json()["detail"]
    assert proposal.is_dir() and not (Path(saved["assignment"]) / "esiti").exists()

    archived = client.post("/close", json={**decision, "publish_change": False})
    assert archived.status_code == 200
    assert archived.json()["managed"] == "a" * 32
    receipt = Path(saved["assignment"]) / "esiti" / ("a" * 32 + ".json")
    assert json.loads(receipt.read_text(encoding="utf-8")) == {
        "operator": "martina",
        "bot": "vendite",
        "skill": "listino",
        "revision": "a" * 32,
        "esito": "archiviata",
        "files": meta["files"],
    }
    assert proposal.is_dir()
    assert client.get("/proposals").json()["proposals"] == []


def test_kb2_it_tree_lists_users_and_apply_resets_local_state(kb, monkeypatch):
    client, home, _, body = kb
    base = _make_it_tree(Path(body["path"]))
    library = connect_endpoint(client).__globals__["library"]
    monkeypatch.setattr(library.tempfile, "gettempdir", lambda: str(base.parent))

    def fake_run(*args, **_kwargs):
        if args[:2] == ("profile", "delete"):
            target = home / "profiles" / args[2]
            if target.is_dir():
                shutil.rmtree(target)

    monkeypatch.setattr(library, "run", fake_run)
    endpoint = next(route.endpoint for route in client.app.routes if getattr(route, "path", None) == "/apply")
    monkeypatch.setitem(endpoint.__globals__, "start_check", lambda _: False)

    # IT tree is read-only: validation lists the user and writes nothing locally.
    preview = client.post("/validate", json={"path": str(base)}).json()
    assert preview["valid"] is True
    assert preview["mode"] == "it"
    assert [row["id"] for row in preview["operators"]] == ["martina"]
    assert list(home.iterdir()) == []
    assert not (base / "20-Profili" / "Profilo-antonella").exists()

    # Pre-existing local agents/connection must be cleared by Applica.
    managed = home / "plugin-data" / "hermes-kb" / "bots" / "vendite"
    managed.mkdir(parents=True)
    (managed / "profile.json").write_text("{}", encoding="utf-8")
    agent = home / "profiles" / "vendite"
    agent.mkdir(parents=True)
    (agent / "config.yaml").write_text("name: vendite\n", encoding="utf-8")
    assert client.post("/connect", json={"path": str(base)}).json()["report"]["valid"] is False

    applied = client.post("/apply", json={"path": str(base), "operator": "martina"}).json()
    assert applied["report"]["valid"] is True
    saved = client.get("/state").json()["connection"]
    assert saved["operator"] == "martina"
    view = Path(saved["kb"])
    assert view.is_dir() and view.parent == base.parent
    assert view.name.startswith("requrv-one-kb-views-martina-")
    assert stat.S_IMODE(view.stat().st_mode) == 0o700
    assert not (home / "profiles" / "vendite").exists()
    assert not managed.exists()
    # The source IT tree is untouched.
    assert (base / "20-Profili" / "Profilo-martina" / "operatore.yaml").is_file()
    assert not (base / "Profilo-martina").exists()

    # A background reconcile must keep the temporary-view marker and decisions must stay refused.
    assert saved["it_view"] is True
    monkeypatch.setattr(library.hybrid, "align", lambda cfg: cfg["operator"])
    assert library.reconcile() == "martina"
    assert library.connection()["it_view"] is True
    refused = client.post(
        "/close",
        json={
            "operator": "martina",
            "bot": "vendite",
            "skill": "listino",
            "rev": "a" * 32,
            "expected_version": "1.0.0",
            "digest": "x",
            "official_digest": "y",
            "publish_change": False,
        },
    )
    assert refused.status_code == 400 and "temporanea" in refused.json()["detail"]

    bad = client.post("/apply", json={"path": str(base), "operator": "nessuno"}).json()
    assert bad["report"]["valid"] is False
    assert client.get("/state").json()["connection"]["operator"] == "martina"


def test_kb2_it_tree_rejects_unknown_operator_without_resetting(kb, monkeypatch):
    client, _home, _, body = kb
    base = _make_it_tree(Path(body["path"]))
    library = connect_endpoint(client).__globals__["library"]
    monkeypatch.setattr(library.tempfile, "gettempdir", lambda: str(base.parent))
    endpoint = next(route.endpoint for route in client.app.routes if getattr(route, "path", None) == "/apply")
    monkeypatch.setitem(endpoint.__globals__, "start_check", lambda _: False)
    applied = client.post("/apply", json={"path": str(base), "operator": "martina"}).json()
    assert applied["report"]["valid"] is True
    before = client.get("/state").json()["connection"]
    (base / "20-Profili" / "Profilo-martina" / "operatore.yaml").write_text(
        '{"schema": 1, "operatore_id": "martina", "revisione": 1, "bots": {}}',
        encoding="utf-8",
    )
    bad = client.post("/apply", json={"path": str(base), "operator": "martina"}).json()
    assert bad["report"]["valid"] is False
    assert client.get("/state").json()["connection"] == before


def test_classic_operator_change_is_refused_with_a_clear_error(kb, monkeypatch):
    client, home, _, body = kb
    monkeypatch.setitem(connect_endpoint(client).__globals__, "start_check", lambda _: False)
    classic = client.post("/connect", json=body).json()["connection"]
    managed = home / "plugin-data" / "hermes-kb" / "bots" / "vendite"
    managed.mkdir(parents=True)
    (managed / "profile.json").write_text("{}", encoding="utf-8")
    personal = Path(body["path"]) / "nome-cartella" / "operatore.yaml"
    personal.write_text("operatore_id: luca\n", encoding="utf-8")
    preview = client.post("/validate", json=body).json()
    assert preview["valid"] is False
    assert "utenza" in preview["errors"][0]
    result = client.post("/connect", json=body).json()
    assert result["report"]["valid"] is False
    assert "utenza" in result["report"]["errors"][0]
    assert client.get("/state").json()["connection"] == classic


def test_it_operator_reset_removes_only_kb_managed_profiles(kb, monkeypatch):
    client, home, _, _ = kb
    library = connect_endpoint(client).__globals__["library"]
    deleted = []

    def fake_run(*args, **_kwargs):
        assert args[:2] == ("profile", "delete")
        name = args[2]
        deleted.append(name)
        target = profiles / name
        if target.is_dir():
            shutil.rmtree(target)

    monkeypatch.setattr(library, "run", fake_run)

    profiles = home / "profiles"
    (profiles / "default").mkdir(parents=True)
    (profiles / "vendite").mkdir()
    (profiles / "legacy-orphan").mkdir()
    (profiles / "vendite-managed").mkdir()

    managed = home / "plugin-data" / "hermes-kb" / "bots" / "vendite-managed"
    managed.mkdir(parents=True)
    (managed / "profile.json").write_text("{}", encoding="utf-8")

    library.reset_local_operator_state()

    assert (profiles / "default").is_dir()
    # A profile the user created outside the KB is never deleted by an IT "Applica".
    assert (profiles / "vendite").is_dir()
    assert (profiles / "legacy-orphan").is_dir()
    assert not (profiles / "vendite-managed").exists()
    assert not managed.exists()
    assert deleted == ["vendite-managed"]


def test_before_turn_does_not_block_a_second_session(kb):
    client, home, _, _ = kb
    library = connect_endpoint(client).__globals__["library"]
    (home / "profiles" / "vendite").mkdir(parents=True)
    managed = home / "plugin-data" / "hermes-kb" / "bots" / "vendite"
    managed.mkdir(parents=True)
    (managed / "profile.json").write_text('{"version": "1.0.0", "files": {}}', encoding="utf-8")

    directory = Path(__file__).resolve().parents[2] / "plugins" / "hermes-kb"
    name = "_hermes_kb_plugin_test"
    if name not in sys.modules:
        spec = importlib.util.spec_from_file_location(
            name, directory / "__init__.py", submodule_search_locations=[str(directory)]
        )
        module = importlib.util.module_from_spec(spec)
        assert spec and spec.loader
        sys.modules[name] = module
        spec.loader.exec_module(module)
    plugin = sys.modules[name]

    class Ctx:
        profile_name = "vendite"

        def __init__(self):
            self.hooks = {}

        def register_hook(self, event, callback, **_):
            self.hooks[event] = callback

        def register_tool(self, **_):
            pass

        def register_cli_command(self, **_):
            pass

    ctx = Ctx()
    plugin.register(ctx)
    before = ctx.hooks["pre_llm_call"]
    end = ctx.hooks["on_session_end"]

    assert before(session_id="a", turn_id="t1") is None
    # Contention on turn.lock only tells the alignment to wait: a second chat is not refused.
    assert before(session_id="b", turn_id="t2") is None
    lock = managed / "turn.lock"
    busy = library.fs.acquire(lock)
    assert busy is None
    end(session_id="a", turn_id="t1")
    released = library.fs.acquire(lock)
    assert released is not None
    released.close()
    end(session_id="b", turn_id="t2")


def test_kb2_it_view_refuses_links_in_the_shared_tree(kb, monkeypatch):
    client, home, _, body = kb
    base = _make_it_tree(Path(body["path"]))
    library = connect_endpoint(client).__globals__["library"]
    monkeypatch.setattr(library.tempfile, "gettempdir", lambda: str(base.parent))
    secret = base.parent / "secret.txt"
    secret.write_text("non deve finire nella vista", encoding="utf-8")
    (base / "01-Biblioteca" / "05-Vendite" / "link.txt").symlink_to(secret)

    applied = client.post("/apply", json={"path": str(base), "operator": "martina"}).json()
    assert applied["report"]["valid"] is False
    assert any("Collegamento" in error for error in applied["report"]["errors"])
    assert not list(base.parent.glob("requrv-one-kb-views-martina-*"))
    assert list(home.iterdir()) == []


OLD_SKILL = "---\nname: testi\ndescription: Esempio\n---\n\nvecchia\n"
NEW_SKILL = "---\nname: testi\ndescription: Esempio\n---\n\nnuova\n"


def _published_bot(tmp_path):
    bot = tmp_path / "published" / "testi"
    (bot / "skills" / "testi").mkdir(parents=True)
    (bot / "distribution.yaml").write_text('name: testi\nversion: "1.0.0"\n', encoding="utf-8")
    (bot / "SOUL.md").write_text("bot testi\n", encoding="utf-8")
    (bot / "skills" / "testi" / "SKILL.md").write_text(OLD_SKILL, encoding="utf-8")
    return bot


def test_publish_swaps_the_skill_and_bumps_the_version(kb, tmp_path):
    client, _, _, _ = kb
    library = connect_endpoint(client).__globals__["library"]
    revisions = next(r for r in client.app.routes if getattr(r, "path", None) == "/close").endpoint.__globals__["revisions"]
    fs = library.fs
    bot = _published_bot(tmp_path)
    content = fs.inventory(bot, ("release.json",))
    fs.save(bot / "release.json", {"version": "1.0.0", "files": content})
    proposal = tmp_path / "proposal"
    proposal.mkdir()
    (proposal / "SKILL.md").write_text(NEW_SKILL, encoding="utf-8")
    digest = hashlib.sha256(NEW_SKILL.encode()).hexdigest()

    version = revisions.publish(bot, content, proposal, {"files": {"SKILL.md": digest}}, "testi")

    assert version == "1.0.1"
    assert (bot / "skills" / "testi" / "SKILL.md").read_text(encoding="utf-8") == NEW_SKILL
    manifest = library.yaml_at(bot / "distribution.yaml")
    assert manifest["version"] == "1.0.1"
    version_number, files = library.release(bot, "testi")
    assert ".".join(map(str, version_number)) == "1.0.1"
    assert files["skills/testi/SKILL.md"] == digest


def test_publish_rolls_back_when_the_published_bot_rejects_the_change(kb, tmp_path, monkeypatch):
    client, _, _, _ = kb
    library = connect_endpoint(client).__globals__["library"]
    revisions = next(r for r in client.app.routes if getattr(r, "path", None) == "/close").endpoint.__globals__["revisions"]
    fs = library.fs
    bot = _published_bot(tmp_path)
    content = fs.inventory(bot, ("release.json",))
    fs.save(bot / "release.json", {"version": "1.0.0", "files": content})
    proposal = tmp_path / "proposal"
    proposal.mkdir()
    (proposal / "SKILL.md").write_text(NEW_SKILL, encoding="utf-8")
    digest = hashlib.sha256(NEW_SKILL.encode()).hexdigest()
    old_manifest = (bot / "distribution.yaml").read_bytes()
    old_release = (bot / "release.json").read_bytes()

    def broken_release(*_args, **_kwargs):
        raise fs.KBError("guasto simulato")

    monkeypatch.setattr(library, "release", broken_release)

    with pytest.raises(fs.KBError):
        revisions.publish(bot, content, proposal, {"files": {"SKILL.md": digest}}, "testi")

    assert (bot / "distribution.yaml").read_bytes() == old_manifest
    assert (bot / "release.json").read_bytes() == old_release
    assert (bot / "skills" / "testi" / "SKILL.md").read_text(encoding="utf-8") == OLD_SKILL
    assert not list(bot.parent.parent.glob(".kb-publish-*"))
