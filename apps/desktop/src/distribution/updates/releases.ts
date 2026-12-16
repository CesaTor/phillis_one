import { releaseRepository } from '@/distribution'

export type ProductReleaseChannel = 'stable' | 'canary'

export interface ProductRelease {
  tag: string
  version: string
  prerelease: boolean
  publishedAt: string | null
  url: string
}

export interface ProductReleaseSummary {
  stable?: ProductRelease
  canary?: ProductRelease
}

interface GitHubRelease {
  tag_name?: unknown
  prerelease?: unknown
  draft?: unknown
  published_at?: unknown
  html_url?: unknown
}

const RELEASES_TTL_MS = 5 * 60_000
let cache: { at: number; summary: ProductReleaseSummary } | null = null

export function parseProductVersion(value: string | null | undefined): string | null {
  if (!value) {
    return null
  }

  const tag = value.trim().replace(/^v/i, '')
  const match = /^(\d+)\.(\d+)\.(\d+)(?:[+.-].*)?$/.exec(tag)

  return match ? `${match[1]}.${match[2]}.${match[3]}` : null
}

export function compareProductVersions(left: string | null | undefined, right: string | null | undefined): number {
  const a = parseProductVersion(left)
  const b = parseProductVersion(right)

  if (!a || !b) {
    return 0
  }

  const x = a.split('.').map(Number)
  const y = b.split('.').map(Number)

  for (let index = 0; index < 3; index += 1) {
    if (x[index] !== y[index]) {
      return x[index] > y[index] ? 1 : -1
    }
  }

  return 0
}

function toRelease(row: GitHubRelease): ProductRelease | null {
  if (row.draft === true || typeof row.tag_name !== 'string' || typeof row.html_url !== 'string') {
    return null
  }

  const version = parseProductVersion(row.tag_name)

  if (!version) {
    return null
  }

  return {
    tag: row.tag_name,
    version,
    prerelease: row.prerelease === true,
    publishedAt: typeof row.published_at === 'string' ? row.published_at : null,
    url: row.html_url
  }
}

function newer(a: ProductRelease | undefined, b: ProductRelease | undefined): ProductRelease | undefined {
  if (!a) {
    return b
  }

  if (!b) {
    return a
  }

  if (a.publishedAt && b.publishedAt && a.publishedAt !== b.publishedAt) {
    return a.publishedAt > b.publishedAt ? a : b
  }

  return compareProductVersions(a.version, b.version) >= 0 ? a : b
}

export function pickProductReleases(rows: readonly unknown[]): ProductReleaseSummary {
  const releases = rows
    .filter((row): row is GitHubRelease => Boolean(row) && typeof row === 'object')
    .map(toRelease)
    .filter((row): row is ProductRelease => row !== null)

  return {
    stable: releases.filter(row => !row.prerelease).sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''))[0],
    canary: releases.filter(row => row.prerelease).sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''))[0]
  }
}

export async function fetchProductReleases(repository = releaseRepository(), force = false): Promise<ProductReleaseSummary> {
  if (!force && cache && Date.now() - cache.at < RELEASES_TTL_MS) {
    return cache.summary
  }

  const response = await fetch(`https://api.github.com/repos/${repository}/releases?per_page=50`, {
    headers: { Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(8000)
  })

  if (!response.ok) {
    throw new Error(`GitHub answered ${response.status} for ${repository}`)
  }

  const rows: unknown = await response.json()
  const summary = pickProductReleases(Array.isArray(rows) ? rows : [])

  if (!force) {
    cache = { at: Date.now(), summary }
  }

  return summary
}

export function clearProductReleaseCache(): void {
  cache = null
}

export function productUpdateAvailable(
  currentVersion: string | null | undefined,
  summary: ProductReleaseSummary | undefined,
  channel: ProductReleaseChannel
): boolean {
  const latest = summary?.[channel]

  return Boolean(latest && compareProductVersions(currentVersion, latest.version) < 0)
}

export function latestProductRelease(
  summary: ProductReleaseSummary | undefined,
  channel: ProductReleaseChannel
): ProductRelease | undefined {
  return summary?.[channel]
}
