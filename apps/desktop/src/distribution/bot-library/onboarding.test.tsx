import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { atom } from 'nanostores'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { LibraryEntry } from './api'
import { libraryEntry, mockApi } from './test-support'

const selectDesktopPaths = vi.fn()
const $desktopOnboarding = atom({ configured: true as boolean | null })
const $onboardingSurfaceClear = atom(true)

vi.mock('@/lib/desktop-fs', () => ({ selectDesktopPaths }))
vi.mock('@/store/notifications', () => ({ notifyError: vi.fn() }))
vi.mock('@/store/onboarding', () => ({ $desktopOnboarding }))
vi.mock('@/store/onboarding-presence', () => ({ $onboardingSurfaceClear }))
vi.mock('@/store/profile', () => ({ refreshProfiles: vi.fn(async () => []) }))

const LOCAL = '/Drive/Org/Biblioteca agenti'

const ENTRIES: LibraryEntry[] = [
  libraryEntry({ name: 'proposals' }),
  libraryEntry({ name: 'quotes', source: `${LOCAL}/quotes` })
]

const allowlist = { areas: ['06-HR'], configured: true, missing: [], unreadable: [] }

const listing = (entries: LibraryEntry[]) => ({ allowlist, entries, source: LOCAL })

function apiFor(entries: LibraryEntry[] = ENTRIES) {
  return mockApi(request => {
    if (request.path === '/api/second-brain/root') {
      return request.method === 'POST'
        ? { ok: true, problems: [], root: '/Drive/Org', warnings: [] }
        : { ok: false, problems: ['No second-brain root is set.'], root: null, warnings: [] }
    }

    if (request.path.startsWith('/api/bot-library?')) {
      return listing(entries)
    }

    return { profile: (request.body as { name: string }).name, version: '1.0' }
  })
}

async function mount() {
  const { BotLibraryOnboarding } = await import('./onboarding')

  return render(<BotLibraryOnboarding />)
}

beforeEach(() => {
  vi.resetModules()
  vi.stubEnv('HERMES_DISTRIBUTION', 'reagent')
  $desktopOnboarding.set({ configured: true })
  $onboardingSurfaceClear.set(true)
})

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  window.localStorage.clear()
  selectDesktopPaths.mockReset()
  Reflect.deleteProperty(window, 'hermesDesktop')
})

describe('first-run library setup', () => {
  it('waits for provider setup, asks for the folder without one, and never exists in upstream Hermes', async () => {
    $desktopOnboarding.set({ configured: false })

    const { container } = await mount()

    expect(container.firstChild).toBeNull()

    cleanup()
    $desktopOnboarding.set({ configured: true })
    expect((await mount()).getByText('Find your bot library')).toBeTruthy()

    cleanup()
    vi.stubEnv('HERMES_DISTRIBUTION', '')
    expect((await mount()).container.firstChild).toBeNull()

    cleanup()
    vi.stubEnv('HERMES_DISTRIBUTION', 'reagent')

    const { $libraryOnboardingDone } = await import('./store')

    $libraryOnboardingDone.set(true)
    expect((await mount()).container.firstChild).toBeNull()
  })

  it('saves the picked folder as the machine root, then installs the ticked bots and finishes', async () => {
    selectDesktopPaths.mockResolvedValue(['/Drive/Org'])
    const api = apiFor()

    await mount()
    fireEvent.click(screen.getByRole('button', { name: 'Choose folder…' }))

    const boxes = await screen.findAllByRole('checkbox')

    expect(boxes).toHaveLength(2)
    expect(screen.getByText('proposals')).toBeTruthy()
    expect(screen.getByText('quotes')).toBeTruthy()

    fireEvent.click(boxes[1])
    fireEvent.click(screen.getByRole('button', { name: 'Install 1 bot' }))

    const { $libraryOnboardingDone, $libraryRoot } = await import('./store')

    await waitFor(() => expect($libraryOnboardingDone.get()).toBe(true))
    expect($libraryRoot.get()).toBe('/Drive/Org')

    const installed = api.mock.calls
      .map(([request]) => request)
      .filter(request => request.path === '/api/bot-library/install')
      .map(request => request.body)

    expect(installed).toEqual([{ name: 'proposals', source: `${LOCAL}/proposals` }])
    expect(api.mock.calls.some(([request]) => request.path === '/api/second-brain/root' && request.method === 'POST')).toBe(true)
  })

  it('refuses a folder the backend does not recognize and keeps asking', async () => {
    selectDesktopPaths.mockResolvedValue(['/Drive/Wrong'])
    mockApi(request => {
      if (request.path === '/api/second-brain/root') {
        throw new Error(
          'Error invoking remote method \'hermes:api\': Error: 400: {"detail":"/Drive/Wrong has no Biblioteca-Agenti/ folder — pick the organization root, not an area."}'
        )
      }

      return listing([])
    })

    await mount()
    fireEvent.click(screen.getByRole('button', { name: 'Choose folder…' }))

    expect(await screen.findByText(/has no Biblioteca-Agenti\/ folder/)).toBeTruthy()

    const { $libraryRoot } = await import('./store')

    expect($libraryRoot.get()).toBeNull()
  })

  it('adopts the machine root when the renderer store lost it', async () => {
    mockApi(request =>
      request.path === '/api/second-brain/root'
        ? { ok: true, problems: [], root: '/Drive/Org', warnings: [] }
        : listing(ENTRIES)
    )

    const { $libraryRoot } = await import('./store')

    expect($libraryRoot.get()).toBeNull()

    await mount()

    await waitFor(() => expect($libraryRoot.get()).toBe('/Drive/Org'))
  })

  it('lets a person with no library folder go on, and does not ask again', async () => {
    const { container } = await mount()

    fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }))

    await waitFor(() => expect(container.firstChild).toBeNull())
  })
})
