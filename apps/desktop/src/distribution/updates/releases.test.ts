import { describe, expect, it } from 'vitest'

import {
  compareProductVersions,
  parseProductVersion,
  pickProductReleases,
  productUpdateAvailable
} from './releases'

describe('product release channels', () => {
  it('parses stable and pre-release tag cores', () => {
    expect(parseProductVersion('v2.1.0')).toBe('2.1.0')
    expect(parseProductVersion('2.1.0')).toBe('2.1.0')
    expect(parseProductVersion('v2.1.0-rc.1')).toBe('2.1.0')
    expect(parseProductVersion('main')).toBeNull()
  })

  it('compares versions numerically', () => {
    expect(compareProductVersions('2.1.2', '2.0.21')).toBe(1)
    expect(compareProductVersions('2.0.21', '2.1.0')).toBe(-1)
    expect(compareProductVersions('2.1.0', 'v2.1.0')).toBe(0)
    expect(compareProductVersions('unknown', '2.1.0')).toBe(0)
  })

  it('keeps drafts out and picks the newest stable and prerelease', () => {
    const summary = pickProductReleases([
      { tag_name: 'v2.2.0', prerelease: true, draft: false, published_at: '2026-12-16T00:00:00Z', html_url: 'c' },
      { tag_name: 'v2.1.0', prerelease: true, draft: false, published_at: '2026-12-15T00:00:00Z', html_url: 'b' },
      { tag_name: 'v2.0.21', prerelease: false, draft: false, published_at: '2026-12-14T00:00:00Z', html_url: 'a' },
      { tag_name: 'v2.3.0', prerelease: false, draft: true, published_at: '2026-12-16T00:00:00Z', html_url: 'd' }
    ])

    expect(summary.stable?.tag).toBe('v2.0.21')
    expect(summary.canary?.tag).toBe('v2.2.0')
  })

  it('offers an update only when the selected channel is newer', () => {
    const summary = pickProductReleases([
      { tag_name: 'v2.1.0', prerelease: true, draft: false, published_at: '2026-12-15T00:00:00Z', html_url: 'c' },
      { tag_name: 'v2.0.21', prerelease: false, draft: false, published_at: '2026-12-14T00:00:00Z', html_url: 'a' }
    ])

    expect(productUpdateAvailable('2.1.2', summary, 'stable')).toBe(false)
    expect(productUpdateAvailable('2.1.2', summary, 'canary')).toBe(false)
    expect(productUpdateAvailable('2.0.21', summary, 'canary')).toBe(true)
    expect(productUpdateAvailable('2.0.21', summary, 'stable')).toBe(false)
  })
})
