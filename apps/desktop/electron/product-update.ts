// product-update.ts — ReQurv One's in-app updater.
//
// The renderer's About ▸ Aggiornamenti row checks the product's own stable GitHub releases
// and, when a newer one exists, asks this module to apply it: the user who installed the app once
// never downloads an installer by hand again. This is an artifact swap, not a git update:
//
//   darwin  the release DMG is mounted; a detached shell script waits for this process to exit,
//           replaces the running .app bundle with the one in the DMG and opens it.
//   win32   the release Setup is run silently (`/S`) by a detached cmd that waits for this process
//           to exit and then starts the new executable (our NSIS installer is per-user, in
//           %LOCALAPPDATA%\<product>).
//
// Every URL is derived from the product's own repository and the installer is verified against
// the release's published SHA256SUMS before anything is executed. Pure helpers are exported so the
// naming, checksum and script rules are covered without spawning an installer.

import { execFileSync, spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import https from 'node:https'
import path from 'node:path'

import {
  isNewerProductVersion,
  productReleaseVersion
} from '../../shared/src/product-version'

import type { InstallStamp } from './install-stamp'

export { isNewerProductVersion, productReleaseVersion } from '../../shared/src/product-version'

export interface ProductUpdateProgress {
  stage: 'download' | 'verify' | 'install'
  percent: number | null
  message: string
}

export interface ProductUpdateResult {
  ok: boolean
  error?: string
  message?: string
  restarting?: boolean
}

export interface ProductUpdateAssetNames {
  installer: string
  checksums: string
}

/** The asset names a release of `version` publishes for this machine, or null when unsupported. */
export function productUpdateAssetNames(input: {
  version: string
  platform: NodeJS.Platform | string
  arch: string
}): ProductUpdateAssetNames | null {
  const { version, platform, arch } = input

  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    return null
  }

  if (platform === 'darwin') {
    const key = arch === 'arm64' ? 'arm64' : arch === 'x64' ? 'x64' : null

    return key ? { installer: `ReQurvOne-${version}-mac-${key}.dmg`, checksums: `SHA256SUMS-macos-${key}.txt` } : null
  }

  if (platform === 'win32') {
    // The product's Windows installer is x64 only.
    return arch === 'x64'
      ? { installer: `ReQurvOne-Setup-${version}.exe`, checksums: 'SHA256SUMS-windows-x64.txt' }
      : null
  }

  return null
}

function httpsUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) {
    return null
  }

  try {
    const url = new URL(value)

    return url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

/** The release's `browser_download_url`s for the installer and its checksum file, or null. */
export function selectReleaseAssets(
  release: unknown,
  names: ProductUpdateAssetNames
): { installerUrl: string; checksumsUrl: string } | null {
  const assets = (release as { assets?: unknown } | null)?.assets

  if (!Array.isArray(assets)) {
    return null
  }

  const urlOf = (name: string): string | null => {
    const row = assets.find(
      asset => Boolean(asset) && typeof asset === 'object' && (asset as { name?: unknown }).name === name
    )

    return httpsUrl((row as { browser_download_url?: unknown } | undefined)?.browser_download_url)
  }

  const installerUrl = urlOf(names.installer)
  const checksumsUrl = urlOf(names.checksums)

  return installerUrl && checksumsUrl ? { installerUrl, checksumsUrl } : null
}

/** `sha256sum` output → `name → hex`. Tolerates CRLF and the binary-mode `*` marker. */
export function parseSha256Sums(text: string): Map<string, string> {
  const sums = new Map<string, string>()

  for (const line of String(text || '').split(/\r?\n/)) {
    const match = /^\s*([0-9a-fA-F]{64})\s+\*?(.+?)\s*$/.exec(line)

    if (!match) {
      continue
    }

    const name = path.posix.basename(match[2].replace(/\\/g, '/'))

    if (name) {
      sums.set(name, match[1].toLowerCase())
    }
  }

  return sums
}

/** The published hash for `installerName`; throws `checksum-missing` when the sums do not name it. */
export function expectedInstallerSha256(checksumsText: string, installerName: string): string {
  const expected = parseSha256Sums(checksumsText).get(path.posix.basename(installerName))

  if (!expected) {
    throw Object.assign(new Error(`checksum-missing: ${installerName}`), { code: 'checksum-missing' })
  }

  return expected
}

/** The `.app` bundle containing `execPath` (`…/X.app/Contents/MacOS/X` → `…/X.app`). */
export function macBundlePath(execPath: string): string {
  return path.resolve(path.dirname(execPath), '../..')
}

function shellQuote(value: string): string {
  return `'${String(value).replace(/'/g, "'\\''")}'`
}

/** The detached update script: wait for the app to exit, replace the bundle, detach the DMG, open it. */
export function macInstallScript(input: {
  pid: number
  bundlePath: string
  mountPoint: string
  appName: string
  installerPath: string
}): string {
  const bundle = shellQuote(input.bundlePath)
  const mount = shellQuote(input.mountPoint)
  const src = shellQuote(path.posix.join(input.mountPoint, `${input.appName}.app`))
  const dmg = shellQuote(input.installerPath)
  const backup = shellQuote(input.bundlePath + '.update-backup')

  return [
    '#!/bin/sh',
    `while kill -0 ${Number(input.pid)} 2>/dev/null; do sleep 1; done`,
    `if [ -e ${bundle} ]; then mv ${bundle} ${backup} || { hdiutil detach ${mount} >/dev/null 2>&1; exit 1; }; fi`,
    `if ! ditto ${src} ${bundle}; then rm -rf ${bundle}; if [ -e ${backup} ]; then mv ${backup} ${bundle}; fi; hdiutil detach ${mount} >/dev/null 2>&1; exit 1; fi`,
    `rm -rf ${backup}`,
    `hdiutil detach ${mount} >/dev/null 2>&1`,
    `rm -f ${dmg}`,
    `open ${bundle}`,
    ''
  ].join('\n')
}

/**
 * The swap PowerShell script: waits (bounded) for the app's PID to exit — ignoring a recycled
 * PID by checking the process start time — runs the Setup silently and relaunches the app. It
 * writes its steps to `%TEMP%\requrv-update.log` so a silent failure is still diagnosable.
 *
 * PowerShell, not a cmd batch: the 2.1.9 batch (`tasklist | findstr`) spawned from the
 * console-less Electron main hung on the pipe forever. And it must be started through a detached
 * cmd (see applyProductUpdate): `powershell.exe` spawned directly with DETACHED_PROCESS exits 0
 * without running -File at all (verified on Windows with electron-as-node probes).
 */
export function windowsInstallScript(input: {
  pid: number
  startedAt: number
  installerPath: string
  appPath: string
}): string {
  const pid = Number(input.pid)
  const quote = (value: string): string => `'${String(value).replace(/'/g, "''")}'`
  const startedIso = new Date(input.startedAt).toISOString()

  return [
    "$ErrorActionPreference = 'Stop'",
    `$log = Join-Path $env:TEMP 'requrv-update.log'`,
    `function Note([string]$m) { try { Add-Content -LiteralPath $log -Value ((Get-Date -Format o) + ' ' + $m) } catch { } }`,
    `Note 'swap script started'`,
    'try {',
    `  $appStart = [datetime]'${startedIso}'`,
    '  $deadline = (Get-Date).AddMinutes(2)',
    '  while ((Get-Date) -lt $deadline) {',
    `    $p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue`,
    '    if (-not $p) { break }',
    '    if ([Math]::Abs(($p.StartTime - $appStart).TotalSeconds) -gt 10) { break }',
    '    Start-Sleep -Milliseconds 500',
    '  }',
    `  if (Get-Process -Id ${pid} -ErrorAction SilentlyContinue) { throw 'app did not exit within 2 minutes' }`,
    `  Note 'app exited; running installer'`,
    `  $installer = Start-Process -FilePath ${quote(input.installerPath)} -ArgumentList '/S' -Wait -PassThru`,
    '  $installer.WaitForExit()',
    `  Note ('installer exit=' + $installer.ExitCode)`,
    `  if ($installer.ExitCode -ne 0) { throw ('installer failed with exit=' + $installer.ExitCode) }`,
    '} catch {',
    `  Note ('swap failed: ' + $_.Exception.Message)`,
    '}',
    `Start-Process -FilePath ${quote(input.appPath)}`,
    `Note 'relaunched app'`,
    ''
  ].join('\r\n')
}

interface DownloadOutcome {
  sha256: string
  bytes: number
}

function download(
  url: string,
  dest: string,
  onProgress: (percent: number | null) => void,
  redirects = 5
): Promise<DownloadOutcome> {
  return new Promise((resolve, reject) => {
    let settled = false
    const fail = (error: unknown): void => {
      if (!settled) {
        settled = true
        reject(error instanceof Error ? error : new Error(String(error)))
      }
    }

    const request = https.get(
      url,
      { headers: { 'User-Agent': 'ReQurvOne-Updater' }, timeout: 60_000 },
      response => {
        const status = response.statusCode ?? 0

        if (status >= 300 && status < 400 && response.headers.location) {
          response.resume()

          if (redirects <= 0) {
            fail(new Error('download-redirect-loop'))

            return
          }

          download(new URL(response.headers.location, url).toString(), dest, onProgress, redirects - 1).then(
            outcome => {
              if (!settled) {
                settled = true
                resolve(outcome)
              }
            },
            fail
          )

          return
        }

        if (status !== 200) {
          response.resume()
          fail(new Error(`download-failed: HTTP ${status}`))

          return
        }

        const total = Number(response.headers['content-length']) || 0
        const hash = crypto.createHash('sha256')
        const out = fs.createWriteStream(dest)
        let received = 0

        response.on('data', (chunk: Buffer) => {
          hash.update(chunk)
          received += chunk.length

          if (total > 0) {
            onProgress(Math.min(100, Math.round((received / total) * 100)))
          }
        })
        response.on('error', fail)
        out.on('error', fail)
        out.on('finish', () => {
          out.close(() => {
            if (!settled) {
              settled = true
              resolve({ sha256: hash.digest('hex'), bytes: received })
            }
          })
        })
        response.pipe(out)
      }
    )
    request.on('error', fail)
    request.on('timeout', () => request.destroy(new Error('download-timeout')))
  })
}

function fetchText(url: string, redirects = 5): Promise<string> {
  return new Promise((resolve, reject) => {
    const request = https.get(
      url,
      { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'ReQurvOne-Updater' }, timeout: 60_000 },
      response => {
        const status = response.statusCode ?? 0

        if (status >= 300 && status < 400 && response.headers.location) {
          response.resume()

          if (redirects <= 0) {
            reject(new Error('redirect-loop'))

            return
          }

          fetchText(new URL(response.headers.location, url).toString(), redirects - 1).then(resolve, reject)

          return
        }

        if (status < 200 || status >= 300) {
          response.resume()
          reject(new Error(`HTTP ${status}`))

          return
        }

        let body = ''
        response.setEncoding('utf8')
        response.on('data', (chunk: string) => {
          body += chunk

          if (body.length > 1_000_000) {
            response.destroy()
            reject(new Error('response-too-large'))
          }
        })
        response.on('end', () => resolve(body))
        response.on('error', reject)
      }
    )
    request.on('error', reject)
    request.on('timeout', () => request.destroy(new Error('fetch-timeout')))
  })
}

export interface ApplyProductUpdateDeps {
  platform: NodeJS.Platform
  arch: string
  /** `owner/name` whose releases the app follows (`PRODUCT_IDENTITY.sourceRepository`). */
  repository: string
  /** Directory the installer and scripts are written to (the app's temp dir). */
  tempDir: string
  execPath: string
  /** The `.app` name expected inside the DMG (product display name). */
  appName: string
  emit: (progress: ProductUpdateProgress) => void
  log?: (line: string) => void
  /** The version currently installed; a candidate must be strictly newer when supplied. */
  currentVersion?: string
  /** Test seams. */
  fetchText?: (url: string) => Promise<string>
  download?: (url: string, dest: string, onProgress: (percent: number | null) => void) => Promise<DownloadOutcome>
  mount?: (dmgPath: string, mountPoint: string) => void
  launch?: (command: string, args: string[]) => void | Promise<void>
  /** Re-checked before touching the installed app; non-null refuses with that error code. */
  blocked?: () => string | null
}

/** Validate the renderer's request: only a `vX.Y.Z` tag of the product's line can be applied. */
export function parseProductUpdateRequest(raw: unknown): { tag: string; version: string } | null {
  const row = raw && typeof raw === 'object' ? (raw as { tag?: unknown; version?: unknown }) : null
  const tag = typeof row?.tag === 'string' ? row.tag.trim() : ''
  const version = productReleaseVersion(tag)

  if (!version) {
    return null
  }

  if (row?.version !== undefined && String(row.version) !== version) {
    return null
  }

  return { tag, version }
}

/** The `x.y.z` core of a stamp version (`2.1.0`, `2.1.0+3.gabc`, `v2.1.0-rc.1`), or null. */
export function stampVersionCore(value: unknown): [number, number, number] | null {
  if (typeof value !== 'string') {
    return null
  }

  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:[+.-].*)?$/.exec(value.trim())

  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null
}

/**
 * True when a light artifact's app stamp is ahead of the backend checkout it boots.
 *
 * Reads the checkout's own `install-stamp.json` (published by the source completion tail) and
 * compares release versions — no git and no subprocess on the boot path. `install.ps1` clones the
 * backend with `--filter=blob:none`, so asking git about a commit the clone has never fetched
 * triggers a promisor lazy fetch from GitHub, which can outlast any boot timeout.
 */
export function isLightBackendBehindAppStamp(input: {
  payload: InstallStamp['payload'] | undefined
  stampSource: InstallStamp['source'] | undefined
  stampCommit: string | null | undefined
  appVersion: string | null | undefined
  checkoutStamp: { commit?: unknown; baseVersion?: unknown; displayVersion?: unknown } | null | undefined
}): boolean {
  const { payload, stampSource, stampCommit, appVersion, checkoutStamp } = input

  if (payload !== 'light' || stampSource === 'fallback') {
    return false
  }

  const appCommit = typeof stampCommit === 'string' ? stampCommit.trim().toLowerCase() : ''
  const checkoutCommit = typeof checkoutStamp?.commit === 'string' ? checkoutStamp.commit.trim().toLowerCase() : ''

  if (!/^[0-9a-f]{40}$/.test(appCommit) || !/^[0-9a-f]{40}$/.test(checkoutCommit) || checkoutCommit === appCommit) {
    return false
  }

  const app = stampVersionCore(appVersion)
  const checkout = stampVersionCore(checkoutStamp?.baseVersion) ?? stampVersionCore(checkoutStamp?.displayVersion)

  if (!app || !checkout) {
    return false
  }

  for (let index = 0; index < 3; index += 1) {
    if (checkout[index] !== app[index]) {
      return checkout[index] < app[index]
    }
  }

  // Same release line at a different commit: without a network-free ancestry answer, leave it alone.
  return false
}

function writeExecutable(file: string, contents: string): void {
  fs.writeFileSync(file, contents, { encoding: 'utf8', mode: 0o755 })
  if (process.platform !== 'win32') {
    try {
      fs.chmodSync(file, 0o755)
    } catch {
      void 0
    }
  }
}

/**
 * Download, verify and launch the installer for the release the renderer picked. Resolves with
 * `restarting: true` once the detached swap script is running — the caller quits the app so the
 * script can replace/relaunch it.
 */
export async function applyProductUpdate(raw: unknown, deps: ApplyProductUpdateDeps): Promise<ProductUpdateResult> {
  const request = parseProductUpdateRequest(raw)

  if (!request) {
    return { ok: false, error: 'invalid-request', message: 'Richiesta di aggiornamento non valida.' }
  }

  if (deps.currentVersion) {
    // A prerelease/suffixed installed version (e.g. 3.1.1-rc.1) is compared by its
    // numeric core, the same way the renderer's productUpdateAvailable does.
    const currentCore = stampVersionCore(deps.currentVersion)?.join('.') ?? deps.currentVersion

    if (!isNewerProductVersion(request.version, currentCore)) {
      return { ok: false, error: 'not-newer', message: 'Questa versione è già installata.' }
    }
  }

  const names = productUpdateAssetNames({ version: request.version, platform: deps.platform, arch: deps.arch })

  if (!names) {
    return {
      ok: false,
      error: 'unsupported-platform',
      message: 'Aggiornamento automatico non disponibile su questo computer.'
    }
  }

  const read = deps.fetchText ?? fetchText
  const save = deps.download ?? download

  try {
    const releaseText = await read(
      `https://api.github.com/repos/${deps.repository}/releases/tags/${encodeURIComponent(request.tag)}`
    )
    const assets = selectReleaseAssets(JSON.parse(releaseText), names)

    if (!assets) {
      return {
        ok: false,
        error: 'no-asset',
        message: `La release ${request.tag} non contiene un installer per questo computer (${names.installer}).`
      }
    }

    const checksumsText = await read(assets.checksumsUrl)
    const expected = expectedInstallerSha256(checksumsText, names.installer)
    const installerPath = path.join(deps.tempDir, names.installer)

    deps.emit({ stage: 'download', percent: 0, message: `Scaricamento di ${request.tag}…` })
    const outcome = await save(assets.installerUrl, installerPath, percent => {
      deps.emit({ stage: 'download', percent, message: `Scaricamento di ${request.tag}…` })
    })

    deps.emit({ stage: 'verify', percent: null, message: 'Verifica del pacchetto…' })

    if (outcome.sha256.toLowerCase() !== expected) {
      try {
        fs.rmSync(installerPath, { force: true })
      } catch {
        void 0
      }

      return { ok: false, error: 'checksum-mismatch', message: 'Il pacchetto scaricato non corrisponde alla release.' }
    }

    deps.emit({ stage: 'install', percent: null, message: 'Installazione…' })
    const blocked = deps.blocked?.()

    if (blocked) {
      return {
        ok: false,
        error: blocked,
        message: 'Aggiornamento rinviato: installazione o riparazione del backend in corso.'
      }
    }

    const launch =
      deps.launch ??
      ((command: string, args: string[]) =>
        new Promise<void>((resolve, reject) => {
          const child = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true, shell: false })
          child.once('error', reject)
          child.once('spawn', () => {
            child.unref()
            resolve()
          })
        }))

    if (deps.platform === 'darwin') {
      const bundlePath = macBundlePath(deps.execPath)
      const mountPoint = path.join(deps.tempDir, 'requrv-update-mount')

      fs.mkdirSync(mountPoint, { recursive: true })

      if (deps.mount) {
        deps.mount(installerPath, mountPoint)
      } else {
        execFileSync(
          'hdiutil',
          ['attach', '-nobrowse', '-readonly', '-noautoopen', '-mountpoint', mountPoint, installerPath],
          {
            encoding: 'utf8',
            timeout: 120_000
          }
        )
      }

      if (!fs.existsSync(path.join(mountPoint, `${deps.appName}.app`))) {
        try {
          execFileSync('hdiutil', ['detach', mountPoint], { stdio: 'ignore', timeout: 30_000 })
        } catch {
          void 0
        }

        return { ok: false, error: 'install-failed', message: 'Il disco di aggiornamento non contiene l’applicazione.' }
      }

      const again = deps.blocked?.()

      if (again) {
        try {
          execFileSync('hdiutil', ['detach', mountPoint], { stdio: 'ignore', timeout: 30_000 })
        } catch {
          void 0
        }

        return {
          ok: false,
          error: again,
          message: 'Aggiornamento rinviato: installazione o riparazione del backend in corso.'
        }
      }

      const scriptPath = path.join(deps.tempDir, 'requrv-update.sh')
      writeExecutable(
        scriptPath,
        macInstallScript({ pid: process.pid, bundlePath, mountPoint, appName: deps.appName, installerPath })
      )
      await launch('/bin/sh', [scriptPath])

      return { ok: true, restarting: true }
    }

    if (deps.platform === 'win32') {
      const again = deps.blocked?.()

      if (again) {
        return {
          ok: false,
          error: again,
          message: 'Aggiornamento rinviato: installazione o riparazione del backend in corso.'
        }
      }

      const scriptPath = path.join(deps.tempDir, 'requrv-update.ps1')
      const startedAt = Date.now() - Math.round(process.uptime() * 1000)
      writeExecutable(scriptPath, windowsInstallScript({ pid: process.pid, startedAt, installerPath, appPath: deps.execPath }))
      // Detached cmd trampoline: powershell.exe started directly with detached:true
      // (DETACHED_PROCESS) exits 0 without executing -File; under a detached cmd it runs and
      // outlives app.quit().
      await launch('cmd.exe', [
        '/d',
        '/c',
        'powershell.exe',
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-WindowStyle',
        'Hidden',
        '-File',
        scriptPath
      ])

      return { ok: true, restarting: true }
    }

    return {
      ok: false,
      error: 'unsupported-platform',
      message: 'Aggiornamento automatico non disponibile su questo computer.'
    }
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code
    const message = error instanceof Error ? error.message : String(error)

    deps.log?.(`[product-update] failed: ${message}`)

    return {
      ok: false,
      error: typeof code === 'string' ? code : 'apply-failed',
      message: `Aggiornamento non riuscito: ${message}`
    }
  }
}
