import { getEnvVars, getHermesConfigRecord, saveHermesConfigRecord } from '@/api/config'
import { getGlobalModelOptions, setGlobalModel } from '@/api/models'
import { renameProfile } from '@/hermes'
import { $profiles, refreshProfiles } from '@/store/profile'

import { seedDefaultSoul } from './seed-soul'

import { defaultBotName, defaultModelChoice, dictationDefaults, distribution, providerEnvKeys } from '.'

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

// The chat model: with one provider there is nothing to auto-detect, so a config still on upstream's
// default (or `provider: auto`) is repointed at the product's provider once that provider's key
// exists — to its own model when the organization has it, else to the first model it does have.
// A config already naming the product's provider is the user's choice and is left alone.
async function seedDefaultModel(): Promise<void> {
  const choice = defaultModelChoice()
  const envKey = choice ? providerEnvKeys()[choice.provider] : undefined

  if (!choice || !envKey || typeof window === 'undefined') {
    return
  }

  const vars = await getEnvVars()

  if (!vars?.[envKey]?.is_set) {
    return
  }

  const options = await getGlobalModelOptions({ explicitOnly: false, includeUnconfigured: true })

  if (String(options?.provider ?? '').toLowerCase() === choice.provider) {
    return
  }

  const row = (options?.providers ?? []).find(p => String(p.slug).toLowerCase() === choice.provider)
  const models = (row?.models ?? []).map(String)
  const model = models.includes(choice.model) ? choice.model : models[0]

  if (!model) {
    return
  }

  await setGlobalModel(choice.provider, model)
}

if (distribution() !== 'hermes') {
  seedDefaultBotName()
  seedDefaultSoul()
  void seedDictation().catch(error => console.warn('[distribution] could not seed dictation', error))
  void seedDefaultModel().catch(error => console.warn('[distribution] could not seed the chat model', error))
}
