interface ProductIdentity {
  /** True when this artifact is Hermes Light (remote-only client). */
  light: boolean
  /** True for a Store-submission build (Windows Store packaging identity). */
  store: boolean
  /** Display name. e.g. "Hermes Light" */
  displayName: string
  /** OS-level app identity. e.g. "com.nousresearch.hermes-light" */
  appId: string
  /** app name in pascal case. e.g. "HermesLight" */
  appNamePascal: string
  /** Artifact prefix stays compatible with release archive consumers. */
  artifactNamePascal: string
  /** Windows GUI executable stem; not the payload CLI launcher path. */
  windowsExecutableName: string
  /** Exposed payload CLI command. */
  cliName: string
  /** OS-level app identity w/ org prefix. e.g. "NousResearch.HermesLight" */
  msixAppIdWithOrg: string
  /** Directory (relative to apps/desktop) holding this product's icons. */
  iconDir: string
  /** `owner/name` the first launch downloads scripts/install.{sh,ps1} from. */
  sourceRepository: string
  /** Windows exe version-info strings (set-exe-identity.mjs); null keeps upstream's. */
  exeVersionStrings: null | {
    ProductName: string
    FileDescription: string
    CompanyName: string
    LegalCopyright: string
  }
  /** What the installers show a user: DMG window/volume, MSIX logos, store text. */
  packaging: {
    dmgTitle: string
    dmgBackground: string
    dmgVolumeIcon: string
    appxDir: string
    publisherDisplayName: string
    /** null keeps package.json's */
    description: null | string
    /** null keeps upstream's */
    copyright: null | string
  }
  /** Default home folder name (~/.reagent for ReAgent, ~/.hermes upstream). */
  hermesHomeName: string
  /** Exported as HERMES_DISTRIBUTION to every child; null for upstream Hermes. */
  distribution: null | string
  /** Baked from the same release snapshot as Desktop and the backend. */
  approvedPluginCatalog?: {
    entries: readonly { name: string; repo: string; sha: string; subdir?: string }[]
    removed: readonly { name: string; repo?: string }[]
  }
  /** R2 identity token on channel builds; absent on legacy products. */
  readonly token?: string
  /** Channel subscription for channel builds; legacy electron-updater label otherwise. Stable tags:
   *  "latest" | "light"; canary tags: "canary" | "light-canary". Null
   *  for Store and commit builds (no release feed). */
  readonly channel: string | null
  /** Store-submission MSIX packaging identity. Present only when `store`. */
  storeMsix?: {
    identityName: string
    publisher: string
    publisherDisplayName: string
  }
}

declare const identity: ProductIdentity
export = identity
