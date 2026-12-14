#!/usr/bin/env python3
"""ReQurv One — Windows installer (NSIS), built with makensis directly.

electron-builder's own NSIS pass mis-quotes our defines on the pinned alpha ("unterminated string
parsing line at <command line>:40"), so the product builds the unpacked app with electron-builder
(target `dir`) and compiles the installer here. Every value travels inside an included .nsi file,
never on a command line, so spaces ("ReQurv One") and accents are safe.

Python on purpose: the runner already has it, and subprocess with an argument list has no shell
quoting to get wrong (PowerShell's & and parameter binding are what bit us before).

Unsigned on purpose: Windows shows one SmartScreen prompt (More info > Run anyway), which is what
an installer without a purchased certificate gets. Sign it afterwards with signtool if a
certificate appears; nothing here depends on that.

    python scripts/build_windows_installer.py \
        --app-dir apps/desktop/release/win-unpacked \
        --version 2.0.7 \
        --out-file "apps/desktop/release/ReQurv One Setup 2.0.7.exe"
"""

from __future__ import annotations

import argparse
import os
import subprocess
import sys
import tempfile
from pathlib import Path

INSTALLER = r"""
Unicode true
!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "options.nsi"

Name "${PRODUCT_NAME}"
OutFile "${OUT_FILE}"
InstallDir "$LOCALAPPDATA\${PRODUCT_NAME}"
InstallDirRegKey HKCU "Software\${APP_ID}" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "${PRODUCT_NAME}"

!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}"

!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Section "ReQurv One" SecMain
  SetOutPath "$INSTDIR"
  File /r "${APP_DIR}\*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"

  CreateShortcut "$DESKTOP\${PRODUCT_NAME}.lnk" "$INSTDIR\${APP_EXE}"
  CreateDirectory "$SMPROGRAMS\${PRODUCT_NAME}"
  CreateShortcut "$SMPROGRAMS\${PRODUCT_NAME}\${PRODUCT_NAME}.lnk" "$INSTDIR\${APP_EXE}"
  CreateShortcut "$SMPROGRAMS\${PRODUCT_NAME}\Uninstall ${PRODUCT_NAME}.lnk" "$INSTDIR\Uninstall.exe"

  WriteRegStr HKCU "Software\${APP_ID}" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "${PRODUCT_NAME}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "${PUBLISHER}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\${APP_EXE}"
  WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "${UNINST_KEY}" "HelpLink" "${HELP_URL}"
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${UNINST_KEY}" "EstimatedSize" "$0"
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\${PRODUCT_NAME}.lnk"
  RMDir /r "$SMPROGRAMS\${PRODUCT_NAME}"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${UNINST_KEY}"
  DeleteRegKey HKCU "Software\${APP_ID}"
SectionEnd
"""


def quote(value: str) -> str:
    """An NSIS string literal: double quotes, with apostrophes standing in for inner quotes."""
    return '"' + value.replace('"', "'") + '"'


def find_makensis(explicit: str | None) -> str:
    if explicit:
        return explicit
    found = os.environ.get("MAKENSIS")
    if found and Path(found).is_file():
        return found
    for name in ("makensis.exe", "makensis"):
        for directory in os.environ.get("PATH", "").split(os.pathsep):
            candidate = Path(directory) / name
            if candidate.is_file():
                return str(candidate)
    for candidate in (
        r"C:\Program Files (x86)\NSIS\makensis.exe",
        r"C:\Program Files\NSIS\makensis.exe",
        os.path.expandvars(r"%ChocolateyInstall%\bin\makensis.exe"),
    ):
        if candidate and Path(candidate).is_file():
            return candidate
    raise SystemExit("makensis not found: install NSIS (choco install nsis) or pass --makensis")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--app-dir", required=True, help="unpacked electron-builder output")
    parser.add_argument("--version", required=True)
    parser.add_argument("--out-file", required=True)
    parser.add_argument("--makensis")
    parser.add_argument("--product-name", default="ReQurv One")
    parser.add_argument("--publisher", default="ReQurv s.r.l.")
    parser.add_argument("--app-id", default="ai.requrv.requrv-one")
    parser.add_argument("--help-url", default="https://github.com/CesaTor/phillis_one")
    args = parser.parse_args()

    app_dir = Path(args.app_dir).resolve()
    if not app_dir.is_dir():
        raise SystemExit(f"no unpacked app at {app_dir}")

    executables = [p for p in app_dir.glob("*.exe") if "uninstall" not in p.name.lower()]
    if not executables:
        raise SystemExit(f"no executable found in {app_dir}")
    executable = sorted(executables, key=lambda p: p.name)[0]

    out_file = Path(args.out_file).resolve()
    out_file.parent.mkdir(parents=True, exist_ok=True)
    makensis = find_makensis(args.makensis)

    options = "\n".join(
        f"!define {name} {quote(value)}"
        for name, value in (
            ("PRODUCT_NAME", args.product_name),
            ("APP_ID", args.app_id),
            ("APP_VERSION", args.version),
            ("PUBLISHER", args.publisher),
            ("HELP_URL", args.help_url),
            ("APP_DIR", str(app_dir)),
            ("APP_EXE", executable.name),
            ("OUT_FILE", str(out_file)),
        )
    )

    print(f"installer: {makensis}")
    print(f"app:       {app_dir}  ({executable.name})")
    print(f"output:    {out_file}")

    with tempfile.TemporaryDirectory(prefix="requrv-nsis-") as staging:
        stage = Path(staging)
        (stage / "options.nsi").write_text(options + "\n", encoding="utf-8")
        (stage / "installer.nsi").write_text(INSTALLER, encoding="utf-8")
        result = subprocess.run(
            [makensis, "-V2", "installer.nsi"], cwd=stage, check=False, text=True,
            capture_output=True,
        )
        # makensis explains itself on stdout/stderr; a bare exit code is useless in CI.
        if result.stdout:
            print(result.stdout, flush=True)
        if result.stderr:
            print(result.stderr, file=sys.stderr, flush=True)
        if result.returncode != 0:
            raise SystemExit(f"makensis failed ({result.returncode})")

    if not out_file.is_file():
        raise SystemExit(f"installer was not produced: {out_file}")
    size = out_file.stat().st_size / (1024 * 1024)
    print(f"built:     {out_file} ({size:.1f} MiB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
