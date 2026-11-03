# ReAgent private test builds

The **ReAgent build** GitHub Actions workflow builds unsigned desktop packages and stores them as run artifacts for 14 days. It does not publish a GitHub release or upload packages to a public download site. Anyone with access to the repository's Actions run can download its artifacts.

The workflow's manual **Build targets** choice defaults to `all`. Choose `macos-arm64-windows-x64` for the Apple Silicon and Windows x64 tester set, `macos-arm64` for only Apple Silicon, or `windows-x64` for only Windows x64. Tag pushes continue to build all three configured targets, including Intel macOS.

To build the clean ReAgent product identity at version `0.1.2`, run the workflow with `release_tag` set to `v0.1.2`. Leave it empty for a commit build. Commit builds carry a commit-specific identity; release-tag builds use the plain ReAgent identity. Neither has an update feed.

## Download and verify

1. Open the workflow run's **Artifacts** section and download the platform artifact (`reagent-macos-arm64`, `reagent-macos-x64`, or `reagent-windows-x64`).
2. Verify package hashes against the included `SHA256SUMS.txt` before opening a package. On macOS, run `shasum -a 256 -c SHA256SUMS.txt`; on Windows, compare `Get-FileHash -Algorithm SHA256 <file>` with the matching entry.

## macOS

Open the `.dmg`, then drag ReAgent to Applications. On first launch, Control-click ReAgent and choose **Open**, then confirm the prompt. If Gatekeeper still blocks the app after copying it to Applications, run:

```sh
xattr -dr com.apple.quarantine /Applications/ReAgent.app
```

These packages carry ad-hoc development signatures and are not notarized. macOS first-launch behavior is not exercised by this CI workflow.

## Windows x64

### Portable ZIP

Extract `ReAgent-portable-win-x64.zip` to a directory you can write to, then launch `ReAgent.exe` from the extracted directory. If Windows SmartScreen warns about the unsigned app, use **More info** and **Run anyway** only if you trust the workflow run and have verified its hash.

The ZIP is a copy of the complete bundled `win-unpacked` app directory. The build checks that it contains `ReAgent.exe`, Electron's `resources/app.asar`, and the bundled agent payload's manifest and Windows launcher before creating the archive. The archive preserves nested paths and includes the runtime and resources needed by the app.

This is not a state-portable installation: ReAgent stores its user data in the Windows user profile, outside the extracted folder. Removing the extracted folder does not remove that data.

### MSIX

The workflow also attaches its unsigned sideload MSIX. Windows will not install that unsigned package as-is. For ordinary installation, sign the package with a certificate trusted by the target computer, matching the manifest publisher, and satisfy its sideloading policy. Developer Mode alone does not make this package installable. The workflow does not create or distribute a certificate. The portable ZIP avoids this package-signing prerequisite.

## Verification scope

The Windows portable step performs structural checks on the assembled application and payload before archiving, then writes SHA-256 sums. The Windows runner executes the bundled CLI’s `second-brain --help` with an isolated application home. It does not launch the graphical app; successful packaging therefore does not prove graphical first-launch behavior on a tester’s machine. The macOS workflow verifies the DMG with `hdiutil verify`, starts the packaged CLI and imports the core backend. GUI first-launch and notarization remain separate checks. The macOS artifact contains one DMG and its checksum; the alternative app ZIP is excluded to avoid downloading the app twice. Report launch failures with the workflow run link, OS version, and the matching package hash.

## KB pilot setup

Automatic operator detection from `Operatori/` is not implemented in this build. The operator defaults to the operating system account name. Before installing library bots, set the intended name explicitly if it differs:

```sh
reagent second-brain set "/absolute/path/to/company-folder" --operator mario
reagent second-brain check --json
```

On Windows, the bundled command is `resources\agent-payload\bin\reagent.exe` inside the extracted folder; invoke it from PowerShell with `&` and a quoted full path. On macOS it is `/Applications/ReAgent.app/Contents/Resources/agent-payload/bin/reagent`. Restart ReAgent after setting the root. Existing bot profiles are not automatically retrofitted with shared skill paths; use newly installed library bots for this pilot.
