import { useStore } from '@nanostores/react'
import { type ReactElement, useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { FolderOpen, Loader2 } from '@/lib/icons'
import { $desktopOnboarding } from '@/store/onboarding'
import { $onboardingSurfaceClear } from '@/store/onboarding-presence'
import { isMainWindow } from '@/store/windows'

import { botLibraryPolicy } from '..'

import type { LibraryEntry } from './api'
import { copy } from './copy'
import { validateAndPickLibraryFolder } from './folder-pick'
import { type LibrarySource, librarySources } from './folders'
import {
  $listings,
  duplicateNames,
  entryKey,
  hydrateLibraryRoot,
  installable,
  installEntry,
  loadLibrary,
  type SourceListing
} from './library'
import {
  $libraryOnboardingDone,
  $libraryOnboardingSkipped,
  $libraryRoot,
  finishLibraryOnboarding,
  setLibraryRoot,
  skipLibraryOnboarding
} from './store'

// First run in ReAgent: after the provider is set up, pick the organization's folder and install
// its bots (plus the standard ones). Blocking but plain: the app behind is not usable as intended
// without it, and "Skip for now" is there for a person with no folder.

const CAPTION = 'text-[length:var(--conversation-caption-font-size)] text-(--ui-text-tertiary)'

interface Offer {
  entry: LibraryEntry
  key: string
  source: LibrarySource
}

const offersOf = (listings: SourceListing[]): Offer[] =>
  listings.flatMap(({ source, state }) =>
    state.status === 'ready'
      ? installable(state.entries).map(entry => ({ entry, key: entryKey(source, entry), source }))
      : []
  )

function Card({ children, title, hint }: { children: React.ReactNode; hint: string; title: string }): ReactElement {
  return (
    <div className="fixed inset-0 z-(--z-onboarding) flex items-center justify-center bg-(--ui-chat-surface-background) p-6" data-glass-opaque="">
      <div className="relative w-full max-w-[45rem] overflow-hidden rounded-xl border border-(--stroke-nous) bg-(--ui-chat-bubble-background) shadow-nous">
        <div className="px-5 pt-5 pb-1">
          <h2 className="text-[0.9375rem] font-semibold tracking-tight">{title}</h2>
          <p className="mt-1 max-w-xl text-[0.8125rem] leading-5 text-(--ui-text-tertiary)">{hint}</p>
        </div>
        <div className="grid gap-3 p-5">{children}</div>
      </div>
    </div>
  )
}

function SkipButton(): ReactElement {
  return (
    <Button onClick={skipLibraryOnboarding} size="sm" variant="text">
      {copy.notNow}
    </Button>
  )
}

function FolderStep(): ReactElement {
  const [error, setError] = useState<null | string>(null)

  // The backend owns the check: it validates the machine-scope root (Biblioteca-Agenti/, no
  // online-only files) and saves it, so the folder step and the bots' root cannot disagree.
  const choose = async () => {
    const result = await validateAndPickLibraryFolder($libraryRoot.get())

    if (!result) {
      return
    }

    if ('error' in result) {
      setError(result.error)

      return
    }

    setError(null)
    setLibraryRoot(result.root)
  }

  return (
    <Card hint={copy.onboardingFolderHint} title={copy.onboardingFolderTitle}>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex items-center justify-between">
        <SkipButton />
        <Button onClick={() => void choose()}>
          <FolderOpen />
          {copy.chooseFolder}
        </Button>
      </div>
    </Card>
  )
}

function BotsStep({ root }: { root: string }): ReactElement {
  const listings = useStore($listings)
  const duplicates = duplicateNames(listings)
  const offers = offersOf(listings).filter(offer => !duplicates.has(offer.entry.name))
  const loading = listings.some(({ state }) => state.status === 'loading')
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set())
  const [installing, setInstalling] = useState(false)
  const chosen = offers.filter(offer => !unticked.has(offer.key))

  useEffect(() => {
    void loadLibrary(librarySources(root))
  }, [root])

  const finish = async () => {
    setInstalling(true)

    for (const { entry, source } of chosen) {
      await installEntry(source, entry)
    }

    finishLibraryOnboarding()
  }

  const toggle = (key: string) => {
    const next = new Set(unticked)

    if (!next.delete(key)) {
      next.add(key)
    }

    setUnticked(next)
  }

  return (
    <Card hint={copy.onboardingBotsHint} title={copy.onboardingBotsTitle}>
      {loading && <p className={CAPTION}>{copy.loading}</p>}
      {listings.map(({ source, state }) =>
        // The standard catalog is a bonus here: when it cannot be read the organization's bots are
        // what matters, and the Library view in Settings is where that is spelled out.
        state.status === 'error' && source.kind === 'local' ? (
          <p className="text-sm break-words text-destructive" key={source.location}>
            {copy.sourceFailed(source.label, state.message)}
          </p>
        ) : null
      )}
      {!loading && offers.length === 0 && <p className={CAPTION}>{copy.noBots}</p>}
      <ul className="grid max-h-80 gap-1.5 overflow-y-auto">
        {offers.map(({ entry, key, source }) => (
          <li key={key}>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-md bg-(--ui-bg-quaternary) px-3 py-2">
              <Checkbox checked={!unticked.has(key)} disabled={installing} onCheckedChange={() => toggle(key)} />
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="flex items-baseline gap-2">
                  <span className="truncate text-sm font-medium">{entry.name}</span>
                  <span className={CAPTION}>{copy.version(entry.version)}</span>
                  {source.kind === 'catalog' && <span className={CAPTION}>{source.label}</span>}
                </span>
                {entry.description && <span className="text-xs text-(--ui-text-secondary)">{entry.description}</span>}
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between">
        <Button disabled={installing} onClick={finishLibraryOnboarding} size="sm" variant="text">
          {copy.skipInstall}
        </Button>
        <Button disabled={installing || loading} onClick={() => void finish()}>
          {installing && <Loader2 className="animate-spin" />}
          {chosen.length > 0 ? copy.installSelected(chosen.length) : copy.continue}
        </Button>
      </div>
    </Card>
  )
}

function Steps(): ReactElement {
  const root = useStore($libraryRoot)

  return root ? <BotsStep root={root} /> : <FolderStep />
}

/** Mounted once beside the app; shows in ReAgent's main window, once first-run provider setup is out of the way. */
export function BotLibraryOnboarding(): null | ReactElement {
  const done = useStore($libraryOnboardingDone)
  const skipped = useStore($libraryOnboardingSkipped)
  const root = useStore($libraryRoot)
  const providerReady = useStore($desktopOnboarding).configured === true
  const clear = useStore($onboardingSurfaceClear)

  // A machine file can outlive a cleared renderer store (or a root set from the CLI): adopt it
  // before asking for a folder the person already chose.
  useEffect(() => {
    if (providerReady && !root) {
      void hydrateLibraryRoot()
    }
  }, [providerReady, root])

  return botLibraryPolicy() && isMainWindow() && !done && !skipped && providerReady && clear ? <Steps /> : null
}
