// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { createPluginContext } from '@/contrib/plugin'

import { KnowledgeBaseSettings } from './plugin'

afterEach(cleanup)

it('takes only a picked KB, names the folders instead of printing paths, and keeps them read-only', async () => {
  const state = { connection: {}, results: [], checking: false }
  const saved = {
    ...state,
    connection: { kb: '/test/KB', operator: 'martina', departments: ['vendite'], roots: ['/test/KB/Reparto'] }
  }
  const rest = vi.fn(async (path: string, opts?: { body?: { path: string } }) => {
    if (path === '/state') {
      return state
    }
    if (path === '/connect') {
      return opts?.body?.path === '/test/KB'
        ? { ...saved, report: { valid: true, errors: [], warnings: [] } }
        : { ...saved, report: { valid: false, errors: ['Nessun reparto trovato'], warnings: [] } }
    }
    throw new Error(`Unexpected request: ${path}`)
  })
  const ctx = createPluginContext('hermes-kb')
  const pick = (path: string) => ({ ok: true as const, folder: { id: path, path, name: 'KB' } })
  const requestFolder = vi.fn().mockResolvedValueOnce(pick('/test/KB')).mockResolvedValueOnce(pick('/test/Altra'))
  render(
    <KnowledgeBaseSettings ctx={{ ...ctx, rest: rest as typeof ctx.rest, files: { ...ctx.files, requestFolder } }} />
  )

  fireEvent.click(await screen.findByRole('button', { name: 'Scegli cartella KB…' }))
  // A good folder says nothing: the report only speaks when something needs attention.
  expect(await screen.findByText('martina')).toBeTruthy()
  expect(screen.queryByText('Cartelle valide')).toBeNull()
  expect(screen.getByText('vendite')).toBeTruthy()
  // The folder is named, never printed: no absolute path anywhere on the page.
  expect(screen.getByText('KB')).toBeTruthy()
  expect(screen.queryByText('/test/KB')).toBeNull()
  expect(screen.queryByText('/test/KB/Reparto')).toBeNull()
  expect(screen.queryByRole('textbox')).toBeNull()
  expect(rest.mock.calls[1]).toEqual(['/connect', { method: 'POST', body: { path: '/test/KB' } }])

  fireEvent.click(screen.getByRole('button', { name: 'Cambia cartella KB…' }))
  expect(await screen.findByText('Nessun reparto trovato')).toBeTruthy()
  // The rejected replacement changes nothing: the saved link is still the old folder, by name.
  expect(screen.getByText('KB')).toBeTruthy()
  expect(screen.queryByText('/test/Altra')).toBeNull()
})
