import { getHermesConfigRecord, saveHermesConfigRecord } from '@/api/config'
import { renameProfile } from '@/hermes'
import { enforceProductKeyGate } from '@/store/onboarding'
import { $profiles, refreshProfiles } from '@/store/profile'

import { ensureDefaultHiveModel, LAUNCH_HOME_SCOPE, readHive } from './hive/api'
import { seedDefaultSoul } from './seed-soul'

import { defaultBotName, dictationDefaults, distribution } from '.'

// The distribution's name for the `default` profile's bot, written as that
// profile's display name — the field every surface (Bots roster, group chat,
// the CLI's profile list) already prefers over the upstream "Hermes" fallback,
// so no surface needs to learn about distributions. Only an UNNAMED default is
// seeded: once named (here or by the user — the backend refuses an empty
// name), the subscription never writes again.

let seeding = false

function seedDefaultBotName(): void {
  $profiles.subscribe(profiles => {
    const row = profiles.find(profile => profile.is_default)

    if (seeding || !row || row.display_name?.trim() || row.bot_title?.trim()) {
      return
    }

    seeding = true
    void renameProfile('default', defaultBotName())
      .then(() => refreshProfiles())
      .catch(error => console.warn('[distribution] could not name the default bot', error))
      .finally(() => {
        seeding = false
      })
  })
}

// Dictation: the product's own transcription model, written into the config once. The key is never
// copied — the config holds a `${env:...}` reference to the provider's env var, so one secret serves
// chat and dictation.
//
// The shipped config template ALWAYS carries an `stt:` section (`enabled: true` plus comments, no
// provider, no model). Treating "there is an stt block" as "dictation is configured" left every
// fresh install with the microphone wired to nothing — the micro-phone stayed dead until the user
// went into Settings and picked a provider by hand.
async function seedDictation(attempt = 0): Promise<void> {
  const speech = dictationDefaults()

  // No desktop bridge (a unit test, the CLI): nothing to write the config through.
  if (!speech || typeof window === 'undefined') {
    return
  }

  let config: unknown

  try {
    config = await getHermesConfigRecord()
  } catch (error) {
    // The renderer loads before the backend answers: retry rather than losing the settings to a
    // warning that never reaches a log.
    if (attempt < 100) {
      window.setTimeout(() => {
        void seedDictation(attempt + 1)
      }, 1500)

      return
    }

    console.error('[distribution] could not read the config to seed dictation', error)

    return
  }

  if (!config) {
    if (attempt < 100) {
      window.setTimeout(() => {
        void seedDictation(attempt + 1)
      }, 1500)
    }

    return
  }

  const record = config as Record<string, unknown>
  const current = (record.stt ?? {}) as Record<string, unknown>
  const openai = ((current.openai ?? {}) as Record<string, unknown>)
  const local = ((current.local ?? {}) as Record<string, unknown>)
  const provider = typeof current.provider === 'string' ? current.provider : ''
  const model = typeof openai.model === 'string' ? openai.model : ''
  const localModel = typeof local.model === 'string' ? local.model : ''

  // The config API answers with the STOCK defaults filled in, not with what the file says: a fresh
  // install reports provider unset (or 'local'), local.model 'base' and openai.model 'whisper-1'.
  // Anything else is a choice someone made — the product's own model already written, a local model
  // picked by hand, or dictation explicitly disabled — and is left alone.
  const stock =
    current.enabled !== false &&
    (provider === '' || provider === 'local') &&
    (model === '' || model === 'whisper-1') &&
    (localModel === '' || localModel === 'base') &&
    !openai.base_url

  if (!stock) {
    return
  }

  // PUT /api/config deep-merges server-side, so only our keys travel: the rest of the file (and its
  // comments) stays as the user has it.
  await saveHermesConfigRecord({
    stt: {
      enabled: true,
      openai: {
        api_key: '${env:' + speech.stt.apiKeyEnv + '}',
        base_url: speech.stt.baseUrl,
        model: speech.stt.model
      },
      // Brand words the models mishear, as a vocabulary hint sent with the audio.
      prompt: speech.stt.prompt,
      provider: speech.stt.provider
    }
  } as never)
}

// An imported local profile can have a Hive key but no Hive model yet. This is the launch home's
// own `default` profile and stays so even while the window shows another backend.
async function seedDefaultModel(): Promise<void> {
  if (typeof window !== 'undefined') {
    const { keySaved, model } = await readHive(LAUNCH_HOME_SCOPE)

    if (keySaved && !model) {
      await ensureDefaultHiveModel(LAUNCH_HOME_SCOPE, { refresh: true })
    }
    // Without a key there is nothing to seed: the backend refuses a model assignment for a
    // provider with no credential ("ReQurv Hive is not connected", HTTP 400), and the product does
    // not let a key-less install reach a chat anyway (`enforceProductKeyGate`, called below).
  }
}

// Startup auto-update stays a dynamic import so the seed tests and non-product builds
// never load the update bridge.
function scheduleStartupUpdate(): void {
  const bridge = typeof window === 'undefined' ? undefined : window.hermesDesktop

  if (!bridge?.getVersion || !bridge.productUpdate?.apply) {
    return
  }

  void import('./updates/auto-update')
    .then(({ scheduleStartupProductUpdate }) => scheduleStartupProductUpdate())
    .catch(error => console.warn('[distribution] could not schedule the update check', error))
}

if (distribution() !== 'hermes') {
  seedDefaultBotName()
  seedDefaultSoul()
  // The chat model first, then dictation: both write the same config, and the model assignment
  // sends a whole record. Fired together they raced, and the model's write landed last — the stt
  // block came back as the template's every time.
  void (async () => {
    try {
      await seedDefaultModel()
    } catch (error) {
      console.warn('[distribution] could not seed the chat model', error)
    }

    try {
      await seedDictation()
    } catch (error) {
      console.warn('[distribution] could not seed dictation', error)
    }
  })()
  // Before anything renders a chat: no key, no product.
  void enforceProductKeyGate().catch(error => console.warn('[distribution] key gate failed', error))
  // Check for a newer stable release after the window has settled; a failed swap waits
  // before retrying the same target so it cannot become a relaunch loop.
  scheduleStartupUpdate()
}
