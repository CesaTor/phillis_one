// Which product this renderer is. `hermes` is upstream Hermes Desktop. `reagent`
// is ReQurv's distribution: the same app wearing ReQurv's name, logo, palette and
// its own home (~/.reagent), picked at build time (`HERMES_DISTRIBUTION=reagent`),
// never at runtime: a distribution is a product, not a preference.
//
// This module holds the IDENTITY half of the distribution: product names, brand
// assets, theme, the default bot's handle. The surface gating that curated the
// older fork (which panes, settings rows and onboarding steps ReAgent shows) is
// deliberately NOT here yet: it is ported separately, on top of this file, so a
// sync with upstream cannot silently resurface (or hide) an unreviewed feature.

export type DistributionId = 'hermes' | 'reagent'

interface DistributionIdentity {
  /** `public/` images this distribution replaces (upstream path → its own). */
  assets: Readonly<Record<string, string>>
  /** The `default` profile's @handle (shown, completed, routed). */
  defaultBotHandle: string
  /** The `default` profile's bot name until the user gives it a title. */
  defaultBotName: string
  /** The theme a profile paints until it picks one (`DEFAULT_SKIN_NAME`). */
  defaultTheme: string
  /** In-app mark (badge, avatars): the product's own artwork. */
  mark: null | string
  /** Full logo shown where upstream letters its wordmark (empty chat). */
  logo: null | string
  /** Upstream URLs this distribution answers itself (release notes, docs). */
  links: Readonly<Record<string, string>>
  /** Provider slugs this product does not offer (upstream's own service). */
  hiddenProviders: ReadonlySet<string>
  /** Built-in themes this distribution owns (`src/distribution/theme.ts`), by name. */
  themes: ReadonlySet<string>
}

const REAGENT: DistributionIdentity = {
  assets: {
    'nous-girl.png': 'reagent/mark.png',
    'nous-girl-dark.png': 'reagent/mark.png',
    'apple-touch-icon.png': 'reagent/apple-touch-icon.png'
  },
  defaultBotHandle: 'r1',
  defaultBotName: 'R1',
  defaultTheme: 'requrv',
  mark: 'reagent/mark.png',
  logo: 'reagent/logo.png',
  links: {
    // ReQurv One ships from its fork's branch, not tagged releases: its commits are its notes.
    'https://github.com/NousResearch/hermes-agent/releases': 'https://github.com/CesaTor/phillis_one/commits/reagent'
  },
  // ReQurv One runs on ReQurv Hive: upstream's own service is not offered.
  hiddenProviders: new Set(['nous']),
  themes: new Set(['requrv'])
}

export function distribution(): DistributionId {
  return import.meta.env.HERMES_DISTRIBUTION === 'reagent' ? 'reagent' : 'hermes'
}

function identity(): DistributionIdentity | null {
  return distribution() === 'reagent' ? REAGENT : null
}

/** A `public/` image path, or the one this distribution puts in its place. */
export function distributionAsset(path: string): string {
  return identity()?.assets[path] ?? path
}

/** The full logo; null where upstream's lettering stays. */
export function distributionLogo(): null | string {
  return identity()?.logo ?? null
}

/** Whether this product offers a model provider (upstream's own service is not). */
export function providerAllowed(slug: string): boolean {
  return !(identity()?.hiddenProviders.has(slug) ?? false)
}

/** The in-app mark (rail badge, brand badge); null keeps upstream's artwork. */
export function distributionMark(): null | string {
  return identity()?.mark ?? null
}

/** `url`, or the page this distribution puts in its place. */
export function distributionLink(url: string): string {
  return identity()?.links[url] ?? url
}

/** The `default` profile's @handle; plugins read it as `ctx.defaultBotHandle`. */
export function defaultBotHandle(): string {
  return identity()?.defaultBotHandle ?? 'hermes'
}

export function defaultBotName(): string {
  return identity()?.defaultBotName ?? 'Hermes'
}

/** The theme a profile paints before it picks one; undefined leaves upstream's default (`nous`). */
export function defaultThemeName(): string | undefined {
  return identity()?.defaultTheme
}

/** Whether a distribution-owned built-in theme is registered. Upstream owns none. */
export function themeAllowed(name: string): boolean {
  return identity()?.themes.has(name) ?? false
}
