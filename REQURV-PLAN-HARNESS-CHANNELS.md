# ReQurv One — Harness update channels (piano)

Data: 2026-12-16
Branch: `reagent`
Stato: piano da approvare, nessuna modifica codice produttivo inclusa

## Obiettivo

ReQurv One deve capire se il proprio harness — il runtime agent ReQurv/Hermes contenuto o
installato dall'app — ha aggiornamenti disponibili, e deve esporre due canali separati:

- **stable**, canale predefinito;
- **canary**, canale che include anche le pre-release.

Il canale non riguarda la KB, le skill, i profili, il provider ReQurv Hive o le credenziali.

## Definizioni operative

Per **harness** intendo il runtime agent ReQurv One: il codice `hermes-agent` usato dal
gateway. Nelle installazioni ReQurv One può avere due forme:

1. **bundled**: il payload è dentro l'app (`agent-payload`), aggiornato insieme all'app;
2. **source/bootstrap**: il backend è una checkout Git sotto `~/.requrv_one`, aggiornato da
   `hermes update` / installer.

Per **canale harness** intendo la linea di release osservata:

- `stable`: ultima GitHub Release non draft e non pre-release del repository ReQurv One;
- `canary`: ultima GitHub Release non draft marcata come pre-release, oppure tag canary
  espliciti se in futuro li useremo.

Questa definizione non introduce un terzo canale `main`: ReQurv One non deve seguire commit non
rilasciati come comportamento prodotto.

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

Quindi l'app locale è bundled, non è una checkout Git e non ha un canale baked.

### GitHub releases ReQurv One

Al 2026-12-16:

- ultima release **non pre-release**: `v2.0.21`;
- ultima release **pre-release**: `v2.1.0`;
- `v2.1.1` e `v2.1.2` esistono solo come build locali/tag locale, non ancora come release
  GitHub pubblicate.

### Codice attuale

- `apps/desktop/src/distribution/index.ts` per ReQurv One ha:
  - `updateFeed: true`;
  - `updateChannelChoice: false`;
  - `releaseRepository: 'CesaTor/phillis_one'`.
- La UI alette upstream ha già canali `stable`/`canary`/`main`, ma:
  - il selettore è nascosto per ReQurv One;
  - `main` non è un canale prodotto ReQurv One;
  - le URL canary/docs puntano a Nous e non vanno riusate.
- `hermes_cli/source_check.py` e `hermes_cli/source_releases.py` sanno già risolvere
  release GitHub stable/canary, ma il controllo backend è fatto per installazioni Git;
  le installazioni bundled rispondono `not-a-git-checkout`.
- `hermes_cli/web_routers/actions.py` espone `/api/hermes/update/check` e
  `/api/hermes/update/channel`; il canale è salvabile solo per installazioni Git.
- `hermes_cli/update_channel.py` contiene la grammatica upstream dei tag canary
  `canary.<timestamp>-vX.Y.Z`; per ora ReQurv One non la usa.
- `.github/workflows/reagent-release.yml` produce release `vX.Y.Z`; non distingue ancora
  stabilamente il canale canary/pre-release.

## Scelta raccomandata

Fare prima un controllo **read-only** dedicato al canale harness, senza cambiare ancora il
meccanismo di installazione/aggiornamento dell'app.

Motivo: la build ReQurv One attuale è bundled e il feed electron-updater non è ancora una
infrastruttura ReQurv completa. Introdurre subito il canale canary come vero canale di
pacchetti significherebbe pubblicare feed separati, gestire identità app parallele e
rischiare di aggiornare il payload dentro l'app. Per la prima integrazione serve prima
la capacità di rispondere correttamente:

> «Su questo canale harness c'è una versione più nuova. Vuoi aprire la release?»

Poi, in una fase separata, decideremo se:

- usare il canale solo informativo;
- applicare l'aggiornamento alle installazioni source;
- pubblicare package canary side-by-side;
- sostituire il payload bundled in-place.

## Architettura proposta

### 1. Controllo harness nel backend ReQurv One

Aggiungere un endpoint piccolo e dedicato, attivo solo con `HERMES_DISTRIBUTION=reagent`,
per esempio:

```text
GET  /api/requrv/harness/updates
POST /api/requrv/harness/channel
```

L'endpoint legge:

- versione/commit/tag correnti dall'install stamp o dal codice runtime;
- canale salvato in `~/.requrv_one/config.yaml`, chiave proposta `harness.channel`;
- releases GitHub del repository ReQurv One.

Non deve:

- chiamare Nous Research;
- leggere o mostrare chiavi;
- modificare la KB;
- aggiornare nulla senza azione esplicita.

Risposta minima:

```json
{
  "currentVersion": "2.1.2",
  "currentCommit": "3dbca35d784b3c1a919acd00ece4c7271854cdcd",
  "channel": "stable",
  "channelSelectable": true,
  "updateAvailable": false,
  "latest": {
    "stable": {
      "version": "2.0.21",
      "tag": "v2.0.21",
      "prerelease": false,
      "publishedAt": "2026-12-15T00:41:28Z"
    },
    "canary": {
      "version": "2.1.0",
      "tag": "v2.1.0",
      "prerelease": true,
      "publishedAt": "2026-12-15T09:15:35Z"
    }
  },
  "message": "Nessun aggiornamento disponibile sul canale stable."
}
```

Regole di confronto:

- la versione locale `2.1.2` è più nuova di `v2.0.21`, quindi stable non offre update;
- canary mostra `v2.1.0` solo se il canale è canary e la versione è più nuova;
- a parità di versione, il tag/commit decide se c'è differenza;
- GitHub irraggiungibile: errore esplicito, mai «aggiornato» falso;
- release draft escluse;
- pre-release incluse solo nel canale canary.

### 2. Persistenza del canale

Usare una chiave piccola e separata dal canale Git upstream:

```yaml
harness:
  channel: stable
```

Preferenze:

- default `stable`;
- valore ammesso: `stable | canary`;
- per installazione locale, non globale per tutti i profili Hermes;
- nessuna modifica al record upstream `update.installs.<sha16>`.

Il backend rifiuta valori sconosciuti e non scrive il canale se la richiesta non è valida.

### 3. UI ReQurv One

Aggiungere una riga dedicata nelle impostazioni/aggiornamenti ReQurv One, non riusando le
URL Nous.

Contenuto minimo:

- titolo: `Canale harness`;
- descrizione: `Stable è il canale consigliato. Canary include le pre-release.`;
- selettore: `Stable` / `Canary`;
- stato:
  - `Aggiornato`;
  - `Aggiornamento disponibile`;
  - `Controllo non riuscito`;
- azione:
  - `Apri release` quando c'è un aggiornamento;
  - `Controlla ora`;
- nessun percorso assoluto;
- nessun link a Nous;
- link solo a `https://github.com/CesaTor/phillis_one/releases`.

Per la build bundled attuale, il pulsante «Apri release» apre la GitHub Release. Non deve
provare a sostituire il payload dentro `/Applications`.

Per installazioni source future, lo stesso stato potrà diventare «Aggiorna» usando il
meccanismo Git esistente; questo piano non lo cambia.

### 4. Pubblicazione canary

Due possibilità:

#### Opzione A — pre-release GitHub su tag `vX.Y.Z` (raccomandata subito)

- stable: release GitHub non pre-release;
- canary: release GitHub pre-release;
- nessun cambio della grammatica tag;
- il workflow ReQurv One deve poter creare una release `--prerelease` su richiesta;
- il controllo harness legge `isPrerelease` da GitHub.

Vantaggio: minimo, compatibile con la release pipeline attuale.
Svantaggio: il canale canary dipende dal flag GitHub, non dal nome del tag.

#### Opzione B — tag canary upstream-style (`canary.<timestamp>-vX.Y.Z`)

- più vicino al codice upstream;
- migliore separazione a livello di tag;
- richiede modifiche alla release pipeline e alla grammatica delle versioni;
- non serve per la prima capability utile.

Raccomandazione: partire da A, valutare B solo se il canary diventa un canale automatico
quotidiano.

## File previsti

Fase 1 — controllo read-only e UI:

- `hermes_cli/web_routers/` nuovo router ReQurv harness, oppure estensione minima esistente
  se il seam ReQurv lo consente;
- eventuale piccolo helper in `hermes_cli/` per parsing/confronto release;
- `apps/desktop/src/distribution/index.ts` per expose product predicate/copy;
- nuova UI ReQurv nelle impostazioni/aggiornamenti, senza usare le URL upstream;
- i18n/copy ReQurv in italiano/inglese secondo il catalogo esistente;
- test backend e test frontend.

Fase 2 — workflow release:

- `.github/workflows/reagent-release.yml` o un workflow dedicato per pubblicare
  pre-release canary;
- eventuale input `channel=canary` o comando manuale `gh release create --prerelease`;
- verifica che stable latest non cambi quando si pubblica una pre-release.

Fase 3 — applicazione aggiornamento (non inclusa nella prima integrazione):

- source install: riusare `hermes update` / checkout updater;
- bundled install: decidere se scaricare un nuovo installer, side-by-side app, o payload
  update in-place;
- questa fase non deve partire senza conferma separata.

## Test previsti

### Backend

- default `stable` quando `harness.channel` manca;
- `stable` non.includes pre-release;
- `canary` include pre-release;
- release draft ignorate;
- GitHub 403/429/timeout produce errore leggibile;
- locale `2.1.2` contro stable `2.0.21`: nessun update;
- locale `2.1.2` contro canary `2.1.0`: nessun update;
- locale `2.0.21` contro canary `2.1.0`: update disponibile;
- canale sconosciuto rifiutato;
- nessuna richiesta a Nous.

### Frontend

- canale di default `Stable`;
- selezione `Canary` persistita;
- stato «aggiornamento disponibile» e pulsante «Apri release»;
- errore GitHub mostrato senza fake latest;
- nessun path assoluto;
- nessun link Nous;
- il selettore non rompe About/Updates esistenti.

### Build

- probe con `HERMES_DISTRIBUTION=reagent` e senza, per conferma che la feature è solo
  ReQurv One;
- build macOS bundled locale;
- verifica install stamp;
- verifica che la app non modifichi KB/provider/chiavi.

## Rischi e mitigazioni

| Rischio | Mitigazione |
|---|---|
| Confondere aggiornamento app e aggiornamento harness | UI e API parlano esplicitamente di «harness» |
| Canary pubblicata come stable | stable legge solo release non pre-release; test dedicato |
| GitHub rate limit | cache breve, messaggio errore chiaro, no fake latest |
| Build locale più nuova delle release GitHub | confronto semantico version, no downgrade automatico |
| UI upstream che punta a Nous | nessuna URL upstream; link solo repo ReQurv |
| Canale salvato globalmente | chiave per installazione ReQurv, non record upstream |
| Aggiornamento bundled in-place rischioso | fuori dalla prima fase; solo aprire release |

## Rollback

La prima fase è separata e reversibile:

- rimuovere il router/endpoint;
- rimuovere la riga UI ReQurv;
- rimuovere la chiave `harness.channel` dal config locale;
- nessun migration dato;
- nessuna modifica a tag, release o feed.

## Domande aperte

1. **Bundled app**: per ora il canale harness deve essere solo informativo/«apri release»,
   o vuoi che ReQurv One provi già a sostituire il payload bundled? Raccomandazione: solo
   informativo/«apri release» in questa prima fase.
2. **Canary**: va bene partire da GitHub pre-release (`isPrerelease=true`) senza cambiare i
   tag? Raccomandazione: sì.
3. **Ambito canale**: il canale è per installazione ReQurv locale (`~/.requrv_one`) o deve
   essere per profilo/utente? Raccomandazione: per installazione locale.
4. **Canale canary automatico**: vuoi release canary manuali oppure daily/automatiche come
   upstream? Raccomandazione: manuali prima, automatici solo se servono.

## Checklist approvazione

- [ ] Confermata definizione di harness come runtime agent, non app/desktop shell.
- [ ] Confermato default `stable`.
- [ ] Confermato che canary include pre-release GitHub.
- [ ] Confermato che la prima fase non aggiorna in-place il payload bundled.
- [ ] Confermato che il canale è per installazione locale ReQurv One.
- [ ] Approvata pubblicazione canary come GitHub pre-release.
