import { selectDesktopPaths } from '@/lib/desktop-fs'

import { setSecondBrainRoot } from './api'
import { copy } from './copy'
import { plainError } from './errors'

/** The native folder picker (the same one project folders use); null when cancelled. */
export async function pickLibraryFolder(current: null | string): Promise<null | string> {
  const [picked] = await selectDesktopPaths({
    defaultPath: current ?? undefined,
    directories: true,
    title: copy.chooseLibraryFolder
  })

  return picked ?? null
}

/** A chosen folder, or the backend's sentence explaining why it is not the organization root. */
export type PickedLibrary = { error: string } | { root: string }

/**
 * Picks the organization folder and asks the backend to validate + save it for this PC.
 *
 * The machine file is the authority (``~/.reagent/second-brain.yaml``); the renderer only keeps a
 * cached copy for its screens. A refusal (no ``Biblioteca-Agenti/``, an area folder, online-only
 * files) comes back as a plain sentence, never a bridge wrapper.
 */
export async function validateAndPickLibraryFolder(current: null | string): Promise<null | PickedLibrary> {
  const picked = await pickLibraryFolder(current)

  if (!picked) {
    return null
  }

  try {
    const saved = await setSecondBrainRoot(picked)

    return { root: saved.root ?? picked }
  } catch (error) {
    return { error: plainError(error) }
  }
}
