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
    if (path === '/validate') {
      return opts?.body?.path === '/test/KB'
        ? { valid: true, connection: {}, departments: [], bots: [], errors: [], warnings: [] }
        : { valid: false, connection: {}, departments: [], bots: [], errors: ['Nessun reparto trovato'], warnings: [] }
    }
    if (path === '/connect') {
      return { ...saved, report: { valid: true, errors: [], warnings: [] } }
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
  expect(rest.mock.calls[2]).toEqual(['/connect', { method: 'POST', body: { path: '/test/KB' } }])

  fireEvent.click(screen.getByRole('button', { name: 'Cambia cartella KB…' }))
  expect(await screen.findByText('Nessun reparto trovato')).toBeTruthy()
  // The rejected replacement changes nothing: the saved link is still the old folder, by name.
  expect(screen.getByText('KB')).toBeTruthy()
  expect(screen.queryByText('/test/Altra')).toBeNull()
})

it('reads an IT tree, lets the admin pick a user, and applies only after confirmation', async () => {
  const state = { connection: {}, results: [], checking: false }
  const applied = {
    ...state,
    connection: { kb: '/tmp/requrv-one-kb-views/cesare', operator: 'cesare', departments: ['sviluppo-it'] }
  }
  const rest = vi.fn(async (path: string, opts?: { body?: { path: string; operator?: string } }) => {
    if (path === '/state') {
      return state
    }
    if (path === '/validate') {
      return {
        valid: true,
        mode: 'it',
        connection: {},
        departments: ['sviluppo-it', 'commerciale'],
        bots: ['sviluppo-it', 'commerciale'],
        operators: [
          { id: 'cesare', departments: ['sviluppo-it'], bots: ['sviluppo-it'], deposit: true },
          { id: 'antonella', departments: ['commerciale'], bots: ['commerciale'], deposit: true }
        ],
        errors: [],
        warnings: []
      }
    }
    if (path === '/apply') {
      expect(opts?.body).toEqual({ path: '/test/KB', operator: 'antonella' })
      return { ...applied, report: { valid: true, errors: [], warnings: [] } }
    }
    throw new Error(`Unexpected request: ${path}`)
  })
  const ctx = createPluginContext('hermes-kb')
  const requestFolder = vi.fn().mockResolvedValue({ ok: true as const, folder: { id: '/test/KB', path: '/test/KB', name: 'KB' } })
  render(
    <KnowledgeBaseSettings ctx={{ ...ctx, rest: rest as typeof ctx.rest, files: { ...ctx.files, requestFolder } }} />
  )

  fireEvent.click(await screen.findByRole('button', { name: 'Scegli cartella KB…' }))
  expect(await screen.findByText('Vista IT rilevata')).toBeTruthy()
  expect(screen.getByLabelText('Utente')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Controlla e allinea bot' })).toBeNull()

  fireEvent.change(screen.getByLabelText('Utente'), { target: { value: 'antonella' } })
  fireEvent.click(screen.getByRole('button', { name: 'Applica' }))

  expect(await screen.findByText('antonella')).toBeTruthy()
  expect(screen.queryByText('Vista IT rilevata')).toBeNull()
  expect(rest.mock.calls.some(([path]) => path === '/apply')).toBe(true)
})
