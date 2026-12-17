# Verifiche ReQurv One — edizione aziendale

Stato delle verifiche sul branch `r1` (prodotto) e sul mirror `main` (upstream). I test automatici
non sostituiscono il collaudo degli installer su macchine pulite: per la 3.1.0 vedere la sezione
«Release 3.1.0».

## Gate automatici

| Verifica | Comando | Esito atteso |
|---|---|---|
| Distribuzione e provider | `pytest -q tests/hermes_cli/test_requrv_distribution.py` | pass |
| KB plugin | `pytest -q tests/plugins/test_hermes_kb.py` | pass |
| Confine provider | `python3 scripts/boundary_lint.py --check` | exit 0 |
| Gateway runtime (ensure/restart servizio stale) | `pytest -q tests/hermes_cli/test_gateway_runtime_service.py tests/hermes_cli/test_gateway_runtime_ensure.py` | pass |
| Desktop distribution/onboarding/updater | `pnpm -C apps/desktop exec vitest run src/distribution src/store/onboarding.test.ts src/store/onboarding-key-gate.test.ts electron/product-update.test.ts electron/product-home.test.ts` | pass |
| Formato diff | `git diff --check` | vuoto |
| Branch dello stamp | `python3 -c "import json; d=json.load(open('apps/desktop/build/install-stamp.json')); print(d.get('branch'), d.get('tag'))"` dopo build | `r1`, tag della release |

Per il run Python isolato usare un ambiente di test con `PYTHONPATH=$PWD` e
`env -u HERMES_RUNTIME_DIR`.

## Release 3.1.0

1. Tag `v3.1.0` su `r1`; workflow `ReQurv One release` lanciato con `--ref r1`,
   `release_tag=v3.1.0`, `targets=all`, `macos_arch=arm64`, `allow_unsigned=false`.
2. Pubblicare prima come **pre-release** (`prerelease=true`) finché il collaudo non è chiuso:
   `latest` e l'updater stabile restano sulla versione precedente.
3. Verificare che lo stamp dell'artefatto riporti `branch: r1`, `tag: v3.1.0`, `commit` uguale al
   commit del tag e `signedDmg: true` per macOS.
4. Collaudo macOS: installazione pulita + aggiornamento dalla 3.0.0/2.x, gateway pronto
   (`gateway_state.json` `code_version=3.1.0`), provider Hive registrato, KB raggiungibile.
5. Collaudo Windows: pulire con `scripts/requrv-one-clean.ps1 -Yes`, installare
   `ReQurvOne-Setup-3.1.0.exe` in silenzio, verificare stamp `branch: r1`, bootstrap del backend da
   `origin/r1` al commit del tag, gateway pronto, schermata chiave Hive su home vuota, seed modello e
   dettatura dopo il ripristino della chiave.
6. Solo a collaudo chiuso: `gh release edit v3.1.0 --prerelease=false`; verificare che
   `releases/latest` diventi `v3.1.0` e che gli asset `ReQurvOne-3.1.0-mac-arm64.dmg`,
   `ReQurvOne-Setup-3.1.0.exe` e i due `SHA256SUMS-*.txt` siano presenti.

## Limiti noti

- La firma Windows (Authenticode) non è ancora attiva: il Setup richiede un passaggio SmartScreen.
- La vista IT temporanea della KB rifiuta le decisioni ed è intenzionalmente in sola esecuzione.
- Il collaudo con chiave Hive reale va fatto senza stampare la chiave; conservarla in un backup
  `.env` fuori dalla home e mai incollarla nei log.
