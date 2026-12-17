import { distribution, settingsViewAllowed } from '@/distribution'

import { CAPABILITIES_ROUTE } from '../routes'

// `plugins` used to redirect here too; it is a live Settings view again
// (Settings ▸ Plugins = each plugin's own settings pages).
const MOVED_TO_CAPABILITIES: Record<string, { param: string; tab: string }> = {
  mcp: { param: 'server', tab: 'connectors' }
}

export function movedSettingsTabRedirect(search: string): null | string {
  const params = new URLSearchParams(search)
  const tab = params.get('tab') ?? ''

  if (distribution() === 'reagent' && !settingsViewAllowed(tab)) {
    return ['providers', 'keys', 'config:model'].includes(tab) ? '/hive' : '/settings'
  }

  if (
    params.get('tab') === 'config:advanced' &&
    (params.get('page') === 'delegation' || params.get('field')?.startsWith('delegation.'))
  ) {
    params.set('tab', 'config:model')
    params.set('page', 'delegation')

    return `/settings?${params}`
  }

  if (
    distribution() === 'reagent' &&
    params.get('tab') === 'plugins' &&
    ['hermes-kb', 'hermes-kb:settings'].includes(params.get('plugin') ?? '')
  ) {
    return '/settings?tab=knowledge-base'
  }

  const moved = MOVED_TO_CAPABILITIES[params.get('tab') ?? '']

  if (moved === undefined) {
    return null
  }

  const row = params.get(moved.param)
  const suffix = row ? `&${moved.param}=${encodeURIComponent(row)}` : ''

  return `${CAPABILITIES_ROUTE}?tab=${moved.tab}${suffix}`
}
