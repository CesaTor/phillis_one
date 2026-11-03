# ReAgent — ReQurv's distribution of Hermes Desktop

> **Licensing.** The ReQurv parts of this repository are **All Rights Reserved**; Hermes files
> stay MIT. See [LICENSING.md](LICENSING.md) before reusing, forking or publishing anything from it.

ReAgent is upstream Hermes Desktop with a curated surface, ReQurv Hive as its only
model provider, local-only execution and ReQurv branding. It lives on the `reagent`
branch as a small stack of commits over upstream `main`.

## Build and run

```bash
# once per sandbox: provision the Python env the backend and the update check run in.
# Use bash: under zsh, scripts/_activation.sh aborts on a missing ../tools glob.
HERMES_HOME=$PWD/.hermes-sandbox/hermes-home bash -c 'source ./activate'

# dev, isolated from any installed Hermes (own HERMES_HOME, userData, app name)
cd apps/desktop
HERMES_DESKTOP_HERMES=$PWD/../../.hermes/bin/hermes \
HERMES_DISTRIBUTION=reagent HERMES_DEV_SANDBOX_NAME=ReAgentDev \
  ../../scripts/dev-sandbox.sh --persistent -- npm run dev

# packaged
HERMES_DISTRIBUTION=reagent npm run dist
```

Without `HERMES_DISTRIBUTION` the tree builds upstream Hermes, unchanged.

## Where ReAgent lives

| Piece | File | Notes |
|---|---|---|
| Surface policy (allowlists) | `apps/desktop/src/distribution/index.ts` | the one place to let a feature in |
| Product names in copy | `apps/desktop/src/distribution/branding.ts` | applied to the resolved i18n catalog |
| App identity | `apps/desktop/product-identity.cjs` | name, appId, CLI, no Nous release feed, `iconDir`, `hermesHomeName` |
| Own home (`~/.reagent`, `%LOCALAPPDATA%\reagent`) | `apps/desktop/electron/product-home.ts` | default home from `hermesHomeName`; exported as `HERMES_HOME` to every child; never adopts a Hermes install's runtime |
| Brand assets | `apps/desktop/assets/reagent/` (app icons, sources, `generate.py`), `apps/desktop/public/reagent/` (in-app mark, logo, ReQurv theme fonts) | swapped in by `iconDir`, `distributionAsset`, `DistributionLogo` |
| First-run seeds | `apps/desktop/src/distribution/seed.ts` | names the unnamed `default` bot "ReQurv" |
| ReQurv Hive provider | `plugins/model-providers/requrv-hive/` | OpenAI-compatible, `REQURV_HIVE_API_KEY`, `requrv-small-3.8` (256k) |
| Contract tests | `apps/desktop/src/distribution/*.test.ts`, `apps/desktop/electron/product-home.test.ts`, `tests/providers/test_requrv_hive_profile.py` | |

A model's reasoning levels live in two places that must agree: `_MODEL_EFFORTS` in the
provider plugin (what reaches the wire) and `modelEfforts` in `distribution/index.ts`
(what the pickers offer). `requrv-small-3.8` accepts `low`, `medium`, `xhigh` and has no
"off" level.

Everything else is a one-line gate at an upstream choke point: routes, sidebar nav,
command palette, settings nav and search, statusbar, bundled plugins, model catalog,
OAuth list, onboarding key options, remote-connection entry points, shared metrics,
composer voice. `git grep -n "@/distribution"` lists them all.

## Its own home

ReAgent never shares state with a Hermes install on the same machine. Its home is
`~/.reagent` (`%LOCALAPPDATA%\reagent` on Windows), from the identity's `hermesHomeName`:
config, memories, profiles, sessions, logs (`logs/desktop.log`, `agent.log`), the gateway
(its control socket and spawn ledger are keyed on the home) and the installed runtime
(`~/.reagent/hermes-agent`). The desktop exports that home as `HERMES_HOME`, so every child
it spawns (backend, gateway, `--version` probes, installer, terminals) uses it too. It
never adopts a Hermes runtime: not `~/.hermes/hermes-agent`, not the install a
`~/.local/bin/hermes` launcher reports. An explicit `HERMES_HOME` still wins (the dev
sandbox sets one), including a Windows user-scope one set with `setx`, which is
process-wide by nature.

## Building installers

Hermes's own packaging (bundled variant: the Python backend ships inside the app) builds ReAgent
unchanged; the release workflow it ships is tied to Nous's infrastructure and is not used.
`.github/workflows/reagent-build.yml` builds **unsigned** packages on GitHub-hosted runners:

```bash
git tag reagent-build-N && git push origin reagent-build-N      # starts the run
gh run list -R CesaTor/phillis_one -w "ReAgent build"           # find it
gh run download <run-id> -R CesaTor/phillis_one -D out          # all artifacts (about 2.5 GB each)
```

| Target | Artifact | Time |
|---|---|---|
| macOS arm64 | `ReAgent-<v>-mac-arm64.dmg` | about 25 min |
| macOS x64 | `ReAgent-<v>-mac-x64.dmg` | about 50 min |
| Windows x64 | `ReAgent-<v>-win-x64.msix` | about 50 min |

- **Identity.** A commit build is named `ReAgent <sha7>`, id `ai.requrv.reagent-<sha7>`, version `0.0.0`,
  and installs beside other builds. A **release build** is plain `ReAgent` (id `ai.requrv.reagent`, the
  tag's version, MSIX `ReQurv.ReAgent`) and replaces any other plain-ReAgent install:
  `git tag reagent-v0.1.0 && git push origin reagent-v0.1.0`, or run the workflow with `release_tag = v0.1.0`.
  It goes through `build-bundle --tag vX.Y.Z` (a local claim tag, deleted on exit; nothing is pushed), needs
  no match with `pyproject.toml`'s version and still has no update feed.
- **Unsigned.** macOS: right-click Open, or `xattr -dr com.apple.quarantine <app>`. Windows: use the bundled
  portable ZIP for private tests; the unsigned MSIX is not directly installable. Real distribution needs an Apple Developer ID plus
  notarization and a Windows signing certificate (Hermes uses Azure Trusted Signing); the MSIX publisher
  subject must then match the certificate.
- **CLI links.** The packaged app links its CLI into `~/.local/bin` on first start (even with an isolated
  `HERMES_HOME`); ReAgent's are named after its CLI (`reagent-<sha7>` for commit builds, `reagent` for the
  final identity), so they never replace a Hermes `hermes`.
- **macOS package size.** The artifact contains one DMG and its SHA-256 sums; the alternative ZIP
  generated by the packager is not included in the same download. ReAgent macOS stages core Python
  requirements plus `ddgs`, `uvloop` and `doc-extract`, rather than every optional SDK. Other bundles
  retain their existing selection. Native browser/terminal tools, PM runtime and the offline rebuild
  cache remain bundled; internal cache links stay relative so wheel data is not copied twice.
  Optional integrations remain available through PM when requested, subject to lazy-install policy.
- **macOS validation.** CI runs `hdiutil verify` on the DMG, smokes the packaged CLI and imports its
  core backend, and records app/component sizes. Both DMG and app code-sign integrity must pass before
  upload. macOS development builds use a keyless ad-hoc signature; notarization is a separate Apple Developer distribution step.
- **No updates.** There is no ReAgent update feed: a new version is a reinstall.
- Windows packages as MSIX; ReAgent CI also archives the complete unpacked app for private testing.
  See [private test instructions](docs/testing/ReAgent-private-test.md) for selected-target builds and installation.

## Bot library

Departments publish certified bots as Hermes **profile distributions** (a folder with `distribution.yaml`,
`SOUL.md`, skills and `config.yaml`; never credentials, memories or chats) in a synced
Drive/Nextcloud folder; the standard catalog lives on GitHub. Drive/Nextcloud permissions decide who can
read what: the app's department choice is only a filter.

| Piece | Where |
|---|---|
| Library layer (scan, install, update, sync, rollback) | `hermes_cli/bot_library.py`, `bot_library_ledger.py`, routes in `hermes_cli/web_routers/bot_library.py` |
| Library-managed settings (`config_managed` in `distribution.yaml`) | `hermes_cli/profile_distribution_managed.py` |
| Locks (what an update would overwrite is read-only) | `hermes_cli/bot_library_locks.py`, hooks in skills/file/cron/MCP/config write paths |
| Duplicate as personal bot; provider key for installed bots | `hermes_cli/bot_library_duplicate.py`, `bot_library_credentials.py` |
| Cloud placeholder detection | `hermes_platform/host/cloud_files.py` |
| Screens, department pick, launch sync | `apps/desktop/src/distribution/bot-library/` |

- **Folder convention:** `<organization root>/Biblioteca-Agenti/<bot>/`, one package per bot.
  Each readable `<NN-Area>/bots.yaml` declares `bots: [bot-name, ...]`; the app shows their union,
  without a department picker. The standard catalog is disabled (`baseCatalogUrl` is empty).
- **Update model.** Every app start calls `POST /api/bot-library/sync`; a bot updates when its source offers a
  different version, never mid-conversation. The update replaces library-owned files (SOUL, shipped skills,
  package content) and only the `config_managed` keys of `config.yaml`; user skills, jobs, memories, chats and every
  other setting survive. The previous version is kept in `<profile>/.library-backup/<version>/`
  (`POST /api/bot-library/rollback`; a rolled-back version is not re-applied by the next sync).
- **Locks.** In a ReAgent distribution (`HERMES_DISTRIBUTION=reagent`, exported by the desktop to the backend)
  library-owned content cannot be edited: dashboard routes answer 409, agent tools refuse, the UI shows a lock.
  Escape hatch: "Duplicate as personal bot". Not covered: shell writes and `hermes cron edit/remove`.
- **Credentials.** Installed and duplicated bots get the default profile's provider key and model
  (copy at creation, the same as "New bot"); nothing else from `.env`.
- **Visibility:** readable area lists filter the library; filesystem/cloud permissions control access to data.
- **Scheduled jobs:** the cron tool remains available to users. ReAgent currently strips a package's
  `cron/` directory on install/update; hiding the scheduler UI does not disable the capability.
- **Not built:** ReMem, certification/signing of bots, an in-app rollback button, per-job lock flags.

## Rules that keep upstream syncs cheap

- **Allowlist, never denylist.** A page, settings group, palette jump or plugin upstream
  adds stays hidden until it is added to `REAGENT` in `distribution/index.ts`.
- **Hide, don't remove.** The backend keeps every capability; bots still own profiles,
  sessions and cron routines underneath.
- **Never edit the i18n catalogs or `electron/main.ts`** — they are upstream's hottest
  files. New copy goes through `brandTranslations` / `brandText`.
- **New ReAgent code goes in new files**; a gate in an upstream file stays one line.

## Syncing with upstream

Remotes: `origin` is ReQurv's fork (github.com/CesaTor/phillis_one), `upstream` is
NousResearch/hermes-agent with pushing disabled.

```bash
git fetch upstream
git rebase upstream/main          # on branch reagent
git push --force-with-lease origin reagent
cd apps/desktop && npm run typecheck && npx vitest run --project ui src/distribution
```

Then launch the dev app and check that no new sidebar row, settings group or
statusbar item appeared.

## Known gaps

- The first-run installer still fetches upstream Hermes: `bootstrap-runner.ts` downloads
  `install.sh`/`install.ps1` from NousResearch at the build's commit (a `reagent` commit
  upstream does not have) and the script clones NousResearch/hermes-agent, so it would put
  upstream Hermes (no Hive plugin) into `~/.reagent/hermes-agent` and publish
  `~/.local/bin/hermes` over a Hermes install's launcher. Ship ReAgent as a bundled payload
  built from this branch (`HERMES_DESKTOP_VARIANT=bundled`), or give the identity an
  installer source (fork URL + branch, no user-bin publish) — both outside a one-line gate.
- The Python backend has no distribution concept: without `HERMES_HOME` it resolves
  `~/.hermes`. Every desktop-spawned child gets ReAgent's home, but a `hermes` CLI run from a
  user's own terminal (e.g. a bundled payload's `~/.local/bin` link) would not.
- On Linux the pre-launch read of `desktop.electron_flags` (`electron/entry.ts`) still looks
  in `~/.hermes/config.yaml` when `HERMES_HOME` is unset: entry must not load the product
  identity before main (the bundled-entry test runs it outside the app tree).
- Remote-only paths keep upstream's home: SSH control sockets (`ssh-connection.ts`,
  `~/.hermes/desktop-ssh`) and the remote `~/.hermes` probes. ReAgent has remote
  connections off. UI copy that prints `~/.hermes` paths is not rebranded either.
- No release feed: auto-update is off until ReQurv hosts one.
- **Third-party licenses (decide before shipping a packaged build).** The audit in
  `scripts/licenses/AUDIT.md` (regenerate with `node scripts/licenses/collect.mjs --pypi`)
  feeds the in-app Licenses screen. Open items: the bundled payload installs every
  non-opt-in extra, so `pilk` (`silk` extra, GPL-3.0) and `piper-tts` (`piper` extra,
  GPL-3.0-or-later) ship; both are voice features hidden in ReAgent, so ReAgent's payload
  should exclude those extras. `pillow-heif` (core) bundles GPLv2 x265 in its binary
  wheels despite declaring BSD-3. 12 Python packages still resolve to UNKNOWN. `gsap` has a
  non-OSI "no charge" license (a dependency of the web dashboard / `@nous-research/ui`).
  The `silk` and `piper` extras are listed in `[tool.hermes] opt-in-extras` in `pyproject.toml`,
  so the bundled payload no longer installs them (`pillow-heif` still needs a decision).
  LGPL-3.0 (`python-telegram-bot`, `edge-tts`) and MPL-2.0 (noVNC, certifi, ...) need their
  notices kept and the libraries replaceable. Have legal review these.
- Backend prompt copy: the desktop exports `HERMES_DISTRIBUTION=reagent` to every child it spawns and
  `agent/distribution_identity.py` swaps the identity opening and the self-help guidance ("You run on
  ReAgent ... powered by ReQurv Hive"); unset, the prompt is upstream's, byte for byte. Still upstream's:
  bot profiles created later start from upstream's default SOUL (only the default bot's is seeded), the
  Codex fallbacks in `agent/codex_responses_adapter.py` and `agent/transports/codex.py`, and other
  "Hermes" mentions in the prompt (e.g. "Active Hermes profile").
- `seed-soul.ts` recognises an untouched persona by upstream's exact default text
  (hermes_cli/default_soul.py). If an upstream sync rewords it, copy the new text into
  `UPSTREAM_DEFAULT_SOUL` or the seed silently stops renaming the default bot.
- Auxiliary tasks need no seed: `auxiliary.*.provider: auto` already uses the main model
  (Hive). Messaging and kanban tools are already off for the agent; cron stays on.
- Backend-generated copy is not rebranded; onboarding hides the backend's launch notice,
  but other backend messages can still say Hermes.
- The default bot's handle is `@requrv` in the app (`defaultBotHandle`), but the backend still
  calls it `@hermes` (agents' teammate roster and DM stamps, `message_agent` help, `@` path
  completions). The app keeps `@hermes` as a silent alias that routes to the default bot,
  folds the backend's `@default`/`@hermes` completion rows into `@requrv`, and hands
  `message_agent` the `hermes` target every backend resolver accepts.

## Second brain configuration: current scope

Use the packaged `reagent` command (`reagent-<sha7>` for commit builds; `hermes` in a source checkout):

```bash
reagent second-brain set "/absolute/path/SecondBrain-Azienda" --operator mario
reagent second-brain root
reagent second-brain check --json
```

Restart the app/bot after changing the root. The machine setting holds the root and operator;
profiles remain local. `check` validates the root structure and online-only files, **not** document
hashes, cloud ACLs, publication registers or permission-table age.

Library install/update seeds `skills.create_dir` as
`${SECOND_BRAIN_ROOT}/Operatori/<operator>/skills`. Setting the root alone does not retrofit
existing profiles or the default bot. Verify those profiles separately before promising shared skills.

The organization tree is a set of **islands**: every permission boundary is its own share root
(`Riservato/<Area>/` beside `<Area>/`; `Operatori/<nome>` shared while `Operatori/` never is), to avoid depending on provider-specific inheritance exceptions (Google Drive limited-access folders,
SharePoint unique permissions, or Nextcloud advanced ACLs). The local root is an assembly of the
islands the user received, one sync pair per island; a single `root` is kept until the app accepts several.

The operational walkthrough lives in the ROLLOUT project (`aree/03-GUIDA-OPERATIVA.md`). It is a
validation checklist until an IT and operator pilot has been completed; publication rules, hash
registers and IT aggregation still require the planned bot skills/scripts.
