import { afterEach, describe, expect, it, vi } from 'vitest'

// The distribution's identity contract: names, brand artwork, and what it declines to offer.
// Each case loads the module fresh so the build-time id is read the way a build reads it.
async function load(distribution?: string) {
  vi.resetModules()

  if (distribution) {
    vi.stubEnv('HERMES_DISTRIBUTION', distribution)
  }

  return import('.')
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('ReQurv One (HERMES_DISTRIBUTION=reagent)', () => {
  it('names the product and its default bot', async () => {
    const d = await load('reagent')

    expect(d.distribution()).toBe('reagent')
    expect(d.defaultBotName()).toBe('R1')
    expect(d.defaultBotHandle()).toBe('r1')
  })

  it('points at its own artwork', async () => {
    const d = await load('reagent')

    expect(d.distributionMark()).toBe('reagent/mark.png')
    expect(d.distributionLogo()).toBe('reagent/logo.png')
    expect(d.distributionAsset('apple-touch-icon.png')).toBe('reagent/apple-touch-icon.png')
    expect(d.distributionAsset('nous-girl.png')).toBe('reagent/mark.png')
  })

  it('owns the ReQurv One theme and makes it the default', async () => {
    const d = await load('reagent')

    expect(d.defaultThemeName()).toBe('requrv')
    expect(d.themeAllowed('requrv')).toBe(true)
    expect(d.themeAllowed('nous')).toBe(false)
  })

  it('offers ReQurv Hive and nothing else', async () => {
    const d = await load('reagent')

    expect(d.onlyProviders()).toEqual(['requrv-hive'])
    expect(d.providerAllowed('requrv-hive')).toBe(true)
    for (const other of ['nous', 'openrouter', 'fireworks', 'openai', 'gemini', 'xai', 'local']) {
      expect(d.providerAllowed(other)).toBe(false)
    }
  })

  it('keeps the key catalog to the provider it ships', async () => {
    const d = await load('reagent')

    expect(d.apiKeyOptionAllowed('REQURV_HIVE_API_KEY')).toBe(true)
    for (const other of ['OPENROUTER_API_KEY', 'FIREWORKS_API_KEY', 'OPENAI_API_KEY', 'OPENAI_BASE_URL']) {
      expect(d.apiKeyOptionAllowed(other)).toBe(false)
    }
  })

  it('offers no portal-brokered connector and no telemetry', async () => {
    const d = await load('reagent')

    expect(d.hostedConnectorsAllowed()).toBe(false)
    expect(d.metricsAllowed()).toBe(false)
    expect(d.cloudTransferAllowed()).toBe(false)
    expect(d.bootArtAllowed()).toBe(true)
    expect(d.advancedModelPickerAllowed()).toBe(false)
    expect(d.updateFeedAllowed()).toBe(false)
  })

  it('replaces the provider and model destinations with Hive', async () => {
    const d = await load('reagent')
    const { movedSettingsTabRedirect } = await import('@/app/settings/moved-tabs')

    expect(d.settingsViewAllowed('providers&pview=keys')).toBe(false)
    expect(d.settingsViewAllowed('config:model')).toBe(false)
    expect(d.settingsViewAllowed('gateway')).toBe(false)
    expect(d.settingsViewAllowed('connections')).toBe(false)
    expect(d.settingsViewAllowed('plugins')).toBe(true)
    expect(d.settingsViewAllowed('knowledge-base')).toBe(true)
    expect(movedSettingsTabRedirect('?tab=config:model&page=main')).toBe('/hive')
    expect(movedSettingsTabRedirect('?tab=providers&pview=keys')).toBe('/hive')
    expect(movedSettingsTabRedirect('?tab=config:advanced&page=delegation')).toBe('/settings')
    expect(movedSettingsTabRedirect('?tab=gateway')).toBe('/settings')
    expect(movedSettingsTabRedirect('?tab=connections')).toBe('/settings')
  })

  it('uses the release catalog without fetching from a remote host', async () => {
    await load('reagent')
    const { fetchCatalog } = await import('@/app/capabilities/catalog/catalog-data')
    const { lookupPluginCatalogEntry } = await import('@/lib/plugin-catalog')
    const request = vi.fn()
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)

    try {
      await expect(fetchCatalog('plugins')).resolves.toEqual(expect.any(Array))
      await expect(fetchCatalog('skills')).resolves.toEqual([])
      await expect(lookupPluginCatalogEntry('not-approved', { request })).resolves.toEqual({ ok: false, error: 'unknown' })
      expect(request).not.toHaveBeenCalled()
      expect(fetch).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('sends upstream’s release notes to its own commits', async () => {
    const d = await load('reagent')

    expect(d.distributionLink('https://github.com/NousResearch/hermes-agent/releases')).toContain('phillis_one')
  })

  it('drops any other upstream Nous link instead of forwarding it', async () => {
    const d = await load('reagent')

    expect(d.distributionLink('https://github.com/NousResearch/hermes-agent/pulls')).toBe('')
    expect(d.distributionLink('https://hermes-agent.nousresearch.com/docs/new-page')).toBe('')
    expect(d.distributionLink('https://github.com/CesaTor/phillis_one/releases')).toBe(
      'https://github.com/CesaTor/phillis_one/releases'
    )
  })
})

describe('upstream Hermes (no distribution)', () => {
  it('keeps upstream names, artwork and providers', async () => {
    const d = await load()

    expect(d.distribution()).toBe('hermes')
    expect(d.defaultBotName()).toBe('Hermes')
    expect(d.defaultBotHandle()).toBe('hermes')
    expect(d.distributionMark()).toBeNull()
    expect(d.distributionLogo()).toBeNull()
    expect(d.distributionAsset('apple-touch-icon.png')).toBe('apple-touch-icon.png')
    expect(d.defaultThemeName()).toBeUndefined()
    expect(d.themeAllowed('requrv')).toBe(false)
    expect(d.providerAllowed('nous')).toBe(true)
    expect(d.onlyProviders()).toBeNull()
    expect(d.apiKeyOptionAllowed('OPENROUTER_API_KEY')).toBe(true)
    expect(d.hostedConnectorsAllowed()).toBe(true)
    expect(d.metricsAllowed()).toBe(true)
    expect(d.cloudTransferAllowed()).toBe(true)
    expect(d.bootArtAllowed()).toBe(false)
    expect(d.advancedModelPickerAllowed()).toBe(true)
    expect(d.updateFeedAllowed()).toBe(true)
    expect(d.settingsViewAllowed('providers&pview=keys')).toBe(true)
    expect(d.settingsViewAllowed('config:model')).toBe(true)
    expect(d.settingsViewAllowed('gateway')).toBe(true)
    expect(d.settingsViewAllowed('connections')).toBe(true)
  })
})
