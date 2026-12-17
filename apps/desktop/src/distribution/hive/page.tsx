import { useStore } from '@nanostores/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { $apiRequestScope, profileScopeKey, resolveOwnerNow } from '@/api/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/i18n'

import { ensureDefaultHiveModel, readHive, saveHiveKey, setHiveModel } from './api'
import { hiveCopy } from './i18n'

const hiveKey = ['requrv-hive'] as const
const hiveStatusKey = (ownerKey: string) => [...hiveKey, ownerKey] as const

export function HivePage() {
  const { locale } = useI18n()
  const copy = hiveCopy(locale)
  const queryClient = useQueryClient()
  const [key, setKey] = useState('')
  const [switching, setSwitching] = useState(false)
  const [inFlight, setInFlight] = useState(0)
  const [failure, setFailure] = useState<'error' | 'noModel' | 'offline' | 'refused' | null>(null)
  // The page edits whatever agent the window is showing: its active backend AND profile, not a
  // fixed local default. Both halves ride the request scope, so they stay one owner.
  const scope = useStore($apiRequestScope)
  const owner = resolveOwnerNow(scope)
  const ownerKey = profileScopeKey(owner)
  const pending = inFlight > 0
  const status = useQuery({ queryKey: hiveStatusKey(ownerKey), queryFn: () => readHive(owner), retry: false })
  const state = status.data
  const keySaved = state?.keySaved === true
  const models = state?.models ?? []
  const issue = failure ? copy[failure] : status.isError ? copy.readError : null

  // A key typed for, or an error reported by, one agent never carries to another.
  useEffect(() => {
    setKey('')
    setFailure(null)
  }, [ownerKey])

  const connect = async (value: string) => {
    // Pinned for the whole submit: a switch mid-flight cannot move the probe, the save or the
    // model assignment to the backend/profile the user landed on.
    const pinned = owner
    const stillPinned = () => profileScopeKey(resolveOwnerNow()) === ownerKey

    if (!stillPinned()) {
      return
    }

    setInFlight(count => count + 1)
    setFailure(null)

    try {
      if (value) {
        const result = await saveHiveKey(value, pinned)

        if (result !== 'saved') {
          if (stillPinned()) {
            setFailure(result)
          }

          return
        }

        if (stillPinned()) {
          setKey('')
        }
      }

      if (!(await ensureDefaultHiveModel(pinned, { refresh: true })) && stillPinned()) {
        setFailure('noModel')
      }
    } catch {
      if (stillPinned()) {
        setFailure('error')
      }
    } finally {
      await queryClient.invalidateQueries({ queryKey: hiveStatusKey(ownerKey) })
      setInFlight(count => count - 1)
    }
  }

  return (
    <div className="mx-auto flex h-full w-full max-w-3xl flex-col gap-6 overflow-y-auto p-6 sm:p-8">
      <header className="grid gap-1">
        <h1 className="text-xl font-semibold">Hive</h1>
        <p className="text-sm text-(--ui-text-secondary)">{copy.intro}</p>
      </header>
      <p className="text-sm" role="status">
        {pending
          ? copy.connecting
          : status.isPending
            ? copy.loading
            : state?.model
              ? `${copy.model}: ${state.model}`
              : keySaved
                ? copy.keySaved
                : state
                  ? copy.notConnected
                  : ''}
      </p>
      <form
        className="grid max-w-lg gap-3"
        onSubmit={event => {
          event.preventDefault()
          if (key.trim() && !pending) {
            void connect(key.trim())
          }
        }}
      >
        <label className="text-sm font-medium" htmlFor="requrv-hive-key">
          {keySaved ? copy.newKey : copy.key}
        </label>
        <Input
          autoComplete="off"
          disabled={pending}
          id="requrv-hive-key"
          onChange={event => setKey(event.currentTarget.value)}
          spellCheck={false}
          type="password"
          value={key}
        />
        {issue && <p className="text-sm text-destructive" role="alert">{issue}</p>}
        {models.length > 0 && (
          <div className="grid gap-1.5">
            <label className="text-sm font-medium" htmlFor="requrv-hive-model">
              {copy.model}
            </label>
            <select
              className="h-9 w-full rounded-md border border-(--ui-stroke-tertiary) bg-(--ui-bg-quinary) px-2 text-sm"
              disabled={pending || switching}
              id="requrv-hive-model"
              onChange={async event => {
                const next = event.currentTarget.value

                if (!next || next === state?.model) {
                  return
                }

                setSwitching(true)
                setFailure(null)

                try {
                  await setHiveModel(next, owner)
                } catch {
                  setFailure('error')
                } finally {
                  await queryClient.invalidateQueries({ queryKey: hiveStatusKey(ownerKey) })
                  setSwitching(false)
                }
              }}
              value={state?.model ?? ''}
            >
              {models.map(model => (
                <option key={model} value={model}>
                  {model}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button disabled={!key.trim() || pending} type="submit">
            {keySaved ? copy.replace : copy.connect}
          </Button>
          {keySaved && !state?.model && (
            <Button disabled={pending} onClick={() => void connect('')} type="button" variant="outline">
              {copy.retryModel}
            </Button>
          )}
        </div>
      </form>
    </div>
  )
}
