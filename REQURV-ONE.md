# ReQurv One — ReQurv's distribution of Hermes

> **Licensing.** The ReQurv parts of this repository are **All Rights Reserved**; Hermes files
> stay MIT. See [LICENSING.md](LICENSING.md) before reusing, forking or publishing anything from it.

ReQurv One is upstream Hermes (v1) with ReQurv's identity: its name, icons, logo, palette and
type, its own home (`~/.requrv_one`), its own app/packaging identity, and ReQurv Hive as its
model provider.

The product lives on branch **`r1`**, the repository default branch. `main` is only a mirror of
`NousResearch/hermes-agent` and carries no product commits. `reagent` is retired; its line is
preserved by the `v2.x` tags/releases.

Build without `HERMES_DISTRIBUTION=reagent` to select stock Hermes. Product-specific hooks leave
the upstream defaults in place when that variable is unset (the packaged app carries the identity
in `<home>/distribution`).

## What is in this branch

| Piece | File | Notes |
|---|---|---|
| Product manifest | `requrv/product.json` | single source for name, repository, bot `r1`, Hive provider/models/efforts, dictation |
| Product identity (build) | `apps/desktop/product-identity.cjs` | name, `appId ai.requrv.requrv-one`, CLI `requrv-one`, `iconDir`, `hermesHomeName`, packaging |
| Own home (`~/.requrv_one`, `%LOCALAPPDATA%\requrv_one`) | `apps/desktop/electron/product-home.ts` | exports `HERMES_HOME`/`HERMES_DISTRIBUTION` to children and writes `<home>/distribution`; never adopts an upstream Hermes install |
| Distribution module (renderer) | `apps/desktop/src/distribution/` | predicates for providers, settings, links, updates, metrics, theme, boot art, Hive page, KB page, seeds |
| Backend identity | `agent/distribution_identity.py`, `hermes_cli/auth_requrv.py` | identity copy from the manifest; Hive-only auth resolution |
| Provider | `plugins/model-providers/requrv-hive/` | OpenAI-compatible, `REQURV_HIVE_API_KEY`, models/efforts from the manifest; stock builds do not load Hive and product builds do not load `nous` |
| Knowledge Base | `plugins/hermes-kb/`, `apps/desktop/src/distribution/knowledge-base/` | bundled plugin with classic and KB tree formats, seals, automatic alignment, IT review/archive, temporary IT operator view |
| Updates | `apps/desktop/src/distribution/updates/`, `apps/desktop/electron/product-update.ts`, `apps/shared/src/product-version.ts` | strict `vX.Y.Z` stable releases, checksum verification, atomic macOS/Windows swap |
| Release pipeline | `.github/workflows/reagent-release.yml` | tag on `r1`, signed/notarized macOS DMG, unsigned Windows NSIS Setup (`light` payload), draft upload then publish |
| Upstream sync | `.agents/skills/requrv-upstream-sync/SKILL.md` | rules that keep upstream hooks gated and prevent links/fallbacks to upstream |

## Build and run

Requires the pinned toolchain: `source ./activate` (needs `setup-hermes.sh` to have provisioned
the bootstrap Python first), then `pnpm install --frozen-lockfile` at the repository root.

```bash
# dev, isolated from any installed Hermes (own HERMES_HOME, userData, app name)
cd apps/desktop
HERMES_DISTRIBUTION=reagent HERMES_DEV_SANDBOX_NAME=ReQurvOneDev \
  ../../scripts/dev-sandbox.sh --persistent -- pnpm dev

# packaged; from the repo root
HERMES_DISTRIBUTION=reagent HERMES_INSTALL_BRANCH=r1 \
  ./scripts/build-bundle.sh --variant bundled --tag v3.1.0
```

A ReQurv One release is built by `.github/workflows/reagent-release.yml`; see
[REQURV-GATES.md](REQURV-GATES.md) for verification commands and the release checklist.

## Install and first run

- macOS ships the **bundled** payload (Python runtime, tools and gateway inside the app).
- Windows ships the **light** payload and our NSIS `ReQurvOne-Setup-<ver>.exe`; on first run the
  bootstrap clones branch `r1` at the app stamp's commit into
  `%LOCALAPPDATA%\requrv_one\hermes-agent` and builds the environment. The installer is unsigned
  for now: one SmartScreen prompt is expected.
- Installer scripts default to branch `r1`, home `~/.requrv_one`
  (`%LOCALAPPDATA%\requrv_one`), repository `CesaTor/phillis_one`.
- Cleanup on Windows: `scripts/requrv-one-clean.ps1` (`-DryRun`, `-Yes`, `-KeepKey`). On macOS
  quit the app and `launchctl bootout gui/$(id -u)/ai.hermes.gateway-<hash>` before wiping a home;
  leave a Trash copy alone and remove only the running stale gateway.

## Knowledge Base

In ReQurv One Desktop open **Settings → Knowledge Base** from the default profile on the local
connection. Choose one KB folder (operator or IT view); the app verifies markers and release seals
before saving, then aligns bots automatically on connect and at the start of the first session.
The page exposes IT review for a KB connection (without the temporary `it_view` flag).

The KB engine is vendored in `plugins/hermes-kb`; its `knowledge/` modules and dashboard API are
the copy shipped with this product. The separate IT kit in `CesaTor/hermes-kb-rq` is not bundled;
changes to shared modules must be ported explicitly.

## Updates

The in-app updater accepts only GitHub releases with a strict `vX.Y.Z` tag: not drafts, not
pre-releases, not suffixed tags. It selects the platform asset, verifies `SHA256SUMS-*`, and swaps
the app (macOS backup + rollback; Windows silent Setup + relaunch). `stable` is the only channel;
pre-releases are for manual pilot testing and never move `latest`.

## Rules that keep upstream syncs cheap

- New ReQurv code goes in new files; hooks in upstream files stay small and greppable.
- Never rewrite upstream i18n catalogs: use `brandTranslations` / `brandText`.
- Never fork upstream defaults (SOUL text, theme palettes): rename at seed time and register an
  extra built-in theme instead.
- Every upstream-file change stays gated on `active_distribution()` / the renderer predicates so
  stock Hermes behavior is unchanged.
- Upstream release workflows are unused; removed from the fork: `deploy-site.yml`,
  `canary-release.yml`, `live-providers.yml`.

## Syncing with upstream

Remotes: `origin` is `github.com/CesaTor/phillis_one`, `upstream` is
`NousResearch/hermes-agent` (push disabled).

```bash
git fetch upstream
git switch main && git merge --ff-only upstream/main && git push origin main
git switch r1 && git merge main
```

Never add a fallback, link, updater or credential path to Hermes upstream in product code. Full
rules and audit commands: `.agents/skills/requrv-upstream-sync/SKILL.md`.

## Known gaps

- **KB IT view** is an ephemeral impersonation copy under the OS temp dir; decisions are refused on
  it and IT review/archive works on a normal KB connection. Orphan view directories need a GC pass.
- **KB engine divergence**: the vendored plugin is ahead of `hermes-kb-rq`; IT authoring kit,
  migration tooling and demo assets are not in `r1`.
- **Windows signing** is not wired (one SmartScreen prompt); macOS signing/notarization needs the
  Apple secrets in the release workflow.
- **Third-party licensing**: bundled extras must be reviewed before public distribution (GPL
  extras `silk`/`piper`, `pillow-heif` wheels). See `LICENSING.md`.
- **No automatic pre-release channel**: pilots install the GitHub pre-release manually.
- **Bare CLI outside the desktop** uses `~/.hermes` unless `HERMES_HOME` is explicit; the desktop
  and installers set `~/.requrv_one` and write its `distribution` marker.
- **UI patch surface**: upstream desktop files are still modified for settings/labels hiding; keep
  new surfaces plugin-first/data-first.
