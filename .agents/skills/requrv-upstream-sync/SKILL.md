---
name: requrv-upstream-sync
description: "Porta modifiche upstream su r1 senza link a Hermes."
---

# ReQurv upstream sync

Procedura per prendere modifiche da `NousResearch/hermes-agent` (ramo `main`, specchio
dell'upstream) nel fork `CesaTor/phillis_one` (ramo `r1`, prodotto ReQurv One) senza far
rientrare link, fallback o aggiornamenti verso Hermes upstream.

## Quando usarla

- Prima e dopo ogni merge/rebase di `main` in `r1`.
- Quando si tocca un file upstream (renderer, Electron, `hermes_cli`, `agent`, `providers`,
  `scripts/install.*`, workflow) per una feature o un fix di prodotto.
- Quando una release, un lookup o un link di prodotto potrebbe finire sul repository originario.

## Regole non negoziabili

1. **Nessun fallback al repo originario.** Nei percorsi prodotto non devono esistere URL o
   fallback a `github.com/NousResearch/hermes-agent`, `hermes-agent.nousresearch.com`,
   `portal.nousresearch.com`, `discord.gg/NousResearch`, `hermes-assets.nousresearch.com` usati
   come destinazione utente o sorgente di aggiornamento.
   - `scripts/install.sh` e `scripts/install.ps1` ricavano `owner/repo` da `REPO_URL`/`-Origin`
     (`github_repo_slug`/`Get-GitHubRepoSlug`) e non citano mai il repo upstream.
   - `apps/desktop/src/distribution/index.ts`: `distributionLink()` mappa i link noti su
     `CesaTor/phillis_one` e **scarta** (`''`) qualunque altro URL su host NousResearch
     (`UPSTREAM_URL`). Un link upstream nuovo introdotto da un merge deve restare nascosto:
     aggiungerlo a `links` se esiste l'equivalente di prodotto, altrimenti a `omitLinks`.
   - `apps/desktop/electron/product-update.ts` e `bootstrap-runner.ts` usano solo
     `PRODUCT_IDENTITY.sourceRepository` (`CesaTor/phillis_one`); non introdurre un default
     upstream.
   - Gli aggiornamenti del prodotto passano solo dall'app (updater firmato con asset del fork).
     `hermes update` con `HERMES_DISTRIBUTION=reagent` deve restare rifiutato (`hermes_cli/main.py`
     `cmd_update`); non rimuovere questo gate né riattivare i canali sorgente Hermes.
2. **Nessun ritorno a "Hermes puro".** Con distribuzione attiva `HERMES_DISTRIBUTION=reagent`:
   - il renderer usa `distribution()`/`identity()` (mai `HERMES_DISTRIBUTION` a runtime);
   - il backend usa `agent.distribution_identity.active_distribution()` (allowlist, strip/lower);
   - provider unico: `auth.py`/`auth_requrv.py` rifiutano ogni provider diverso da
     `requrv-hive`, `inventory.build_models_payload` filtra le righe provider a Hive e
     `POST /api/model/set` rifiuta un provider diverso su `main`;
   - `providers/__init__.py` esclude `nous` in distribuzione ed esclude `requrv-hive` quando
     la distribuzione non è attiva: mantenere la simmetria;
   - Electron esporta `HERMES_HOME` e `HERMES_DISTRIBUTION` a ogni figlio; niente nuova superficie
     che lanci un backend senza `HERMES_DISTRIBUTION`.
3. **Ogni modifica a file upstream è gated.** Con `HERMES_DISTRIBUTION` assente il comportamento
   deve restare quello upstream. Non cancellare file o workflow upstream (es. plugin `radio`,
   `.github/workflows/*`) per il prodotto: o si tengono, o si gating le superfici.
   Niente stringhe/copy di prodotto hardcoded nei componenti upstream: usare i predicati di
   `apps/desktop/src/distribution` o un modulo di prodotto.
4. **Knowledge Base.** `plugins/hermes-kb/` nel fork è una copia divergiuta di
   `~/Documents/work/hermes-kb` (fork 1.2.0 vs sorgente 1.0.9, `knowledge/hybrid.py` solo nel
   fork). Ogni fix va portato su entrambi o la divergenza va dichiarata esplicitamente.
5. **Commit.** Un commit per finding/fix, prefissi `fix(requrv):`, `feat(requrv):`,
   `chore(requrv):`, con test che coprono il percorso modificato (positivi e negativi, anche con
   distribuzione assente).

## Procedura

1. **Aggiorna lo specchio upstream** (non si pusherebbe mai dal remoto upstream):
   ```bash
   git fetch upstream
   git switch main
   git merge --ff-only upstream/main
   git push origin main
   ```
   `main` è lo specchio di `NousResearch/hermes-agent`; `r1` è il prodotto.
2. **Porta le modifiche su `r1`**:
   ```bash
   git switch r1
   git merge main
   ```
   Risolvi i conflitti tenendo il lato prodotto gated; se un hunk upstream tocca codice
   prodotto, ri-applica la modifica dietro predicato invece di accettare il lato upstream.
3. **Audit post-merge** (obbligatorio, anche con merge pulito):
   - Classifica il delta: `git diff --name-status main..r1` e `git diff --shortstat main..r1`.
   - Cerca link/fallback upstream nei percorsi prodotto:
     ```bash
     grep -rn "NousResearch\|nousresearch\|hermes-agent" \
       apps/desktop/src/distribution apps/desktop/electron scripts/install.sh scripts/install.ps1 \
       hermes_cli/auth_requrv.py hermes_cli/update_cmd_git.py
     ```
     Sono ammessi solo default di build upstream (identity null), tabelle `links`/`omitLinks` e
     messaggi di test; nessun fallback in ramo `r1`.
   - Verifica che ogni file upstream modificato abbia il gate:
     `git diff main..r1 -- <file>` e controlla `active_distribution()` / `@/distribution`.
   - Confine del provider: `python3 scripts/boundary_lint.py --check`.
4. **Test mirati**:
   ```bash
   scripts/run_tests.sh tests/hermes_cli/test_requrv_distribution.py tests/plugins/test_hermes_kb.py --file-retries 0 -- --tb=short
   pnpm -C apps/desktop exec vitest run src/distribution
   pnpm -C apps/desktop typecheck
   ```
   Aggiungi test per qualunque nuovo hunk non gated o link upstream.
5. **Build/release**: le release prodotto sono tag `vX.Y.Z` sul fork; il workflow
   `reagent-release.yml` pubblica solo se `signed=1`, l'updater in-app accetta solo `vX.Y.Z`
   e non esiste canale canary. Il guard accetta tag solo se il commit è antenato di `origin/r1`.

## Pitfalls

- `agent/distribution_identity.agent_identity()` fa `replace()` su una frase upstream: se
  upstream cambia la frase, il replace fallisce in silenzio e resta "Hermes Agent". Dopo un
  merge verifica la stringa o aggiungi un test su `active_distribution() == "reagent"`.
- `scripts/run_tests.sh` / `source ./activate` possono fallire se `HERMES_HOME` punta a un
  profilo: per questi test serve un ambiente con `HERMES_RUNTIME_DIR` o `HERMES_HOME` di default.
- I test upstream possono scrivere in `HERMES_HOME/config.yaml` reale (vedi
  `tests/hermes_cli/test_requrv_distribution.py`): usa `tmp_path` + monkeypatch.
- Il bootstrap desktop passa `--commit`/`--branch` dallo stamp: modificare `latest_stable_release`
  non cambia il flusso di primo avvio, ma sì l'uso diretto e i test installer.
- `hermes_cli/inventory.build_models_payload` è condiviso da `/api/model/options`, TUI e picker:
  il filtro a Hive deve stare lì, non solo nel renderer.
