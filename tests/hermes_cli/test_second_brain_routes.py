"""/api/second-brain/root routes: the machine-scope organization folder."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from hermes_cli.web_server import _SESSION_TOKEN, app

client = TestClient(app)
HEADERS = {"X-Hermes-Session-Token": _SESSION_TOKEN}


@pytest.fixture()
def profile_env(tmp_path, monkeypatch):
    monkeypatch.setattr(Path, "home", lambda: tmp_path)
    home = tmp_path / ".hermes"
    home.mkdir()
    monkeypatch.setenv("HERMES_HOME", str(home))
    monkeypatch.delenv("SECOND_BRAIN_ROOT", raising=False)
    return tmp_path


@pytest.fixture()
def organization(tmp_path):
    root = tmp_path / "SecondBrain-Azienda"
    (root / "Biblioteca-Agenti").mkdir(parents=True)
    return root


def test_set_then_read_the_machine_root(profile_env, organization):
    saved = client.post(
        "/api/second-brain/root",
        json={"operator": "mario", "root": str(organization)},
        headers=HEADERS,
    )

    assert saved.status_code == 200, saved.text
    assert saved.json()["ok"] is True
    body = client.get("/api/second-brain/root", headers=HEADERS).json()
    assert body["ok"] is True
    assert body["root"] == str(organization.resolve())


def test_a_folder_that_is_not_the_organization_root_is_a_client_error(profile_env, tmp_path):
    wrong = tmp_path / "elsewhere"
    wrong.mkdir()

    resp = client.post("/api/second-brain/root", json={"root": str(wrong)}, headers=HEADERS)

    assert resp.status_code == 400
    assert "Biblioteca-Agenti" in resp.json()["detail"]


def test_an_unset_root_is_reported_without_an_error(profile_env):
    body = client.get("/api/second-brain/root", headers=HEADERS).json()

    assert body["ok"] is False
    assert body["root"] is None
    assert body["problems"]
