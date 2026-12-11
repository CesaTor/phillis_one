# Piano: `requrv-core` e le nostre pagine

Oggi `main..HEAD` tocca **71 file upstream** (12 solo in `src/app/settings`). Questo piano
sposta Hive Keys e Models in un plugin desktop nostro e riporta a `main` le pagine che abbiamo
modificato, lasciando al core solo ciò che *deve* essere patchato.

Riferimenti verificati nel repo:

- `apps/docs/content/en/developer-guide/desktop-plugin-sdk.md` — punti di contribuzione:
  `ROUTES_AREA`, `SIDEBAR_NAV_AREA`, `SETTINGS_PLUGINS_AREA` (`ctx.registerSettingsPage`),
  `STATUSBAR_AREAS`, `host.request`, `host.i18n.registerAppLocale`.
- `apps/desktop/src/plugins/kanban/` — plugin bundled di riferimento (pagina `/kanban` + nav +
  statusbar, tutto via SDK, zero modifiche al core).
- Metodi JSON-RPC disponibili a `host.request`: `config.get`, `config.set`, `model.options`,
  `model.save_key`, `reload.env`, `tools.configure`, `skills.manage`
  (`apps/shared/src/gateway-contract.generated.ts`).

---

## Architettura

```
apps/desktop/src/plugins/requrv-core/
├── plugin.tsx      # id 'requrv-core', defaultEnabled: true; registra rotta + nav + pagina Settings
├── api.ts          # wrapper tipizzati su host.request (unico punto che conosce i nomi RPC)
├── i18n.ts         # stringhe it/en della pagina
├── key-page.tsx    # Hive Keys: un campo, salva, stato
├── models-page.tsx # Models: provider (testo), modello, effort, Apply
└── page.tsx        # la pagina "Hive" che compone le due sezioni
```

Una sola voce in sidebar, **Hive**, con due sezioni. Il motivo è l'utente non tecnico: due voci
("Hive Keys", "Models") sono due cose da imparare; una pagina con due blocchi è una cosa sola.

I dati passano da `host.request`, non dagli store dell'app: il plugin non importa moduli privati
(la regola `hermes plugins validate` lo vieta).

---

## Fase 0 — scheletro (nessun cambiamento di comportamento)

| File | Cosa |
|---|---|
| `apps/desktop/src/plugins/requrv-core/plugin.tsx` | nuovo: registra `ROUTES_AREA` (`/hive`), `SIDEBAR_NAV_AREA` (label `Hive`, codicon), `SETTINGS_PLUGINS_AREA` (entry con due sub-pages) |
| `apps/desktop/src/plugins/requrv-core/api.ts` | nuovo: `getModelOptions()`, `getConfig()`, `setModel({provider,model})`, `setEffort(level)`, `saveKey(envKey, value)` |
| `apps/desktop/src/plugins/requrv-core/page.tsx` | nuovo: layout + tab fra le due sezioni |
| `apps/desktop/src/plugins/requrv-core/i18n.ts` | nuovo: copy it/en |

Verifica: la voce "Hive" appare in sidebar, la pagina si apre, `pnpm typecheck` pulito, il plugin
compare in Capabilities ▸ Plugins come bundled.

## Fase 1 — Hive Keys diventa nostra

| File | Cosa |
|---|---|
| `requrv-core/key-page.tsx` | nuovo: input password `Paste ReQurv Hive key`, stato (`is_set` via `config.get`), salvataggio `model.save_key` + `reload.env`, link a `hive.requrv.ai` |
| `apps/desktop/src/app/settings/index.tsx` | **revert a main** (via la patch `onlyProviders()` sul gruppo providers) |
| `apps/desktop/src/app/settings/providers-settings.tsx` | **revert a main** |
| `apps/desktop/src/app/agent-settings/settings-editor.tsx` | **revert a main** |
| `apps/desktop/src/app/agent-settings/labels.ts`, `settings-copy.ts`, `overview.tsx` | **revert a main** |

Verifica: la chiave si salva dalla pagina nostra; `GET /api/env` mostra `REQURV_HIVE_API_KEY`
`is_set: true`; la pagina upstream non è raggiungibile (nascosta, non patchata).

## Fase 2 — Models diventa nostra

| File | Cosa |
|---|---|
| `requrv-core/models-page.tsx` | nuovo: provider in sola lettura (`ReQurv Hive`), select modello dal catalogo live (`model.options`), select effort filtrato per modello, Apply (`config.set`) |
| `apps/desktop/src/app/settings/model-settings.tsx` | **revert a main** |
| `apps/desktop/src/app/settings/model-settings-unified.tsx` | **revert a main** |
| `apps/desktop/src/app/settings/config-settings.tsx` | **revert a main** |
| `apps/desktop/src/app/settings/types.ts`, `moved-tabs.ts` | **revert a main** |
| `apps/desktop/src/app/settings/subpages.ts` | patch minima: filtrare le pagine `providers` e `model` quando il prodotto ha le sue |

Gli effort per modello li dichiara il provider plugin (`model_capabilities`), così la pagina non
li inventa: `requrv-small-3.8` → low/medium/xhigh, `requrv-giano` → low/high/xhigh.

Verifica: la pagina elenca `requrv-small-3.8` e `requrv-giano`, l'effort si applica, una chat con
giano risponde (nessun 502 da `reasoning_effort`).

## Fase 3 — config di prodotto, niente seeding a runtime

| File | Cosa |
|---|---|
| `distribution/config.yaml` (template di profilo) | nuovo: `model.provider: requrv-hive`, `model.default: requrv-small-3.8`, `stt.*` con `requrv-transcription` e `prompt` |
| `distribution/distribution.yaml` | nuovo: `env_requires: [REQURV_HIVE_API_KEY]` — l'installer chiede la chiave e scrive `.env.EXAMPLE` |
| `apps/desktop/src/distribution/seed.ts` | **ridurre**: via `seedDictation`, `seedDefaultModel`, `seedCatalogBase`; resta solo il nome del bot e la SOUL |
| `apps/desktop/src/store/onboarding.ts` | **revert a main** (il profilo arriva già configurato: nessuna card) |
| `apps/desktop/src/app/session/hooks/use-model-controls.ts` | valutare revert: la guardia sul modello vuoto resta utile solo se resta il seeding |

Verifica: profilo nuovo → nessuna scelta provider, nessuna card modello, chat funzionante,
dettatura funzionante, tutto scritto in `config.yaml` prima del primo avvio.

## Fase 4 — nomi e copy

| File | Cosa |
|---|---|
| `requrv-core/i18n.ts` | stringhe nostre, caricate con `host.i18n.registerAppLocale` |
| `apps/desktop/src/app/capabilities/page-copy.ts` | valutare revert: se l'overlay copre la frase, la patch sparisce |
| `apps/desktop/src/app/capabilities/plugins/plugins-tab.tsx` | idem (nome/descrizione plugin) |
| `apps/desktop/src/distribution/branding.ts` | resta: è il seam unico per le stringhe che arrivano dal backend (che un overlay non tocca) |

---

## Cosa resta patchato, e perché

| File upstream | Motivo | Nota |
|---|---|---|
| `apps/desktop/product-identity.cjs` | nome, appId, canale, artifact | è il seam previsto da upstream |
| `apps/desktop/electron/main.ts` | home prodotto, icone, gate launcher | necessario |
| `apps/desktop/electron/app-icon.ts` | icona dock/finestra | necessario |
| `apps/desktop/electron/product-home.ts` | `~/.requrv-one` | necessario |
| `apps/desktop/vite.config.ts` | favicon di distribuzione | 10 righe |
| `apps/desktop/src/distribution/**` | identity, branding, tema, knowledge base | nuovo, nostro |
| `providers/__init__.py` | escludere il provider upstream dal registry | **da proporre upstream** |
| `hermes_cli/plugin_catalog.py` | niente catalogo live, voci escluse | **da proporre upstream** |
| `plugins/model-providers/requrv-hive/**` | il nostro provider | nostro per definizione |

Obiettivo: **da 71 a ~20-25 file upstream toccati**, con le patch concentrate in 4 punti
(identità, provider, catalogo, manifest Settings) invece che sparse in 12 file di Settings.

---

## Rischi e mitigazioni

1. **`host.request` è JSON-RPC, non HTTP**: un metodo rinominato upstream rompe la pagina a
   runtime, non in compilazione. Mitigazione: tutti i nomi in `api.ts` + un test che chiama
   `model.options` e `config.get` contro il gateway vero (il sandbox lo fa già).
2. **L'utente cerca "Providers & Keys" in Settings e non c'è più**: la voce di nav "Hive" deve
   essere raggiungibile anche da Settings (link) e dalla palette ⌘K.
3. **Il plugin non può leggere `env` come `getEnvVars()`**: oggi basta `model.save_key` +
   `config.get`; se manca un RPC (es. leggere lo stato della chiave senza esporla) va aggiunto
   un metodo al backend — piccola patch, ma nel core Python.
4. **Doppia superficie**: finché la pagina upstream non è nascosta, esistono due posti che fanno
   la stessa cosa. La Fase 1 e 2 vanno chiuse insieme al revert, non dopo.

---

## Ordine consigliato

`Fase 0` → `Fase 1` + verifica → `Fase 2` + verifica → `Fase 3` + verifica → `Fase 4`.

Ogni fase è un commit isolato e reversibile: se la pagina plugin non regge, si torna a main sui
file upstream senza perdere il resto.
