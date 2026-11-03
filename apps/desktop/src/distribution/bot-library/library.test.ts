import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { LibraryEntry } from './api'
import type { LibrarySource } from './folders'
import { libraryEntry, mockApi } from './test-support'

const notifyError = vi.fn()
const refreshProfiles = vi.fn(async () => [])

vi.mock('@/store/notifications', () => ({ notifyError }))
vi.mock('@/store/profile', () => ({ refreshProfiles }))

const local: LibrarySource = {
  kind: 'local',
  label: 'Organization bots',
  location: '/Drive/Org/Biblioteca agenti',
  organizationRoot: '/Drive/Org'
}

const catalog: LibrarySource = {
  kind: 'catalog',
  label: 'Standard bots',
  location: 'https://github.com/ReQurv/reagent-bots'
}

const listing = (entries: LibraryEntry[]) => ({ allowlist: null, entries, source: 'x' })

beforeEach(() => {
  vi.resetModules()
})

afterEach(() => {
  Reflect.deleteProperty(window, 'hermesDesktop')
  window.localStorage.clear()
  notifyError.mockReset()
})

describe('the library listings', () => {
  it('lists every source; one that fails shows its own error and leaves the others', async () => {
    mockApi(request => {
      if (request.path.includes('github.com')) {
        throw new Error('offline')
      }

      return listing([libraryEntry()])
    })

    const { $listings, loadLibrary } = await import('./library')

    await loadLibrary([local, catalog])

    expect($listings.get().map(item => item.state.status)).toEqual(['ready', 'error'])
  })

  it('asks the local source with its organization root, and marks a successful install', async () => {
    const api = mockApi(request =>
      request.path.startsWith('/api/bot-library?') ? listing([libraryEntry()]) : { profile: 'proposals', version: '1.0' }
    )

    const { $listings, installEntry, loadLibrary } = await import('./library')

    await loadLibrary([local])

    expect(api).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/bot-library?source=%2FDrive%2FOrg%2FBiblioteca%20agenti&organization_root=%2FDrive%2FOrg'
      })
    )

    const entry = ($listings.get()[0].state as { entries: LibraryEntry[] }).entries[0]

    await expect(installEntry(local, entry)).resolves.toBe(true)

    expect(api).toHaveBeenLastCalledWith(
      expect.objectContaining({ body: { name: 'proposals', source: entry.source }, path: '/api/bot-library/install' })
    )
    expect(($listings.get()[0].state as { entries: LibraryEntry[] }).entries[0]).toMatchObject({
      can_rollback: false,
      installed_profile: 'proposals',
      status: 'installed'
    })
    expect(refreshProfiles).toHaveBeenCalled()
  })

  it('asks the standard catalog without any organization root', async () => {
    const api = mockApi(() => listing([libraryEntry({ name: 'writer' })]))

    const { loadLibrary } = await import('./library')

    await loadLibrary([catalog])

    expect(api).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/api/bot-library?source=https%3A%2F%2Fgithub.com%2FReQurv%2Freagent-bots' })
    )
  })

  it('updates an installed bot by its profile', async () => {
    const api = mockApi(request =>
      request.path.startsWith('/api/bot-library?')
        ? listing([libraryEntry({ installed_profile: 'proposals', installed_version: '1.0', status: 'update', version: '1.1' })])
        : { from_version: '1.0', profile: 'proposals', version: '1.1' }
    )

    const { $listings, loadLibrary, updateEntry } = await import('./library')

    await loadLibrary([local])
    await updateEntry(local, ($listings.get()[0].state as { entries: LibraryEntry[] }).entries[0])

    expect(api).toHaveBeenLastCalledWith(expect.objectContaining({ body: { profile: 'proposals' }, path: '/api/bot-library/update' }))
    expect(($listings.get()[0].state as { entries: LibraryEntry[] }).entries[0]).toMatchObject({
      can_rollback: true,
      installed_version: '1.1',
      status: 'installed'
    })
  })

  it('says so and leaves the entry as it was when an install fails', async () => {
    mockApi(request => {
      if (request.path.startsWith('/api/bot-library?')) {
        return listing([libraryEntry()])
      }

      throw new Error('missing distribution.yaml')
    })

    const { $listings, installEntry, loadLibrary } = await import('./library')

    await loadLibrary([local])
    const entry = ($listings.get()[0].state as { entries: LibraryEntry[] }).entries[0]

    await expect(installEntry(local, entry)).resolves.toBe(false)

    expect(notifyError).toHaveBeenCalled()
    expect(($listings.get()[0].state as { entries: LibraryEntry[] }).entries[0]).toMatchObject({ status: 'new' })
  })

  it('flags a name offered by two sources: a profile name cannot be installed twice', async () => {
    mockApi(request =>
      request.path.includes('github.com')
        ? listing([libraryEntry({ name: 'shared', source: '/catalog/shared' })])
        : listing([libraryEntry({ name: 'shared' })])
    )

    const { $listings, duplicateNames, loadLibrary } = await import('./library')

    await loadLibrary([local, catalog])

    expect([...duplicateNames($listings.get())]).toEqual(['shared'])
  })

  it('rolls back an installed bot and turns the source version into an update', async () => {
    const api = mockApi(request =>
      request.path.startsWith('/api/bot-library?')
        ? listing([
            libraryEntry({
              can_rollback: true,
              installed_profile: 'proposals',
              installed_version: '1.1',
              name: 'proposals',
              status: 'installed',
              version: '1.1'
            })
          ])
        : { profile: 'proposals', version: '1.0' }
    )

    const { $listings, loadLibrary, rollbackEntry } = await import('./library')

    await loadLibrary([local])
    const entry = ($listings.get()[0].state as { entries: LibraryEntry[] }).entries[0]

    await expect(rollbackEntry(local, entry)).resolves.toBe(true)

    expect(api).toHaveBeenLastCalledWith(
      expect.objectContaining({ body: { profile: 'proposals' }, path: '/api/bot-library/rollback' })
    )
    expect(($listings.get()[0].state as { entries: LibraryEntry[] }).entries[0]).toMatchObject({
      can_rollback: false,
      installed_version: '1.0',
      status: 'update'
    })
  })
})
