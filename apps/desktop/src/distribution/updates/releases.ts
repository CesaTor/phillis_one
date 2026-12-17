import { releaseRepository } from '@/distribution'

export interface ProductRelease {
  tag: string
  version: string
  url: string
}

export interface ProductReleaseSummary {
  stable?: ProductRelease
}

interface GitHubRelease {
  tag_name?: unknown
  prerelease?: unknown
  draft?: unknown
  html_url?: unknown
}

const RELEASES_TTL_MS = 5 * 60_000
let cache: { at: number; summary: ProductReleaseSummary } | null = null

/** A product release tag and its core, or null for tags with suffixes or non-numeric parts. */
export function strictProductVersion(value: string | null | undefined): string | null {
  if (!value) {
    return null
  }

  const match = /^v?(\d+\.\d+\.\d+)$/.exec(value.trim())

  return match ? match[1] : null
}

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
  if (
    row.draft === true ||
    row.prerelease === true ||
    typeof row.tag_name !== 'string' ||
    typeof row.html_url !== 'string'
  ) {
    return null
  }

  const version = strictProductVersion(row.tag_name)

  if (!version) {
    return null
  }

  return {
    tag: row.tag_name,
    version,
    url: row.html_url
  }
}

export function pickProductReleases(rows: readonly unknown[]): ProductReleaseSummary {
  const releases = rows
    .filter((row): row is GitHubRelease => Boolean(row) && typeof row === 'object')
    .map(toRelease)
    .filter((row): row is ProductRelease => row !== null)

  return {
    stable: releases.sort((a, b) => compareProductVersions(b.version, a.version))[0]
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
  summary: ProductReleaseSummary | undefined
): boolean {
  const latest = summary?.stable

  return Boolean(latest && compareProductVersions(currentVersion, latest.version) < 0)
}

export function latestProductRelease(summary: ProductReleaseSummary | undefined): ProductRelease | undefined {
  return summary?.stable
}
