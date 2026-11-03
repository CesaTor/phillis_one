import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { LibraryAllowlist, LibraryEntry } from './api'
import { libraryEntry, mockApi } from './test-support'

vi.mock('@/store/notifications', () => ({ notifyError: vi.fn() }))
vi.mock('@/store/profile', () => ({ refreshProfiles: vi.fn(async () => []) }))

const LOCAL = '/Drive/Org/Biblioteca agenti'

const ENTRIES: LibraryEntry[] = [
  libraryEntry({
    description: 'Drafts proposals',
    env_requires: [
      { description: 'CRM access', name: 'CRM_TOKEN', required: true },
      { description: 'Slack', name: 'SLACK_TOKEN', required: false }
    ],
    has_cron: true,
    name: 'proposals',
    skills: ['crm-lookup', 'pdf-export']
  }),
  libraryEntry({
    installed_profile: 'quotes',
    installed_version: '1.0',
    name: 'quotes',
    status: 'update',
    version: '1.1'
  }),
  libraryEntry({ can_rollback: true, installed_profile: 'archive', installed_version: '1.0', name: 'archive', status: 'installed' })
]

const allowlist: LibraryAllowlist = { areas: ['06-HR'], configured: true, missing: [], unreadable: [] }

const listing = (entries: LibraryEntry[], scan: LibraryAllowlist = allowlist) => ({
  allowlist: scan,
  entries,
  source: LOCAL
})

async function renderView() {
  const { $libraryRoot } = await import('./store')

  $libraryRoot.set('/Drive/Org')

  const { BotLibraryView } = await import('./library-view')

  render(<BotLibraryView />)
}

beforeEach(() => {
  vi.resetModules()
  vi.stubEnv('HERMES_DISTRIBUTION', 'reagent')
})

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  window.localStorage.clear()
  Reflect.deleteProperty(window, 'hermesDesktop')
})

describe('the Bot Library view', () => {
  it('lists the organization library with a status chip per bot', async () => {
    mockApi(() => listing(ENTRIES))
    await renderView()

    expect(await screen.findByText('proposals')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Organization bots' })).toBeTruthy()
    expect(screen.getByText('New')).toBeTruthy()
    expect(screen.getByText('Update available')).toBeTruthy()
    expect(screen.getByText('Installed')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Install' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Update' })).toHaveLength(1)
  })

  it('shows skills, scheduled jobs and the credentials an entry needs before it is installed', async () => {
    mockApi(() => listing(ENTRIES))
    await renderView()

    const row = (await screen.findByText('proposals')).closest('li') as HTMLElement

    expect(within(row).getByText('crm-lookup, pdf-export')).toBeTruthy()
    expect(within(row).getByText('Yes')).toBeTruthy()
    expect(
      within(row).getByText('This bot ships scheduled jobs; ReAgent installs it without them.')
    ).toBeTruthy()
    expect(within(row).getByText('CRM_TOKEN (required), SLACK_TOKEN (optional)')).toBeTruthy()
  })

  it('installs an entry and flips it to installed', async () => {
    const api = mockApi(request =>
      request.path.startsWith('/api/bot-library?') ? listing(ENTRIES) : { profile: 'proposals', version: '1.0' }
    )

    await renderView()
    fireEvent.click(await screen.findByRole('button', { name: 'Install' }))

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Install' })).toBeNull())
    expect(api).toHaveBeenCalledWith(
      expect.objectContaining({ body: { name: 'proposals', source: `${LOCAL}/proposals` }, path: '/api/bot-library/install' })
    )
    expect(screen.getAllByText('Installed')).toHaveLength(2)
  })

  it('offers a rollback for an installed bot with a previous version', async () => {
    const api = mockApi(request =>
      request.path.startsWith('/api/bot-library?') ? listing(ENTRIES) : { profile: 'archive', version: '0.9' }
    )

    await renderView()
    fireEvent.click(await screen.findByRole('button', { name: 'Roll back' }))

    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        expect.objectContaining({ body: { profile: 'archive' }, path: '/api/bot-library/rollback' })
      )
    )
    expect(await screen.findAllByRole('button', { name: 'Update' })).toHaveLength(2)
  })

  it('says when no area folder exists, and still shows every bot', async () => {
    mockApi(() => listing(ENTRIES, { areas: [], configured: false, missing: [], unreadable: [] }))
    await renderView()

    expect(await screen.findByText('No area folder exists yet: showing every bot in the library.')).toBeTruthy()
    expect(screen.getByText('proposals')).toBeTruthy()
  })

  it('says when the allowlists enable nothing, with the area list', async () => {
    mockApi(() => listing([], { areas: ['06-HR'], configured: true, missing: [], unreadable: [] }))
    await renderView()

    expect(await screen.findByText('No bots are enabled for your areas yet.')).toBeTruthy()
  })

  it('reports a name an area lists but the library does not have', async () => {
    mockApi(() => listing(ENTRIES, { areas: ['06-HR'], configured: true, missing: ['ghost'], unreadable: [] }))
    await renderView()

    expect(await screen.findByText('Listed but not in the library: ghost.')).toBeTruthy()
  })

  it('shows the backend sentence, not the bridge wrapper, when the organization folder cannot be read', async () => {
    mockApi(() => {
      throw new Error('Error invoking remote method \'hermes:api\': Error: 400: {"detail":"That folder has no bots."}')
    })
    await renderView()

    expect(await screen.findByText('Could not read Organization bots: That folder has no bots.')).toBeTruthy()
    expect(screen.queryByText(/Error invoking/)).toBeNull()
  })
})
