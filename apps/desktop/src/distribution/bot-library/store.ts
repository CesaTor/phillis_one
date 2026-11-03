import { atom } from 'nanostores'

import { Codecs, persistentAtom } from '@/lib/persisted'

// What this install knows about the organization's bot library. Install-global on purpose (one
// person, one organization per ReAgent install), not profile-scoped: it decides which library the
// Bots pane reads, and the bots are the profiles.

/** The organization's synced folder (Drive/Nextcloud), chosen once with the native folder picker. */
export const $libraryRoot = persistentAtom<null | string>('hermes.desktop.reagent.library-root', null, Codecs.nullableText)

/** The person went on without a library on first run (no folder to point at). Settings still offers it. */
export const $libraryOnboardingSkipped = persistentAtom('hermes.desktop.reagent.library-skipped', false, Codecs.bool)

/** The first-run library setup finished (or its bot list was declined): never ask again. */
export const $libraryOnboardingDone = persistentAtom('hermes.desktop.reagent.library-done', false, Codecs.bool)

export function setLibraryRoot(root: null | string): void {
  $libraryRoot.set(root)
}

export function skipLibraryOnboarding(): void {
  $libraryOnboardingSkipped.set(true)
}

export function finishLibraryOnboarding(): void {
  $libraryOnboardingDone.set(true)
}

/** The Bots pane hides nothing: every installed bot belongs to the person, whatever area listed it. */
export const $noHiddenBots = atom<ReadonlySet<string>>(new Set())
