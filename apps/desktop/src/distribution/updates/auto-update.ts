// Startup product update: keep installed ReQurv One on the latest published stable release.
//
// This reuses the same release check and verified installer swap as the About row. The only
// automatic-update state is the last attempted target version in localStorage: if the swap
// fails and the next launch is still the old build, it waits before trying the same target
// again, so an update failure cannot become a quit/relaunch loop.

import { releaseRepository } from '@/distribution'
import type { DesktopVersionInfo } from '@/global'
import { isMainWindow } from '@/store/windows'

import {
  fetchProductReleases,
  latestProductRelease,
  type ProductReleaseSummary,
  productUpdateAvailable
} from './releases'

export const AUTO_UPDATE_ATTEMPT_KEY = 'hermes:product-update-attempted'
export const AUTO_UPDATE_RETRY_MS = 6 * 60 * 60 * 1000
export const AUTO_UPDATE_STARTUP_DELAY_MS = 5000

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
type ProductUpdatePayload = { tag: string; version: string }
type ProductUpdateApplyResult = { ok: boolean; error?: string; message?: string; restarting?: boolean }
type ProductUpdateApply = (payload: ProductUpdatePayload) => Promise<ProductUpdateApplyResult>

export interface StartupProductUpdateResult {
  status: 'applied' | 'blocked' | 'failed' | 'not-available' | 'unavailable'
  version?: string
  error?: string
}

interface AttemptRecord {
  version?: unknown
  at?: unknown
}

function parseAttempt(raw: string | null): AttemptRecord | null {
  if (!raw) {
    return null
  }

  try {
    const parsed: unknown = JSON.parse(raw)

    return parsed && typeof parsed === 'object' ? (parsed as AttemptRecord) : null
  } catch {
    return null
  }
}

/** Whether this target was already attempted within the retry window. A new target is never blocked. */
export function autoUpdateAttemptBlocked(
  storage: StorageLike,
  targetVersion: string,
  now: number,
  retryMs = AUTO_UPDATE_RETRY_MS
): boolean {
  let raw: string | null

  try {
    raw = storage.getItem(AUTO_UPDATE_ATTEMPT_KEY)
  } catch {
    // Cannot prove this target was not just attempted: fail closed.
    return true
  }

  const attempt = parseAttempt(raw)

  // A timestamp in the future (clock moved back) still counts as within the window.
  return Boolean(
    attempt &&
      attempt.version === targetVersion &&
      typeof attempt.at === 'number' &&
      Number.isFinite(attempt.at) &&
      now - attempt.at < retryMs
  )
}

export function recordAutoUpdateAttempt(storage: StorageLike, targetVersion: string, now: number): boolean {
  try {
    storage.setItem(AUTO_UPDATE_ATTEMPT_KEY, JSON.stringify({ version: targetVersion, at: now }))

    return true
  } catch {
    return false
  }
}

function clearAutoUpdateAttempt(storage: StorageLike): void {
  try {
    storage.removeItem(AUTO_UPDATE_ATTEMPT_KEY)
  } catch {
    // Best effort: the caller only clears when the main process refused a busy boot.
  }
}

export interface StartupProductUpdateOptions {
  storage?: StorageLike
  now?: number
  getVersion?: () => Promise<DesktopVersionInfo | null | undefined>
  apply?: ProductUpdateApply
  fetchSummary?: () => Promise<ProductReleaseSummary>
}

export async function checkStartupProductUpdate(
  options: StartupProductUpdateOptions = {}
): Promise<StartupProductUpdateResult> {
  const bridge = typeof window === 'undefined' ? undefined : window.hermesDesktop
  const getVersion =
    options.getVersion ?? (bridge?.getVersion ? () => bridge.getVersion!() : undefined)
  const apply = options.apply ?? bridge?.productUpdate?.apply
  const storage = options.storage ?? (typeof window === 'undefined' ? undefined : window.localStorage)

  if (!getVersion || !apply || !storage) {
    return { status: 'unavailable' }
  }

  let info: DesktopVersionInfo | null | undefined

  try {
    info = await getVersion()
  } catch {
    return { status: 'unavailable' }
  }

  const currentVersion = info?.appVersion || info?.baseVersion || null

  if (!currentVersion) {
    return { status: 'unavailable' }
  }

  if (info?.platform && info.platform !== 'darwin' && info.platform !== 'win32') {
    return { status: 'unavailable' }
  }

  let summary: ProductReleaseSummary

  try {
    summary = await (options.fetchSummary ?? (() => fetchProductReleases(releaseRepository())))()
  } catch (error) {
    return {
      status: 'unavailable',
      error: error instanceof Error ? error.message : String(error)
    }
  }

  const latest = latestProductRelease(summary)

  if (!latest || !productUpdateAvailable(currentVersion, summary)) {
    return { status: 'not-available' }
  }

  const now = options.now ?? Date.now()

  if (autoUpdateAttemptBlocked(storage, latest.version, now)) {
    return { status: 'blocked', version: latest.version }
  }

  // Fail closed if the retry guard cannot be persisted: an untracked update must not
  // be allowed to quit the app on every launch. A boot that is still repairing the
  // backend refuses the apply as busy, and that refusal clears the record below.
  if (!recordAutoUpdateAttempt(storage, latest.version, now)) {
    return { status: 'unavailable', version: latest.version, error: 'storage-unavailable' }
  }

  try {
    const result = await apply({ tag: latest.tag, version: latest.version })

    if (result?.error === 'bootstrap-busy') {
      clearAutoUpdateAttempt(storage)

      return {
        status: 'failed',
        version: latest.version,
        error: result.message || result.error
      }
    }

    if (!result?.ok || !result.restarting) {
      return {
        status: 'failed',
        version: latest.version,
        error: result?.message || result?.error || 'aggiornamento non riuscito'
      }
    }

    return { status: 'applied', version: latest.version }
  } catch (error) {
    return {
      status: 'failed',
      version: latest.version,
      error: error instanceof Error ? error.message : String(error)
    }
  }
}

let scheduled = false

function isMainDocument(): boolean {
  try {
    if (new URLSearchParams(window.location.search).get('win')) {
      return false
    }
  } catch {
    return false
  }

  return isMainWindow()
}

/** Check once per main-window launch, after the first paint has settled. */
export function scheduleStartupProductUpdate(delayMs = AUTO_UPDATE_STARTUP_DELAY_MS): void {
  if (
    scheduled ||
    typeof window === 'undefined' ||
    import.meta.env.DEV ||
    !window.hermesDesktop?.getVersion ||
    !window.hermesDesktop.productUpdate?.apply ||
    !isMainDocument()
  ) {
    return
  }

  const bridge = window.hermesDesktop

  if (!bridge?.getVersion || !bridge.productUpdate?.apply) {
    return
  }

  scheduled = true

  window.setTimeout(() => {
    void checkStartupProductUpdate()
      .then(result => {
        if (result.status === 'applied') {
          console.info(`[distribution] updating to ${result.version}; the installer will relaunch the app`)
        } else if (result.status === 'failed') {
          console.warn(`[distribution] automatic update failed: ${result.error}`)
        }
      })
      .catch(error => console.warn('[distribution] automatic update check failed', error))
  }, delayMs)
}
