# ReQurv One — release channels stable/canary

Data: 2026-12-16
Branch: `reagent`
Stato: decisioni confermate; fase 1 implementata localmente, build non ancora prodotta

## Obiettivo

ReQurv One / phillis_one, inteso come prodotto completo, deve capire se ci sono
aggiornamenti disponibili e offrire due canali separati:

- **stable**, canale predefinito;
- **canary**, canale che include anche le pre-release.

Il canale non riguarda la KB, le skill, i profili, il provider ReQurv Hive o le credenziali.

## Decisioni confermate

1. Il canale riguarda **ReQurv One / phillis_one come prodotto completo**, non solo il
   backend/runtime interno.
2. Nella prima fase l'app **rileva** l'aggiornamento e **apre la release**; non sostituisce
   l'app in automatico e non sostituisce il payload bundled in-place.
3. Il canale canary usa le **GitHub pre-release** (`isPrerelease=true`), senza introdurre
   subito tag canary dedicati.
4. Il canale scelto è salvato **per installazione ReQurv locale**, non per profilo/utente e
   non globalmente.

## Stato attuale verificato

### App installata

`/Applications/ReQurv One.app/Contents/Resources/install-stamp.json` contiene:

```json
{
  "displayVersion": "2.1.2",
  "tag": "v2.1.2",
  "commit": "3dbca35d784b3c1a919acd00ece4c7271854cdcd",
  "branch": "reagent",
  "payload": "bundled",
  "source": "ci",
  "updateMechanism": "electron-updater",
  "distribution": "desktop-app",
  "channel": null,
  "channelBuild": null
}
```

La build locale è bundled, non è una checkout Git e non ha un canale baked.

### GitHub releases ReQurv One

Al 2026-12-16:

- ultima release **non pre-release**: `v2.0.21`;
- ultima release **pre-release**: `v2.1.0`;
- `v2.1.1` e `v2.1.2` esistono come build locali/tag locale, non ancora come release GitHub
  pubbliche.

### Codice a monte

- `apps/desktop/src/distribution/index.ts` per ReQurv One ha `updateFeed: false` (aggiornamento prodotto separato),
  `updateChannelChoice: false` e `releaseRepository: 'CesaTor/phillis_one'`.
- La UI upstream ha canali `stable`/`canary`/`main`, ma il selettore è nascosto per ReQurv
  One e le URL canary/docs puntano a Nous: non vanno riusate.
- Il controllo backend upstream esiste per installazioni Git; le installazioni bundled
  rispondono `not-a-git-checkout`.
- `.github/workflows/reagent-release.yml` produce release `vX.Y.Z`; non distingue ancora
  stabilmente il canale canary/pre-release.

## Architettura fase 1

### Controllo read-only nel renderer ReQurv

Aggiungere un modulo ReQurv dedicato che legge le GitHub Release del repository prodotto:

```text
https://api.github.com/repos/CesaTor/phillis_one/releases?per_page=50
```

Regole:

- release draft escluse;
- `stable`: ultima release non draft e non pre-release;
- `canary`: ultima release non draft marcata come pre-release;
- nessuna richiesta a Nous;
- nessuna chiave o dato locale inviato;
- cache breve in memoria (5 minuti) e «Controlla ora» per forzare il controllo;
- GitHub irraggiungibile o risposta HTTP non valida: errore esplicito, mai «aggiornato»
  falso.

### Confronto versioni

La versione corrente arriva da `$desktopVersion` (`appVersion` o `baseVersion`). Un
aggiornamento è disponibile solo se la versione della release più recente del canale scelto
è semanticamente più nuova della versione locale.

Esempi con la situazione attuale:

| Versione locale | Canale | Release più recente | Esito |
|---|---|---|---|
| `2.1.2` | stable | `v2.0.21` | nessun aggiornamento |
| `2.1.2` | canary | `v2.1.0` | nessun aggiornamento |
| `2.0.21` | canary | `v2.1.0` | aggiornamento disponibile |

A parità di versione non viene mostrato un aggiornamento: la prima fase non confronta tag
equivoci o commit diversi.

### Persistenza del canale

Usare la chiave locale ReQurv:

```text
hermes.desktop.requrvReleaseChannel.v1
```

Valori:

- `stable` (default);
- `canary`.

La chiave usa il persistence store dell'app, per installazione locale. Non modifica il record
upstream `update.installs.<sha16>` e non scrive nel `config.yaml` del backend.

### UI

Aggiungere una riga ReQurv nella pagina Aggiornamenti/Info prodotto, visibile solo quando
`productReleaseChannels()` esiste (ossia solo per ReQurv One).

Contenuto:

- titolo: `Aggiornamenti ReQurv One`;
- descrizione: `Stable è il canale consigliato. Canary include le pre-release.`;
- selettore: `Stable` / `Canary`;
- stato:
  - controllo in corso;
  - nessuna release pubblicata;
  - aggiornato alla release più recente del canale;
  - aggiornamento disponibile;
  - controllo non riuscito;
- azioni:
  - `Controlla ora`;
  - `Apri release` quando c'è un aggiornamento.

`Apri release` apre solo l'URL GitHub Release della release scelta. Non prova a sostituire
payload bundled o checkout Git.

Nella UI non devono comparire percorsi assoluti, link Nous, chiavi o dettagli di installazione
non necessari.

## File modificati / introdotti

Fase 1:

- `apps/desktop/src/distribution/index.ts`
  - nuova predicate `productReleaseChannels()`;
  - ReQurv One espone `['stable', 'canary']`;
  - `updateChannelChoice` resta `false` per non riattivare il selettore upstream con `main`
    e link Nous.
- `apps/desktop/src/distribution/updates/releases.ts`
  - parsing e confronto versioni;
  - lettura GitHub Release;
  - scelta stable/canary;
  - cache breve.
- `apps/desktop/src/distribution/updates/channel-row.tsx`
  - riga UI ReQurv;
  - persistenza canale per installazione;
  - stato, errore, controllo manuale e apertura release.
- `apps/desktop/src/app/settings/about-settings.tsx`
  - mostra la riga ReQurv solo quando `productReleaseChannels()` esiste.
- `apps/desktop/src/distribution/updates/channel-row.test.tsx`
  - default stable;
  - scelta canary persistita;
  - aggiornamento disponibile/pre-release;
  - apertura release;
  - errore GitHub senza fake latest.

## Test eseguiti

- `vitest` su `src/distribution/updates/channel-row.test.tsx`: 3 test passati.
- `vitest` su `src/app/settings/about-settings.test.tsx`: test pagina aggiornati, nessuna
  regressione osservata nei test esistenti.

Da ripetere prima della build:

- test mirati ReQurv One con `HERMES_DISTRIBUTION=reagent` e senza;
- typecheck completo del progetto desktop (eventuali errori esistenti non correlati vanno
  separati da questi);
- build macOS bundled locale;
- verifica install stamp;
- verifica che la app non modifichi KB/provider/chiavi.

## Pubblicazione canary

Per ora il canale canary è letto dalle GitHub pre-release. La pubblicazione manuale è:

```bash
gh release create vX.Y.Z \
  --repo CesaTor/phillis_one \
  --prerelease \
  --verify-tag \
  --title "ReQurv One X.Y.Z (pre-release)" \
  --notes-file notes.md
```

Verifiche dopo la pubblicazione:

```bash
gh release view vX.Y.Z --repo CesaTor/phillis_one --json isPrerelease,assets
gh api repos/CesaTor/phillis_one/releases/latest \
  --jq '.tag_name'
```

La release `latest` GitHub non deve cambiare quando si pubblica una pre-release.

## Fuori da questa fase

- sostituzione in-place del payload bundled;
- package canary side-by-side;
- feed electron-updater dedicati ReQurv;
- canale `main` o commit non rilasciati;
- aggiornamento automatico senza azione dell'utente;
- modifiche a tag, KB, skill, provider o chiavi.

## Rischi e mitigazioni

| Rischio | Mitigazione |
|---|---|
| Canary pubblicata come stable | stable legge solo release non pre-release; test dedicato |
| GitHub rate limit | cache breve, messaggio errore chiaro, no fake latest |
| Build locale più nuova delle release GitHub | confronto semantico version, no downgrade |
| UI upstream che punta a Nous | riga ReQurv separata, nessuna URL upstream |
| Canale salvato nel posto sbagliato | chiave locale ReQurv, non record upstream |
| Aggiornamento bundled in-place rischioso | fuori dalla fase 1; solo aprire release |

## Rollback

La fase 1 è reversibile:

- rimuovere la riga UI ReQurv da `about-settings.tsx`;
- rimuovere `apps/desktop/src/distribution/updates/`;
- rimuovere `productReleaseChannels()` da `distribution/index.ts`;
- cancellare la chiave `hermes.desktop.requrvReleaseChannel.v1` dal locale;
- nessuna migration dati;
- nessuna modifica a tag, release o feed.

## Checklist

- [x] Il canale riguarda ReQurv One / phillis_one come prodotto completo.
- [x] Default `stable`.
- [x] Canary include pre-release GitHub.
- [x] La prima fase non aggiorna in-place il payload bundled.
- [x] Il canale è per installazione locale ReQurv One.
- [x] Pubblicazione canary come GitHub pre-release.
- [ ] Build macOS bundled con la nuova riga UI.
- [ ] Verifica su app installata.
