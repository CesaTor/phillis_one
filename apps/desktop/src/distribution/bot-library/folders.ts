import { botLibraryPolicy } from '..'

import { copy } from './copy'

// The flat library convention: one folder of certified bots, plus one `bots.yaml` per area folder
// at the organization root. The sync is the permission filter — a person only reads the area files
// shared with them, and the union of those files is what the library offers.
// Layout: `<root>/<botsFolder>/<bot>/distribution.yaml` and `<root>/<NN-Area>/bots.yaml`.

export interface LibrarySource {
  /** The standard catalog is unfiltered; a local source carries the root whose allowlists apply. */
  kind: 'catalog' | 'local'
  label: string
  /** A folder on disk or a repository URL, as the backend's `source` parameter. */
  location: string
  /** The organization root for a local source: the backend reads its `<NN-Area>/bots.yaml`. */
  organizationRoot?: string
}

function separatorOf(root: string): string {
  return root.includes('\\') && !root.includes('/') ? '\\' : '/'
}

export function joinPath(root: string, ...parts: string[]): string {
  const sep = separatorOf(root)

  return [root.replace(/[\\/]+$/, ''), ...parts].join(sep)
}

/** The organization's flat library: every certified bot lives here once. */
export function localSource(root: string): LibrarySource | null {
  const policy = botLibraryPolicy()

  return policy
    ? {
        kind: 'local',
        label: copy.localCatalogLabel,
        location: joinPath(root, policy.botsFolder),
        organizationRoot: root
      }
    : null
}

/** The standard bots ReQurv ships; absent until the catalog repository exists. */
export function baseCatalogSource(): LibrarySource | null {
  const policy = botLibraryPolicy()

  return policy && policy.baseCatalogUrl
    ? { kind: 'catalog', label: policy.baseCatalogLabel, location: policy.baseCatalogUrl }
    : null
}

/** The sources the library lists: the organization's flat folder and the base catalog. */
export function librarySources(root: null | string): LibrarySource[] {
  return [root ? localSource(root) : null, baseCatalogSource()].filter(
    (source): source is LibrarySource => source !== null
  )
}
