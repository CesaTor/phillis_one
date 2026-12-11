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
export async function readHive(scope: ProfileScope) {
  const keySaved = (await getEnvVars(scope))[keyName]?.is_set === true
  const options = keySaved ? await getGlobalModelOptions(undefined, scope) : null

  return { keySaved, model: options?.provider === 'requrv-hive' ? options.model : null }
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

export async function ensureDefaultHiveModel(scope: ProfileScope): Promise<boolean> {
  const choice = defaultModelChoice()

  if (!choice) {
    return false
  }

  const options = await getGlobalModelOptions({ explicitOnly: false }, scope)
  const models = options.providers.find(row => row.slug === choice.provider)?.models ?? []
  const model = models.includes(choice.model) ? choice.model : models[0]

  if (!model) {
    return false
  }

  if (options.provider !== choice.provider || !models.includes(options.model ?? '')) {
    await setMainModelAssignment({ ...choice, model }, scope, { skipConfirmPrompt: true })
  }

  return true
}
