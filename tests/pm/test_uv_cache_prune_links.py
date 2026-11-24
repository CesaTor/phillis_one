"""Regression coverage for staged cache symlinks and normalized distribution names."""

from pathlib import Path

from scripts.bundles.native import stage_uv_cache
from scripts.bundles.native_prepared import _check_links
from pm.uv_cache_prune import prune_uv_cache_to_lock


def test_staged_symlinked_dotted_distribution_survives_pruning_and_relocation(tmp_path):
    repo = tmp_path / "repo"
    repo.mkdir()
    (repo / "uv.lock").write_text(
        '[[package]]\nname = "ruamel-yaml"\nversion = "0.18.16"\n', encoding="utf-8"
    )
    source = tmp_path / "source-cache"
    target = source / "archive-v0" / "hash-entry"
    info = target / "ruamel.yaml-0.18.16.dist-info"
    info.mkdir(parents=True)
    (target / "ruamel").mkdir()
    (target / "ruamel" / "yaml.py").write_text("VALUE = 1\n", encoding="utf-8")
    (source / "wheels-v6" / "pypi").mkdir(parents=True)
    (source / "wheels-v6" / "pypi" / "ruamel-yaml").symlink_to(target, target_is_directory=True)
    stale = source / "archive-v0" / "stale"
    (stale / "obsolete_dist-1.0.dist-info").mkdir(parents=True)

    staged = tmp_path / "payload" / "uv-cache"
    stage_uv_cache(source, staged)
    link = staged / "wheels-v6" / "pypi" / "ruamel-yaml"
    assert link.is_symlink()
    assert not Path(link.readlink()).is_absolute()

    prune_uv_cache_to_lock(staged, repo)
    assert link.is_symlink()
    assert link.resolve().is_dir()
    assert not (staged / "archive-v0" / "stale").exists()

    source.rename(tmp_path / "source-cache-moved")
    staged.rename(tmp_path / "relocated-payload")
    relocated = tmp_path / "relocated-payload" / "uv-cache"
    relocated_link = relocated / "wheels-v6" / "pypi" / "ruamel-yaml"
    assert relocated_link.resolve().is_dir()
    _check_links(relocated, tmp_path / "relocated-payload")
