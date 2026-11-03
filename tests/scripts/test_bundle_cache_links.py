"""The shipped uv cache remains self-contained without duplicating linked wheels."""
from __future__ import annotations

import shutil
import os

import pytest

from scripts.bundles.native import stage_uv_cache


@pytest.mark.platforms("posix")
def test_staged_internal_absolute_cache_link_is_relative_and_survives_relocation(tmp_path):
    source = tmp_path / "builder-cache"
    archive = source / "archive-v0" / "bucket" / "pkg" / "data.whl"
    archive.parent.mkdir(parents=True)
    archive.write_bytes(b"wheel payload")
    wheel = source / "wheels-v6" / "pypi" / "pkg" / "data.whl"
    wheel.parent.mkdir(parents=True)
    wheel.symlink_to(archive)

    staged = tmp_path / "staged-cache"
    stage_uv_cache(source, staged)
    staged_wheel = staged / wheel.relative_to(source)
    assert staged_wheel.is_symlink()
    assert not os.path.isabs(os.readlink(staged_wheel))
    assert staged_wheel.read_bytes() == b"wheel payload"

    shutil.rmtree(source)
    relocated = tmp_path / "moved-payload" / "uv-cache"
    relocated.parent.mkdir()
    staged.rename(relocated)
    assert (relocated / wheel.relative_to(source)).read_bytes() == b"wheel payload"


@pytest.mark.platforms("posix")
def test_external_cache_symlink_is_materialized(tmp_path):
    external = tmp_path / "external-wheel.whl"
    external.write_bytes(b"external wheel")
    source = tmp_path / "builder-cache"
    source.mkdir()
    (source / "wheel.whl").symlink_to(external)

    staged = tmp_path / "staged-cache"
    stage_uv_cache(source, staged)
    copied = staged / "wheel.whl"
    assert not copied.is_symlink()
    assert copied.read_bytes() == b"external wheel"
