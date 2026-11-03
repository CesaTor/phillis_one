import { useStore } from '@nanostores/react'
import { type ReactElement, useState } from 'react'

import { Button } from '@/components/ui/button'
import { FolderOpen } from '@/lib/icons'

import { SectionHeading, SettingsContent } from '../../app/settings/primitives'

import { copy } from './copy'
import { validateAndPickLibraryFolder } from './folder-pick'
import { BotLibraryView } from './library-view'
import { $libraryRoot, setLibraryRoot } from './store'

const CAPTION = 'text-[length:var(--conversation-caption-font-size)] text-(--ui-text-tertiary)'

function FolderRow(): ReactElement {
  const root = useStore($libraryRoot)
  const [error, setError] = useState<null | string>(null)

  const choose = async () => {
    const result = await validateAndPickLibraryFolder(root)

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
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm" title={root ?? undefined}>{root ?? copy.noLibraryFolder}</p>
          <p className={CAPTION}>{copy.libraryFolderHint}</p>
        </div>
        <Button className="shrink-0" onClick={() => void choose()} size="sm" variant="outline">
          <FolderOpen />
          {root ? copy.change : copy.chooseFolder}
        </Button>
      </div>
      {error && <p className="text-sm break-words text-destructive">{error}</p>}
    </div>
  )
}

/** Settings ▸ Bot Library: the organization folder and the bots it offers. */
export function BotLibrarySettings(): ReactElement {
  return (
    <SettingsContent>
      <div className="mx-auto grid w-full max-w-2xl grid-cols-[minmax(0,1fr)] gap-6">
        <p className={CAPTION}>{copy.libraryIntro}</p>
        <section>
          <SectionHeading icon={FolderOpen} title={copy.libraryFolder} />
          <FolderRow />
        </section>
        <BotLibraryView />
      </div>
    </SettingsContent>
  )
}
