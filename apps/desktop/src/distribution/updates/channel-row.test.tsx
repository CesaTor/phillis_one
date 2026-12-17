import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { atom } from 'nanostores'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/distribution', () => ({
  releaseRepository: () => 'CesaTor/phillis_one'
}))

vi.mock('@/store/updates', () => ({
  $desktopVersion: atom(null)
}))

const openExternalLink = vi.hoisted(() => vi.fn())

vi.mock('@/lib/external-link', () => ({
  openExternalLink: (url: string) => openExternalLink(url)
}))

import { $desktopVersion } from '@/store/updates'

import { ProductReleaseChannelRow } from './channel-row'
import { clearProductReleaseCache } from './releases'

const STABLE_URL = 'https://github.com/CesaTor/phillis_one/releases/tag/v2.0.21'
const PRERELEASE_URL = 'https://github.com/CesaTor/phillis_one/releases/tag/v2.1.0'
const NEXT_STABLE_URL = 'https://github.com/CesaTor/phillis_one/releases/tag/v2.1.1'

const releases = [
  {
    tag_name: 'v2.1.0',
    prerelease: true,
    draft: false,
    html_url: PRERELEASE_URL
  },
  {
    tag_name: 'v2.4.0-rc.1',
    prerelease: false,
    draft: false,
    html_url: 'https://github.com/CesaTor/phillis_one/releases/tag/v2.4.0-rc.1'
  },
  {
    tag_name: 'v2.0.21',
    prerelease: false,
    draft: false,
    html_url: STABLE_URL
  }
]

const stableUpdates = [
  ...releases,
  {
    tag_name: 'v2.1.1',
    prerelease: false,
    draft: false,
    html_url: NEXT_STABLE_URL
  }
]

function mockFetch(rows: unknown[] | Error) {
  const fetchMock = vi.fn(async (_input: unknown) => {
    if (rows instanceof Error) {
      throw rows
    }

    return {
      ok: true,
      json: async () => rows
    }
  })

  vi.stubGlobal('fetch', fetchMock)

  return fetchMock
}

describe('ProductReleaseChannelRow', () => {
  afterEach(() => {
    delete (window as unknown as { hermesDesktop?: unknown }).hermesDesktop
  })

  beforeEach(() => {
    clearProductReleaseCache()
    ;($desktopVersion as unknown as { set: (value: unknown) => void }).set({ appVersion: '2.1.2' })
    openExternalLink.mockClear()
  })

  it('shows the latest stable release and does not call an older one an update', async () => {
    const fetchMock = mockFetch(releases)
    render(<ProductReleaseChannelRow />)

    expect(await screen.findByText('Aggiornamenti ReQurv One')).toBeTruthy()
    expect(await screen.findByText(/la release più recente è v2\.0\.21/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Aggiorna' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Apri release' })).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.github.com/repos/CesaTor/phillis_one/releases?per_page=50')
  })

  it('ignores pre-releases', async () => {
    mockFetch(releases)
    ;($desktopVersion as unknown as { set: (value: unknown) => void }).set({ appVersion: '2.0.21' })
    render(<ProductReleaseChannelRow />)

    await screen.findByText(/la release più recente è v2\.0\.21/)
    expect(screen.queryByRole('button', { name: 'Aggiorna' })).toBeNull()
  })

  it('does not claim the install is current when its version is unknown', async () => {
    mockFetch(releases)
    ;($desktopVersion as unknown as { set: (value: unknown) => void }).set({})
    render(<ProductReleaseChannelRow />)

    expect(await screen.findByText('Versione installata non disponibile.')).toBeTruthy()
    expect(screen.queryByText(/Aggiornato:/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Aggiorna' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Apri release' })).toBeTruthy()
  })

  it('reports when no stable release is published', async () => {
    mockFetch(releases.filter(row => row.prerelease))
    render(<ProductReleaseChannelRow />)

    expect(await screen.findByText('Nessuna release stabile pubblicata su questo repository.')).toBeTruthy()
  })

  it('shows a failed check without claiming the install is current', async () => {
    mockFetch(new Error('GitHub answered 403'))
    render(<ProductReleaseChannelRow />)

    expect(await screen.findByText(/Controllo non riuscito: GitHub answered 403/)).toBeTruthy()
    expect(screen.queryByText(/Aggiornato:/)).toBeNull()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Controlla ora' })).toBeTruthy())
  })

  it('keeps the last known release when a later check fails', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => releases })
      .mockRejectedValueOnce(new Error('rate limit'))
    vi.stubGlobal('fetch', fetchMock)
    render(<ProductReleaseChannelRow />)

    await screen.findByText(/la release più recente è v2\.0\.21/)
    fireEvent.click(screen.getByRole('button', { name: 'Controlla ora' }))
    expect(await screen.findByText(/Controllo non riuscito: rate limit/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Apri release' })).toBeTruthy()
  })

  it('applies the available release from the UI through the desktop bridge', async () => {
    mockFetch(stableUpdates)
    const apply = vi.fn(async () => ({ ok: true, restarting: true }))
    const onProgress = vi.fn(() => () => {})
    ;(window as unknown as { hermesDesktop: unknown }).hermesDesktop = { productUpdate: { apply, onProgress } }
    ;($desktopVersion as unknown as { set: (value: unknown) => void }).set({ appVersion: '2.0.21' })

    render(<ProductReleaseChannelRow />)
    await screen.findByText(/Aggiornamento disponibile: v2\.1\.1/)

    fireEvent.click(await screen.findByRole('button', { name: 'Aggiorna' }))

    await waitFor(() => expect(apply).toHaveBeenCalledWith({ tag: 'v2.1.1', version: '2.1.1' }))
    expect(await screen.findByText(/Aggiornamento pronto/)).toBeTruthy()
    expect(onProgress).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Apri release' }))
    expect(openExternalLink).toHaveBeenCalledWith(NEXT_STABLE_URL)
  })

  it('shows why an apply was refused instead of pretending it updated', async () => {
    mockFetch(stableUpdates)
    const apply = vi.fn(async () => ({
      ok: false,
      error: 'checksum-mismatch',
      message: 'Il pacchetto scaricato non corrisponde alla release.'
    }))
    ;(window as unknown as { hermesDesktop: unknown }).hermesDesktop = {
      productUpdate: { apply, onProgress: () => () => {} }
    }
    ;($desktopVersion as unknown as { set: (value: unknown) => void }).set({ appVersion: '2.0.21' })

    render(<ProductReleaseChannelRow />)
    await screen.findByText(/Aggiornamento disponibile: v2\.1\.1/)
    fireEvent.click(await screen.findByRole('button', { name: 'Aggiorna' }))

    expect(
      await screen.findByText(/Aggiornamento non riuscito: Il pacchetto scaricato non corrisponde alla release\./)
    ).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Aggiorna' })).toBeTruthy()
  })
})
