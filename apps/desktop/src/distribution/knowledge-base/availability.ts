import { useStore } from '@nanostores/react'
import { useEffect } from 'react'

import { useGatewayRequest } from '@/app/gateway/hooks/use-gateway-request'
import { $agentPlugins, $agentPluginsProfile, $agentPluginsStatus, loadAgentPlugins } from '@/store/agent-plugins'
import { $settingsScopeProfile } from '@/store/settings-scope'

/**
 * Whether the Knowledge Base page should be offered.
 *
 * The page only configures the `hermes-kb` plugin, so it belongs in the nav only
 * while that plugin is enabled: a customer who does not want the company knowledge
 * base switches the plugin off, and the page leaves the nav and the settings home
 * with it — the same way any other plugin's surface appears and disappears.
 *
 * The plugin ships on by default and the agent catalog loads lazily, so until a
 * catalog row says otherwise the page stays. When the catalog is not yet loaded for
 * the profile being edited, ask for it: the nav needs the answer to gate this page,
 * and `loadAgentPlugins` de-duplicates in-flight calls.
 */
export function useKnowledgeBaseAvailable(): boolean {
  const agentPlugins = useStore($agentPlugins)
  const agentPluginsProfile = useStore($agentPluginsProfile)
  const agentPluginsStatus = useStore($agentPluginsStatus)
  const scopeProfile = useStore($settingsScopeProfile)
  const { requestGateway } = useGatewayRequest()

  useEffect(() => {
    if (requestGateway && agentPluginsProfile !== scopeProfile) {
      void loadAgentPlugins(requestGateway, scopeProfile)
    }
  }, [requestGateway, agentPluginsProfile, scopeProfile])

  // Until the catalog for the profile being edited is in, there is nothing to read and the
  // plugin ships on by default, so the page stays. Once it is in, a missing row means the
  // plugin is switched off (a disabled plugin drops out of the list), so the page goes too.
  if (agentPluginsStatus !== 'ready' || agentPluginsProfile !== scopeProfile) {
    return true
  }

  const kb = agentPlugins.find(plugin => plugin.name === 'hermes-kb')

  return kb ? kb.status === 'enabled' : false
}