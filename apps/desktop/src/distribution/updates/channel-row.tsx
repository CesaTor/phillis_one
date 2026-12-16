import { useStore } from '@nanostores/react'
import { useCallback, useEffect, useState } from 'react'

import { ListRow } from '@/app/settings/primitives'
import { Button } from '@/components/ui/button'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { openExternalLink } from '@/lib/external-link'
import { persistentAtom, type Codec } from '@/lib/persisted'
import { $desktopVersion } from '@/store/updates'

import {
  clearProductReleaseCache,
  fetchProductReleases,
  latestProductRelease,
  productUpdateAvailable,
  type ProductReleaseChannel,
  type ProductReleaseSummary
} from './releases'

const channelCodec: Codec<ProductReleaseChannel> = {
  decode: (raw: string): ProductReleaseChannel => (raw === 'canary' ? 'canary' : 'stable'),
  encode: (value: ProductReleaseChannel) => value
}

export const $productReleaseChannel = persistentAtom<ProductReleaseChannel>(
  'hermes.desktop.requrvReleaseChannel.v1',
  'stable',
  channelCodec
)

interface CheckState {
  checking: boolean
  error?: string
  summary?: ProductReleaseSummary
}

export function ProductReleaseChannelRow() {
  const version = useStore($desktopVersion)
  const channel = useStore($productReleaseChannel)
  const [state, setState] = useState<CheckState>({ checking: false })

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

  const currentVersion = version?.appVersion || version?.baseVersion || null
  const latest = latestProductRelease(state.summary, channel)
  const updateAvailable = productUpdateAvailable(currentVersion, state.summary, channel)
  const channelLabel = channel === 'canary' ? 'Canary' : 'Stable'

  const status = state.checking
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

  const openRelease = () => {
    if (latest?.url) {
      openExternalLink(latest.url)
    }
  }

  return (
    <ListRow
      action={
        <div className="flex flex-col items-start gap-2 sm:items-end">
          <SegmentedControl
            disabled={state.checking}
            onChange={next => $productReleaseChannel.set(next)}
            options={[
              { id: 'stable', label: 'Stable' },
              { id: 'canary', label: 'Canary' }
            ]}
            sizing="content"
            value={channel}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={state.checking}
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
              <Button onClick={openRelease} size="sm" type="button">
                Apri release
              </Button>
            )}
          </div>
        </div>
      }
      below={<p className="text-sm text-muted-foreground" role="status">{status}</p>}
      description="Stable è il canale consigliato. Canary include le pre-release di ReQurv One."
      title="Aggiornamenti ReQurv One"
    />
  )
}
