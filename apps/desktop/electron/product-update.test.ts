import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import {
  applyProductUpdate,
  expectedInstallerSha256,
  isLightBackendBehindAppStamp,
  macBundlePath,
  macInstallScript,
  parseProductUpdateRequest,
  parseSha256Sums,
  productReleaseVersion,
  productUpdateAssetNames,
  selectReleaseAssets,
  stampVersionCore,
  windowsInstallScript
} from './product-update'

const RELEASE = {
  assets: [
    {
      name: 'ReQurvOne-2.1.7-mac-arm64.dmg',
      browser_download_url:
        'https://github.com/CesaTor/phillis_one/releases/download/v2.1.7/ReQurvOne-2.1.7-mac-arm64.dmg'
    },
    {
      name: 'SHA256SUMS-macos-arm64.txt',
      browser_download_url: 'https://github.com/CesaTor/phillis_one/releases/download/v2.1.7/SHA256SUMS-macos-arm64.txt'
    }
  ]
}

function tempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'requrv-product-update-'))
}

function writeFakeDmg(dir: string): { installerPath: string; sha: string } {
  const installerPath = path.join(dir, 'ReQurvOne-2.1.7-mac-arm64.dmg')
  const bytes = Buffer.from('fake dmg bytes')
  fs.writeFileSync(installerPath, bytes)

  return { installerPath, sha: crypto.createHash('sha256').update(bytes).digest('hex') }
}

describe('product update asset rules', () => {
  it('parses product release tags only', () => {
    expect(productReleaseVersion('v2.1.7')).toBe('2.1.7')
    expect(productReleaseVersion('2.1.7')).toBe('2.1.7')
    expect(productReleaseVersion('canary.20261217T064500Z-v1.0.6')).toBeNull()
    expect(productReleaseVersion('v2.1')).toBeNull()
  })

  it('names the installer and checksum file per platform', () => {
    expect(productUpdateAssetNames({ version: '2.1.7', platform: 'darwin', arch: 'arm64' })).toEqual({
      installer: 'ReQurvOne-2.1.7-mac-arm64.dmg',
      checksums: 'SHA256SUMS-macos-arm64.txt'
    })
    expect(productUpdateAssetNames({ version: '2.1.7', platform: 'darwin', arch: 'x64' })?.installer).toBe(
      'ReQurvOne-2.1.7-mac-x64.dmg'
    )
    expect(productUpdateAssetNames({ version: '2.1.7', platform: 'win32', arch: 'x64' })).toEqual({
      installer: 'ReQurvOne-Setup-2.1.7.exe',
      checksums: 'SHA256SUMS-windows-x64.txt'
    })
    expect(productUpdateAssetNames({ version: '2.1.7', platform: 'win32', arch: 'arm64' })).toBeNull()
    expect(productUpdateAssetNames({ version: '2.1.7', platform: 'linux', arch: 'x64' })).toBeNull()
  })

  it('selects only https assets that exist on the release', () => {
    const names = productUpdateAssetNames({ version: '2.1.7', platform: 'darwin', arch: 'arm64' })!

    expect(selectReleaseAssets(RELEASE, names)).toEqual({
      installerUrl: 'https://github.com/CesaTor/phillis_one/releases/download/v2.1.7/ReQurvOne-2.1.7-mac-arm64.dmg',
      checksumsUrl: 'https://github.com/CesaTor/phillis_one/releases/download/v2.1.7/SHA256SUMS-macos-arm64.txt'
    })
    expect(selectReleaseAssets({ assets: [] }, names)).toBeNull()
    expect(
      selectReleaseAssets(
        { assets: [{ name: names.installer, browser_download_url: 'http://insecure.example/x.dmg' }] },
        names
      )
    ).toBeNull()
  })

  it('reads sha256sum output, tolerating CRLF and binary markers', () => {
    const sums = parseSha256Sums(
      `${'a'.repeat(64)}  ReQurvOne-2.1.7-mac-arm64.dmg\r\n${'b'.repeat(64)} *ReQurvOne-Setup-2.1.7.exe\r\nnot a line\n`
    )

    expect(sums.get('ReQurvOne-2.1.7-mac-arm64.dmg')).toBe('a'.repeat(64))
    expect(sums.get('ReQurvOne-Setup-2.1.7.exe')).toBe('b'.repeat(64))
    expect(() => expectedInstallerSha256('', 'missing.dmg')).toThrow(/checksum-missing/)
  })

  it('validates the renderer request', () => {
    expect(parseProductUpdateRequest({ tag: 'v2.1.7', version: '2.1.7' })).toEqual({ tag: 'v2.1.7', version: '2.1.7' })
    expect(parseProductUpdateRequest({ tag: 'latest' })).toBeNull()
    expect(parseProductUpdateRequest({ tag: 'v2.1.7', version: '2.2.0' })).toBeNull()
    expect(parseProductUpdateRequest(null)).toBeNull()
  })
})

describe('product update install scripts', () => {
  it('derives the running .app bundle from the executable path', () => {
    expect(macBundlePath('/Applications/ReQurv One.app/Contents/MacOS/ReQurv One')).toBe('/Applications/ReQurv One.app')
  })

  it('waits for the app, replaces the bundle, detaches and reopens it on macOS', () => {
    const script = macInstallScript({
      pid: 4321,
      bundlePath: '/Applications/ReQurv One.app',
      mountPoint: '/tmp/mount',
      appName: 'ReQurv One',
      installerPath: '/tmp/ReQurvOne-2.1.7-mac-arm64.dmg'
    })

    expect(script).toContain('while kill -0 4321 2>/dev/null; do sleep 1; done')
    expect(script).toContain("mv '/Applications/ReQurv One.app' '/Applications/ReQurv One.app.update-backup'")
    expect(script).toContain("ditto '/tmp/mount/ReQurv One.app' '/Applications/ReQurv One.app'")
    expect(script).toContain("mv '/Applications/ReQurv One.app.update-backup' '/Applications/ReQurv One.app'")
    expect(script.indexOf('mv ')).toBeLessThan(script.indexOf('ditto '))
    expect(script.indexOf("rm -rf '/Applications/ReQurv One.app'")).toBeGreaterThan(script.indexOf("ditto '/tmp/mount/ReQurv One.app'"))
    expect(script).toContain("hdiutil detach '/tmp/mount'")
    expect(script).toContain("open '/Applications/ReQurv One.app'")
    expect(script.match(/open '\/Applications\/ReQurv One\.app'/g)).toHaveLength(1)
  })

  it('waits for the process, runs the Setup silently and relaunches on Windows', () => {
    const script = windowsInstallScript({
      pid: 99,
      startedAt: Date.parse('2026-12-17T12:00:00Z'),
      installerPath: 'C:\\Users\\cesar\\AppData\\Local\\Temp\\ReQurvOne-Setup-2.1.12.exe',
      appPath: 'C:\\Users\\cesar\\AppData\\Local\\ReQurv One\\ReQurv One.exe'
    })

    expect(script).toContain('$deadline = (Get-Date).AddMinutes(2)')
    expect(script).toContain("$appStart = [datetime]'2026-12-17T12:00:00.000Z'")
    expect(script).toContain('$p = Get-Process -Id 99 -ErrorAction SilentlyContinue')
    expect(script).toContain(
      "Start-Process -FilePath 'C:\\Users\\cesar\\AppData\\Local\\Temp\\ReQurvOne-Setup-2.1.12.exe' -ArgumentList '/S' -Wait -PassThru"
    )
    expect(script).toContain("Start-Process -FilePath 'C:\\Users\\cesar\\AppData\\Local\\ReQurv One\\ReQurv One.exe'")
    expect(script).toContain("if ($installer.ExitCode -ne 0) { throw ('installer failed with exit=' + $installer.ExitCode) }")
    expect(script).toContain("if (Get-Process -Id 99 -ErrorAction SilentlyContinue) { throw 'app did not exit within 2 minutes' }")
    expect(script).toContain("'requrv-update.log'")
    expect(script).not.toContain('tasklist')
  })
})

describe('light backend behind the app stamp', () => {
  const base = {
    payload: 'light' as const,
    stampSource: 'ci' as const,
    stampCommit: 'a'.repeat(40),
    appVersion: '2.1.8',
    checkoutStamp: { commit: 'b'.repeat(40), baseVersion: '2.1.0', displayVersion: '2.1.0+5.gbbbbbbb' }
  }

  it('flags a light checkout on an older release than the app', () => {
    expect(isLightBackendBehindAppStamp(base)).toBe(true)
    expect(stampVersionCore('2.1.0+5.gbbbbbbb')).toEqual([2, 1, 0])
  })

  it('leaves equal, newer, same-line and unknown checkouts alone', () => {
    expect(isLightBackendBehindAppStamp({ ...base, payload: 'bundled' })).toBe(false)
    expect(isLightBackendBehindAppStamp({ ...base, checkoutStamp: { ...base.checkoutStamp, commit: base.stampCommit } })).toBe(false)
    expect(isLightBackendBehindAppStamp({ ...base, checkoutStamp: { ...base.checkoutStamp, baseVersion: '2.1.9' } })).toBe(false)
    expect(isLightBackendBehindAppStamp({ ...base, checkoutStamp: { ...base.checkoutStamp, baseVersion: '2.1.8' } })).toBe(false)
    expect(isLightBackendBehindAppStamp({ ...base, stampSource: 'fallback' })).toBe(false)
    expect(isLightBackendBehindAppStamp({ ...base, checkoutStamp: null })).toBe(false)
    expect(isLightBackendBehindAppStamp({ ...base, checkoutStamp: { commit: 'b'.repeat(40), baseVersion: 'unknown' } })).toBe(false)
  })
})

describe('applyProductUpdate', () => {
  it('downloads, verifies the published checksum and stages the macOS swap', async () => {
    const dir = tempDir()
    const mountPoint = path.join(dir, 'requrv-update-mount')
    fs.mkdirSync(mountPoint, { recursive: true })
    fs.mkdirSync(path.join(mountPoint, 'ReQurv One.app'))

    const bytes = Buffer.from('fake dmg bytes')
    const sha = crypto.createHash('sha256').update(bytes).digest('hex')
    const launch = vi.fn()
    const progress: string[] = []

    const result = await applyProductUpdate(
      { tag: 'v2.1.7', version: '2.1.7' },
      {
        platform: 'darwin',
        arch: 'arm64',
        repository: 'CesaTor/phillis_one',
        tempDir: dir,
        execPath: '/Applications/ReQurv One.app/Contents/MacOS/ReQurv One',
        appName: 'ReQurv One',
        emit: event => progress.push(event.stage),
        fetchText: async url =>
          url.includes('/releases/tags/') ? JSON.stringify(RELEASE) : `${sha}  ReQurvOne-2.1.7-mac-arm64.dmg\n`,
        download: async (_url, dest, onProgress) => {
          fs.writeFileSync(dest, bytes)
          onProgress(100)

          return { sha256: sha, bytes: bytes.length }
        },
        mount: (_dmg, mount) => {
          expect(mount).toBe(mountPoint)
        },
        launch
      }
    )

    expect(result).toEqual({ ok: true, restarting: true })
    expect([...new Set(progress)]).toEqual(['download', 'verify', 'install'])
    expect(launch).toHaveBeenCalledTimes(1)
    const [command, args] = launch.mock.calls[0] as [string, string[]]
    expect(command).toBe('/bin/sh')
    expect(args[0]).toBe(path.join(dir, 'requrv-update.sh'))
    expect(fs.readFileSync(args[0], 'utf8')).toContain("open '/Applications/ReQurv One.app'")
  })

  it('refuses a package that does not match the release checksum and never launches it', async () => {
    const dir = tempDir()
    const launch = vi.fn()
    const bytes = Buffer.from('tampered')

    const result = await applyProductUpdate(
      { tag: 'v2.1.7' },
      {
        platform: 'darwin',
        arch: 'arm64',
        repository: 'CesaTor/phillis_one',
        tempDir: dir,
        execPath: '/Applications/ReQurv One.app/Contents/MacOS/ReQurv One',
        appName: 'ReQurv One',
        emit: () => {},
        fetchText: async url =>
          url.includes('/releases/tags/')
            ? JSON.stringify(RELEASE)
            : `${'0'.repeat(64)}  ReQurvOne-2.1.7-mac-arm64.dmg\n`,
        download: async (_url, dest) => {
          fs.writeFileSync(dest, bytes)

          return { sha256: crypto.createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length }
        },
        launch
      }
    )

    expect(result.ok).toBe(false)
    expect(result.error).toBe('checksum-mismatch')
    expect(launch).not.toHaveBeenCalled()
    expect(fs.existsSync(path.join(dir, 'ReQurvOne-2.1.7-mac-arm64.dmg'))).toBe(false)
  })

  it('stages the silent Windows installer and relaunch script', async () => {
    const dir = tempDir()
    const { sha } = writeFakeDmg(dir)
    const launch = vi.fn()
    const windowsRelease = {
      assets: [
        {
          name: 'ReQurvOne-Setup-2.1.7.exe',
          browser_download_url:
            'https://github.com/CesaTor/phillis_one/releases/download/v2.1.7/ReQurvOne-Setup-2.1.7.exe'
        },
        {
          name: 'SHA256SUMS-windows-x64.txt',
          browser_download_url:
            'https://github.com/CesaTor/phillis_one/releases/download/v2.1.7/SHA256SUMS-windows-x64.txt'
        }
      ]
    }

    const result = await applyProductUpdate(
      { tag: 'v2.1.7', version: '2.1.7' },
      {
        platform: 'win32',
        arch: 'x64',
        repository: 'CesaTor/phillis_one',
        tempDir: dir,
        execPath: 'C:\\Users\\cesar\\AppData\\Local\\ReQurv One\\ReQurv One.exe',
        appName: 'ReQurv One',
        emit: () => {},
        fetchText: async url =>
          url.includes('/releases/tags/') ? JSON.stringify(windowsRelease) : `${sha}  ReQurvOne-Setup-2.1.7.exe\r\n`,
        download: async (_url, dest) => {
          fs.writeFileSync(dest, Buffer.from('setup'))

          return { sha256: sha, bytes: 5 }
        },
        launch
      }
    )

    expect(result).toEqual({ ok: true, restarting: true })
    const [command, args] = launch.mock.calls[0] as [string, string[]]
    expect(command).toBe('cmd.exe')
    expect(args.slice(0, 3)).toEqual(['/d', '/c', 'powershell.exe'])
    expect(args.slice(3, 11)).toEqual([
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-WindowStyle',
      'Hidden',
      '-File',
      expect.stringMatching(/requrv-update\.ps1$/)
    ])
    expect(fs.readFileSync(args[10], 'utf8')).toContain("ReQurvOne-Setup-2.1.7.exe' -ArgumentList '/S' -Wait -PassThru")
  })

  it('reports a missing installer asset without downloading anything', async () => {
    const result = await applyProductUpdate(
      { tag: 'v2.1.7' },
      {
        platform: 'darwin',
        arch: 'arm64',
        repository: 'CesaTor/phillis_one',
        tempDir: tempDir(),
        execPath: '/Applications/ReQurv One.app/Contents/MacOS/ReQurv One',
        appName: 'ReQurv One',
        emit: () => {},
        fetchText: async () => JSON.stringify({ assets: [] })
      }
    )

    expect(result.ok).toBe(false)
    expect(result.error).toBe('no-asset')
  })

  it('compares a prerelease installed version by its numeric core', async () => {
    const dir = tempDir()
    const mountPoint = path.join(dir, 'requrv-update-mount')
    fs.mkdirSync(mountPoint, { recursive: true })
    fs.mkdirSync(path.join(mountPoint, 'ReQurv One.app'))

    const bytes = Buffer.from('fake dmg bytes')
    const sha = crypto.createHash('sha256').update(bytes).digest('hex')
    const launch = vi.fn()

    const result = await applyProductUpdate(
      { tag: 'v2.1.8', version: '2.1.8' },
      {
        platform: 'darwin',
        arch: 'arm64',
        repository: 'CesaTor/phillis_one',
        tempDir: dir,
        execPath: '/Applications/ReQurv One.app/Contents/MacOS/ReQurv One',
        appName: 'ReQurv One',
        currentVersion: '2.1.7-rc.1',
        emit: () => {},
        fetchText: async url =>
          url.includes('/releases/tags/')
            ? JSON.stringify({
                assets: [
                  {
                    name: 'ReQurvOne-2.1.8-mac-arm64.dmg',
                    browser_download_url:
                      'https://github.com/CesaTor/phillis_one/releases/download/v2.1.8/ReQurvOne-2.1.8-mac-arm64.dmg'
                  },
                  {
                    name: 'SHA256SUMS-macos-arm64.txt',
                    browser_download_url:
                      'https://github.com/CesaTor/phillis_one/releases/download/v2.1.8/SHA256SUMS-macos-arm64.txt'
                  }
                ]
              })
            : `${sha}  ReQurvOne-2.1.8-mac-arm64.dmg\n`,
        download: async (_url, dest) => {
          fs.writeFileSync(dest, bytes)

          return { sha256: sha, bytes: bytes.length }
        },
        mount: () => {},
        launch
      }
    )

    expect(result).toEqual({ ok: true, restarting: true })
    expect(launch).toHaveBeenCalledTimes(1)
  })
})
