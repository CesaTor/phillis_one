import {
  host,
  PALETTE_AREA,
  type PaletteContribution,
  type RouteContribution,
  ROUTES_AREA,
  SIDEBAR_NAV_AREA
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
    // No rail entry: the page is the Hive row in Settings, and the rail stays the five places
    // people work in. The route and the palette entry stay so IT can still deep-link to it.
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
