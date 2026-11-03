import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

beforeEach(() => {
  vi.stubEnv('HERMES_DISTRIBUTION', 'reagent')
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('the flat library convention', () => {
  it('points the local source at <root>/Biblioteca agenti and carries the root for its allowlists', async () => {
    const { localSource } = await import('./folders')

    expect(localSource('/Drive/Org')).toEqual({
      kind: 'local',
      label: 'Organization bots',
      location: '/Drive/Org/Biblioteca agenti',
      organizationRoot: '/Drive/Org'
    })
    expect(localSource('C:\\Drive\\Org\\')?.location).toBe('C:\\Drive\\Org\\Biblioteca agenti')
  })

  it('offers the organization library alone while the standard catalog is not published', async () => {
    const { librarySources } = await import('./folders')

    expect(librarySources('/Drive/Org').map(source => [source.label, source.kind])).toEqual([
      ['Organization bots', 'local']
    ])
    expect(librarySources(null)).toEqual([])
  })

  it('has no library at all outside ReAgent', async () => {
    vi.stubEnv('HERMES_DISTRIBUTION', '')

    const { librarySources } = await import('./folders')

    expect(librarySources('/Drive/Org')).toEqual([])
  })
})
