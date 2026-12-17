# ReQurv One — piano per l’edizione aziendale

**Obiettivo:** un dipendente apre ReQurv One, collega Hive e comincia a lavorare. Può usare la base di conoscenza aziendale e aggiungere estensioni approvate. Non deve scegliere un fornitore, configurare un endpoint, creare un account Nous o capire come si installa un repository Git.

ReQurv One riusa Hermes per runtime, profili, chat e SDK. **L’indipendenza riguarda il prodotto distribuito:** servizi, credenziali, installazione, catalogo e assistenza non dipendono da Nous. Non richiede di cancellare ogni riferimento al progetto upstream, di riscriverne il motore o di fingere che una voce nascosta sia una barriera di sicurezza.

## Esperienza del dipendente

| Il dipendente vuole… | Dove va | Cosa non deve decidere |
|---|---|---|
| Iniziare una chat | Primo avvio, poi **Chat** | Incolla la chiave fornita da IT. Hive sceglie il modello predefinito fra quelli approvati e abilitati per l’organizzazione. Nessun selettore di provider o effort in configurazione. |
| Cambiare la chiave | **Hive** in sidebar, Settings o ⌘K | Vede il modello corrente e può sostituire la chiave; non vede né può rivelare la chiave salvata da questa pagina. Se Hive rifiuta la nuova chiave, la precedente non viene sostituita. |
| Usare i contenuti del reparto | **Impostazioni → Knowledge Base** sul profilo principale locale | Sceglie una cartella aziendale. La pagina verifica la struttura prima di salvarla; non chiede percorsi separati, YAML o permessi cloud. |
| Aggiungere una capacità | **Capabilities → Plugins** | Vede il catalogo della release, non il marketplace pubblico o «Installa da Git». La KB inclusa non richiede un’installazione. |
| Gestire l’app | Impostazioni essenziali | Restano aspetto, voce, sessioni e Connessioni. Niente fatturazione, metrica condivisa, editor del modello globale, provider o configurazione avanzata nei percorsi principali. |

Il modello consigliato è `requrv-small-3.8`; `requrv-giano` è l’alternativa approvata. Se la chiave non ha accesso a un modello approvato, la configurazione lo dice invece di dichiarare la chat pronta. Le preferenze di un modello Hive valido non vengono sostituite automaticamente. Gli effort supportati sono responsabilità del provider e i modelli disponibili restano visibili nel selettore chat, non nell’onboarding.

## Confini del prodotto

### 1. Hive è configurazione del prodotto, non un plugin da gestire

`apps/desktop/src/distribution/hive/` contribuisce la rotta, la sidebar e la ricerca tramite gli agganci Hermes. Si registra soltanto in ReQurv One, fuori dal registro dei plugin disattivabili. Il salvataggio riusa le API di credenziali e di assegnazione del modello già usate da Desktop; il primo avvio riusa la stessa scelta del modello. La pagina Hive legge e modifica il **backend e il profilo attivi**, anche se sono remoti o non predefiniti. Una richiesta già iniziata conserva la destinazione fino alla fine; cambiare profilo non sposta il salvataggio della chiave. Il seed all’avvio resta sul profilo principale locale. Gli URL precedenti di Providers e Model puntano a Hive.

**Per minimizzare il fork:** mantenere la policy a livello di destinazioni (root, home, ricerca e link), non negli editor. Gli editor upstream di modello e configurazione globale tornano a `main`. I profili/bot e il modello di sessione hanno ancora superfici Hermes proprie; non usarle come secondo percorso di primo avvio aziendale.

### 2. Un catalogo approvato, una sola fonte

Per la prima release, IT approva i contenuti nel file **`requrv/plugin-catalog.json`**, con revisione nel repository. Renderer, Electron e backend usano lo stesso snapshot di release, nel formato Hermes `{entries, removed}`. Lo snapshot iniziale è **vuoto**: non sono stati forniti nomi, sorgenti e commit approvati. Vuoto significa «nessun plugin in catalogo», non «cerca su Nous». ReQurv non usa feed, cache o installazioni automatiche del catalogo upstream, nemmeno su un profilo importato.

Per pubblicare un plugin: approvare repository HTTPS, eventuale sottocartella e SHA del commit completo; verificare licenza, dipendenze, permessi, dati trattati e ambienti supportati; aggiungere la voce allo snapshot e provare installazione su un profilo pulito. Per revocare: togliere la voce, registrare il nome e lo stesso URL canonico in `removed` e distribuire lo snapshot aggiornato. Il backend risolve il nome sullo snapshot, installa al pin e conserva scansione, consenso e lista di revoca Hermes. Gli installatori agent/desktop ordinari rifiutano sorgenti non approvate; gli aggiornamenti non fanno `git pull` per sorgenti arbitrarie. Un profilo importato può già contenere codice esterno: né nascondere la UI né restringere gli installatori isola il processo o sostituisce una policy IT sul dispositivo.

**Non ora:** un feed aggiornabile senza release. Se servirà, lo si aggiungerà lato backend con una sorgente amministrata ReQurv, integrità e cache separate. Non ripristinare `catalog.base_url` come override del renderer o del singolo utente.

### 3. La KB iniziale è un plugin separato

La KB è inclusa, attiva di default e disattivabile dal toggle backend del profilo. La pagina desktop segue quello stato: niente secondo interruttore. L’ID tecnico resta **`hermes-kb`**, il tool resta **`kb_prepare_skill`**, e `plugin-data/hermes-kb` non si sposta. Per l’utente è la Knowledge Base di ReQurv One, non un prodotto da cercare nel catalogo.

Per il pilot: cartella aziendale disponibile offline, verifica in sola lettura, conferma collegamento, allineamento dei bot da release sigillata. La revisione IT resta distinta dall’uso del dipendente. Nessun nuovo motore di ricerca o servizio cloud in questa fase. Verificare che disattivare la KB non cancelli né la connessione né i bot e che gli hook e il tool si spengano ai normali confini di caricamento/sessione Hermes.

### 4. Indipendenza da Nous: policy, non solo branding

- **Distribuzione:** pacchetto completo del fork, identità e home separate, nessuna adozione del launcher Hermes locale. ReQurv è responsabile di firma, distribuzione, aggiornamenti e supporto. Non usare il ramo di bootstrap che installa Hermes da Nous. I flussi remoti compatibili restano separati: una connessione a un gateway stock non diventa un backend ReQurv.
- **Inference:** Hive è l’unico provider presentato nel percorso aziendale; il plugin bundled Nous non si registra nel prodotto. La risoluzione automatica del prodotto non considera credenziali Nous importate, e l’onboarding locale non si chiude grazie a un provider diverso da Hive. Questo non elimina i comandi e i flussi di auth upstream del core. Prima di rimuovere o allargare la patch al registry, verificare che escludere il plugin dal payload copra gli stessi percorsi.
- **Telemetria:** la build ReQurv rifiuta raccolta e invio di shared metrics anche se `config.yaml` importato li abilita. Non cancellare i dati preesistenti di un profilo. Verificare separatamente diagnostica, updater, startup, dettagli catalogo e integrazioni: non ogni richiesta in uscita è telemetria, ma nessuna funzione essenziale deve richiedere un servizio Nous.
- **Supporto:** link del prodotto verso documentazione e assistenza ReQurv quando esistono; altrimenti niente CTA verso un account o servizio estraneo. Mantenere attribuzioni e licenze. Nessun fork dei cataloghi i18n per rincorrere le stringhe.

## Uscita dal pilot

Prima del collaudo degli installer, ridurre il delta in `apps/desktop/src/app/settings/` da **12 a non più di 6 file** rispetto a `main`. Concentrare la policy nella tabella delle destinazioni e nei punti che la consumano; lasciare stock gli editor nascosti e spostare il copy di prodotto fuori dagli editor. Verificare che ricerca, palette e link precedenti non ripropongano le pagine nascoste, e che la KB segua ancora il toggle backend. Non contare gli spostamenti di patch fuori dalla cartella come riduzione del fork.

1. **Catalogo:** ottenere la lista approvata da IT; provare pin, rifiuto di URL/ref estranei, revoca e catalogo vuoto/offline. Verificare che un backup stock non ripristini il feed Nous.
2. **Desktop completo:** installare macOS e Windows, con e senza un Hermes già presente. Da profilo pulito: chiave rifiutata, chiave valida, prima chat, cambio o rotazione chiave, vecchi link Settings e toggle KB. Da profilo importato: modello e telemetria precedenti, preferenza KB off e dati KB già presenti.
3. **Rete:** catturare richieste di renderer, Electron, gateway e processi figli, non solo DevTools. Includere primo avvio, chat, catalogo, KB, aggiornamento e recovery. Usare un controllo positivo (ad es. la richiesta Hive) per verificare la cattura. L’assenza di traffico Nous sul percorso principale è un gate di release, non una deduzione da un test unitario.
4. **Sync upstream:** eseguire le stesse verifiche pertinenti senza `HERMES_DISTRIBUTION=reagent`. Tenere patch separate per build/identità, policy backend e destinazioni UI. Misurare il delta aggiornato con `git diff --name-status main`: non promettere un numero totale prima di verificare packaging, scope remoto e accessi residui.

Lo stato delle verifiche è in [REQURV-GATES.md](REQURV-GATES.md). L’artefatto firmato, le voci approvate e una credenziale Hive di collaudo sono prerequisiti per dichiarare il prodotto pronto alla distribuzione aziendale.
