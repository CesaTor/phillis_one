# ReQurv One — ReQurv's distribution of Hermes

> **Licensing.** The ReQurv parts of this repository are **All Rights Reserved**; Hermes files
> stay MIT. See [LICENSING.md](LICENSING.md) before reusing, forking or publishing anything from it.

ReQurv One is upstream Hermes (v1) with ReQurv's identity: its name, icons, logo, palette and
type, its own home (`~/.requrv_one`), its own app/packaging identity, and ReQurv Hive as its
model provider. It is maintained on top of upstream Hermes; see the [product plan](REQURV-PLAN.md).

Build without `HERMES_DISTRIBUTION=reagent` to select stock Hermes. Product-specific hooks leave
the upstream defaults in place when that variable is unset.

## What is in this branch

| Piece | File | Notes |
|---|---|---|
| Product identity (build) | `apps/desktop/product-identity.cjs` | name, `appId ai.requrv.*`, CLI `requrv-one`, no Nous release feed, `iconDir`, `hermesHomeName`, `packaging` |
| Typed accessor | `apps/desktop/electron/product-identity.ts` | `PRODUCT_IDENTITY` (baked at build; derived live in dev) |
| Own home (`~/.requrv_one`, `%LOCALAPPDATA%\requrv_one`) | `apps/desktop/electron/product-home.ts` | default home from `hermesHomeName`, exported as `HERMES_HOME` to every child; never adopts a Hermes install's runtime or `~/.local/bin/hermes` launcher |
| Distribution module (identity) | `apps/desktop/src/distribution/index.ts` | product name, handle, theme, logo, asset/link swaps |
| Product names in copy | `apps/desktop/src/distribution/branding.ts` | applied to the resolved i18n catalog and to plugin bundles |
| ReQurv theme (Manrope, near-black + neon purple) | `apps/desktop/src/distribution/theme.ts` | registered in `themes/presets.ts`, default skin |
| Logo where upstream letters its wordmark | `apps/desktop/src/distribution/logo.tsx`, `components/chat/wing.tsx` | one transparent artwork, every theme |
| First-run seeds | `apps/desktop/src/distribution/seed.ts`, `seed-soul.ts` | names the unnamed `default` bot "R1"; rewrites only an untouched upstream SOUL |
| Brand assets | `apps/desktop/assets/reagent/` (app icons, Windows appx, sources, generators), `apps/desktop/public/reagent/` (in-app mark, logo, fonts) | swapped in by `iconDir`, `distributionAsset`, `distributionLogo` |
| Installer identity | `apps/desktop/electron-builder.config.cjs`, `scripts/{before-build,after-pack,set-exe-identity,gen-msix-manifest,run-electron-builder}.mjs` | DMG window/volume, MSIX logos and publisher, exe version strings, helper-app names |
| ReQurv Hive provider | `plugins/model-providers/requrv-hive/` | OpenAI-compatible, `REQURV_HIVE_API_KEY`, `requrv-small-3.8` (256k) |
| Hive setup | `apps/desktop/src/distribution/hive/`, `apps/desktop/src/store/onboarding.ts`, `hermes_cli/auth.py` | validates the key and assigns an approved model on the active backend and profile; the local startup seed stays on the launch profile |
| Settings and plugins | `apps/desktop/src/distribution/index.ts`, `requrv/plugin-catalog.json` | employee-facing Settings; one release catalog for Desktop and the backend |
| Shared metrics | `hermes_cli/observability/` and desktop distribution gates | collection and send disabled even when enabled in an imported config |
| Backend identity | `agent/distribution_identity.py` + hooks in `agent/system_prompt.py` | identity opening and self-help guidance say ReQurv One/ReQurv Hive; with `HERMES_DISTRIBUTION` unset the hook returns upstream's text |
| CI | `.github/workflows/reagent-build.yml` | unsigned macOS DMG and Windows MSIX/ZIP on GitHub runners |
| Tests | `apps/desktop/src/distribution/*.test.ts`, `apps/desktop/electron/product-home.test.ts`, `apps/desktop/electron/app-icon.distribution.test.ts`, `apps/desktop/scripts/*.reagent.test.mjs` | identity contract tests |

## What is NOT in this branch yet

These lived on the older `reagent` branch (preserved at tag `reagent-pre-v1` and branch
`reagent-legacy`) and are ported separately, on top of this one:

- **Whole-app allowlists.** Settings, Hive setup, shared metrics and the plugin catalog are gated.
  The legacy allowlists for views, titlebar tools, remote connections and composer voice were not ported.
- **Bot Library** (`hermes_cli/bot_library*.py`, `apps/desktop/src/distribution/bot-library/`,
  library locks, `config_managed` in `profile_distribution.py`, `cloud_files.py`).
- **Second brain** (`hermes_cli/second_brain.py`, operator SOUL proposals in `prompt_builder.py`).
- **Licenses screen** (`distribution/licenses*` + `scripts/licenses/` audit).
- **Slim macOS payload** (`scripts/bundles/distribution_policy.py`, the `uv_cache_prune` name
  normalization).

## Build and run

Requires the pinned toolchain: `source ./activate` (needs `setup-hermes.sh` to have provisioned
the bootstrap Python first), then `pnpm install --frozen-lockfile` at the repository root.

```bash
# dev, isolated from any installed Hermes (own HERMES_HOME, userData, app name)
cd apps/desktop
HERMES_DISTRIBUTION=reagent HERMES_DEV_SANDBOX_NAME=ReQurvOneDev \
  ../../scripts/dev-sandbox.sh --persistent -- pnpm dev

# packaged, unsigned; from the repo root
cd ../..
HERMES_DISTRIBUTION=reagent ./scripts/build-bundle.sh
```

A ReQurv One build must be the **bundled** variant (`HERMES_DESKTOP_VARIANT=bundled`): the app
ships its own Python payload. `HERMES_DISTRIBUTION=reagent` with the `store` variant is refused
(no Store identity yet) and ReQurv One publishes no update feed.

## Its own home

ReQurv One never shares state with a Hermes install on the same machine. Its home is `~/.requrv_one`
(`%LOCALAPPDATA%\requrv_one` on Windows), from the identity's `hermesHomeName`: config, memories,
profiles, sessions, logs, the gateway and the installed runtime (`~/.requrv_one/hermes-agent`). The
desktop exports that home as `HERMES_HOME` to every child (backend, gateway, `--version` probes,
installer, terminals) and exports its own id as `HERMES_DISTRIBUTION`, so the backend speaks as
ReQurv One. An explicit `HERMES_HOME` still wins.

## Knowledge Base aziendale

In ReQurv One Desktop apri **Impostazioni → Knowledge Base** dal profilo principale, con la connessione locale. La KB è inclusa e non richiede un’installazione separata.

1. Scegli una sola cartella **KB** e rendi i file disponibili offline. Per un operatore, la cartella contiene le condivisioni di reparto e la sua cartella personale con `operatore.yaml`. Per l’IT, contiene la biblioteca (o i reparti nel layout precedente) e il contenitore degli operatori. Il riconoscimento usa i marcatori, non i nomi delle cartelle.
2. L’app verifica la struttura e i sigilli delle release prima di salvare. I percorsi, l’utenza, i reparti e i bot rilevati sono in sola lettura. Una cartella non valida non sostituisce quella già collegata. La verifica non usa un modello e non prova i permessi di scrittura del cloud.
3. **Controlla e allinea bot** esegue il controllo esistente (`kb check`): rilegge la cartella e installa o aggiorna i profili. La sezione **Revisione IT** permette di confrontare, pubblicare o archiviare le proposte sulle skill.

Da CLI, `kb verify --kb <cartella>` verifica senza modifiche e `kb connect --kb <cartella>` salva la configurazione rilevata. Per sigillare una release, usa `kb seal <bot> --root <reparto>`.

## Building installers

`.github/workflows/reagent-build.yml` builds **unsigned** packages on GitHub-hosted runners:

```bash
git tag reagent-build-N && git push origin reagent-build-N      # starts the run
gh run list -R CesaTor/phillis_one -w "ReQurv One build"           # find it
gh run download <run-id> -R CesaTor/phillis_one -D out          # all artifacts
```

- **Identity.** A commit build is named `ReQurv One <sha7>` (id `ai.requrv.reagent-<sha7>`,
  version `0.0.0`) and installs beside other builds. A **release build** is plain `ReQurv One`
  (id `ai.requrv.reagent`, the tag's version, MSIX `ReQurv.ReQurv One`) and replaces any other
  plain-ReQurv One install: `git tag reagent-v0.1.0 && git push origin reagent-v0.1.0`, or run the
  workflow with `release_tag = v0.1.0`. It goes through `build-bundle --tag vX.Y.Z`
  (`--release-commit` admits this checkout, so the tag need not exist), needs no match with
  `pyproject.toml`'s version, and still has no update feed.
- **Unsigned.** macOS: right-click Open, or `xattr -dr com.apple.quarantine <app>`. Windows: use
  the portable ZIP for private tests; the unsigned MSIX is not directly installable. Real
  distribution needs an Apple Developer ID plus notarization and a Windows signing certificate;
  the MSIX publisher subject must then match the certificate.
- **macOS icons.** ReQurv One's icon is the finished `.icns` in `assets/reagent`, so packaging needs
  no Icon Composer package and no Xcode 26 (`actool`).
- **Updates.** In-app update from the fork's `stable` GitHub release (signed DMG / unsigned NSIS), with atomic replacement and checksum verification.

## Rules that keep upstream syncs cheap

- **New ReQurv One code goes in new files**; a hook in an upstream file stays small and greppable:
  `git grep -n "HERMES_DISTRIBUTION\|@/distribution"`.
- **Never rewrite the i18n catalogs** — they are upstream's hottest files. New product names go
  through `brandTranslations` / `brandText`.
- **Never fork upstream's defaults** (SOUL text, theme palettes): rename at seed time and register
  an extra built-in theme instead.
- Upstream's own release workflow is tied to Nous's infrastructure and is not used; ReQurv One has
  its own.

## Syncing with upstream

Remotes: `origin` is ReQurv's fork (github.com/CesaTor/phillis_one), `upstream` is
NousResearch/hermes-agent with pushing disabled.

`main` is a mirror of `upstream/main` and carries no product commits: it only ever fast-forwards.
`reagent` is this product's main branch and is the one that gets aligned, by merging (not rebasing:
the branch is public).

**Procedura e regole di audit: `.agents/skills/requrv-upstream-sync/SKILL.md`** (skill di progetto,
attivabile con `hermes skills trust` dentro il repo). In sintesi: mai fallback o link al repo
originario nei percorsi prodotto, ogni modifica a file upstream gated su `HERMES_DISTRIBUTION`
(o predicati `@/distribution`), provider unico anche lato backend, nessun aggiornamento che possa
riportare il prodotto a Hermes puro (`hermes update` resta rifiutato con la distribuzione attiva;
gli aggiornamenti passano solo dall'updater firmato del fork).

```bash
git fetch upstream
git switch main && git merge --ff-only upstream/main && git push origin main
git switch reagent && git merge main      # merge, not rebase: the branch is public
pnpm -C apps/desktop typecheck
pnpm -C apps/desktop exec vitest run src/distribution
scripts/run_tests.sh tests/hermes_cli/test_requrv_distribution.py tests/plugins/test_hermes_kb.py --file-retries 0
python3 scripts/boundary_lint.py --check
```

## Known gaps

See [the product plan](REQURV-PLAN.md) and [release gates](REQURV-GATES.md) for what still needs
an installer test, a real Hive key, or network verification.

- **Bundled payload only.** Stock Hermes still has an upstream bootstrap path. Verify that neither
  installation nor repair takes this path with the packaged ReQurv build.
- **Shell invocations need the right environment.** Desktop sets both product and home for its
  children. A bare stock `hermes` command from a separate terminal does not use this home.
- **On Linux** the pre-launch read of `desktop.electron_flags` (`electron/entry.ts`) still looks in
  `~/.hermes/config.yaml` when `HERMES_HOME` is unset.
- **Remote-only paths keep upstream's home**: SSH control sockets (`ssh-connection.ts`,
  `~/.hermes/desktop-ssh`) and remote `~/.hermes` probes. UI copy that prints `~/.hermes` paths is
  not rebranded.
- **Backend copy is partly upstream's**: bot profiles created later start from upstream's default
  SOUL (only the default bot's is seeded); the Codex transports and other literal "Hermes" mentions
  in prompts are untouched; backend-generated messages can still say Hermes.
- **The default bot's handle is `r1` in the app** (`requrv/product.json`), but the backend still calls it `@hermes`.
  The app-side alias/completion folding from the older branch is not ported yet.
- **Third-party licenses (decide before shipping a packaged build).** The bundled payload installs
  every non-opt-in extra, so `pilk` (`silk` extra, GPL-3.0) and `piper-tts` (`piper` extra,
  GPL-3.0-or-later) ship unless excluded; `pillow-heif` (core) bundles GPLv2 x265 in its wheels;
  LGPL-3.0 (`python-telegram-bot`, `edge-tts`) and MPL-2.0 (noVNC, certifi, ...) need their notices
  kept. `[tool.hermes] opt-in-extras` in `pyproject.toml` keeps `silk`/`piper` out. Have legal
  review this before a public build.
- `seed-soul.ts` recognises an untouched persona by upstream's exact default text
  (`hermes_cli/default_soul.py` `DEFAULT_SOUL_MD`). If an upstream sync rewords it,
  `seed-soul.test.ts` fails: copy the new text into `UPSTREAM_DEFAULT_SOUL`.
