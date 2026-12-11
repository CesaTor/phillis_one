import type { PluginI18n } from '@/i18n'

import { distribution } from '.'

// Product names in user-facing copy. Applied to the RESOLVED translation
// catalog (every locale, every overlay) instead of editing the catalogs: they
// are the most-edited files upstream, so a rebrand written into them would
// conflict on every sync. Capitalized names only — lowercase `hermes` is a CLI
// command or a path (`hermes model`, `~/.hermes`) and must stay as written;
// `\b` keeps env names (`HERMES_HOME`) out of the uppercase rule.
// Sentences that only make sense with a remote backend, a visible install path or a Python
// environment: this product has none of the three, and the people installing it are not technical.
// Rewritten here — before the name rules, so they match whole phrases — rather than edited into
// the catalogs upstream rewrites every week.
const REAGENT_PHRASES: readonly (readonly [RegExp, string])[] = [
  [/Install Hermes locally/g, 'Install ReQurv One'],
  [
    /Download Hermes, create its Python environment, and run the backend on this computer\./g,
    'A one-time setup on this computer. After it, ReQurv One opens like any other app.'
  ],
  [
    /Connect this app to a Hermes gateway you already run, or install Hermes locally on this computer\./g,
    'ReQurv One is not set up on this computer yet.'
  ],
  [
    /Install Hermes on this computer, or connect to a Hermes gateway you already run\./g,
    'ReQurv One is not set up on this computer yet.'
  ]
]

const REAGENT_NAMES: readonly (readonly [RegExp, string])[] = [
  [/Nous ?Research/g, 'ReQurv'],
  // "sign in with your Nous account", "Nous Portal": the brand alone, never the word in a sentence
  // about us (the product is ReQurv's).
  [/\bNous\b/g, 'ReQurv'],
  [/\bHermes (Desktop|Agent)\b/g, 'ReQurv One'],
  // "Hermes' service" is the possessive of a name ending in s; "ReQurv One's" isn't.
  [/\bHermes(['’])(?!s)/g, 'ReQurv One$1s'],
  [/\bHermes\b/g, 'ReQurv One'],
  [/\bHERMES( AGENT)?\b/g, 'REQURV ONE']
]

const rename = (text: string) =>
  REAGENT_NAMES.reduce(
    (out, [pattern, name]) => out.replace(pattern, name),
    REAGENT_PHRASES.reduce((out, [pattern, phrase]) => out.replace(pattern, phrase), text)
  )

function brand(value: unknown): unknown {
  if (typeof value === 'string') {
    return rename(value)
  }

  if (typeof value === 'function') {
    const format = value as (...args: unknown[]) => unknown

    return (...args: unknown[]) => {
      const out = format(...args)

      return typeof out === 'string' ? rename(out) : out
    }
  }

  if (Array.isArray(value)) {
    return value.map(brand)
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, brand(entry)]))
  }

  return value
}

/** One literal (wordmarks, titles outside the catalog) with this distribution's product names. */
export function brandText(text: string): string {
  return distribution() === 'reagent' ? rename(text) : text
}

/** The catalog with this distribution's product names; upstream Hermes is untouched. */
export function brandTranslations<T>(catalog: T): T {
  return distribution() === 'reagent' ? (brand(catalog) as T) : catalog
}

/** A plugin's `ctx.i18n` whose bundles get the same product names as the app catalog: plugin
 *  copy (Bots' "Hermes gateway is not connected", "update Hermes") never reaches `registry.ts`. */
export function brandPluginI18n(i18n: PluginI18n): PluginI18n {
  return distribution() === 'reagent'
    ? { ...i18n, register: bundles => i18n.register(brandTranslations(bundles)) }
    : i18n
}
