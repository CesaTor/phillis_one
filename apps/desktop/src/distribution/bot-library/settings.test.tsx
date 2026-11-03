import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { filterSettingsNav, settingsViewAllowed } from '..'

import { mockApi } from './test-support'

const selectDesktopPaths = vi.fn()

vi.mock('@/lib/desktop-fs', () => ({ selectDesktopPaths }))
vi.mock('@/store/notifications', () => ({ notifyError: vi.fn() }))
vi.mock('@/store/profile', () => ({ refreshProfiles: vi.fn(async () => []) }))

const listing = { allowlist: null, entries: [], source: '' }

beforeEach(() => {
  vi.resetModules()
  vi.stubEnv('HERMES_DISTRIBUTION', 'reagent')
  mockApi(request =>
    request.path === '/api/second-brain/root'
      ? { ok: true, problems: [], root: '/Drive/Org', warnings: [] }
      : listing
  )
})

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  window.localStorage.clear()
  selectDesktopPaths.mockReset()
  Reflect.deleteProperty(window, 'hermesDesktop')
})

describe('Settings ▸ Bot Library', () => {
  it('chooses the organization folder and saves it as the machine root', async () => {
    selectDesktopPaths.mockResolvedValue(['/Drive/Org'])

    const { $libraryRoot } = await import('./store')
    const { BotLibrarySettings } = await import('./settings')

    render(<BotLibrarySettings />)
    fireEvent.click(screen.getByRole('button', { name: 'Choose folder…' }))

    await waitFor(() => expect($libraryRoot.get()).toBe('/Drive/Org'))
    expect(selectDesktopPaths).toHaveBeenCalledWith(expect.objectContaining({ directories: true }))
  })

  it('shows the backend sentence and keeps the current folder when the pick is not the organization root', async () => {
    selectDesktopPaths.mockResolvedValue(['/Drive/Wrong'])
    mockApi(request => {
      if (request.path === '/api/second-brain/root') {
        throw new Error('Error invoking remote method \'hermes:api\': Error: 400: {"detail":"That folder has no Biblioteca-Agenti/ folder."}')
      }

      return listing
    })

    const { $libraryRoot } = await import('./store')
    const { BotLibrarySettings } = await import('./settings')

    $libraryRoot.set(null)
    render(<BotLibrarySettings />)
    fireEvent.click(screen.getByRole('button', { name: 'Choose folder…' }))

    expect(await screen.findByText('That folder has no Biblioteca-Agenti/ folder.')).toBeTruthy()
    expect($libraryRoot.get()).toBeNull()
  })
})

describe('the Bot Library settings group', () => {
  it('is in the ReAgent nav, allowlisted, and nowhere in upstream Hermes', async () => {
    const { BOT_LIBRARY_VIEW, botLibraryNavGroups, botLibrarySettingsViews } = await import('./settings-nav')
    const open = vi.fn()

    const groups = botLibraryNavGroups('about', open)

    expect(botLibrarySettingsViews()).toEqual([BOT_LIBRARY_VIEW])
    expect(filterSettingsNav(groups).map(group => group.id)).toEqual([BOT_LIBRARY_VIEW])
    expect(settingsViewAllowed(BOT_LIBRARY_VIEW)).toBe(true)

    groups[0].onSelect()
    expect(open).toHaveBeenCalledWith(BOT_LIBRARY_VIEW)

    vi.stubEnv('HERMES_DISTRIBUTION', '')
    expect(botLibraryNavGroups('about', open)).toEqual([])
    expect(botLibrarySettingsViews()).toEqual([])
  })
})
