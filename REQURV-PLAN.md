# ReQurv One su Hermes — piano completo del layer custom

**Stato:** bozza per approvazione · **Branch:** `100x/requrv-one-lockdown` (33 commit su `main`)
**Delta attuale:** 71 file upstream modificati · 129 file aggiunti · 2 rimossi

Questo documento descrive **tutto** ciò che ReQurv One aggiunge all'app Hermes: i cinque pilastri,
il meccanismo di ognuno, i file esatti da creare, modificare o **riportare a `main`**, i criteri di
accettazione e i rischi. Si legge in ~10 minuti; la checklist di approvazione è in fondo.

---

## 1. Principio

> **Ciò che è nostro sta in un plugin; ciò che è loro resta loro.**

Le patch al core sono ammesse **solo** dove non esiste un seam pubblico: identità di build,
registro dei plugin, catalogo. Tutto il resto — pagine, chiavi, modelli — vive in due plugin:

| Plugin | Tipo | Contratto |
|---|---|---|
| `requrv-core` | desktop bundled | **pre-abilitato e non rimovibile**: senza di lui non si configura né chiave né modello |
| `requrv-kb` | agente (backend) + desktop | **pre-installato e disabilitabile**: è valore aggiunto, non infrastruttura |

---

## 2. I cinque pilastri

| Pilastro | Meccanismo | Seam | Stato |
|---|---|---|---|
| **Rebranding** | identità di build + nomi sul catalogo i18n risolto | `apps/desktop/product-identity.cjs`, `src/distribution/{index,branding,theme}.ts(x)` | **fatto** |
| **Tracking rimosso** | un predicato letto da ogni emettitore | `src/store/desktop-metrics.ts:519` + `metricsAllowed()` | **fatto**, 3 verifiche aperte |
| **Pagine nascoste** | una tabella + due punti di lettura | `src/app/settings/{subpages,settings-manifest}.ts` | **da fare** |
| **`requrv-core`** | plugin desktop bundled con `required: true` | `src/plugins/requrv-core/**` + `src/contrib/{plugin,plugins,plugins-store}.ts` | **Fase 0 fatta** |
| **`requrv-kb`** | rinomina di `hermes-kb`, bundled, disabilitabile | `plugins/requrv-kb/**`, `src/plugins/requrv-kb/**` | **da fare** |

### Riferimenti verificati

- `apps/docs/content/en/developer-guide/desktop-plugin-sdk.md` — `ROUTES_AREA`, `SIDEBAR_NAV_AREA`,
  `SETTINGS_PLUGINS_AREA` (`ctx.registerSettingsPage`), `STATUSBAR_AREAS`, `host.request`,
  `host.i18n.registerAppLocale`.
- `apps/desktop/src/plugins/kanban/` — plugin bundled di riferimento (pagina `/kanban` + nav +
  statusbar, zero modifiche al core).
- Metodi JSON-RPC per `host.request` (`apps/shared/src/gateway-contract.generated.ts`):
  `config.get`, `config.set`, `model.options`, `model.save_key`, `reload.env`.

---

## 3. Rebranding (fatto)

| Cosa | Dove | Note |
|---|---|---|
| nome, appId, canale, artifact | `apps/desktop/product-identity.cjs` | seam previsto da upstream (baked a build time) |
| nomi nelle stringhe | `src/distribution/branding.ts` → `src/i18n/registry.ts:273` | un punto per tutte le locale e overlay |
| tema, loghi, font, favicon | `src/distribution/{theme,logo}.ts(x)`, `vite.config.ts`, `assets/reagent/**`, `public/reagent/**` | |

Resta solo la coda non strutturale: metadati dei plugin (`Hermes Mobile App Connector`, ecc.) e
frasi inline in `capabilities/page-copy.ts`. Copribili con `host.i18n.registerAppLocale` dal core
plugin, oppure lasciati: sono nomi di plugin di terzi.

---

## 4. Tracking rimosso (fatto, da verificare)

`desktopMetricsEnabled()` è l'unico cancello del modulo:

```ts
return metricsAllowed() && ownsRequestScope(boundOwner) && $desktopMetricsGate.get() === 'on'
```

Con `metrics: false` nell'identità, **ogni** emettitore tace (uso feature, frame lenti, aree,
messaggistica, navigazione IA) senza toccarne gli interni. `shared-metrics-settings.tsx` si nasconde
già. Nessuna patch necessaria.

Verifiche aperte:

1. `grep -rn "shared_metrics\|posthog\|sentry\|analytics" apps/desktop/src hermes_cli/` → escludere
   un secondo canale.
2. Il gateway deve **ignorare** `telemetry.shared_metrics.enabled` quando la distribuzione non
   raccoglie: altrimenti un profilo importato con `true` riaccende tutto. (1 riga, se serve.)
3. `telemetry/` nel profilo deve restare vuota.

**Accettazione:** 10 minuti di uso normale, network log del renderer senza richieste verso host di
analytics, `telemetry/` vuota.

---

## 5. Pagine nascoste (una tabella, due letture)

Oggi la patch è sparsa in 7 file (`settings/index.tsx`, `subpages.ts`, `settings-home.tsx`,
`settings-home-copy.ts`, `settings-pages-copy.ts`, `moved-tabs.ts`, `types.ts`).

**Proposta:** una tabella in `src/distribution/index.ts` (esiste già `hiddenSettings`), letta da:

| Punto | Cosa filtra |
|---|---|
| `src/app/settings/subpages.ts` | voci di nav e rotte (`settingsSubpages`) |
| `src/app/settings/settings-manifest.ts` | righe, con `available: () => !hiddenForProduct(id)` |

| Pagina nascosta | Perché |
|---|---|
| `providers` | sostituita da **Hive** (chiave) |
| `model` | sostituita da **Hive** (modello) |
| `billing`, `usage` | nessun account né portale |
| `config:advanced`, `advanced` | niente da configurare a mano |
| `shared-metrics` | nessun tracciamento |

Restano visibili: `plugins` (serve il toggle del KB), `connections` (deciso: resta così),
`appearance`, `voice`/dictation.

**Accettazione:** nelle Settings non compaiono le sei pagine; `plugins` e `connections` sì; nessuna
rotta orfana (un deep link a una pagina nascosta non apre il vuoto).

---

## 6. `requrv-core` — pre-abilitato e non rimovibile

### 6.1 Contratto `required`

Il registro conosce solo `defaultEnabled`: un plugin bundled resta disattivabile dalla UI. Il flag
va nel registro, non nel plugin (il registro decide prima di caricarlo).

| File | Modifica |
|---|---|
| `src/contrib/plugin.ts` | `HermesPlugin.required?: boolean` — "caricato sempre, non disattivabile" |
| `src/contrib/plugins.ts` | `pluginActive()` ignora la decisione utente quando `plugin.required` |
| `src/contrib/plugins-store.ts` | `setPluginEnabled` rifiuta `required` (no-op con motivo) |
| `src/app/capabilities/plugins/plugins-tab.tsx` | toggle `disabled` + "componente essenziale di ReQurv One" |

**Accettazione:** in Capabilities ▸ Plugins il toggle del core è disabilitato con la spiegazione;
`setPluginEnabled('requrv-core', false)` non ha effetto; con un `localStorage` che dice "off" il
plugin si carica comunque.

### 6.2 Contenuto

```
apps/desktop/src/plugins/requrv-core/
├── plugin.tsx       id 'requrv-core', required: true, defaultEnabled: true
│                    ROUTES_AREA /hive · SIDEBAR_NAV_AREA "Hive" · SETTINGS_PLUGINS_AREA
├── api.ts           host.request: model.options | config.get | config.set |
│                    model.save_key | reload.env   (unico posto con i nomi RPC)
├── page.tsx         la pagina Hive: due sezioni (fatta, vuota)
├── key-page.tsx     "Paste ReQurv Hive key": stato, salva, link a hive.requrv.ai
├── models-page.tsx  provider in sola lettura, modello dal catalogo live,
│                    effort filtrato per modello, Apply
└── i18n.ts          copy it/en della pagina
```

Gli effort **non si inventano**: li dichiara il provider plugin in `model_capabilities`
(`requrv-small-3.8`: low/medium/xhigh · `requrv-giano`: low/high/xhigh — misurati contro l'API).

**Accettazione:** la chiave si salva (`GET /api/env` → `is_set: true`); il selettore modello elenca
`requrv-small-3.8` e `requrv-giano`; cambiando modello ed effort una chat risponde (nessun 502 da
`reasoning_effort`).

### 6.3 Revert che questo abilita (10 file → `main`)

`settings/index.tsx`, `settings/providers-settings.tsx`,
`agent-settings/{settings-editor,labels,settings-copy,overview}`,
`settings/{model-settings,model-settings-unified,config-settings,types,moved-tabs}`.

**Accettazione:** `git diff main -- <quei file>` è vuoto; l'app funziona come sopra; `typecheck` e
test verdi.

---

## 7. `requrv-kb` — pre-installato e disabilitabile

Oggi: `plugins/hermes-kb/` (`kind: backend`, `manifest_version: 2`, tool `kb_prepare_skill`, 5 hook,
`dashboard/plugin_api.py` + `manifest.json`, `knowledge/`), test `tests/plugins/test_hermes_kb.py`,
lato desktop in `src/distribution/knowledge-base/**`.

### 7.1 Rinomina

| Dove | Da | A |
|---|---|---|
| directory | `plugins/hermes-kb/` | `plugins/requrv-kb/` |
| `plugin.yaml` | `name: hermes-kb` | `name: requrv-kb`, "Base di conoscenza ReQurv" |
| tool agente | `kb_prepare_skill` | **resta `kb_prepare_skill`** (deciso) |
| dashboard | `manifest.json` `{"name":"hermes-kb"}` | `{"name":"requrv-kb"}` |
| test | `tests/plugins/test_hermes_kb.py` | `tests/plugins/test_requrv_kb.py` |
| desktop | `src/distribution/knowledge-base/**` | `src/plugins/requrv-kb/`, id `requrv-kb` (deciso) |
| Settings | riferimenti in `settings/index.tsx`, `moved-tabs.ts` | tolti (la pagina KB ha la sua voce) |

### 7.2 Contratto

- **Pre-installato**: bundled in `plugins/` → `default on`; nessun `required`, nessun
  `plugins.disabled` forzato.
- **Disabilitabile**: toggle attivo; spento, il loader ferma hook e tool.
- **Dati**: la KB utente vive sotto il profilo. **Da verificare prima** che il percorso non derivi
  dal nome del plugin: se deriva, serve una migrazione una-tantum.

**Accettazione:** `requrv-kb` attivo al primo avvio; toggle funzionante (off → nessun hook); tool
raggiungibile dall'agente; dati preesistenti ancora letti.

---

## 8. Fasi, in ordine

| # | Fase | Crea | Modifica | Riporta a `main` | Accettazione |
|---|---|---|---|---|---|
| 0 | scheletro core | `requrv-core/{plugin,page,i18n}.tsx` | — | — | **fatta**: `/hive` + nav "Hive", typecheck pulito |
| 1 | Hive Keys | `key-page.tsx` | `subpages.ts` (filtro) | 6 file (settings + agent-settings) | chiave salvata, pagina upstream non raggiungibile |
| 2 | Models | `models-page.tsx`, `api.ts` | `settings-manifest.ts` | 5 file (model/config settings) | due modelli + effort, chat ok |
| 3 | `required` | — | `contrib/{plugin,plugins,plugins-store}.ts`, `plugins-tab.tsx` | — | toggle assente, disable rifiutato |
| 4 | `requrv-kb` | `plugins/requrv-kb/**`, `src/plugins/requrv-kb/**` | — | — | plugin visibile, toggle ok, dati letti |
| 5 | tracking | — | (forse 1 riga nel gateway) | — | nessuna richiesta analytics, `telemetry/` vuota |
| 6 | copy | — | `requrv-core/i18n.ts` (`registerAppLocale`) | 2 file se coperti | nessun "Hermes" visibile |

Ogni fase è **un commit isolato e reversibile**.

---

## 9. Cosa resta patchato, alla fine

| File upstream | Motivo | Nota |
|---|---|---|
| `apps/desktop/product-identity.cjs` | identità di build | seam previsto |
| `apps/desktop/electron/{main,app-icon,product-home}.ts` | home `~/.requrv-one`, icone, gate launcher | necessario |
| `apps/desktop/vite.config.ts` | favicon di distribuzione | ~10 righe |
| `apps/desktop/src/contrib/{plugin,plugins,plugins-store}.ts` | contratto `required` | 3 file, seam del registro |
| `apps/desktop/src/app/settings/{subpages,settings-manifest}.ts` | filtro delle pagine | 2 file |
| `providers/__init__.py` | esclusione provider upstream dal registry | **proporre upstream** |
| `hermes_cli/plugin_catalog.py` | niente catalogo live, voci escluse | **proporre upstream** |
| `plugins/model-providers/requrv-hive/**`, `plugins/requrv-kb/**` | roba nostra | |

**Obiettivo: da 71 a ~20 file upstream**, ognuno in un seam dichiarato.

---

## 10. Rischi

1. **`host.request` è JSON-RPC**: un metodo rinominato upstream rompe la pagina a runtime, non in
   compilazione. → nomi in `api.ts` + test che chiama `model.options`/`config.get` sul gateway vero.
2. **"Providers & Keys" sparisce da Settings**: la pagina Hive deve essere raggiungibile da ⌘K e da
   un link in Settings.
3. **Il plugin non legge `env` come `getEnvVars()`**: oggi basta `model.save_key` + `config.get`; se
   serve leggere lo stato della chiave senza esporla, va aggiunto un RPC (patch piccola ma nel core
   Python).
4. **Doppia superficie**: finché la pagina upstream non è nascosta, due posti fanno la stessa cosa →
   fasi 1 e 2 si chiudono insieme al revert.
5. **Rinomina KB**: se i percorsi dati derivano dal nome del plugin, la rinomina sposta la KB di ogni
   utente → verificare **prima**.

---

## 11. Verifica — come si prova ogni cosa

| Cosa | Come |
|---|---|
| typecheck | `cd apps/desktop && pnpm run typecheck` |
| test | `pnpm exec vitest run --project ui-node --project electron --project ui <paths>` |
| pagina viva | CDP su `127.0.0.1:9222`: `document.body.innerText` sulla rotta `/hive` |
| chiave | `window.hermesDesktop.api({path:'/api/env'})` → `REQURV_HIVE_API_KEY.is_set` |
| modelli | `…/api/model/options` → `{model, provider, rows[].models}` |
| nessun nous | scansione DOM: `hermes`, `nous`, `sign in`, href a `nousresearch` |
| nessun tracking | network log del renderer + `telemetry/` vuota |
| KB | tool presente, toggle off → hook fermi, dati ancora letti |

---

## 12. Decisioni prese

| Domanda | Scelta |
|---|---|
| Nome della voce di nav | **Hive** |
| Nome del tool del KB | **resta `kb_prepare_skill`** |
| Dove vive la pagina KB | **`src/plugins/requrv-kb/`** |
| Connections | **resta com'è** per ora |
| Provider upstream (`nous`) | **non registrato** (escluso nel registry) |
| Catalogo plugin | **nostro** (`CesaTor/requrv-skills` su Pages), base sostituibile da config |

---

## 13. Da decidere (prima delle fasi 1 e 4)

1. **Rotta `/hive`**: va bene, o preferisci `/hive` + `/hive/models` come sottopagine (deep link
   separati per chiave e modello)?
2. **Voce in Settings ▸ Plugins**: oltre alla nav, la pagina Hive deve comparire anche lì
   (`SETTINGS_PLUGINS_AREA`)? Costa poco, ma è una seconda porta.
3. **KB**: la voce in sidebar si chiama "Knowledge" o "KB"? E va dentro la pagina Hive o resta
   separata (oggi è una pagina sua)?
4. **Migrazione dati KB**: se il percorso deriva dal nome del plugin, accetti una migrazione
   automatica al primo avvio (rinomina cartella) o preferisci un avviso manuale?

---

## 14. Checklist di approvazione

- [ ] Il principio "plugin per il nostro, patch solo per i seam" è quello che voglio
- [ ] `requrv-core` non rimovibile va bene (4 file nel registro)
- [ ] `requrv-kb` disabilitabile va bene (nessun `required`)
- [ ] Le sei pagine nascoste sono quelle giuste
- [ ] I 10 revert (settings + agent-settings + model/config) sono ok
- [ ] Le due patch Python (`providers/__init__.py`, `plugin_catalog.py`) restano nel fork, con
      proposta upstream
- [ ] Le 4 domande del §13 hanno una risposta

Approvato il piano, si parte dalla **Fase 1** (Hive Keys) e si chiude con i revert nella stessa
tornata, così non esiste mai un momento con due superfici che fanno la stessa cosa.
