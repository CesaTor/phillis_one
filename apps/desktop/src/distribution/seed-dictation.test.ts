// @vitest-environment jsdom
import { atom } from 'nanostores'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const getHermesConfigRecord = vi.fn()
const saveHermesConfigRecord = vi.fn()

vi.mock('@/api/config', () => ({ getHermesConfigRecord, saveHermesConfigRecord }))

vi.mock('@/hermes', () => ({
  getProfileSoul: vi.fn(async () => ({ content: '', exists: false })),
  renameProfile: vi.fn(async () => ({ name: 'default', ok: true, path: '/home' })),
  updateProfileSoul: vi.fn(async () => ({ ok: true }))
}))

vi.mock('@/store/profile', () => ({ $profiles: atom([]), refreshProfiles: vi.fn(async () => []) }))

vi.mock('@/distribution/hive/api', () => ({
  LAUNCH_HOME_SCOPE: {},
  ensureDefaultHiveModel: vi.fn(async () => 'requrv-small-3.8'),
  readHive: vi.fn(async () => ({ keySaved: true, model: 'requrv-small-3.8', models: [] }))
}))

vi.mock('@/store/onboarding', () => ({ enforceProductKeyGate: vi.fn(async () => false) }))

async function boot() {
  vi.stubEnv('HERMES_DISTRIBUTION', 'reagent')
  vi.resetModules()
  await import('./seed')
}

describe('dictation seed', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    saveHermesConfigRecord.mockResolvedValue({ ok: true })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
  })

  it('writes the product STT when the config answers with the stock defaults', async () => {
    // What GET /api/config really returns on a fresh install: enabled plus the default models
    // (local 'base', openai 'whisper-1') and no provider.
    getHermesConfigRecord.mockResolvedValue({
      model: { default: 'requrv-small-3.8' },
      stt: { enabled: true, local: { model: 'base' }, openai: { model: 'whisper-1' } }
    })

    await boot()

    await vi.waitFor(() => expect(saveHermesConfigRecord).toHaveBeenCalled())

    expect(saveHermesConfigRecord).toHaveBeenCalledWith({
      stt: {
        enabled: true,
        openai: {
          api_key: '${env:REQURV_HIVE_API_KEY}',
          base_url: 'https://hive.requrv.ai/api/v1',
          model: 'requrv-transcription'
        },
        prompt: expect.stringContaining('ReQurv'),
        provider: 'openai'
      }
    })
  })

  it('leaves a dictation provider the user already chose', async () => {
    getHermesConfigRecord.mockResolvedValue({
      stt: { enabled: true, provider: 'local', local: { model: 'large-v3' } }
    })

    await boot()

    await new Promise(resolve => setTimeout(resolve, 20))
    expect(saveHermesConfigRecord).not.toHaveBeenCalled()
  })

  it('leaves the product STT alone once it is written', async () => {
    getHermesConfigRecord.mockResolvedValue({
      stt: {
        enabled: true,
        openai: { base_url: 'https://hive.requrv.ai/api/v1', model: 'requrv-transcription' },
        provider: 'openai'
      }
    })

    await boot()

    await new Promise(resolve => setTimeout(resolve, 20))
    expect(saveHermesConfigRecord).not.toHaveBeenCalled()
  })

  it('leaves dictation disabled by the user disabled', async () => {
    getHermesConfigRecord.mockResolvedValue({ stt: { enabled: false, local: { model: 'base' } } })

    await boot()

    await new Promise(resolve => setTimeout(resolve, 20))
    expect(saveHermesConfigRecord).not.toHaveBeenCalled()
  })

  it('retries when the backend is not answering yet', async () => {
    vi.useFakeTimers()
    getHermesConfigRecord.mockRejectedValueOnce(new Error('backend starting')).mockResolvedValue({ stt: { enabled: true } })

    await boot()
    await vi.advanceTimersByTimeAsync(1500)

    await vi.waitFor(() => expect(saveHermesConfigRecord).toHaveBeenCalledTimes(1))
  })
})
