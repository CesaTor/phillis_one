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

  it('offers ReQurv Hive and declines upstream’s own provider', async () => {
    const d = await load('reagent')

    expect(d.providerAllowed('requrv-hive')).toBe(true)
    expect(d.providerAllowed('nous')).toBe(false)
  })

  it('sends upstream’s release notes to its own commits', async () => {
    const d = await load('reagent')

    expect(d.distributionLink('https://github.com/NousResearch/hermes-agent/releases')).toContain('phillis_one')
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
  })
})
