"""Behaviour of the machine-scope Second Brain root and its ``second-brain`` command."""

from __future__ import annotations

import json
import os
from argparse import ArgumentParser, Namespace
from pathlib import Path

import pytest

from hermes_cli import second_brain


@pytest.fixture(autouse=True)
def _clear_root_env(monkeypatch):
    """The projection must be built from the machine file, not inherited from the runner."""
    monkeypatch.delenv(second_brain.ROOT_ENV, raising=False)


def _organization(tmp_path: Path) -> Path:
    root = tmp_path / "SecondBrain-Azienda"
    for name in (second_brain.LIBRARY_DIRNAME, second_brain.SYSTEM_DIRNAME, second_brain.OPERATORS_DIRNAME):
        (root / name).mkdir(parents=True, exist_ok=True)
    return root


def test_validate_root_accepts_the_organization_folder(tmp_path):
    root = _organization(tmp_path)

    check = second_brain.validate_root(root)

    assert check.ok
    assert check.problems == ()
    assert check.warnings == ()


def test_a_subfolder_is_refused_because_it_has_no_library(tmp_path):
    root = _organization(tmp_path)
    area = root / "01-Strategia"
    area.mkdir()

    check = second_brain.validate_root(area)

    assert not check.ok
    assert second_brain.LIBRARY_DIRNAME in check.problems[0]


def test_missing_system_folder_is_a_warning_not_a_problem(tmp_path):
    root = tmp_path / "SecondBrain-Azienda"
    (root / second_brain.LIBRARY_DIRNAME).mkdir(parents=True)

    check = second_brain.validate_root(root)

    assert check.ok
    assert any(second_brain.SYSTEM_DIRNAME in warning for warning in check.warnings)


def test_set_root_writes_the_machine_file_and_resolves_back(tmp_path):
    root = _organization(tmp_path)

    check = second_brain.set_root(f'"{root}"', operator="mario")

    assert check.ok
    assert second_brain.settings_path().is_file()
    settings = second_brain.read_settings()
    assert settings["root"] == str(root.resolve())
    assert settings["operator"] == "mario"
    assert second_brain.resolve_root() == root.resolve()


def test_env_wins_over_the_machine_file(tmp_path, monkeypatch):
    saved = _organization(tmp_path / "saved")
    other = tmp_path / "Other"
    other.mkdir()
    second_brain.set_root(str(saved), operator="mario")
    monkeypatch.setenv(second_brain.ROOT_ENV, str(other))

    assert second_brain.resolve_root() == other.resolve()


def test_set_root_refuses_a_folder_that_is_not_the_organization_root(tmp_path):
    root = _organization(tmp_path)
    area = root / "01-Strategia"
    area.mkdir()

    with pytest.raises(second_brain.SecondBrainError, match=second_brain.LIBRARY_DIRNAME):
        second_brain.set_root(str(area), operator="mario")


def test_relative_paths_are_refused(tmp_path):
    with pytest.raises(second_brain.SecondBrainError, match="absolute"):
        second_brain.set_root("relative/root", operator="mario")


@pytest.mark.parametrize("operator", ["..", ".", "../other", r"..\other", "CON", "name:"])
def test_operator_name_must_be_a_portable_single_folder(tmp_path, operator):
    root = _organization(tmp_path)
    with pytest.raises(second_brain.SecondBrainError, match="single folder"):
        second_brain.set_root(str(root), operator=operator)


def test_check_command_reports_ok_as_json(tmp_path, capsys):
    root = _organization(tmp_path)
    second_brain.set_root(str(root), operator="mario")

    rc = second_brain.cmd_check(Namespace(json=True))

    payload = json.loads(capsys.readouterr().out)
    assert rc == 0
    assert payload["ok"] is True
    assert payload["root"] == str(root.resolve())


def test_root_command_says_how_to_set_it_when_unset(capsys):
    rc = second_brain.cmd_root(Namespace(json=False))

    assert rc == 1
    assert "second-brain set" in capsys.readouterr().out


def test_root_hint_names_the_product_cli(monkeypatch, capsys):
    monkeypatch.setenv("HERMES_DISTRIBUTION", "reagent")

    rc = second_brain.cmd_root(Namespace(json=False))

    assert rc == 1
    assert "reagent second-brain set" in capsys.readouterr().out


def test_a_corrupt_machine_file_is_reported_and_not_exported(tmp_path):
    second_brain.settings_path().write_text("second_brain: [unclosed", encoding="utf-8")

    with pytest.raises(second_brain.SecondBrainError):
        second_brain.resolve_root()

    assert second_brain.export_env() is None
    assert second_brain.ROOT_ENV not in os.environ


def test_parser_wires_the_actions(tmp_path):
    parser = ArgumentParser()
    second_brain.register_cli(parser)
    root = _organization(tmp_path)

    set_args = parser.parse_args(["set", str(root)])
    check_args = parser.parse_args(["check"])
    bare_args = parser.parse_args([])

    assert set_args.func is second_brain.cmd_set
    assert check_args.func is second_brain.cmd_check
    assert bare_args.func is second_brain.cmd_root
