// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/distribution', () => ({
  releaseRepository: () => 'CesaTor/phillis_one'
}))

vi.mock('@/store/windows', () => ({
  isMainWindow: () => true
}))

import {
  AUTO_UPDATE_ATTEMPT_KEY,
  AUTO_UPDATE_RETRY_MS,
  autoUpdateAttemptBlocked,
  checkStartupProductUpdate,
  recordAutoUpdateAttempt
} from './auto-update'
import type { ProductReleaseSummary } from './releases'

const summary: ProductReleaseSummary = {
  stable: {
    tag: 'v2.1.1',
    version: '2.1.1',
    url: 'https://github.com/CesaTor/phillis_one/releases/tag/v2.1.1'
  }
}

function version(appVersion: string) {
  return {
    appVersion,
    electronVersion: '1.0.0',
    hermesRoot: '/tmp',
    nodeVersion: '20',
    platform: 'darwin'
  }
}

describe('startup product auto-update', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.spyOn(console, 'info').mockImplementation(() => undefined)
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    delete (window as unknown as { hermesDesktop?: unknown }).hermesDesktop
  })

  it('applies a newer stable release once and records the target', async () => {
    const apply = vi.fn(async () => ({ ok: true, restarting: true }))

    const result = await checkStartupProductUpdate({
      getVersion: async () => version('2.0.21'),
      fetchSummary: async () => summary,
      apply,
      now: 1_000
    })

    expect(result).toEqual({ status: 'applied', version: '2.1.1' })
    expect(apply).toHaveBeenCalledWith({ tag: 'v2.1.1', version: '2.1.1' })
    expect(JSON.parse(window.localStorage.getItem(AUTO_UPDATE_ATTEMPT_KEY) || '{}')).toEqual({
      version: '2.1.1',
      at: 1_000
    })
  })

  it('does nothing when the running app is already on the latest stable', async () => {
    const apply = vi.fn()

    const result = await checkStartupProductUpdate({
      getVersion: async () => version('2.1.1'),
      fetchSummary: async () => summary,
      apply
    })

    expect(result).toEqual({ status: 'not-available' })
    expect(apply).not.toHaveBeenCalled()
  })

  it('does not retry the same target within the window after a failed swap', async () => {
    const apply = vi.fn(async () => ({ ok: false, error: 'install-failed', message: 'swap failed' }))

    const first = await checkStartupProductUpdate({
      getVersion: async () => version('2.0.21'),
      fetchSummary: async () => summary,
      apply,
      now: 10_000
    })
    expect(first.status).toBe('failed')

    const second = await checkStartupProductUpdate({
      getVersion: async () => version('2.0.21'),
      fetchSummary: async () => summary,
      apply,
      now: 10_000 + 1000
    })
    expect(second).toEqual({ status: 'blocked', version: '2.1.1' })
    expect(apply).toHaveBeenCalledTimes(1)

    const allowed = await checkStartupProductUpdate({
      getVersion: async () => version('2.0.21'),
      fetchSummary: async () => summary,
      apply,
      now: 10_000 + AUTO_UPDATE_RETRY_MS
    })
    expect(allowed.status).toBe('failed')
    expect(apply).toHaveBeenCalledTimes(2)
  })

  it('does not let a new target version be blocked by an older attempt', async () => {
    const storage = window.localStorage
    expect(recordAutoUpdateAttempt(storage, '2.1.1', 1_000)).toBe(true)

    expect(autoUpdateAttemptBlocked(storage, '2.1.1', 2_000)).toBe(true)
    expect(autoUpdateAttemptBlocked(storage, '2.1.1', 1_000 + AUTO_UPDATE_RETRY_MS)).toBe(false)
    expect(autoUpdateAttemptBlocked(storage, '2.2.0', 2_000)).toBe(false)
    expect(autoUpdateAttemptBlocked(storage, '2.1.1', 500)).toBe(true)
  })

  it('fails closed when the attempt cannot be persisted and skips unsupported platforms', async () => {
    const apply = vi.fn()
    const refusing = {
      getItem: window.localStorage.getItem.bind(window.localStorage),
      setItem: () => {
        throw new Error('quota')
      },
      removeItem: window.localStorage.removeItem.bind(window.localStorage)
    }

    const result = await checkStartupProductUpdate({
      getVersion: async () => version('2.0.21'),
      fetchSummary: async () => summary,
      apply,
      storage: refusing,
      now: 1_000
    })

    expect(result).toEqual({ status: 'unavailable', version: '2.1.1', error: 'storage-unavailable' })
    expect(apply).not.toHaveBeenCalled()
  })

  it('skips platforms without a product installer asset', async () => {
    const apply = vi.fn()

    const result = await checkStartupProductUpdate({
      getVersion: async () => ({ ...version('2.0.21'), platform: 'linux' }),
      fetchSummary: async () => summary,
      apply
    })

    expect(result).toEqual({ status: 'unavailable' })
    expect(apply).not.toHaveBeenCalled()
  })

  it('clears the attempt when the backend install is still busy', async () => {
    const apply = vi.fn(async () => ({ ok: false, error: 'bootstrap-busy', message: 'busy' }))

    const result = await checkStartupProductUpdate({
      getVersion: async () => version('2.0.21'),
      fetchSummary: async () => summary,
      apply,
      now: 1_000
    })

    expect(result.status).toBe('failed')
    expect(window.localStorage.getItem(AUTO_UPDATE_ATTEMPT_KEY)).toBeNull()
  })

  it('is unavailable when the release check fails', async () => {
    const apply = vi.fn()

    const result = await checkStartupProductUpdate({
      getVersion: async () => version('2.0.21'),
      fetchSummary: async () => {
        throw new Error('rate limit')
      },
      apply
    })

    expect(result.status).toBe('unavailable')
    expect(apply).not.toHaveBeenCalled()
  })
})
