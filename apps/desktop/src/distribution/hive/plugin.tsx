import {
  host,
  PALETTE_AREA,
  type PaletteContribution,
  type RouteContribution,
  ROUTES_AREA,
  SIDEBAR_NAV_AREA,
  type SidebarNavContribution
} from '@hermes/plugin-sdk'

import { createPluginContext } from '@/contrib/plugin'
import { KeyRound } from '@/lib/icons'

import { distribution } from '..'

import { HivePage } from './page'

export function registerHive(): void {
  if (distribution() !== 'reagent') {
    return
  }

  // This is the product's only credential editor, not a user-toggleable extension.
  const ctx = createPluginContext('requrv-core')
  ctx.registerMany([
    {
      id: 'page',
      area: ROUTES_AREA,
      data: { path: '/hive' } satisfies RouteContribution,
      render: () => <HivePage />
    },
    {
      id: 'nav',
      area: SIDEBAR_NAV_AREA,
      order: 40,
      data: { codicon: 'key', label: 'Hive', path: '/hive' } satisfies SidebarNavContribution
    },
    {
      id: 'palette',
      area: PALETTE_AREA,
      data: {
        id: 'requrv-hive',
        icon: KeyRound,
        label: 'Hive',
        keywords: ['key', 'chiave', 'provider', 'model', 'modello'],
        run: () => host.navigate('/hive')
      } satisfies PaletteContribution
    }
  ])
}
