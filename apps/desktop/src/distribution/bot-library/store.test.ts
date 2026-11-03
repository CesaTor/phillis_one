import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  $libraryOnboardingDone,
  $libraryOnboardingSkipped,
  $libraryRoot,
  finishLibraryOnboarding,
  setLibraryRoot,
  skipLibraryOnboarding
} from './store'

afterEach(() => {
  window.localStorage.clear()
})

describe('the library settings', () => {
  it('remembers the chosen organization folder across a restart', async () => {
    setLibraryRoot('/Drive/Org')

    expect($libraryRoot.get()).toBe('/Drive/Org')

    vi.resetModules()

    const fresh = await import('./store')

    expect(fresh.$libraryRoot.get()).toBe('/Drive/Org')
  })

  it('remembers that onboarding finished or was skipped', () => {
    finishLibraryOnboarding()
    expect($libraryOnboardingDone.get()).toBe(true)

    skipLibraryOnboarding()
    expect($libraryOnboardingSkipped.get()).toBe(true)
  })
})
