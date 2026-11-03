"""Product-specific choices for native bundle dependency selection."""
from __future__ import annotations

import tomllib
from pathlib import Path


REAGENT_MACOS_EXTRAS = ("ddgs", "uvloop", "doc-extract")


def python_dependency_selection(distribution: str | None, target: str,
                                source: Path) -> dict[str, object]:
    """Choose the Python extra set for this product and build target.

    Hermes and non-macOS ReAgent bundles retain the established all-extras
    default. ReAgent's macOS bundle carries only integrations used by its
    local product experience; other integrations remain lazily installable.
    """
    if distribution != "reagent" or not target.startswith("darwin-"):
        return {"all_extras": True, "extras": []}

    with (source / "pyproject.toml").open("rb") as project_file:
        project = tomllib.load(project_file)
    declared = set(project.get("project", {}).get("optional-dependencies", {}))
    missing = sorted(set(REAGENT_MACOS_EXTRAS) - declared)
    if missing:
        raise ValueError(f"ReAgent macOS bundle selects undeclared extras: {missing}")
    return {"all_extras": False, "extras": list(REAGENT_MACOS_EXTRAS)}


def build_bundle_environment(build_environment, *, distribution: str | None,
                             target: str, project_source: Path, **kwargs) -> dict[str, object]:
    """Apply product selection at the PM environment-build boundary."""
    selection = python_dependency_selection(distribution, target, project_source)
    build_environment(**kwargs, **selection)
    return selection
