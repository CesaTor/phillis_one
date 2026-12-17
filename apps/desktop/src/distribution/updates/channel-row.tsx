import { useStore } from '@nanostores/react'
import { useCallback, useEffect, useState } from 'react'

import { ListRow } from '@/app/settings/primitives'
import { Button } from '@/components/ui/button'
import { openExternalLink } from '@/lib/external-link'
import { $desktopVersion } from '@/store/updates'

import {
  clearProductReleaseCache,
  fetchProductReleases,
  latestProductRelease,
  type ProductReleaseSummary,
  productUpdateAvailable
} from './releases'

// Canary is not offered: the in-app updater accepts only vX.Y.Z tags and the release workflow
// publishes no pre-releases, so the channel choice would only lead to a refused update.
const CHANNEL = 'stable' as const

interface CheckState {
  checking: boolean
  error?: string
  summary?: ProductReleaseSummary
}

interface ApplyState {
  running: boolean
  message?: string
  error?: string
}

export function ProductReleaseChannelRow() {
  const version = useStore($desktopVersion)
  const [state, setState] = useState<CheckState>({ checking: false })
  const [applyState, setApplyState] = useState<ApplyState>({ running: false })

  const check = useCallback(async (force = false) => {
    setState(current => ({ ...current, checking: true, error: undefined }))

    try {
      const summary = await fetchProductReleases(undefined, force)
      setState({ checking: false, summary })
    } catch (error) {
      setState({ checking: false, error: error instanceof Error ? error.message : String(error) })
    }
  }, [])

  useEffect(() => {
    void check(false)
  }, [check])

  // Live progress of the apply handshake (download → verify → install) from the main process.
  useEffect(() => {
    const bridge = typeof window === 'undefined' ? undefined : window.hermesDesktop?.productUpdate
    const unsubscribe = bridge?.onProgress?.(payload => {
      const percent = payload.stage === 'download' && payload.percent !== null ? ` ${payload.percent}%` : ''
      setApplyState(current => ({
        ...current,
        running: true,
        error: undefined,
        message: `${payload.message}${percent}`
      }))
    })

    return () => unsubscribe?.()
  }, [])

  const currentVersion = version?.appVersion || version?.baseVersion || null
  const latest = latestProductRelease(state.summary, CHANNEL)
  const updateAvailable = productUpdateAvailable(currentVersion, state.summary, CHANNEL)
  const channelLabel = 'Stable'

  const checkStatus = state.checking
    ? 'Controllo aggiornamenti…'
    : state.error
      ? `Controllo non riuscito: ${state.error}`
      : !state.summary || (!state.summary.stable && !state.summary.canary)
        ? 'Nessuna release pubblicata su questo repository.'
        : updateAvailable && latest
          ? `Aggiornamento disponibile: ${latest.tag} (${channelLabel}).`
          : latest
            ? `Aggiornato: la release più recente del canale ${channelLabel} è ${latest.tag}.`
            : `Nessuna release pubblicata sul canale ${channelLabel}.`

  // An apply in flight (or its failure) owns the status line; the check verdict stays underneath it.
  const status = applyState.error
    ? `Aggiornamento non riuscito: ${applyState.error}`
    : applyState.message
      ? applyState.message
      : checkStatus

  const openRelease = () => {
    if (latest?.url) {
      openExternalLink(latest.url)
    }
  }

  const applyUpdate = async () => {
    if (!latest) {
      return
    }

    const bridge = typeof window === 'undefined' ? undefined : window.hermesDesktop?.productUpdate

    if (!bridge?.apply) {
      setApplyState({ running: false, error: 'aggiornamento non disponibile in questa build.' })

      return
    }

    setApplyState({ running: true, error: undefined, message: 'Preparazione dell’aggiornamento…' })

    try {
      const result = await bridge.apply({ tag: latest.tag, version: latest.version })

      if (!result?.ok) {
        setApplyState({ running: false, error: result?.message || result?.error || 'aggiornamento non riuscito.' })

        return
      }

      setApplyState({ running: true, message: 'Aggiornamento pronto: l’app si chiuderà e ripartirà.' })
    } catch (error) {
      setApplyState({ running: false, error: error instanceof Error ? error.message : String(error) })
    }
  }

  return (
    <ListRow
      action={
        <div className="flex flex-col items-start gap-2 sm:items-end">
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={state.checking || applyState.running}
              onClick={() => {
                clearProductReleaseCache()
                void check(true)
              }}
              size="sm"
              type="button"
              variant="outline"
            >
              {state.checking ? 'Controllo…' : 'Controlla ora'}
            </Button>
            {updateAvailable && latest && (
              <>
                <Button disabled={applyState.running} onClick={() => void applyUpdate()} size="sm" type="button">
                  {applyState.running ? 'Aggiornamento…' : 'Aggiorna'}
                </Button>
                <Button onClick={openRelease} size="sm" type="button" variant="outline">
                  Apri release
                </Button>
              </>
            )}
          </div>
        </div>
      }
      below={
        <p className="text-sm text-muted-foreground" role="status">
          {status}
        </p>
      }
      description="ReQurv One si aggiorna dalla release stable pubblicata su questo repository."
      title="Aggiornamenti ReQurv One"
    />
  )
}
