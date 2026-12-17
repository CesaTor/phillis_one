// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

// The gate reads the Hive key through the hive api module; everything else it needs from the
// distribution is the product identity (one provider → a key is mandatory).
const readHive = vi.fn()

vi.mock('@/distribution', () => ({
  apiKeyOptionAllowed: () => true,
  defaultModelChoice: () => ({ model: 'requrv-small-3.8', provider: 'requrv-hive' }),
  onlyProviders: () => ['requrv-hive'],
  providerAllowed: () => true,
  remoteBackendAllowed: () => false
}))

vi.mock('@/distribution/hive/api', () => ({
  LAUNCH_HOME_SCOPE: {},
  readHive: (...args: unknown[]) => readHive(...args),
  ensureDefaultHiveModel: vi.fn()
}))

describe('enforceProductKeyGate', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
    window.localStorage.clear()
  })

  it('asks again when the backend is not up yet, then blocks a key-less install', async () => {
    vi.useFakeTimers()

    readHive.mockRejectedValueOnce(new Error('backend starting')).mockResolvedValueOnce({
      keySaved: false,
      model: null,
      models: []
    })

    const { $desktopOnboarding, enforceProductKeyGate } = await import('./onboarding')

    $desktopOnboarding.set({ ...$desktopOnboarding.get(), configured: true })

    // First round: the API call fails, nothing is decided.
    await expect(enforceProductKeyGate()).resolves.toBe(false)
    expect($desktopOnboarding.get().configured).toBe(true)

    // The retry lands once the backend answers: no key → not configured.
    await vi.advanceTimersByTimeAsync(1500)

    expect(readHive).toHaveBeenCalledTimes(2)
    await vi.runAllTimersAsync()
    expect($desktopOnboarding.get().configured).toBe(false)
  })

  it('leaves a keyed install alone', async () => {
    readHive.mockResolvedValue({ keySaved: true, model: 'requrv-small-3.8', models: [] })

    const { $desktopOnboarding, enforceProductKeyGate } = await import('./onboarding')

    $desktopOnboarding.set({ ...$desktopOnboarding.get(), configured: true })

    await expect(enforceProductKeyGate()).resolves.toBe(false)
    expect($desktopOnboarding.get().configured).toBe(true)
  })
})
