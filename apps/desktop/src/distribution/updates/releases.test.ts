import { describe, expect, it } from 'vitest'

import {
  compareProductVersions,
  parseProductVersion,
  pickProductReleases,
  productUpdateAvailable,
  strictProductVersion
} from './releases'

describe('product release channels', () => {
  it('parses stable and pre-release tag cores', () => {
    expect(parseProductVersion('v2.1.0')).toBe('2.1.0')
    expect(parseProductVersion('2.1.0')).toBe('2.1.0')
    expect(parseProductVersion('v2.1.0-rc.1')).toBe('2.1.0')
    expect(parseProductVersion('main')).toBeNull()
  })

  it('accepts only strict release tags as product releases', () => {
    expect(strictProductVersion(' v2.1.0 ')).toBe('2.1.0')
    expect(strictProductVersion('2.1.0')).toBe('2.1.0')
    expect(strictProductVersion('v2.1.0-rc.1')).toBeNull()
    expect(strictProductVersion('v2.1.0+build.5')).toBeNull()
    expect(strictProductVersion('V2.1.0')).toBeNull()
    expect(strictProductVersion('')).toBeNull()
    expect(strictProductVersion(null)).toBeNull()
  })

  it('compares versions numerically', () => {
    expect(compareProductVersions('2.1.2', '2.0.21')).toBe(1)
    expect(compareProductVersions('2.0.21', '2.1.0')).toBe(-1)
    expect(compareProductVersions('2.1.0', 'v2.1.0')).toBe(0)
    expect(compareProductVersions('unknown', '2.1.0')).toBe(0)
  })

  it('keeps drafts, pre-releases and suffixed tags out and picks the newest stable by version', () => {
    const summary = pickProductReleases([
      { tag_name: 'v2.2.0', prerelease: true, draft: false, html_url: 'c' },
      { tag_name: 'v2.1.0', prerelease: true, draft: false, html_url: 'b' },
      { tag_name: 'v2.0.21', prerelease: false, draft: false, html_url: 'a' },
      { tag_name: 'v2.1.1', prerelease: false, draft: false, html_url: 'e' },
      { tag_name: 'v2.4.0-rc.1', prerelease: false, draft: false, html_url: 'f' },
      { tag_name: 'v2.3.0', prerelease: false, draft: true, html_url: 'd' }
    ])

    expect(summary.stable?.tag).toBe('v2.1.1')
  })

  it('offers an update only when the latest stable is newer', () => {
    const summary = pickProductReleases([
      { tag_name: 'v2.1.0', prerelease: true, draft: false, html_url: 'c' },
      { tag_name: 'v2.0.21', prerelease: false, draft: false, html_url: 'a' }
    ])

    expect(productUpdateAvailable('2.1.2', summary)).toBe(false)
    expect(productUpdateAvailable('2.0.20', summary)).toBe(true)
    expect(productUpdateAvailable('2.0.21', summary)).toBe(false)
  })
})
