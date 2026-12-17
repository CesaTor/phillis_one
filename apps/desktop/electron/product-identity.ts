// product-identity.ts — the typed build-time product identity.
//
// product-identity.cjs is the single derivation of every name-shaped
// value a variant owns (product name, appId, channel). Dev bundles and
// test runs import the .cjs itself so the derivation exists in exactly
// one place.

import { mkdirSync } from 'node:fs'
// without this rename it breaks due to some bundler injection of the same name
import { createRequire as nodeCreateRequire } from 'node:module'
import path from 'node:path'

import type devIdentity from '../product-identity.cjs'

/** Mirrors product-identity.cjs (see product-identity.d.cts). */
export type ProductIdentity = typeof devIdentity

declare const __HERMES_PRODUCT_IDENTITY__: ProductIdentity

/** The baked identity of this artifact (dev bundles derive it live). */
export const PRODUCT_IDENTITY: Readonly<ProductIdentity> =
  typeof __HERMES_PRODUCT_IDENTITY__ === 'undefined'
    ? Object.freeze(nodeCreateRequire(import.meta.url)('../product-identity.cjs') as ProductIdentity)
    : Object.freeze(__HERMES_PRODUCT_IDENTITY__)

/** Pin before the first userData lookup and single-instance lock. Electron's
 * later display-name changes must not redirect an installed build's state.
 * Stable keeps its historical userData and runtime naming behavior.
 */
export function applyDesktopIdentity(
  app: {
    getPath(name: 'appData'): string
    setPath(name: 'userData', value: string): void
    setName(name: string): void
    getName?(): string
  },
  identity: Readonly<ProductIdentity> = PRODUCT_IDENTITY
): string | null {
  // The shortcut is only safe when Electron already picked the same folder: its default userData is
  // appData/<getName()>. Upstream's stable identity satisfies that; a distribution whose packaging
  // identity differs from the app's own name (ReQurv One runs as Hermes in package.json) does not —
  // it kept writing its state to %APPDATA%\Hermes, sharing it with any real Hermes on the machine,
  // and a "configured" flag then survived every reinstall.
  const runningName: null | string = typeof app.getName === 'function' ? app.getName() : null
  const samePlace =
    runningName === null ? identity.appNamePascal === identity.artifactNamePascal : runningName === identity.appNamePascal

  if (!identity.token && samePlace) {
    return null
  }

  const userData: string = path.join(app.getPath('appData'), identity.appNamePascal)
  mkdirSync(userData, { recursive: true })
  app.setPath('userData', userData)
  app.setName(identity.displayName)

  return identity.displayName
}
