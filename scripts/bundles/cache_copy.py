"""Copy runtime caches without duplicating their internal symlinked data."""
from __future__ import annotations

import os
import shutil
from pathlib import Path
from typing import Callable


def copy_cache_tree(source: Path, destination: Path,
                    ignore: Callable[[str, list[str]], set[str]] | None = None) -> None:
    """Copy cache contents, relocating internal POSIX links into the copy.

    uv's wheel entries can be absolute links into its archive cache. Keeping
    those links verbatim would point back at the build machine; dereferencing
    them duplicates the wheel bytes. Internal links are instead made relative
    to the corresponding copied target. External links retain copytree's
    historical behavior and are materialized. Windows keeps copytree's
    existing dereferencing behavior because symlink creation is not reliable
    on every supported build host.
    """
    if os.name == "nt":
        shutil.copytree(source, destination, ignore=ignore)
        return

    source = source.resolve()
    destination = destination.absolute()
    shutil.copytree(source, destination, ignore=ignore, symlinks=True)
    for directory, dirnames, filenames in os.walk(source, followlinks=False):
        ignored = ignore(directory, dirnames + filenames) if ignore else set()
        dirnames[:] = [name for name in dirnames if name not in ignored]
        for name in (*dirnames, *filenames):
            if name in ignored:
                continue
            source_link = Path(directory) / name
            if not source_link.is_symlink():
                continue
            relative = source_link.relative_to(source)
            copied_link = destination / relative
            target = source_link.resolve(strict=True)
            if target.is_relative_to(source):
                copied_target = destination / target.relative_to(source)
                if not copied_target.exists():
                    raise ValueError(f"cache symlink target was not copied: {source_link} -> {target}")
                link_text = os.path.relpath(copied_target, copied_link.parent)
                copied_link.unlink()
                copied_link.symlink_to(link_text, target_is_directory=copied_target.is_dir())
            else:
                copied_link.unlink()
                if target.is_dir():
                    shutil.copytree(source_link, copied_link, ignore=ignore)
                else:
                    shutil.copy2(target, copied_link)
            if name in dirnames:
                dirnames.remove(name)
