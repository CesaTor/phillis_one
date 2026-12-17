import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { setApiRequestConnection, setApiRequestProfile } from '@/api/client'

import { HivePage } from './page'

const api = vi.hoisted(() => ({
  getEnvVars: vi.fn(),
  getGlobalModelOptions: vi.fn(),
  setEnvVar: vi.fn(),
  setMainModelAssignment: vi.fn(),
  validateProviderCredential: vi.fn()
}))

vi.mock('@/api/config', () => api)
vi.mock('@/api/models', () => api)
vi.mock('@/store/model-assignment', () => api)
vi.mock('@/i18n', () => ({ useI18n: () => ({ locale: 'it' }) }))

const ALPHA = { connectionId: 'local', profile: 'alpha' }
const BETA = { connectionId: 'ssh:box', profile: 'beta' }

function mount() {
  const queryClient = new QueryClient()

  render(
    <QueryClientProvider client={queryClient}>
      <HivePage />
    </QueryClientProvider>
  )
}

afterEach(() => {
  vi.resetAllMocks()
  vi.unstubAllEnvs()
  setApiRequestConnection(null)
  setApiRequestProfile(null)
})

it('keeps a rejected key out of storage, then connects the active local profile with an approved model', async () => {
  vi.stubEnv('HERMES_DISTRIBUTION', 'reagent')
  setApiRequestConnection(ALPHA.connectionId)
  setApiRequestProfile(ALPHA.profile)
  api.getEnvVars.mockResolvedValue({})
  api.validateProviderCredential.mockResolvedValueOnce({ reachable: true, ok: false })
  mount()

  await screen.findByText('Hive non è ancora collegato.')
  fireEvent.change(screen.getByLabelText('Chiave Hive'), { target: { value: 'test-invalid' } })
  fireEvent.click(screen.getByRole('button', { name: 'Collega Hive' }))
  expect((await screen.findByRole('alert')).textContent).toContain('Hive non ha accettato la chiave')
  await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Collega Hive' }).disabled).toBe(false))
  expect(api.setEnvVar).not.toHaveBeenCalled()
  expect(api.validateProviderCredential).toHaveBeenCalledWith('REQURV_HIVE_API_KEY', 'test-invalid', undefined, ALPHA)

  api.validateProviderCredential.mockResolvedValue({ reachable: true, ok: true })
  api.setEnvVar.mockImplementation(async () => {
    api.getEnvVars.mockResolvedValue({ REQURV_HIVE_API_KEY: { is_set: true } })
    return { ok: true }
  })
  api.getGlobalModelOptions
    .mockResolvedValueOnce({ provider: 'nous', model: 'old', providers: [
      { slug: 'nous', models: ['old'] }, { slug: 'requrv-hive', models: ['requrv-giano', 'requrv-small-3.8'] }
    ] })
    .mockResolvedValue({ provider: 'requrv-hive', model: 'requrv-small-3.8' })
  fireEvent.change(screen.getByLabelText('Chiave Hive'), { target: { value: 'test-approved' } })
  fireEvent.click(screen.getByRole('button', { name: 'Collega Hive' }))

  await screen.findByText('Modello per le nuove chat: requrv-small-3.8')
  expect(api.setEnvVar).toHaveBeenCalledWith('REQURV_HIVE_API_KEY', 'test-approved', ALPHA, { providerSetup: true })
  expect(api.setMainModelAssignment).toHaveBeenCalledWith(
    { provider: 'requrv-hive', model: 'requrv-small-3.8' },
    ALPHA,
    { skipConfirmPrompt: true }
  )
  expect(screen.getByLabelText<HTMLInputElement>('Nuova chiave Hive').value).toBe('')
})

it('reads, probes and assigns the model on the active remote backend, never the launch home', async () => {
  vi.stubEnv('HERMES_DISTRIBUTION', 'reagent')
  setApiRequestConnection(BETA.connectionId)
  setApiRequestProfile(BETA.profile)
  api.getEnvVars.mockResolvedValue({})
  api.validateProviderCredential.mockResolvedValue({ reachable: true, ok: true })
  api.setEnvVar.mockImplementation(async () => {
    api.getEnvVars.mockResolvedValue({ REQURV_HIVE_API_KEY: { is_set: true } })
    return { ok: true }
  })
  api.getGlobalModelOptions
    .mockResolvedValueOnce({ provider: 'nous', model: 'old', providers: [
      { slug: 'requrv-hive', models: ['requrv-giano', 'requrv-small-3.8'] }
    ] })
    .mockResolvedValue({ provider: 'requrv-hive', model: 'requrv-small-3.8' })
  mount()

  await screen.findByText('Hive non è ancora collegato.')
  expect(api.getEnvVars).toHaveBeenCalledWith(BETA)
  fireEvent.change(screen.getByLabelText('Chiave Hive'), { target: { value: 'remote-key' } })
  fireEvent.click(screen.getByRole('button', { name: 'Collega Hive' }))

  await screen.findByText('Modello per le nuove chat: requrv-small-3.8')
  expect(api.validateProviderCredential).toHaveBeenCalledWith('REQURV_HIVE_API_KEY', 'remote-key', undefined, BETA)
  expect(api.setEnvVar).toHaveBeenCalledWith('REQURV_HIVE_API_KEY', 'remote-key', BETA, { providerSetup: true })
  expect(api.setMainModelAssignment).toHaveBeenCalledWith(
    { provider: 'requrv-hive', model: 'requrv-small-3.8' },
    BETA,
    { skipConfirmPrompt: true }
  )
  expect(api.getEnvVars.mock.calls.some(([scope]) => scope.connectionId === 'local')).toBe(false)
})

it('finishes a submit on the owner that started it when the window switches agent mid-probe', async () => {
  vi.stubEnv('HERMES_DISTRIBUTION', 'reagent')
  setApiRequestConnection(ALPHA.connectionId)
  setApiRequestProfile(ALPHA.profile)
  api.getEnvVars.mockResolvedValue({})
  let answer!: (probe: { ok: boolean; reachable: boolean }) => void
  api.validateProviderCredential.mockReturnValue(new Promise(resolve => (answer = resolve)))
  api.setEnvVar.mockResolvedValue({ ok: true })
  api.getGlobalModelOptions.mockResolvedValue({ provider: 'nous', model: 'old', providers: [
    { slug: 'requrv-hive', models: ['requrv-small-3.8'] }
  ] })
  mount()

  await screen.findByText('Hive non è ancora collegato.')
  fireEvent.change(screen.getByLabelText('Chiave Hive'), { target: { value: 'typed-for-alpha' } })
  fireEvent.click(screen.getByRole('button', { name: 'Collega Hive' }))
  await waitFor(() => expect(api.validateProviderCredential).toHaveBeenCalledTimes(1))

  act(() => {
    setApiRequestConnection(BETA.connectionId)
    setApiRequestProfile(BETA.profile)
  })
  await waitFor(() => expect(api.getEnvVars).toHaveBeenLastCalledWith(BETA))
  answer({ reachable: true, ok: true })

  await waitFor(() => expect(api.setMainModelAssignment).toHaveBeenCalledTimes(1))
  // Save and assignment landed where the submit started, not on the agent now on screen.
  expect(api.setEnvVar).toHaveBeenCalledWith('REQURV_HIVE_API_KEY', 'typed-for-alpha', ALPHA, { providerSetup: true })
  expect(api.setMainModelAssignment).toHaveBeenCalledWith(
    { provider: 'requrv-hive', model: 'requrv-small-3.8' },
    ALPHA,
    { skipConfirmPrompt: true }
  )
  // ...and the key typed for that agent never became the next agent's draft.
  expect(screen.getByLabelText<HTMLInputElement>('Chiave Hive').value).toBe('')
})

it("keeps a refused key on the owner it was typed for, out of the next agent's form", async () => {
  vi.stubEnv('HERMES_DISTRIBUTION', 'reagent')
  setApiRequestConnection(ALPHA.connectionId)
  setApiRequestProfile(ALPHA.profile)
  api.getEnvVars.mockResolvedValue({})
  let answer!: (probe: { ok: boolean; reachable: boolean }) => void
  api.validateProviderCredential.mockReturnValue(new Promise(resolve => (answer = resolve)))
  mount()

  await screen.findByText('Hive non è ancora collegato.')
  fireEvent.change(screen.getByLabelText('Chiave Hive'), { target: { value: 'typed-for-alpha' } })
  fireEvent.click(screen.getByRole('button', { name: 'Collega Hive' }))
  await waitFor(() => expect(api.validateProviderCredential).toHaveBeenCalledTimes(1))

  act(() => {
    setApiRequestConnection(BETA.connectionId)
    setApiRequestProfile(BETA.profile)
  })
  await waitFor(() => expect(api.getEnvVars).toHaveBeenLastCalledWith(BETA))
  answer({ reachable: true, ok: false })

  await waitFor(() => expect(screen.queryByText('Connessione a Hive in corso…')).toBeNull())
  // The refused probe reports on the agent it was typed for, not on the one now on screen.
  expect(screen.queryByRole('alert')).toBeNull()
  expect(api.setEnvVar).not.toHaveBeenCalled()
  expect(screen.getByLabelText<HTMLInputElement>('Chiave Hive').value).toBe('')
})
