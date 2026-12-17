// product-home.ts — the Hermes home a desktop product owns.
//
// Upstream Hermes keeps its state in ~/.hermes (%LOCALAPPDATA%\hermes on
// Windows). A distribution with its own `hermesHomeName` (ReQurv One: ~/.requrv_one)
// must never share config, memories, profiles, sessions or the gateway with a
// Hermes install on the same machine, so its default home, the runtime it
// installs under that home, and every child it spawns stay inside it. An
// explicit HERMES_HOME still wins, exactly as upstream.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { type HermesHomeOptions, resolveDesktopHermesHome } from './data-paths'
import { setSensitiveHermesHome } from './hardening'
import { PRODUCT_IDENTITY } from './product-identity'

const UPSTREAM_HOME_NAME = 'hermes'

type HomeIdentity = { distribution?: null | string; hermesHomeName?: string }

function ownsSeparateHome(identity: HomeIdentity): boolean {
  return (identity.hermesHomeName ?? UPSTREAM_HOME_NAME) !== UPSTREAM_HOME_NAME
}

/** resolveDesktopHermesHome with this product's default home. */
export function resolveProductHermesHome(
  options: Omit<HermesHomeOptions, 'homeName'>,
  identity: HomeIdentity = PRODUCT_IDENTITY
): string {
  return resolveDesktopHermesHome({ ...options, homeName: identity.hermesHomeName })
}

/**
 * The main process's HERMES_HOME, with upstream's file-preview read guard
 * registered for the resolved home (main-hermes-home.ts does the same for
 * upstream). A product with its own home also exports it, so every child
 * (backend, gateway, `--version` probes, installer, terminals) resolves the
 * same home even where a spawn site passes no HERMES_HOME: a Hermes CLI
 * without it falls back to ~/.hermes. Upstream leaves the environment
 * untouched. A distribution also exports its id as HERMES_DISTRIBUTION (even
 * when HERMES_HOME was given explicitly), so the backend speaks as that
 * product rather than as Hermes.
 */
export function claimProductHermesHome(
  options: Omit<HermesHomeOptions, 'homeName'>,
  identity: HomeIdentity = PRODUCT_IDENTITY
): string {
  const env: NodeJS.ProcessEnv = options.env ?? process.env
  const home: string = resolveProductHermesHome({ ...options, env }, identity)

  setSensitiveHermesHome(home)

  if (ownsSeparateHome(identity) && !env.HERMES_HOME) {
    env.HERMES_HOME = home
  }

  if (identity.distribution) {
    env.HERMES_DISTRIBUTION = identity.distribution
    // The backend reads this marker when a service starts outside the desktop (no env), so the
    // product identity survives gateway restarts without patching launchd/systemd/Windows templates.
    try {
      mkdirSync(home, { recursive: true })
      const marker = join(home, 'distribution')
      writeFileSync(marker, `${identity.distribution}\n`, 'utf8')
    } catch {
      // best effort: the env var still carries the identity for every child the desktop spawns
    }
  }

  return home
}

/**
 * Whether the app may adopt a source install a published user-bin `hermes`
 * launcher reports (~/.local/bin, the default home's bin). Those launchers
 * belong to upstream Hermes: a product with its own home runs only the runtime
 * under that home, never an existing Hermes install.
 */
export function productAdoptsLauncherInstalls(identity: HomeIdentity = PRODUCT_IDENTITY): boolean {
  return !ownsSeparateHome(identity)
}
