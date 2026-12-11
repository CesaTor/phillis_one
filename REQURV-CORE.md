# Il layer custom di ReQurv One — piano

`main..HEAD` oggi tocca **71 file upstream** (12 in `src/app/settings`). Questo piano riduce il
delta ai soli seam che *devono* essere toccati e organizza il resto in due plugin con contratti
diversi: uno **core** (pre-abilitato, non rimovibile) e uno **kb** (pre-installato, disabilitabile).

Riferimenti verificati nel repo:

- `apps/docs/content/en/developer-guide/desktop-plugin-sdk.md` — punti di contribuzione
  (`ROUTES_AREA`, `SIDEBAR_NAV_AREA`, `SETTINGS_PLUGINS_AREA`, `STATUSBAR_AREAS`), `host.request`,
  `host.i18n.registerAppLocale`.
- `apps/desktop/src/plugins/kanban/` — plugin bundled di riferimento: pagina `/kanban` + nav +
  statusbar, zero modifiche al core.
- `src/distribution/knowledge-base/plugin.tsx` — nostro precedente di plugin desktop.
- Metodi JSON-RPC per `host.request`: `config.get`, `config.set`, `model.options`,
  `model.save_key`, `reload.env` (`apps/shared/src/gateway-contract.generated.ts`).

---

## 0. I cinque pilastri e il loro seam

| Pilastro | Meccanismo | Seam (file) | Stato |
|---|---|---|---|
| Rebranding | identità di build + nomi sul catalogo risolto | `apps/desktop/product-identity.cjs`, `src/distribution/{index,branding,theme}.ts` | **fatto** |
| Tracking rimosso | un predicato letto da ogni emettitore | `src/store/desktop-metrics.ts:519` + `metricsAllowed()` | **fatto**, da verificare |
| Pagine nascoste | un filtro, non dodici patch | `src/app/settings/{subpages,settings-manifest}.ts` + tabella in `distribution` | **da fare** |
| `requrv-core` | plugin desktop bundled con `required: true` | `src/plugins/requrv-core/**` + `src/contrib/{plugin,plugins,plugins-store}.ts` | **da fare** |
| `requrv-kb` | plugin agente bundled, disabilitabile | `plugins/requrv-kb/**` (rinomina di `hermes-kb`) | **da fare** |

Regola che tiene insieme tutto: **ciò che è nostro sta in un plugin; ciò che è loro resta loro.**
Le patch al core solo dove non esiste un seam (identità, registro, catalogo).

---

## 1. Rebranding — fatto, e come

- Nome, appId, canale, artifact: `apps/desktop/product-identity.cjs` (baked a build time) — seam
  previsto da upstream.
- Nomi nelle stringhe: `src/distribution/branding.ts` applicato **al catalogo i18n risolto**
  (`src/i18n/registry.ts:273`): un punto per tutte le locale e tutti gli overlay.
- Tema, loghi, font, favicon: `src/distribution/{theme,logo}.ts(x)`, `vite.config.ts`,
  `assets/reagent/**`, `public/reagent/**`.

Non resta lavoro strutturale. La coda (metadati dei plugin, frasi inline in
`capabilities/page-copy.ts`) si copre con `host.i18n.registerAppLocale` dal plugin core, o si
lascia: sono nomi di plugin di terzi.

---

## 2. Tracking rimosso — un predicato, non dodici patch

`desktopMetricsEnabled()` è già l'unico cancello:

```ts
return metricsAllowed() && ownsRequestScope(boundOwner) && $desktopMetricsGate.get() === 'on'
```

Con `metrics: false` nell'identità **ogni** emettitore tace (uso delle feature, frame lenti,
apertura aree, messaggistica, navigazione IA) senza toccarne gli interni;
`shared-metrics-settings.tsx` si nasconde già.

Da verificare, sono le uniche cose che possono sfuggire:

1. **Emettitori fuori dal modulo**: `grep -rn "shared_metrics\|posthog\|sentry\|analytics" src/ hermes_cli/`
   per escludere un secondo canale.
2. **Il backend**: `telemetry.shared_metrics.enabled` deve essere ignorato quando la distribuzione
   non raccoglie — una riga dove il gateway legge il flag, altrimenti un profilo importato con
   `true` riaccende tutto.
3. **La cartella `telemetry/`** nel profilo: vuota va bene; se contiene code, il backend scrive
   ancora e va spento alla fonte.

Accettazione: nessuna richiesta verso host di analytics in 10 minuti di uso normale (network log
del renderer) e `telemetry/` vuota.

---

## 3. Pagine nascoste — un filtro, non dodici patch

Oggi la patch è sparsa in `settings/index.tsx`, `subpages.ts`, `settings-home.tsx`,
`settings-home-copy.ts`, `settings-pages-copy.ts`, `moved-tabs.ts`, `types.ts`.

Proposta: **una tabella** in `src/distribution/index.ts` (esiste già `hiddenSettings`) letta da
**due** punti:

| Punto | Cosa filtra |
|---|---|
| `src/app/settings/subpages.ts` | voci di nav e rotte (`settingsSubpages`) |
| `src/app/settings/settings-manifest.ts` | righe (`available: () => !hiddenForProduct(id)`) |

| Pagina | Perché |
|---|---|
| `providers` | sostituita da Hive Keys nel core plugin |
| `model` | sostituita dalla pagina Models nel core plugin |
| `billing`, `usage` | nessun account né portale |
| `config:advanced`, `advanced` | niente da configurare a mano |
| `shared-metrics` | nessun tracciamento |

Restano visibili: `plugins` (serve il toggle del KB), `connections` (deciso: resta), `appearance`,
`voice`/dictation (la dettatura è nostra e funziona).

---

## 4. `requrv-core` — pre-abilitato e **non rimovibile**

### Il contratto "non rimovibile"

Il registro conosce solo `defaultEnabled`: un plugin bundled resta disattivabile dalla UI. Il flag
va nel registro, non nel plugin (il registro decide prima di caricarlo):

| File | Modifica |
|---|---|
| `src/contrib/plugin.ts` | `HermesPlugin.required?: boolean` — "caricato sempre, non disattivabile" |
| `src/contrib/plugins.ts` | `pluginActive()` ignora la decisione utente quando `plugin.required` |
| `src/contrib/plugins-store.ts` | `setPluginEnabled` rifiuta `required` (no-op con motivo) |
| `src/app/capabilities/plugins/plugins-tab.tsx` | toggle `disabled` + spiegazione "componente essenziale di ReQurv One" |

Quattro file, due dei quali sono il seam naturale del registro.

### Contenuto

```
apps/desktop/src/plugins/requrv-core/
├── plugin.tsx       id 'requrv-core', required: true, defaultEnabled: true;
│                    ROUTES_AREA /hive + SIDEBAR_NAV_AREA "Hive" + SETTINGS_PLUGINS_AREA
├── api.ts           host.request: model.options | config.get | config.set |
│                    model.save_key | reload.env  (unico posto con i nomi RPC)
├── page.tsx         la pagina Hive: due sezioni
├── key-page.tsx     Hive Keys: un campo "Paste ReQurv Hive key", stato, salva
├── models-page.tsx  Models: provider in sola lettura, modello dal catalogo live,
│                    effort filtrato per modello, Apply
└── i18n.ts          copy it/en + registerAppLocale per i nomi prodotto
```

Gli effort non si inventano: li dichiara il provider plugin in `model_capabilities`
(`requrv-small-3.8`: low/medium/xhigh — `requrv-giano`: low/high/xhigh).

### Revert che questo abilita (10 file)

`settings/index.tsx`, `providers-settings.tsx`,
`agent-settings/{settings-editor,labels,settings-copy,overview}`,
`model-settings.tsx`, `model-settings-unified.tsx`, `config-settings.tsx`, `types.ts`,
`moved-tabs.ts` → **tornano a `main`**.

Verifica: "Hive" in sidebar apre la pagina; chiave e modello funzionano; nessun toggle sul plugin;
`typecheck` e test verdi.

---

## 5. `requrv-kb` — pre-installato e **disabilitabile**

Oggi: `plugins/hermes-kb/` — `kind: backend`, `name: hermes-kb`, `manifest_version: 2`, tool
`kb_prepare_skill`, 5 hook, `dashboard/plugin_api.py` (+`manifest.json`), `knowledge/`, test in
`tests/plugins/test_hermes_kb.py`, lato desktop in `src/distribution/knowledge-base/**`.

### Mappa di rinomina (meccanica, tutta insieme)

| Dove | Da | A |
|---|---|---|
| directory | `plugins/hermes-kb/` | `plugins/requrv-kb/` |
| `plugin.yaml` | `name: hermes-kb`, description | `name: requrv-kb`, "Base di conoscenza ReQurv" |
| tool agente | `kb_prepare_skill` | **resta `kb_prepare_skill`** (deciso: le skill lo citano, il nome non è un marchio) |
| dashboard | `manifest.json` `{"name":"hermes-kb"}` | `{"name":"requrv-kb"}` |
| test | `tests/plugins/test_hermes_kb.py` | `tests/plugins/test_requrv_kb.py` |
| desktop | `src/distribution/knowledge-base/**` | `src/plugins/requrv-kb/`, id `requrv-kb` (deciso: tutto ciò che è nostro sta in `src/plugins`) |
| Settings | `settings/index.tsx`, `moved-tabs.ts` | riferimenti tolti (la pagina KB ha la sua voce) |

### Contratto

- **Pre-installato**: bundled in `plugins/` → `default on`, nessun `required`, nessun
  `plugins.disabled` forzato.
- **Disabilitabile**: toggle attivo in Capabilities ▸ Plugins; spento, il loader ferma hook e tool.
- **Dati**: la KB utente vive sotto il profilo. Va verificato che il percorso **non** derivi dal
  nome del plugin; se deriva, serve una migrazione una-tantum `hermes-kb → requrv-kb`.

Verifica: `requrv-kb` attivo al primo avvio, toggle funzionante (off → nessun hook), tool
raggiungibile, dati preesistenti ancora letti.

---

## Decisioni prese

| Domanda | Scelta |
|---|---|
| Nome della voce di nav | **Hive** |
| Nome del tool del KB | **resta `kb_prepare_skill`** — nessun alias, nessuna migrazione delle skill |
| Dove vive la pagina KB | **`src/plugins/requrv-kb/`** — la regola è "tutto ciò che è nostro in `src/plugins`" |

Fase 0 è in corso: `apps/desktop/src/plugins/requrv-core/{plugin,page,i18n}.tsx` registra la rotta
`/hive`, la voce di nav e la pagina con le due sezioni (ancora vuote). `typecheck` pulito.

---

## 6. Ordine di lavoro

1. **Pagine nascoste** (tabella + due patch): prerequisito per cancellare le patch di Settings
   senza lasciare buchi nella nav.
2. **`requrv-core` Fase 0** (plugin, api, i18n, pagina vuota) → la pagina si apre, il plugin
   compare in Capabilities.
3. **`requrv-core` Fase 1-2** (Hive Keys, Models) + **revert dei 10 file** → verifica funzionale.
4. **`required`** (4 file) → il toggle sparisce, `setPluginEnabled` rifiuta.
5. **`requrv-kb`** (rinomina + pre-install + test) → verifica KB.
6. **Tracking**: i tre controlli del §2, e la riga nel gateway se serve.

Ogni passo è un commit isolato: se il plugin non regge, si torna a `main` sui file upstream senza
perdere il resto.

---

## 7. Cosa resta patchato, alla fine

| File upstream | Motivo |
|---|---|
| `apps/desktop/product-identity.cjs` | identità di build (seam previsto) |
| `apps/desktop/electron/{main,app-icon,product-home}.ts` | home prodotto, icone, gate launcher |
| `apps/desktop/vite.config.ts` | favicon di distribuzione |
| `apps/desktop/src/contrib/{plugin,plugins,plugins-store}.ts` | contratto `required` |
| `apps/desktop/src/app/settings/{subpages,settings-manifest}.ts` | filtro delle pagine |
| `providers/__init__.py` | esclusione provider upstream dal registry (**da proporre upstream**) |
| `hermes_cli/plugin_catalog.py` | niente catalogo live (**da proporre upstream**) |
| `plugins/model-providers/requrv-hive/**`, `plugins/requrv-kb/**` | roba nostra |

Obiettivo: **da 71 a ~20 file upstream**, ogni patch in un seam dichiarato.

---

## 8. Rischi

1. **`host.request` è JSON-RPC**: un metodo rinominato upstream rompe la pagina a runtime, non in
   compilazione. Mitigazione: nomi in `api.ts` + un test che chiama `model.options` e `config.get`
   contro il gateway vero.
2. **"Providers & Keys" non c'è più in Settings**: la pagina Hive deve essere raggiungibile anche
   da ⌘K e da un link in Settings.
3. **Il plugin non legge `env` come `getEnvVars()`**: oggi basta `model.save_key` + `config.get`;
   se serve leggere lo stato della chiave senza esporla, va aggiunto un RPC (patch nel core
   Python, piccola ma c'è).
4. **Doppia superficie**: finché la pagina upstream non è nascosta, due posti fanno la stessa
   cosa. Fase 1 e 2 si chiudono insieme al revert, non dopo.
5. **Rinomina del KB**: se i percorsi dei dati derivano dal nome del plugin, la rinomina sposta la
   KB di ogni utente. Va verificato **prima** di rinominare la cartella.
