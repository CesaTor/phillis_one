/** The one product release tag rule shared by the updater and the renderer. */
const PRODUCT_RELEASE_TAG = /^v?(\d+\.\d+\.\d+)$/

/** The release tag's `x.y.z` core, or null when it is not a product release tag. */
export function productReleaseVersion(tag: unknown): string | null {
  if (typeof tag !== 'string') {
    return null
  }

  const match = PRODUCT_RELEASE_TAG.exec(tag.trim())

  return match ? match[1] : null
}

/** Whether `candidate` is strictly newer than `current` (release cores `x.y.z`). */
export function isNewerProductVersion(candidate: string, current: string): boolean {
  const next = productReleaseVersion(candidate)
  const installed = productReleaseVersion(current)

  if (!next || !installed) {
    return false
  }

  const a = next.split('.').map(Number)
  const b = installed.split('.').map(Number)

  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) {
      return a[i] > b[i]
    }
  }

  return false
}
