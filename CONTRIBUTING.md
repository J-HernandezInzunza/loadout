# Contributing to Loadout

## Setup

| Tool | Version | How |
|---|---|---|
| Node | **22.22.3 or newer** (enforced: `npm install` fails on older) | `nvm install` reads `.nvmrc` |
| Rust | pinned in `rust-toolchain.toml` | install [rustup](https://rustup.rs); it picks the version up |
| git | any recent | Xcode Command Line Tools or Homebrew |

```bash
nvm use
npm ci
cargo fetch --manifest-path apps/desktop/src-tauri/Cargo.toml
```

The first `npm run check` compiles Tauri's Rust dependencies (a few minutes). Later runs take seconds.

## Running the app

| Script | Does | Output |
|---|---|---|
| `app:dev` | the app window over Vite, reloading as you edit | none |
| `app:build` | a release build of the `.app` only (the quick one) | `apps/desktop/src-tauri/target/release/bundle/macos/Loadout.app` |
| `app:build:release` | exactly what the release workflow builds, `.dmg` included | `apps/desktop/src-tauri/target/aarch64-apple-darwin/release/bundle/` |

Quit an installed Loadout first: the app is single-instance, so opening a second copy only brings the
first forward. Every build uses the installed app's data folder (the same identifier), so it reads your
real catalogs and accounts, and its on/off switches write your real `~/.claude/settings.json`. Sign-in
needs the OAuth client IDs in `apps/desktop/.env.local`; the release workflow takes them from the
`release` environment instead. Open a built `.app` from Finder to check it as users run it, without
your shell's environment.

`app:build:release` is a rehearsal, not a release: only a pushed tag makes one (Releasing, below). The
release workflow test fails if the workflow's build command and this script stop matching.

## The app icon

`apps/desktop/src-tauri/icons/` holds two SVG masters: `icon-small.svg` for 16 and 32 pixels, `icon.svg`
for 64 and up. Edit those, never the PNGs or `icon.icns`, then run `tools/icons.sh`: it renders every
file `tauri.conf.json`'s `bundle.icon` lists, with `tauri icon` for the PNGs and `iconutil` for the
`.icns`. Commit the masters and what it wrote together. Plain `tauri icon` takes one master and also
writes Windows, iOS and Android sets, which this Mac-only app doesn't use.

## Profiles, flows and recordings

New here, or want a demo video? `docs/recording-demos.md` opens with what each command saves and what to run
after a change, then walks through it from a fresh clone: setup, recording, showing the app live, writing a
flow, and troubleshooting.

A profile is a folder whose `home/` the debug app runs with as `HOME`. The app's `.claude` and app data
follow `HOME`, so a profile never touches your real ones (`docs/spec/spikes.md` S17). Its tokens don't go
to the Keychain: macOS 26 won't give a moved `HOME` a keychain that is both its default and unlockable, so
a debug build launched on a profile keeps them in the profile's owner-only `secrets.json`, beside `home/`.
Release builds have no such path.

| Script | Does |
|---|---|
| `app:build:debug` | the debug app with the `webdriver` feature: an embedded WebDriver server on 127.0.0.1:4445, which a release build can't have (it refuses to compile) |
| `app:profile -- <dir>` | builds that, makes and seeds `<dir>` the first time from the demo repo (`J-HernandezInzunza/loadout-demo`), then opens the app on it |
| `flows:connect` | once: GitHub's device sign-in, keeping the token flows connect their profiles with in `~/Library/Application Support/loadout-dev/flows-github-token.json` (owner-only, outside the repo) |
| `flows` | runs every flow in `apps/desktop/flows/` against the real app, each on a freshly seeded profile at `/tmp/loadout-demo` |
| `record -- <flow>` | runs one flow at recording pace and writes `apps/desktop/demo/out/<flow>.mp4` |
| `record:preview` | plays the stories in `showcase/` live, at the pace they're captured, and saves nothing; `-- <story>` plays one |

`showcase/capture --out <folder>` isn't an npm script: it's the command every tool on the showcase site has. It
films the stories in `showcase/` clean, for the site to polish (`docs/recording-demos.md`, section 6).

The seeded machine has a copy in each state the app draws. Seeding force-pushes the demo repo's
`demo-stale` branch between its two tags, so `release-notes` reads behind its source, and the
`entry` flow opens a real pull request there, then closes it. So seeding needs push access to the demo
repo, and two seeds must not run at once.

Quit every Loadout first, the installed one included (Cmd-Q, not just the window): only one instance runs
at a time, whatever its profile, and flows refuse to start while one does. Flows aren't part of `npm run
check`: they need the debug build, the network and GitHub.

Recording needs ffmpeg (`brew install ffmpeg`), Swift from the Command Line Tools (the recorder in
`apps/desktop/flows/recorder/` is compiled on first use), and Screen Recording permission for your
terminal app. It films the region of the app's window, which it moves to your sharpest display and brings
to the front (`RECORD_DISPLAY=<id>` picks another), so turn on Do Not Disturb and leave the mouse alone:
whatever is drawn over that region is recorded. A flow marks its steps with `chapter()`, which shows a
card only while recording; the cursor is drawn in the page, gliding to each button `press()` clicks.

## The gate: `npm run check`

Nothing merges unless this is green. It runs five checks in order and stops at the first failure:

| Script | Runs | Catches |
|---|---|---|
| `typecheck` | `tsc -b` and `vue-tsc` | type errors |
| `lint` | ESLint | rule breaks, including the import boundary: `packages/core` may not import Vue, Pinia, Tauri or Node built-ins (it runs in the webview, behind the `Host` port) |
| `test` | Vitest, every `*.test.ts` | behavior against the spec and the golden fixtures |
| `cargo:check` | `cargo check --locked --offline` | Rust errors and invalid Tauri config or capabilities |
| `cargo:test` | `cargo test --locked --offline` | the Rust unit tests (PATH repair for a Finder-launched app) |

`npm run check:offline` runs the same gate in a macOS sandbox with the network blocked
(`tools/offline.sb`). Tests must never reach the network: git tests use local `file://` repos.

## CI

`.github/workflows/ci.yml` runs on every pull request to `main` and every push to `main`, on a
clean macOS machine. It downloads and builds dependencies first, then runs
`npm run check:offline`. On a PR it shows as **CI / Typecheck, lint, test, cargo check and test (offline)**.
To run it by hand: Actions tab → CI → Run workflow (only for workflows already on `main`).

## Repository layout

```
packages/core/        @loadout/core: all domain logic, UI-free
packages/host-node/   the Host port on Node (tests, future agent host)
packages/sandbox/     dev only: the tests' sandbox, git remotes and API stub, and the demo seed
apps/desktop/         Vue 3 UI + host-tauri; src-tauri/ is the Rust shell (plugins only)
apps/desktop/flows/   flows over WebDriver, and the recorder (Profiles, flows and recordings)
tools/golden/         dev-only Python harness that regenerates golden fixtures from the old CLI
docs/spec/            the spec: behaviors.md (rules by id), architecture.md, open-questions.md
docs/PLAN.md          the task list for milestones M1 to M3
```

`docs/spec/` is the source of truth. A rule id in a test name (`EDIT-08`, `RES-02`) points at
`docs/spec/behaviors.md`; where a rule and its `(rebuild, §0.1: …)` note disagree, the note wins.

## Commits

Semantic messages (`feat(core): …`, `fix(build): …`, `docs(spec): …`, `ci: …`), test-first.

## Releasing

Releases are cut from `main` by the owner. How the pieces fit: a `v<version>` tag runs
`.github/workflows/release.yml` (tag check, the gate, then a **draft** release with the `.dmg` and its
`.sha256`); publishing the draft runs `.github/workflows/tap.yml`, which points the cask in
[J-HernandezInzunza/homebrew-tap](https://github.com/J-HernandezInzunza/homebrew-tap) at it. A
pre-release (a version with a `-`, like `0.1.0-rc.1`) never reaches the tap.

Both workflows run in the `release` environment, which holds `LOADOUT_GITHUB_CLIENT_ID`,
`LOADOUT_BITBUCKET_CLIENT_ID`, `LOADOUT_BITBUCKET_CLIENT_SECRET` and `TAP_TOKEN` (a fine-grained token
with contents read and write on the tap repository only; when it expires, the tap job fails on push).
Only the repository admin can create, move or delete `v*` tags (the "release tags" ruleset).

### 1. The version PR

```sh
git switch -c release/v0.1.0 origin/main
npm run version:set 0.1.0
npm run check
git commit -am "chore(release): 0.1.0"
git push -u origin release/v0.1.0
```

Open the PR to `main` with the `skip-changelog` label, and merge it when CI is green.

Before tagging, label every PR merged since the last tag (`enhancement`, `bug`, `documentation`,
`chore`, or `skip-changelog`). The notes are grouped by label and generated once, when the tag creates
the draft: an unlabeled PR lands under **Other changes**, and a label added later doesn't move it.

### 2. Tag

```sh
git switch main && git pull
git tag -a v0.1.0 -m "Loadout 0.1.0"
git push origin v0.1.0
```

The push prints "Bypassed rule violations for refs/tags/v0.1.0" and "Cannot create ref due to
creations being restricted": that's the tag ruleset letting the admin through, and the tag is pushed
(`* [new tag]`).

Watch Actions → Release. If **Tag matches the version** fails, the tag isn't `v` plus the version in
`apps/desktop/package.json`: delete the tag (step 6) and tag the right commit.

### 3. Check the draft

The gate tested the source; this is the one check of the build people download. Nothing is public
yet, and a published tag can't be taken back (step 6), so this is the last cheap place to catch a bad
build. The checks below cover what only the built app can break, so they're the same every release.

In Releases, open the draft `Loadout v0.1.0`:

- Assets: `Loadout_0.1.0_aarch64.dmg` and `Loadout_0.1.0_aarch64.dmg.sha256`.
- Install that `.dmg` and open it the first time as the README says (Open Anyway or `xattr`).
  - **Version:** the sidebar's foot shows `Version 0.1.0`.
  - **Sign-in:** sign in with each provider. The OAuth client IDs are baked in at build time from the
    `release` environment; a missing or expired secret leaves CI green and breaks only here.
  - **Install a skill:** the app runs git as Finder launched it, with a different PATH from your shell.
  - **What's new:** try each item under Features in the notes once.
- Notes: the summary on top, then the PRs by label. Edit **Known issues** if anything is known.

### 4. Publish

Publish the draft. That one click also updates Homebrew: publishing starts `.github/workflows/tap.yml`,
which downloads the `.dmg`, checks it against its `.sha256`, and pushes `loadout 0.1.0` to the tap
with the cask pointing at it. A pre-release stays marked as one and skips that job, so the tap stays
on the last release.

Check Actions → Tap is green, then on a Mac that has Loadout installed,
`brew update && brew upgrade --cask loadout` reaches the new version.

### 5. Announce

Tell the people who use Loadout, wherever they'll see it. Copy this as is, replace `<version>`, and
write what's new in a line or two per item under Features in the notes:

```text
Loadout <version> is out :tada: - https://github.com/J-HernandezInzunza/loadout/releases/tag/v<version>

What's new:

<a line or two per item under Features in the notes>

New user: brew install --cask j-hernandezinzunza/tap/loadout, or download and install the .dmg file from the release.
Already have it: brew upgrade --cask loadout

macOS blocks it the first time (and sometimes after upgrade): To fix, go to System Settings → Privacy & Security → Open Anyway.
Details: https://github.com/J-HernandezInzunza/loadout#opening-loadout-the-first-time

Bug reports: https://github.com/J-HernandezInzunza/loadout/issues/new?template=bug_report.yml
```

### 6. When a release goes wrong

- **Still a draft:** delete the draft (`gh release delete v0.1.0 --yes`) and the tag
  (`git push --delete origin v0.1.0 && git tag -d v0.1.0`), fix on `main`, and tag again.
- **Published:** never move or delete a published tag; people may already have that build. Fix on
  `main` and release the next patch version (`0.1.1`) the same way.
- **Published, but the tap didn't update:** fix the cause (often `TAP_TOKEN`), then re-run the failed
  Tap run from Actions.
