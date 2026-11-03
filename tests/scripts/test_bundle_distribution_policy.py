"""Product-specific native bundle dependency selection contracts."""
from __future__ import annotations

import pytest

from scripts.bundles.distribution_policy import (
    REAGENT_MACOS_EXTRAS,
    build_bundle_environment,
    python_dependency_selection,
)


def _project(path, extras):
    path.mkdir(parents=True, exist_ok=True)
    optional = "\n".join(f'{name} = []' for name in extras)
    (path / "pyproject.toml").write_text(
        f'[project]\nname = "fixture"\nversion = "1.0"\n'
        f'[project.optional-dependencies]\n{optional}\n', encoding="utf-8")


def test_reagent_macos_build_delivers_curated_extras_to_pm(tmp_path):
    _project(tmp_path, REAGENT_MACOS_EXTRAS)
    received = {}

    def build_environment(**kwargs):
        received.update(kwargs)

    result = build_bundle_environment(
        build_environment, distribution="reagent", target="darwin-arm64",
        project_source=tmp_path, source=tmp_path, sealed=True)
    assert result == {"all_extras": False, "extras": list(REAGENT_MACOS_EXTRAS)}
    assert received["all_extras"] is False
    assert received["extras"] == list(REAGENT_MACOS_EXTRAS)
    assert received["sealed"] is True
    assert received["source"] == tmp_path


@pytest.mark.parametrize("distribution,target", [
    (None, "darwin-arm64"),
    ("hermes", "darwin-arm64"),
    ("reagent", "win32-x64"),
])
def test_other_products_keep_all_extras(tmp_path, distribution, target):
    assert python_dependency_selection(distribution, target, tmp_path) == {
        "all_extras": True, "extras": []}


def test_reagent_macos_rejects_selection_missing_from_project(tmp_path):
    _project(tmp_path, ("ddgs", "uvloop"))
    with pytest.raises(ValueError, match="undeclared extras.*doc-extract"):
        python_dependency_selection("reagent", "darwin-arm64", tmp_path)
