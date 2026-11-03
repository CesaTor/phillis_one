import { atom } from 'nanostores'

import { refreshProfiles } from '@/store/profile'

import { getSecondBrainRoot, installLibraryBot, type LibraryAllowlist, type LibraryEntry, listBotLibrary, rollbackLibraryBot, type SecondBrainRoot, updateLibraryBot } from './api'
import { copy } from './copy'
import { notifyLibraryError, plainError } from './errors'
import type { LibrarySource } from './folders'
import { $libraryRoot, setLibraryRoot } from './store'

// The library view's data: what each source lists right now and which entries have an install or
// update in flight. The backend is authoritative for status (new / installed / update) and for the
// area allowlists; this is a cache of its last answer, patched in place after our own install.

export type ListingState =
  | { status: 'error'; message: string }
  | { status: 'loading' }
  | { allowlist: LibraryAllowlist | null; entries: LibraryEntry[]; status: 'ready' }

export interface SourceListing {
  source: LibrarySource
  state: ListingState
}

export const $listings = atom<SourceListing[]>([])
/** Entries with an install or update running, by `entryKey`. */
export const $busyEntries = atom<ReadonlySet<string>>(new Set())

let generation = 0

export const entryKey = (source: LibrarySource, entry: LibraryEntry): string => `${source.location}::${entry.name}`

function patchListing(location: string, state: ListingState): void {
  $listings.set($listings.get().map(item => (item.source.location === location ? { ...item, state } : item)))
}

function patchEntry(source: LibrarySource, name: string, patch: Partial<LibraryEntry>): void {
  $listings.set(
    $listings.get().map(item =>
      item.source.location === source.location && item.state.status === 'ready'
        ? {
            ...item,
            state: {
              ...item.state,
              entries: item.state.entries.map(entry => (entry.name === name ? { ...entry, ...patch } : entry))
            }
          }
        : item
    )
  )
}

function setBusy(key: string, busy: boolean): void {
  const next = new Set($busyEntries.get())

  if (busy) {
    next.add(key)
  } else {
    next.delete(key)
  }

  $busyEntries.set(next)
}

/** Lists every source; a source that cannot be read shows its own error and leaves the others alone. */
export async function loadLibrary(sources: LibrarySource[]): Promise<void> {
  const mine = ++generation

  $listings.set(sources.map(source => ({ source, state: { status: 'loading' } })))

  await Promise.all(
    sources.map(async source => {
      const state = await listBotLibrary(source.location, source.organizationRoot).then(
        (listing): ListingState => ({ allowlist: listing.allowlist, entries: listing.entries, status: 'ready' }),
        (error: unknown): ListingState => ({ message: plainError(error), status: 'error' })
      )

      if (mine === generation) {
        patchListing(source.location, state)
      }
    })
  )
}

/** Installs one entry and marks it installed. */
export async function installEntry(source: LibrarySource, entry: LibraryEntry): Promise<boolean> {
  const key = entryKey(source, entry)

  setBusy(key, true)

  try {
    const { profile, version } = await installLibraryBot(entry.source, entry.name)

    patchEntry(source, entry.name, {
      can_rollback: false,
      error: null,
      installed_profile: profile,
      installed_version: version,
      status: 'installed'
    })
    void refreshProfiles().catch(() => undefined)

    return true
  } catch (error) {
    notifyLibraryError(error, copy.installFailed(entry.name))

    return false
  } finally {
    setBusy(key, false)
  }
}

export async function updateEntry(source: LibrarySource, entry: LibraryEntry): Promise<boolean> {
  const key = entryKey(source, entry)
  const profile = entry.installed_profile

  if (!profile) {
    return false
  }

  setBusy(key, true)

  try {
    const { version } = await updateLibraryBot(profile)

    patchEntry(source, entry.name, { can_rollback: true, error: null, installed_version: version, status: 'installed' })
    void refreshProfiles().catch(() => undefined)

    return true
  } catch (error) {
    notifyLibraryError(error, copy.updateFailed(entry.name))

    return false
  } finally {
    setBusy(key, false)
  }
}

/** Restore the snapshot taken before the last update; the source's newer version becomes an update again. */
export async function rollbackEntry(source: LibrarySource, entry: LibraryEntry): Promise<boolean> {
  const key = entryKey(source, entry)
  const profile = entry.installed_profile

  if (!profile) {
    return false
  }

  setBusy(key, true)

  try {
    const { version } = await rollbackLibraryBot(profile)

    patchEntry(source, entry.name, {
      can_rollback: false,
      error: null,
      installed_version: version,
      status: 'update'
    })
    void refreshProfiles().catch(() => undefined)

    return true
  } catch (error) {
    notifyLibraryError(error, copy.rollbackFailed(entry.name))

    return false
  } finally {
    setBusy(key, false)
  }
}

/** Installs entries one after another (a failure does not stop the rest); returns how many went in. */
export async function installAll(source: LibrarySource, entries: LibraryEntry[]): Promise<number> {
  let installed = 0

  for (const entry of entries) {
    installed += (await installEntry(source, entry)) ? 1 : 0
  }

  return installed
}

/** Adopt the machine file's folder when localStorage lost it (a cleared profile, a fresh window). */
export async function hydrateLibraryRoot(): Promise<void> {
  if ($libraryRoot.get()) {
    return
  }

  let saved: SecondBrainRoot | null = null

  try {
    saved = await getSecondBrainRoot()
  } catch {
    saved = null
  }

  if (saved?.ok && saved.root) {
    setLibraryRoot(saved.root)
  }
}

/** The entries an install can offer: those not installed yet. */
export const installable = (entries: LibraryEntry[]): LibraryEntry[] => entries.filter(entry => entry.status === 'new')

/** Names offered by more than one source: a profile name is unique, so neither can install until one is renamed. */
export function duplicateNames(listings: SourceListing[]): ReadonlySet<string> {
  const counts = new Map<string, number>()

  for (const { state } of listings) {
    if (state.status !== 'ready') {
      continue
    }

    for (const entry of state.entries) {
      counts.set(entry.name, (counts.get(entry.name) ?? 0) + 1)
    }
  }

  return new Set([...counts].filter(([, count]) => count > 1).map(([name]) => name))
}
