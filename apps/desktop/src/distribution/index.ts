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
  /** The ONLY providers this product ships, in order; null offers upstream's whole catalog. */
  onlyProviders: null | ReadonlyArray<string>
  /** Provider slug → the env var its key is pasted into. */
  providerEnvKeys: Readonly<Record<string, string>>
  /** Whether connectors brokered by upstream's cloud are offered at all. */
  hostedConnectors: boolean
  /** Whether the plugin/skill catalog is fetched from upstream's static host (upstream: yes). */
  remoteCatalog?: boolean
  /** Whether the app checks an update feed and offers release notes (upstream: yes). */
  updateFeed?: boolean
  /** Whether people may pick the update channel and see upstream build details (upstream: yes).
   *  A product has one channel — its own tagged releases — and no upstream commit to link to. */
  updateChannelChoice?: boolean
  /** Product release channels exposed by ReQurv's own update checker; upstream has no such seam. */
  productReleaseChannels?: ReadonlyArray<'stable' | 'canary'>
  /** `owner/name` whose releases and commits this build follows (upstream: the official repo). */
  releaseRepository?: string
  /** Whether people may personalise the look (accent, backgrounds, spacing) and see the first-run
   *  tour that offers it (upstream: yes). A private, branded install keeps one look for everyone. */
  personalization?: boolean
  /** Whether the app can attach to a backend on another machine (upstream: yes). */
  remoteBackend?: boolean
  /** Whether Backup & Transfer can copy an agent to the upstream cloud (upstream: yes). */
  cloudTransfer?: boolean
  /** Whether the model picker offers provider/custom-model setup (upstream: yes). */
  advancedModelPicker?: boolean
  /** Whether the loading overlay uses the product's own boot art instead of upstream's wing. */
  bootArt?: boolean
  /** Whether the catalog shows its "build your own" developer banner (upstream: yes). */
  developerCatalog?: boolean
  /** Upstream URLs this product must not link to at all: `distributionLink` answers `''` for them. */
  omitLinks?: ReadonlySet<string>
  /** The model the product starts on once its provider's key exists (upstream: null). */
  defaultModel?: string
  /** Dictation backend, when the product ships its own (upstream's ladder applies when absent). */
  speech?: {
    stt: { apiKeyEnv: string; baseUrl: string; model: string; prompt: string; provider: string }
  }
  /** Whether desktop/shared metrics exist at all. */
  metrics: boolean
  /** Settings sections this product does not have (upstream's account, plans and billing). */
  hiddenSettings: ReadonlySet<string>
  /** Settings destinations this product renames (id → its own label). */
  settingsLabels: Readonly<Record<string, string>>
  /** Settings home sections this product rewrites (id → its own title and description). */
  settingsSections: Readonly<Record<string, { description: string; title: string }>>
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
  // ReQurv One runs on ReQurv Hive and nothing else: one provider, one key.
  hiddenProviders: new Set(['nous']),
  onlyProviders: ['requrv-hive'],
  providerEnvKeys: { 'requrv-hive': 'REQURV_HIVE_API_KEY' },
  // The model a fresh install starts on, once the provider's key exists.
  defaultModel: 'requrv-small-3.8',
  // Dictation runs on Hive's transcription model with the same key as the chat provider: one
  // secret, one place it comes from. Absent upstream (its own provider ladder applies).
  speech: {
    stt: {
      apiKeyEnv: 'REQURV_HIVE_API_KEY',
      baseUrl: 'https://hive.requrv.ai/api/v1',
      model: 'requrv-transcription',
      prompt: 'ReQurv, ReQurv One, ReQurv Hive, ReQurv Cloud, Hiver, Hive, R1, LLM, GPU, token',
      provider: 'openai'
    }
  },
  // No portal-brokered connectors (they sign the user in on Nous' servers), no telemetry, and no
  // catalog fetched from upstream's host: the Library lists what is installed on this machine.
  hostedConnectors: false,
  remoteCatalog: false,
  developerCatalog: false,
  // Local only: the product installs on this computer, and the installer never asks for a URL.
  remoteBackend: false,
  // No ReQurv cloud transfer: the option would lead outside the product.
  cloudTransfer: false,
  // One provider, one key: the picker chooses a model, not a provider or a custom endpoint.
  advancedModelPicker: false,
  // The loading screen wears ReQurv's own mark and ring, not upstream's wing.
  bootArt: true,
  // One look for the whole company: no accent picker, no background gallery, no first-run tour.
  personalization: false,
  // Updates are our own tagged releases, checked by the product's own row; the upstream update
  // feed/server is not part of this product and must not appear in the panel. Only the stable
  // channel is offered: the in-app updater does not accept pre-release tags yet.
  updateFeed: false,
  updateChannelChoice: false,
  productReleaseChannels: ['stable'],
  releaseRepository: 'CesaTor/phillis_one',
  // Nothing in this product points at Nous: no portal, no terms of theirs, no installer page, no
  // issue tracker, no docs. The surfaces that offered them hide the affordance instead.
  omitLinks: new Set([
    'https://discord.gg/NousResearch',
    'https://github.com/NousResearch/hermes-agent/issues',
    'https://hermes-agent.nousresearch.com/',
    'https://hermes-agent.nousresearch.com/docs/user-guide/features/web-dashboard#one-owner-per-hermes',
    'https://hermes-agent.nousresearch.com/docs/user-guide/session-storage-recovery#when-the-three-steps-do-not-work',
    'https://portal.nousresearch.com',
    'https://portal.nousresearch.com/help',
    'https://portal.nousresearch.com/privacy',
    'https://portal.nousresearch.com/terms'
  ]),
  metrics: false,
  // No ReQurv account, plan or billing lives in this app: the portal owns them.
  hiddenSettings: new Set([
    'billing',
    'usage',
    'config:advanced',
    'advanced',
    'config:model',
    'providers',
    'keys',
    'gateway',
    'connections',
    'shared-metrics'
  ]),
  // One provider, one key: the destination is the key, not a provider catalog.
  settingsLabels: {
    providers: 'Hive Keys',
    providersDescription: 'The ReQurv Hive key this agent uses to reach models.'
  },
  // Without plans, usage or an Advanced page, these two groups hold only chats and help.
  settingsSections: {
    account: { title: 'Your data', description: 'Your past chats, and where new ones start.' },
    models: { title: 'AI', description: '' },
    help: { title: 'Help', description: 'Updates and guides.' }
  },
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

/** Whether this product offers a model provider: its allowlist, or upstream's whole catalog. */
export function providerAllowed(slug: string): boolean {
  const id = identity()

  if (!id) {
    return true
  }

  return id.onlyProviders ? id.onlyProviders.includes(slug) : !id.hiddenProviders.has(slug)
}

/** The providers this product offers, in order; null means upstream's catalog. */
export function onlyProviders(): null | ReadonlyArray<string> {
  return identity()?.onlyProviders ?? null
}

/** The provider/model pair the product starts on, or ``null`` upstream. */
export function defaultModelChoice(): null | { model: string; provider: string } {
  const product = identity()

  if (!product?.defaultModel || !product.onlyProviders?.length) {
    return null
  }

  return { model: product.defaultModel, provider: product.onlyProviders[0] }
}

/** The product's dictation backend, or ``null`` where upstream's own ladder applies. */
export function dictationDefaults(): DistributionIdentity['speech'] | null {
  return identity()?.speech ?? null
}

/** Provider slug → the env var its key is pasted into (empty for upstream). */
export function providerEnvKeys(): Readonly<Record<string, string>> {
  return identity()?.providerEnvKeys ?? {}
}

/** Whether a pasted-key provider (by the env var the key is stored in) is offered. */
export function apiKeyOptionAllowed(envKey: string): boolean {
  const id = identity()

  if (!id) {
    return true
  }

  return Object.values(id.providerEnvKeys).includes(envKey)
}

/** Whether upstream's free tier (its own provider's identity) is offered. */
export function freeTierAllowed(): boolean {
  return providerAllowed('nous')
}

/** Whether the app checks an update feed and offers release notes (upstream: yes). */
export function updateFeedAllowed(): boolean {
  return identity()?.updateFeed ?? true
}

/** Whether people may pick the update channel and see upstream build details. */
export function updateChannelChoiceAllowed(): boolean {
  return identity()?.updateChannelChoice ?? true
}

/** The product's own release channels, or null where no product checker exists. */
export function productReleaseChannels(): ReadonlyArray<'stable' | 'canary'> | null {
  return identity()?.productReleaseChannels ?? null
}

/** `owner/name` whose releases and commits this build follows. */
export function releaseRepository(): string {
  return identity()?.releaseRepository ?? 'NousResearch/hermes-agent'
}

/** Whether people may personalise the look and see the first-run tour that offers it. */
export function personalizationAllowed(): boolean {
  return identity()?.personalization ?? true
}

/** Whether the app may attach to a backend on another machine (upstream: yes). */
export function remoteBackendAllowed(): boolean {
  return identity()?.remoteBackend ?? true
}

/** Whether Backup & Transfer may offer the upstream cloud transfer (upstream: yes). */
export function cloudTransferAllowed(): boolean {
  return identity()?.cloudTransfer ?? true
}

/** Whether the model picker offers provider and custom-model setup (upstream: yes). */
export function advancedModelPickerAllowed(): boolean {
  return identity()?.advancedModelPicker ?? true
}

/** Whether the loading overlay uses the product's own boot art (upstream: no). */
export function bootArtAllowed(): boolean {
  return identity()?.bootArt ?? false
}

/** Whether the catalog offers its developer banner (submissions and catalog docs). */
export function developerCatalogAllowed(): boolean {
  return identity()?.developerCatalog ?? true
}

/** Whether the plugin/skill catalog may be fetched from upstream's host at all. */
export function remoteCatalogAllowed(): boolean {
  return identity()?.remoteCatalog ?? true
}

/** Whether connectors brokered by upstream's cloud are offered. */
export function hostedConnectorsAllowed(): boolean {
  return identity()?.hostedConnectors ?? true
}

/** Whether telemetry exists at all in this product. */
export function metricsAllowed(): boolean {
  return identity()?.metrics ?? true
}

/** The empty-state sentence for the key list: upstream's providers, this product's one key. */
export function providerKeysEmpty(fallback: string): string {
  return identity()?.onlyProviders ? 'No ReQurv Hive key yet.' : fallback
}

/** A Settings home section's own title and description, or ``null`` upstream. */
export function settingsSectionCopy(id: string): null | { description: string; title: string } {
  return identity()?.settingsSections[id] ?? null
}

/** A Settings destination's own label, or ``fallback`` upstream. */
export function settingsLabel(id: string, fallback: string): string {
  return identity()?.settingsLabels[id] ?? fallback
}

/** Whether a Settings section exists in this product (upstream's account/plans are not ours). */
export function settingsViewAllowed(view: string): boolean {
  if (view === 'knowledge-base') {
    return distribution() === 'reagent'
  }

  if (view === 'config:appearance' && !personalizationAllowed()) {
    return false
  }

  return !(identity()?.hiddenSettings.has(view.split('&')[0]) ?? false)
}

/** The in-app mark (rail badge, brand badge); null keeps upstream's artwork. */
export function distributionMark(): null | string {
  return identity()?.mark ?? null
}

/**
 * `url`, or the page this distribution puts in its place. An empty answer means "no link at all":
 * the caller must hide the affordance rather than render a dead or foreign destination.
 */
/** Upstream Hermes destinations: never linked to from a distribution, even if a sync adds one. */
const UPSTREAM_URL =
  /^https?:\/\/(?:[^/]+\.)*nousresearch\.(?:com|ai)(?:\/|$)|^https?:\/\/github\.com\/NousResearch(?:\/|$)/i

export function distributionLink(url: string): string {
  const id = identity()

  if (!id) {
    return url
  }

  if (id.omitLinks?.has(url)) {
    return ''
  }

  const target = id.links[url] ?? url

  // A destination still on a Nous host (an unmapped link, typically after an upstream sync) is
  // dropped rather than rendered: the product never sends users to Hermes upstream.
  if (UPSTREAM_URL.test(target)) {
    return ''
  }

  return target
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
