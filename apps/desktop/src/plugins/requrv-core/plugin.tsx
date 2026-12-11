/**
 * requrv-core — the product's own surface, as a bundled plugin rather than a patched page.
 *
 * Everything ReQurv One adds to the stock app lives behind this id: a "Hive" page in the sidebar
 * with the two decisions a user actually has (the key, the model). It is required: the app has no
 * other way to set either, so the plugin cannot be switched off.
 */

import {
  type HermesPlugin,
  type RouteContribution,
  ROUTES_AREA,
  SIDEBAR_NAV_AREA,
  type SidebarNavContribution
} from '@hermes/plugin-sdk'

import { HIVE_COPY } from './i18n'
import { HivePage } from './page'

const plugin: HermesPlugin = {
  id: 'requrv-core',
  name: 'ReQurv Hive',
  description: 'La chiave e il modello di ReQurv Hive.',
  defaultEnabled: true,
  register: ctx => {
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
        data: { codicon: 'key', label: HIVE_COPY.nav, path: '/hive' } satisfies SidebarNavContribution
      }
    ])
  }
}

export default plugin
