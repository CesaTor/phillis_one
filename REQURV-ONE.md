# ReQurv One — ReQurv's distribution of Hermes

> **Licensing.** The ReQurv parts of this repository are **All Rights Reserved**; Hermes files
> stay MIT. See [LICENSING.md](LICENSING.md) before reusing, forking or publishing anything from it.

ReQurv One is upstream Hermes (v1) with ReQurv's identity: its name, icons, logo, palette and
type, its own home (`~/.requrv-one`), its own app/packaging identity, and ReQurv Hive as its
model provider. It lives on the `reagent` branch as a small stack of commits over upstream
`main`.

Without `HERMES_DISTRIBUTION=reagent` the tree builds upstream Hermes, unchanged: every hook
below is keyed on that one variable and returns upstream's value when it is unset.

## What is in this branch

| Piece | File | Notes |
|---|---|---|
| Product identity (build) | `apps/desktop/product-identity.cjs` | name, `appId ai.requrv.*`, CLI `reagent`, no Nous release feed, `iconDir`, `hermesHomeName`, `packaging` |
| Typed accessor | `apps/desktop/electron/product-identity.ts` | `PRODUCT_IDENTITY` (baked at build; derived live in dev) |
| Own home (`~/.requrv-one`, `%LOCALAPPDATA%\requrv-one`) | `apps/desktop/electron/product-home.ts` | default home from `hermesHomeName`, exported as `HERMES_HOME` to every child; never adopts a Hermes install's runtime or `~/.local/bin/hermes` launcher |
| Distribution module (identity) | `apps/desktop/src/distribution/index.ts` | product name, handle, theme, logo, asset/link swaps |
| Product names in copy | `apps/desktop/src/distribution/branding.ts` | applied to the resolved i18n catalog and to plugin bundles |
| ReQurv theme (Manrope, near-black + neon purple) | `apps/desktop/src/distribution/theme.ts` | registered in `themes/presets.ts`, default skin |
| Logo where upstream letters its wordmark | `apps/desktop/src/distribution/logo.tsx`, `components/chat/wing.tsx` | one transparent artwork, every theme |
| First-run seeds | `apps/desktop/src/distribution/seed.ts`, `seed-soul.ts` | names the unnamed `default` bot "R1"; rewrites only an untouched upstream SOUL |
| Brand assets | `apps/desktop/assets/reagent/` (app icons, Windows appx, sources, generators), `apps/desktop/public/reagent/` (in-app mark, logo, fonts) | swapped in by `iconDir`, `distributionAsset`, `distributionLogo` |
| Installer identity | `apps/desktop/electron-builder.config.cjs`, `scripts/{before-build,after-pack,set-exe-identity,gen-msix-manifest,run-electron-builder}.mjs` | DMG window/volume, MSIX logos and publisher, exe version strings, helper-app names |
| ReQurv Hive provider | `plugins/model-providers/requrv-hive/` | OpenAI-compatible, `REQURV_HIVE_API_KEY`, `requrv-small-3.8` (256k) |
| Provider picker | `src/distribution/index.ts` `hiddenProviders`, `src/components/onboarding/index.tsx` | upstream's own provider is filtered out, so a fresh ReQurv One install lands on the key form |
| Product name in backend copy | `agent/distribution_identity.py` `product_name`/`product_cli`, `hermes_cli/auth.py` | the "no provider configured" message names ReQurv One and `requrv-one`, not Hermes |
| Backend identity | `agent/distribution_identity.py` + hooks in `agent/system_prompt.py` | identity opening and self-help guidance say ReQurv One/ReQurv Hive; unset, byte-identical to upstream |
| CI | `.github/workflows/reagent-build.yml` | unsigned macOS DMG and Windows MSIX/ZIP on GitHub runners |
| Tests | `apps/desktop/src/distribution/*.test.ts`, `apps/desktop/electron/product-home.test.ts`, `apps/desktop/electron/app-icon.distribution.test.ts`, `apps/desktop/scripts/*.reagent.test.mjs` | identity contract tests |

## What is NOT in this branch yet

These lived on the older `reagent` branch (preserved at tag `reagent-pre-v1` and branch
`reagent-legacy`) and are ported separately, on top of this one:

- **Surface gating** (allowlists for views, sidebar rows, settings groups, statusbar items,
  titlebar tools, command palette, bundled plugins, providers, onboarding keys, remote
  connections, shared metrics, composer voice). Upstream v1 added its own redesign, so the
  gates have to be re-decided against the new surfaces, not blindly reapplied.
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
HERMES_DISTRIBUTION=reagent HERMES_DEV_SANDBOX_NAME=ReQurv OneDev \
  ../../scripts/dev-sandbox.sh --persistent -- pnpm dev

# packaged, unsigned
HERMES_DISTRIBUTION=reagent ./scripts/build-bundle.sh
```

A ReQurv One build must be the **bundled** variant (`HERMES_DESKTOP_VARIANT=bundled`): the app
ships its own Python payload. `HERMES_DISTRIBUTION=reagent` with the `store` variant is refused
(no Store identity yet) and ReQurv One publishes no update feed.

## Its own home

ReQurv One never shares state with a Hermes install on the same machine. Its home is `~/.requrv-one`
(`%LOCALAPPDATA%\requrv-one` on Windows), from the identity's `hermesHomeName`: config, memories,
profiles, sessions, logs, the gateway and the installed runtime (`~/.requrv-one/hermes-agent`). The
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
- **No updates.** A new version is a reinstall.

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

```bash
git fetch upstream
git merge upstream/main           # on branch reagent (merge, not rebase: the branch is public)
pnpm -C apps/desktop typecheck
pnpm -C apps/desktop vitest run --project ui src/distribution
```

## Known gaps

- **First-run installer still fetches upstream Hermes**: `bootstrap-runner.ts` downloads
  `install.sh`/`install.ps1` from NousResearch at the build's commit and the script clones
  NousResearch/hermes-agent, so it would put upstream Hermes (no Hive plugin) into
  `~/.requrv-one/hermes-agent`. Ship ReQurv One as a bundled payload built from this branch, or give
  the identity an installer source (fork URL + branch, no user-bin publish).
- **The Python backend has no distribution concept**: without `HERMES_HOME` it resolves
  `~/.hermes`. Every desktop-spawned child gets ReQurv One's home; a `hermes` CLI run from a user's
  own terminal would not.
- **On Linux** the pre-launch read of `desktop.electron_flags` (`electron/entry.ts`) still looks in
  `~/.hermes/config.yaml` when `HERMES_HOME` is unset.
- **Remote-only paths keep upstream's home**: SSH control sockets (`ssh-connection.ts`,
  `~/.hermes/desktop-ssh`) and remote `~/.hermes` probes. UI copy that prints `~/.hermes` paths is
  not rebranded.
- **No first-class ReQurv Hive card in the picker yet**: the picker now hides upstream's provider and
  falls to the API-key form (where Hive's `REQURV_HIVE_API_KEY` can be pasted), but a dedicated
  "ReQurv Hive" row with its own copy is still to build.
- **Backend copy is partly upstream's**: bot profiles created later start from upstream's default
  SOUL (only the default bot's is seeded); the Codex transports and other literal "Hermes" mentions
  in prompts are untouched; backend-generated messages can still say Hermes.
- **The default bot's handle is `@requrv` in the app**, but the backend still calls it `@hermes`.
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
