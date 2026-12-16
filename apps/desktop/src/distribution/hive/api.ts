import { LOCAL_CONNECTION_ID } from '@hermes/shared'

import { getEnvVars, setEnvVar, validateProviderCredential } from '@/api/config'
import { getGlobalModelOptions } from '@/api/models'
import type { ProfileScope } from '@/hermes'
import { setMainModelAssignment } from '@/store/model-assignment'

import { defaultModelChoice } from '..'

const keyName = 'REQURV_HIVE_API_KEY'

/** The launch home's own `default` profile. The product's startup seed configures the machine the
 *  app runs on, never the backend the window happens to show. */
export const LAUNCH_HOME_SCOPE = { connectionId: LOCAL_CONNECTION_ID, profile: 'default' } as const

// Every Hive operation takes its (backend, profile) from the caller: the page pins the active
// agent once per submit, onboarding pins its own target, the seed pins the launch home. Nothing
// here may re-read the ambient scope, and none of them may fall back to `local`.
export const HIVE_PROVIDER = 'requrv-hive'

export async function readHive(scope: ProfileScope) {
  const keySaved = (await getEnvVars(scope))[keyName]?.is_set === true
  // explicitOnly would answer with the models named in the config — i.e. just the one in use.
  // The question here is what the key unlocks, so ask for everything Hive offers.
  const options = keySaved ? await getGlobalModelOptions({ explicitOnly: false }, scope) : null
  // What the key unlocks: the models this org publishes. Empty means the key has none approved.
  const models = options?.providers?.find(row => row.slug === HIVE_PROVIDER)?.models ?? []
  const current = options?.provider === HIVE_PROVIDER ? options.model : null

  return { keySaved, model: current, models }
}

/** Point new chats at one of the org's models. The provider never enters the question: there is one. */
export async function setHiveModel(model: string, scope: ProfileScope) {
  await setMainModelAssignment({ provider: HIVE_PROVIDER, model }, scope, { skipConfirmPrompt: true })
}

export async function saveHiveKey(key: string, scope: ProfileScope) {
  const probe = await validateProviderCredential(keyName, key, undefined, scope)

  if (!probe.reachable || !probe.ok) {
    return probe.reachable ? 'refused' : 'offline'
  }

  if (!(await setEnvVar(keyName, key, scope, { providerSetup: true })).ok) {
    throw new Error('Hive key was not saved')
  }

  return 'saved'
}

/** Make sure new chats have one of the org's models. Returns the model now in effect.
 *  `refresh` asks the backend to re-read the provider catalog with the saved key instead of
 *  serving the cache written before the key existed. */
export async function ensureDefaultHiveModel(
  scope: ProfileScope,
  options?: { refresh?: boolean }
): Promise<string | null> {
  const choice = defaultModelChoice()

  if (!choice) {
    return null
  }

  const optionsCatalog = await getGlobalModelOptions(
    { explicitOnly: false, refresh: options?.refresh === true },
    scope
  )
  const models = optionsCatalog.providers.find(row => row.slug === choice.provider)?.models ?? []
  const model = models.includes(choice.model) ? choice.model : models[0]

  if (!model) {
    return null
  }

  if (optionsCatalog.provider !== choice.provider || !models.includes(optionsCatalog.model ?? '')) {
    await setMainModelAssignment({ ...choice, model }, scope, { skipConfirmPrompt: true })
  }

  return model
}
