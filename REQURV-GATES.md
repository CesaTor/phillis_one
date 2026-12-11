# Verifiche ReQurv One — edizione aziendale

I test automatici sotto verificano i percorsi modificati, registrati nei commit da `b06c8b345a` a `3c9a7ba179`. Non certificano un installer né l’assenza di traffico Nous in un’app installata.

| Esito | Verifica | Evidenza |
|---|---|---|
| Passa | Catalogo Hermes stock e snapshot ReQurv | I test Python coprono cache, feed, pin e rifiuto delle installazioni non approvate. Desktop non usa né RPC remoto né `fetch` per il lookup ReQurv. Il test IPC Electron accetta la sorgente al pin e rifiuta una sorgente o un ref fuori catalogo. |
| Passa | Shared metrics con preferenze importate | Un profilo con `enabled: true` e `send: true` resta opt-in su Hermes stock, ma non raccoglie né invia shared metrics in ReQurv. La cattura di rete resta da fare. |
| Passa | Hive e impostazioni | Il typecheck passa. I test coprono chiave rifiutata non salvata, assegnazione del modello, runtime importato non Hive, fallback backend che non usa credenziali Nous e redirect dei vecchi link Settings. Lettura, verifica, salvataggio e assegnazione rispettano il profilo attivo locale o remoto; cambiando connessione durante una verifica, il salvataggio rimane sul profilo di partenza. |
| Passa | KB locale | Verifica e salvataggio della struttura, rifiuto di release o cartella non valide, accesso dal profilo principale locale, `plugins.disabled` rispettato a un caricamento nuovo senza cancellare `plugin-data/hermes-kb/connection.json`. |
| Passa | Confine del provider | `python3 scripts/boundary_lint.py --check` passa senza nuove eccezioni. |
| Passa | Contratti di identità e packaging | I test coprono home, icone, identità dell’installer ed exe. Non producono DMG/MSIX. |
| Aperto | Lint Desktop completo | `pnpm -C apps/desktop lint` segnala 27 errori di ordine degli import in file non modificati da questo intervento. |
| Aperto | Pilot su installer macOS e Windows | Richiede pacchetti, credenziale Hive di test e sorgenti approvate da IT. Eseguire i percorsi del [piano](REQURV-PLAN.md) con profilo nuovo e importato; osservare renderer, Electron, gateway e processi figli. |

## Riprodurre i test mirati

Da un checkout con `pnpm install --frozen-lockfile` e un ambiente Hermes di test isolato già attivato:

```bash
# Python 3.14 via source ./activate: i test Git del catalogo preparano un runtime PM.
scripts/run_tests.sh \
  tests/hermes_cli/test_requrv_distribution.py tests/hermes_cli/test_plugin_catalog.py \
  tests/plugins/test_hermes_kb.py tests/hermes_cli/test_plugins_cmd_catalog.py \
  tests/hermes_cli/test_plugin_install_ref.py tests/hermes_cli/test_desktop_plugin_install.py \
  tests/hermes_cli/test_shared_metrics_send_config.py tests/hermes_cli/test_resolve_provider_corrupt_config.py \
  tests/providers/test_auth_registry_import_order.py --file-retries 0 -- --tb=short

pnpm -C apps/desktop typecheck
pnpm -C apps/desktop exec vitest run src/distribution \
  src/app/settings/moved-tabs.test.ts src/app/settings/subpages.test.ts \
  src/app/command-palette/settings-destinations.test.ts \
  src/app/capabilities/catalog/catalog-data.test.ts src/app/capabilities/plugins/plugins-tab.test.tsx \
  src/app/gateway/report-startup-latency.test.ts src/store/onboarding.test.ts \
  src/lib/plugin-catalog.test.ts electron/fs-ipc.test.ts electron/fs-ipc-plugin-root.test.ts
pnpm -C apps/desktop exec vitest run scripts/packaging-identity.reagent.test.mjs \
  scripts/set-exe-identity.reagent.test.mjs electron/product-home.test.ts electron/app-icon.distribution.test.ts
python3 scripts/boundary_lint.py --check
git diff --check
```

Ultima esecuzione su macOS: **163 test Python passati**, uno saltato perché Windows; **205 test Desktop passati** (189 funzionali, 16 di identità/packaging). Nessuna chat Hive dal vivo, installazione o cattura di rete eseguita.
