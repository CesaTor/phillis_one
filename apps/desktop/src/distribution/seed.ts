import { getHermesConfigRecord, saveHermesConfigRecord } from '@/api/config'
import { renameProfile } from '@/hermes'
import { $profiles, refreshProfiles } from '@/store/profile'

import { ensureDefaultHiveModel, LAUNCH_HOME_SCOPE, readHive } from './hive/api'
import { seedDefaultSoul } from './seed-soul'

import { defaultBotName, defaultModelChoice, dictationDefaults, distribution } from '.'
import { enforceProductKeyGate } from '@/store/onboarding'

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

// Dictation: the product's own transcription model, written once into a config that has no `stt`
// block of its own. The key is never copied — the config holds a `${env:...}` reference to the
// provider's env var, so one secret serves chat and dictation.
async function seedDictation(): Promise<void> {
  const speech = dictationDefaults()

  // No desktop bridge (a unit test, the CLI): nothing to write the config through.
  if (!speech || typeof window === 'undefined') {
    return
  }

  const config = await getHermesConfigRecord()

  if (!config || (config as Record<string, unknown>).stt) {
    return
  }

  await saveHermesConfigRecord({
    ...config,
    stt: {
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
      await ensureDefaultHiveModel(LAUNCH_HOME_SCOPE)
    }
    // Without a key there is nothing to seed: the backend refuses a model assignment for a
    // provider with no credential ("ReQurv Hive is not connected", HTTP 400), and the product does
    // not let a key-less install reach a chat anyway (`enforceProductKeyGate`, called below).
  }
}

if (distribution() !== 'hermes') {
  seedDefaultBotName()
  seedDefaultSoul()
  void seedDictation().catch(error => console.warn('[distribution] could not seed dictation', error))
  void seedDefaultModel().catch(error => console.warn('[distribution] could not seed the chat model', error))
  // Before anything renders a chat: no key, no product.
  void enforceProductKeyGate().catch(error => console.warn('[distribution] key gate failed', error))
}
