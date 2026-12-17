<#
.SYNOPSIS
    Disinstalla ReQurv One da Windows e ripulisce tutto quello che resta.

.DESCRIPTION
    Il disinstallatore rimuove solo il programma. Configurazione, chiave Hive, il sorgente
    scaricato al primo avvio, la cache di Electron e le voci di registro restano dove sono: e'
    il motivo per cui "disinstalla e reinstalla" non riparte da zero.

    Questo script, in ordine:
      1. chiude i processi di ReQurv One rimasti vivi (app, gateway, python dei tool, node);
      2. lancia il disinstallatore in silenzio, se c'e';
      3. rimuove le cartelle: programma, home dell'agente, dati Electron, vecchia home migrata;
      4. rimuove le chiavi di registro dell'app e del disinstallatore;
      5. rimuove le scorciatoie sul desktop e nel menu Start.

    Non tocca un eventuale Hermes "vero" installato a parte, a meno di -IncludeUpstream.

.PARAMETER Yes
    Non chiede conferma. Senza, lo script mostra cosa farebbe e chiede "si'/no".

.PARAMETER DryRun
    Mostra soltanto. Non termina processi, non disinstalla, non cancella niente.

.PARAMETER KeepKey
    Conserva la configurazione e la chiave Hive: tiene config.yaml e .env della home, cancella
    il resto (sorgente, venv, cache, log). Utile per reinstallare senza reinserire la chiave.

.PARAMETER IncludeUpstream
    Cancella anche le cartelle di un Hermes upstream usato per prove (hermes / .hermes).
    Non serve per ReQurv One.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\requrv-one-clean.ps1

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\requrv-one-clean.ps1 -Yes

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\requrv-one-clean.ps1 -Yes -KeepKey
#>
[CmdletBinding()]
param(
    [switch]$Yes,
    [switch]$DryRun,
    [switch]$KeepKey,
    [switch]$IncludeUpstream
)

$ErrorActionPreference = 'Continue'

function Write-Step([string]$Message) { Write-Host "`n== $Message" -ForegroundColor Cyan }
function Write-Did([string]$Message) { Write-Host "   $Message" -ForegroundColor Green }
function Write-Skip([string]$Message) { Write-Host "   $Message" -ForegroundColor DarkGray }
function Write-Warn2([string]$Message) { Write-Host "   $Message" -ForegroundColor Yellow }

$LocalAppData = $env:LOCALAPPDATA
$RoamingAppData = $env:APPDATA
$UserProfileDir = $env:USERPROFILE

$ProgramDir = Join-Path $LocalAppData 'ReQurv One'
$HomeDir = Join-Path $LocalAppData 'requrv_one'
$ElectronDataDir = Join-Path $RoamingAppData 'RequrvOne'
$LegacyHomeDir = Join-Path $UserProfileDir '.requrv_one'
$UpstreamHome = Join-Path $LocalAppData 'hermes'
$UpstreamDot = Join-Path $UserProfileDir '.hermes'

$UninstallKeys = @(
    'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\ai.requrv.requrv-one',
    'HKCU:\Software\ai.requrv.requrv-one'
)

$Shortcuts = @(
    (Join-Path $UserProfileDir 'Desktop\ReQurv One.lnk'),
    (Join-Path $RoamingAppData 'Microsoft\Windows\Start Menu\Programs\ReQurv One'),
    (Join-Path $RoamingAppData 'Microsoft\Windows\Start Menu\Programs\ReQurv One.lnk')
)

# ---------------------------------------------------------------- cosa verra' toccato
Write-Step 'ReQurv One - disinstallazione e pulizia'

$folders = [System.Collections.Generic.List[string]]::new()
foreach ($dir in @($ProgramDir, $HomeDir, $ElectronDataDir, $LegacyHomeDir)) {
    if (Test-Path -LiteralPath $dir) { $folders.Add($dir) }
}
if ($IncludeUpstream) {
    foreach ($dir in @($UpstreamHome, $UpstreamDot)) {
        if (Test-Path -LiteralPath $dir) { $folders.Add($dir) }
    }
}

if ($folders.Count -eq 0 -and -not (Test-Path -LiteralPath (Join-Path $ProgramDir 'Uninstall.exe'))) {
    Write-Skip 'Nessuna installazione di ReQurv One trovata: niente da fare.'
}

foreach ($dir in $folders) { Write-Host "   cartella:  $dir" }
foreach ($key in $UninstallKeys) {
    if (Test-Path -LiteralPath $key) { Write-Host "   registro:  $key" }
}
foreach ($item in $Shortcuts) {
    if (Test-Path -LiteralPath $item) { Write-Host "   collegamento: $item" }
}
if ($KeepKey) {
    Write-Warn2 'KeepKey: config.yaml e .env (chiave Hive) restano nella home.'
}

if ($DryRun) {
    Write-Step 'DryRun: non viene toccato niente.'
    return
}

if (-not $Yes) {
    $answer = Read-Host "`nProcedo? [s/N]"
    if ($answer -notmatch '^(s|si|sì|y|yes)$') {
        Write-Host 'Annullato.'
        return
    }
}

# ---------------------------------------------------------------- 1. processi
Write-Step 'Chiudo i processi rimasti vivi'

$ownPrefixes = @($ProgramDir, $HomeDir) | ForEach-Object { ([IO.Path]::GetFullPath($_)).TrimEnd('\') + '\' }
$stopped = 0
try {
    Get-CimInstance Win32_Process -ErrorAction Stop | ForEach-Object {
        $path = $_.ExecutablePath
        if (-not $path) { return }
        foreach ($prefix in $ownPrefixes) {
            if ($path.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) {
                Write-Did ("stop {0} (pid {1})" -f $_.Name, $_.ProcessId)
                Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
                $script:stopped++
                break
            }
        }
    }
} catch {
    Write-Warn2 "Non ho potuto elencare i processi: $($_.Exception.Message)"
}
# Il nome dell'app, se il percorso non e' leggibile (processi elevati).
foreach ($name in @('ReQurv One', 'ReQurvOne')) {
    Get-Process -Name $name -ErrorAction SilentlyContinue | ForEach-Object {
        Write-Did ("stop {0} (pid {1})" -f $_.Name, $_.Id)
        Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue
        $script:stopped++
    }
}
if ($stopped -eq 0) { Write-Skip 'Nessun processo da chiudere.' }
Start-Sleep -Milliseconds 700

# ---------------------------------------------------------------- 2. disinstallatore
Write-Step 'Disinstallatore'
$uninstaller = Join-Path $ProgramDir 'Uninstall.exe'
if (Test-Path -LiteralPath $uninstaller) {
    Write-Did "eseguo $uninstaller /S"
    Start-Process -FilePath $uninstaller -ArgumentList '/S' -Wait -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 1
} else {
    Write-Skip "Nessun Uninstall.exe (installazione non registrata o gia' rimossa)."
}

# ---------------------------------------------------------------- 3. cartelle
function Remove-Folder([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path)) {
        Write-Skip "assente: $Path"
        return
    }
    for ($attempt = 1; $attempt -le 3; $attempt++) {
        try {
            Remove-Item -LiteralPath $Path -Recurse -Force -ErrorAction Stop
            Write-Did "rimossa: $Path"
            return
        } catch {
            if ($attempt -eq 1) { Write-Warn2 "in uso, riprovo: $Path" }
            Start-Sleep -Seconds 2
        }
    }
    Write-Warn2 "NON rimossa (file in uso?): $Path"
}

Write-Step 'Cartelle'

if ($KeepKey -and (Test-Path -LiteralPath $HomeDir)) {
    # Tiene solo cio' che serve a ripartire con la chiave gia' dentro.
    $keep = @('config.yaml', '.env')
    Get-ChildItem -LiteralPath $HomeDir -Force | Where-Object { $keep -notcontains $_.Name } | ForEach-Object {
        try {
            Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction Stop
            Write-Did "rimosso: $($_.Name)"
        } catch {
            Write-Warn2 "in uso: $($_.Name)"
        }
    }
} else {
    foreach ($dir in $folders) { Remove-Folder $dir }
}

# ---------------------------------------------------------------- 4. registro
Write-Step 'Registro'
foreach ($key in $UninstallKeys) {
    if (Test-Path -LiteralPath $key) {
        try {
            Remove-Item -LiteralPath $key -Recurse -Force -ErrorAction Stop
            Write-Did "rimossa: $key"
        } catch {
            Write-Warn2 "non rimossa: $key"
        }
    } else {
        Write-Skip "assente: $key"
    }
}

# ---------------------------------------------------------------- 5. scorciatoie
Write-Step 'Scorciatoie'
foreach ($item in $Shortcuts) {
    if (Test-Path -LiteralPath $item) {
        try {
            Remove-Item -LiteralPath $item -Recurse -Force -ErrorAction Stop
            Write-Did "rimossa: $item"
        } catch {
            Write-Warn2 "non rimossa: $item"
        }
    }
}

# ---------------------------------------------------------------- esito
Write-Step 'Fatto'
$left = @($ProgramDir, $HomeDir, $ElectronDataDir, $LegacyHomeDir) | Where-Object { Test-Path -LiteralPath $_ }
if ($left.Count -eq 0) {
    Write-Did "ReQurv One non ha piu' niente su questo computer. Puoi reinstallare da zero."
} else {
    Write-Warn2 'Restano queste cartelle (chiudi l''app e rilancia lo script):'
    foreach ($dir in $left) { Write-Host "   $dir" -ForegroundColor Yellow }
}
