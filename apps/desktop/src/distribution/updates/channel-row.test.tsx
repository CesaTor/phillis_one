import { atom } from 'nanostores'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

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
import { clearProductReleaseCache } from './releases'
import { $productReleaseChannel, ProductReleaseChannelRow } from './channel-row'

const KEY = 'hermes.desktop.requrvReleaseChannel.v1'
const STABLE_URL = 'https://github.com/CesaTor/phillis_one/releases/tag/v2.0.21'
const CANARY_URL = 'https://github.com/CesaTor/phillis_one/releases/tag/v2.1.0'

const releases = [
  {
    tag_name: 'v2.1.0',
    prerelease: true,
    draft: false,
    published_at: '2026-12-15T09:15:35Z',
    html_url: CANARY_URL
  },
  {
    tag_name: 'v2.0.21',
    prerelease: false,
    draft: false,
    published_at: '2026-12-15T00:41:28Z',
    html_url: STABLE_URL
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
  beforeEach(() => {
    clearProductReleaseCache()
    window.localStorage.removeItem(KEY)
    $productReleaseChannel.set('stable')
    ;($desktopVersion as unknown as { set: (value: unknown) => void }).set({ appVersion: '2.1.2' })
    openExternalLink.mockClear()
  })

  it('defaults to stable and does not call an older public release an update', async () => {
    const fetchMock = mockFetch(releases)
    render(<ProductReleaseChannelRow />)

    expect(await screen.findByText('Aggiornamenti ReQurv One')).toBeTruthy()
    expect(await screen.findByText(/la release più recente del canale Stable è v2\.0\.21/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Apri release' })).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.github.com/repos/CesaTor/phillis_one/releases?per_page=50')
    expect(window.localStorage.getItem(KEY)).toBeNull()
  })

  it('keeps the canary choice and offers the pre-release', async () => {
    mockFetch(releases)
    ;($desktopVersion as unknown as { set: (value: unknown) => void }).set({ appVersion: '2.0.21' })
    render(<ProductReleaseChannelRow />)

    await screen.findByText(/la release più recente del canale Stable è v2\.0\.21/)
    fireEvent.click(screen.getByRole('button', { name: 'Canary' }))

    expect(await screen.findByText(/Aggiornamento disponibile: v2\.1\.0 \(Canary\)/)).toBeTruthy()
    expect(window.localStorage.getItem(KEY)).toBe('canary')

    fireEvent.click(screen.getByRole('button', { name: 'Apri release' }))
    expect(openExternalLink).toHaveBeenCalledWith(CANARY_URL)
  })

  it('shows a failed check without claiming the install is current', async () => {
    mockFetch(new Error('GitHub answered 403'))
    render(<ProductReleaseChannelRow />)

    expect(await screen.findByText(/Controllo non riuscito: GitHub answered 403/)).toBeTruthy()
    expect(screen.queryByText(/Aggiornato:/)).toBeNull()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Controlla ora' })).toBeTruthy())
  })
})
