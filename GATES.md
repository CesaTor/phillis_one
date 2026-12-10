# Gates: Knowledge Base Desktop

OWNS: plugins/hermes-kb/**, apps/desktop/src/distribution/knowledge-base/**, apps/desktop/src/contrib/plugins.ts, tests/plugins/test_hermes_kb.py, REQURV-ONE.md, REUSE.toml, hermes_cli/data/plugin_api.json, apps/docs/content/en/developer-guide/plugins/**

Scope: Ship the company KB plugin in ReQurv One and make validation an explicit, read-only step before saving a connection.

- [x] G1: The native backend validates operator, departments, and release integrity without writing, and rejects an invalid save.
  CHECK: HERMES_PYTHON=$(command -v python3) scripts/run_tests.sh tests/plugins/test_hermes_kb.py --file-retries 0 -- --tb=short
  EXPECT: 2 tests passed, 0 failed
  EVIDENCE: Direct run from the repository root exited 0 with 2 tests passed; the changed-SOUL and profile-collision checks rejected the save path.

- [x] G2: ReQurv Desktop exposes the KB page and invalidates a successful check when a selected path changes.
  CHECK: pnpm -C apps/desktop exec vitest run src/distribution/knowledge-base
  EXPECT: /Tests\s+1 passed/
  EVIDENCE: Direct run from the repository root exited 0 with 1 test passed; Desktop typecheck and targeted oxlint also exited 0.

- [x] G3: The imported plugin respects the Hermes plugin API boundary.
  EVIDENCE: The boundary scanner reports no crossing for plugins/hermes-kb; the full scanner still reports four pre-existing ReQurv Hive crossings.

- [x] G4: Native Desktop renders the verification result, and Hermes installs and updates the bot from a sealed release.
  EVIDENCE: macOS Electron with a temporary home showed Cartelle valide, operator martina and department sviluppo in /tmp/requrv-kb-settings.png; the real CLI installed 0.1.0, updated to 0.1.1 and exposed the managed bot's skill-preparation tool.
