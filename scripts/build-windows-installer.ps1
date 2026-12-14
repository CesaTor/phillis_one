# ReQurv One — Windows installer (NSIS)
#
# electron-builder's own NSIS pass mis-quotes our defines on this pinned alpha ("unterminated
# string parsing line at <command line>:40"), so the product builds the unpacked app with
# electron-builder (target `dir`) and this script compiles the installer with makensis directly.
# The values travel in an included .nsi file, never on a command line, so spaces ("ReQurv One")
# and accents are safe.
#
# Unsigned on purpose: Windows shows one SmartScreen prompt (More info > Run anyway), which is
# what an installer without a purchased certificate gets. Sign with signtool afterwards if a
# certificate appears; nothing in this script depends on it.
#
#   pwsh scripts/build-windows-installer.ps1 -AppDir apps\desktop\release\win-unpacked `
#        -Version 2.0.5 -OutFile "apps\desktop\release\ReQurv One Setup 2.0.5.exe"

[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$AppDir,
  [Parameter(Mandatory = $true)][string]$Version,
  [Parameter(Mandatory = $true)][string]$OutFile,
  [string]$ProductName = 'ReQurv One',
  [string]$Publisher = 'ReQurv s.r.l.',
  [string]$AppId = 'ai.requrv.requrv-one',
  [string]$HelpUrl = 'https://github.com/CesaTor/phillis_one'
)

$ErrorActionPreference = 'Stop'
$appDir = (Resolve-Path -LiteralPath $AppDir).Path
$outFile = [IO.Path]::GetFullPath($OutFile)
$outDir = Split-Path -Parent $outFile

$exe = Get-ChildItem -LiteralPath $appDir -Filter *.exe -File |
  Where-Object { $_.Name -notmatch '(?i)uninstall' } |
  Select-Object -First 1
if (-not $exe) { throw "No executable found in $appDir" }

$makensis = (Get-Command makensis -ErrorAction SilentlyContinue)
if (-not $makensis) {
  $candidates = @(
    'C:\Program Files (x86)\NSIS\makensis.exe',
    'C:\Program Files\NSIS\makensis.exe',
    "$env:ChocolateyInstall\bin\makensis.exe"
  ) | Where-Object { $_ -and (Test-Path -LiteralPath $_) }
  if (-not $candidates) { throw 'makensis not found: install NSIS (choco install nsis) on this machine' }
  $makensis = @{ Source = $candidates[0] }
}

$staging = Join-Path ([IO.Path]::GetTempPath()) ("requrv-nsis-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $staging | Out-Null

function Quote([string]$value) { '"' + ($value -replace '"', "'") + '"' }

$options = @"
!define PRODUCT_NAME $(Quote $ProductName)
!define APP_ID $(Quote $AppId)
!define APP_VERSION $(Quote $Version)
!define PUBLISHER $(Quote $Publisher)
!define HELP_URL $(Quote $HelpUrl)
!define APP_DIR $(Quote $appDir)
!define APP_EXE $(Quote $exe.Name)
!define OUT_FILE $(Quote $outFile)
"@
$options | Set-Content -LiteralPath (Join-Path $staging 'options.nsi') -Encoding utf8

$script = @'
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
'@
$script | Set-Content -LiteralPath (Join-Path $staging 'installer.nsi') -Encoding utf8

New-Item -ItemType Directory -Force -Path $outDir | Out-Null
Push-Location $staging
try {
  & $makensis.Source /V2 installer.nsi
  if ($LASTEXITCODE -ne 0) { throw "makensis failed ($LASTEXITCODE)" }
} finally {
  Pop-Location
  Remove-Item -LiteralPath $staging -Recurse -Force -ErrorAction SilentlyContinue
}

if (-not (Test-Path -LiteralPath $outFile)) { throw "Installer was not produced: $outFile" }
$size = [math]::Round((Get-Item -LiteralPath $outFile).Length / 1MB, 1)
Write-Host "installer: $outFile ($size MiB)"
