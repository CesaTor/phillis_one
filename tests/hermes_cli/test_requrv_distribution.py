"""ReQurv's catalog, metrics and inference are independent of imported Hermes state."""

import json
from pathlib import Path
from unittest.mock import Mock

import pytest

from hermes_cli import auth
from hermes_cli import plugin_catalog as catalog
from hermes_cli.config import get_config_path
from hermes_cli.desktop_plugin_install import install_desktop_plugin
from hermes_cli.observability import relay_shared_metrics
from hermes_cli.observability.shared_metrics_consent import consent_state
from hermes_cli.observability.shared_metrics_send_config import resolve_send_config
from hermes_cli.plugins_cmd_install import dashboard_install_plugin


def test_approved_catalog_never_reads_or_fetches_the_upstream_feed(tmp_path, monkeypatch):
    monkeypatch.setenv("HERMES_DISTRIBUTION", "reagent")
    monkeypatch.setattr(catalog, "project_root_str", lambda: str(tmp_path))
    upstream = {"name": "upstream", "repo": "https://example.com/upstream", "sha": "a" * 40}
    approved = {"name": "approved", "repo": "https://example.com/approved", "sha": "b" * 40}
    cached = get_config_path().parent / "cache" / "plugin-catalog.json"
    cached.parent.mkdir(parents=True, exist_ok=True)
    cached.write_text(json.dumps({"entries": [upstream], "removed": [{"name": "upstream"}]}))
    fetch = Mock(return_value=b'{"entries": []}')
    monkeypatch.setattr(catalog, "_download_live_catalog", fetch)

    snapshot = tmp_path / "requrv" / "plugin-catalog.json"
    snapshot.parent.mkdir()
    snapshot.write_text(json.dumps({"entries": [approved], "removed": [{"name": "old"}]}))

    assert catalog.fetch_live_catalog(force=True) is None
    assert catalog.live_cache_signature() is None
    assert [entry.name for entry in catalog.load_catalog_live()] == ["approved"]
    assert [entry.name for entry in catalog.load_catalog_cached()] == ["approved"]
    assert [row.name for row in catalog.cached_removed_entries()] == ["old"]
    assert catalog.get_live_catalog_entry("upstream") is None
    assert catalog.get_live_catalog_entry("approved").sha == approved["sha"]

    assert not dashboard_install_plugin(upstream["repo"], force=False, enable=False)["ok"]
    assert not dashboard_install_plugin(
        "", force=False, enable=False, catalog_name="approved", ref="c" * 40,
    )["ok"]
    assert not install_desktop_plugin(upstream["repo"], ref="a" * 40)["ok"]
    snapshot.write_text("invalid JSON")
    assert catalog.load_catalog_live() == []
    fetch.assert_not_called()


def test_imported_profile_cannot_enable_shared_metrics_in_requrv(monkeypatch):
    config = {"telemetry": {"shared_metrics": {"enabled": True, "send": True}}}
    get_config_path().write_text(json.dumps(config))

    monkeypatch.delenv("HERMES_DISTRIBUTION", raising=False)
    assert relay_shared_metrics.enabled()
    assert resolve_send_config(config).send

    monkeypatch.setenv("HERMES_DISTRIBUTION", "reagent")
    assert not relay_shared_metrics.enabled()
    assert not resolve_send_config(config).send
    assert consent_state(config) == {"enabled": False, "send": False, "decided": True, "reask": False}


def test_inference_does_not_fall_back_to_nous_in_requrv(monkeypatch):
    monkeypatch.delenv("HERMES_DISTRIBUTION", raising=False)
    assert auth.resolve_provider("nous") == "nous"

    monkeypatch.setenv("HERMES_DISTRIBUTION", "reagent")
    inherited_auth = Mock(return_value={"active_provider": "nous"})
    monkeypatch.setattr(auth, "_load_auth_store", inherited_auth)
    keys = {}
    monkeypatch.setattr(auth, "_scoped_key_env_reader", lambda: keys.get)

    with pytest.raises(auth.AuthError, match="Connect Hive"):
        auth.resolve_provider("nous")
    with pytest.raises(auth.AuthError, match="Open Hive"):
        auth.resolve_provider()
    keys["REQURV_HIVE_API_KEY"] = "test-hive"
    assert auth.resolve_provider() == "requrv-hive"
    inherited_auth.assert_not_called()


def test_explicit_other_providers_are_refused_in_requrv(monkeypatch):
    keys = {"REQURV_HIVE_API_KEY": "test-hive"}
    monkeypatch.setattr(auth, "_scoped_key_env_reader", lambda: keys.get)
    monkeypatch.setenv("HERMES_DISTRIBUTION", "reagent")
    for provider in ("openrouter", "anthropic", "openai", "custom"):
        with pytest.raises(auth.AuthError, match="ReQurv Hive"):
            auth.resolve_provider(provider)
    assert auth.resolve_provider("requrv-hive") == "requrv-hive"

    monkeypatch.delenv("HERMES_DISTRIBUTION", raising=False)
    assert auth.resolve_provider("openrouter") == "openrouter"


def test_model_options_only_list_hive_in_requrv(monkeypatch):
    from hermes_cli import inventory, model_switch

    rows = [
        {"slug": "requrv-hive", "models": ["requrv-small-3.8"]},
        {"slug": "nous", "models": ["hermes-4"]},
        {"slug": "local", "models": ["local-model"]},
    ]
    monkeypatch.setattr(
        model_switch,
        "list_authenticated_providers",
        lambda **kwargs: [dict(row) for row in rows],
    )
    monkeypatch.setattr(inventory, "inject_local_runtime_row", lambda rows, ctx: (rows, None))
    monkeypatch.setattr(inventory, "_moa_provider_row", lambda current: None)
    ctx = inventory.ConfigContext(
        current_provider="", current_model="", current_base_url="",
        user_providers={}, custom_providers=[],
    )

    monkeypatch.delenv("HERMES_DISTRIBUTION", raising=False)
    assert [row["slug"] for row in inventory.build_models_payload(ctx)["providers"]] == [
        "requrv-hive", "nous", "local",
    ]

    monkeypatch.setenv("HERMES_DISTRIBUTION", "reagent")
    assert [row["slug"] for row in inventory.build_models_payload(ctx)["providers"]] == [
        "requrv-hive",
    ]


def test_model_assignment_refuses_other_providers_in_requrv(monkeypatch):
    import asyncio

    from fastapi import HTTPException

    from hermes_cli.web_routers import models as models_api

    monkeypatch.setenv("HERMES_DISTRIBUTION", "reagent")
    body = models_api.ModelAssignment(provider="openrouter", model="gpt-x", scope="main")
    with pytest.raises(HTTPException) as exc:
        asyncio.run(models_api.set_model_assignment(body))
    assert exc.value.status_code == 400


def test_installers_and_release_workflow_track_product_branch_r1():
    root = Path(__file__).resolve().parents[2]
    install_sh = (root / "scripts/install.sh").read_text(encoding="utf-8")
    install_ps1 = (root / "scripts/install.ps1").read_text(encoding="utf-8-sig")
    workflow = (root / ".github/workflows/reagent-release.yml").read_text(encoding="utf-8")
    renderer = (root / "apps/desktop/src/distribution/index.ts").read_text(encoding="utf-8")

    assert 'BRANCH="${HERMES_INSTALL_BRANCH:-r1}"' in install_sh
    assert '[string]$Branch = "r1"' in install_ps1
    assert workflow.count("HERMES_INSTALL_BRANCH: r1") == 2
    assert "is not on the product branch r1" in workflow
    assert "commits/reagent" not in renderer
    assert "github.com/${product.repository}/releases" in renderer


def test_cli_update_is_refused_in_requrv(monkeypatch, capsys):
    from types import SimpleNamespace

    from hermes_cli import main as cli

    monkeypatch.setenv("HERMES_DISTRIBUTION", "reagent")
    with pytest.raises(SystemExit) as exc:
        cli.cmd_update(SimpleNamespace())
    assert exc.value.code == 2
    assert "Aggiornamenti" in capsys.readouterr().out
