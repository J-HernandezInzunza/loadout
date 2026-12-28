# Plan: M1 to M6

The task list the M1–M6 loop works through (prompt in START-HERE.md). Rule ids point at
`docs/spec/behaviors.md`; `arch §x` at `docs/spec/architecture.md`; `S1`…`S10` at
`docs/spec/spikes.md`. Where a rule carries a `(rebuild, §0.1: …)` note, the note wins.

**How the loop uses this file**

- Take the first unchecked task whose **Depends** are all checked and that is not marked
  `blocked`. Tasks are ordered so that this picks a sensible next step.
- **Rules** are what the tests must cover. Put each rule id in the `describe`/`it` title of the test
  that covers it (`it("RES-02: a skill wins over a prompt of the same name", …)`): the rule-coverage
  test (M1.01) checks this for every checked task.
- Rules tagged `contract` are tested against the golden fixtures in `packages/core/test/golden/`
  (`rebuild ?? python` for splice cases). Never edit a fixture to make a test pass.
- **Done when** is the exit criterion. `npm run check` green is implied for every task.
- When a task finishes: tick it, commit, add one line to `docs/PROGRESS.md`. When it can't: write
  the question to `docs/QUESTIONS.md` and mark the task `blocked (Q<n>)`.

Conventions every task follows: code in `packages/core/src/<module>/`, tests next to it as
`*.test.ts`; side effects only through `Host` (arch §2.2); decisions are typed results, never
prompts (arch §8.4); no module-level state (arch §8.7); every mutation is a plan/apply pair with a
fingerprint (arch §2.3); error codes come from the one closed enum (M1.02).

Questions for the owner live in `docs/QUESTIONS.md`.

---

## M1. Catalog core

Exit: every M1 task checked; every golden case in `scalar`, `splice`, `source`, `registry` and
`read` passes; every rule listed under M1 has a test. (RES-13 to RES-17 and DEP-09/10 moved to M3,
where pins and authoring live; RCAT-01/03 to M2 with the git client.)

- [x] **M1.01 Rule-coverage test.** `test/rule-coverage.test.ts` parses this file, collects the
  rule ids of every **checked** task, and fails if any id is missing from all `*.test.ts` titles
  under `packages/` and `test/`.
  - Rules: none (tooling)
  - Depends: none
  - Done when: the test passes with no task checked, and fails when a task with an uncovered rule
    id is checked (proved with a fixture copy of this file in the test).

- [x] **M1.02 Model, errors and results.** `model/`: `EntryType`, `Entry`, `Source`, `CatalogRef`,
  `Warning`, `Result<T, E>` with `ok()`/`err()` helpers, and the closed `ErrorCode` enum from arch
  §2.3 (`NOT_FOUND`, `AMBIGUOUS_NAME`, `AMBIGUOUS_CATALOG`, `READ_ONLY`, `LOCAL_SOURCE_REFUSED`,
  `SOURCE_IN_INSTALL_DIR`, `DUPLICATE`, `SPLICE_UNSUPPORTED`, `MULTILINE_VALUE`,
  `NO_WRITABLE_CATALOG`, `INVALID_REF`, `STALE_PLAN`, `REFUSED`, `VERIFY_FAILED`, `SETTINGS`, …),
  with zod schemas for each type. Adds `zod` to the core.
  - Rules: none (arch §2.3, §8.2, §8.4, §8.5)
  - Depends: M1.01
  - Done when: schemas round-trip a sample of each type; the enum is exported and exhaustive
    (a `switch` over it type-checks with `never`).

- [x] **M1.03 Test sandbox.** `packages/core/test/sandbox.ts`: a Node `Host` (`@loadout/host-node`)
  rooted in a per-test temp dir with its own `home` and `appData`, which fails the test if any fs
  call or process `cwd` escapes the sandbox (the Python suite's `TempTool`, arch §6).
  - Rules: none (arch §6)
  - Depends: M1.02
  - Done when: a test proves an escaping path fails, and temp dirs are removed after each test.

- [x] **M1.04 Golden fixture loader.** Typed readers for the six fixtures; `expected(case)` returns
  `rebuild ?? python`; helpers to replay splice `ops` and to materialize `hash.json` trees in the
  sandbox.
  - Rules: none (arch §3.2)
  - Depends: M1.02
  - Done when: each fixture loads through its zod schema.

- [x] **M1.05 PyYAML scalar quoting.** `catalog/scalar.ts`: `pyyamlInline(value)` reproducing
  `_yaml_inline` (PyYAML's YAML 1.1 implicit resolvers + emitter scalar analysis, single- and
  double-quoted writers for one line); throws `MULTILINE_VALUE`.
  - Rules: EDIT-02, EDIT-03
  - Depends: M1.04
  - Done when: all 4,693 cases in `scalar.json` match byte for byte, and every `multiline` case
    throws `MULTILINE_VALUE`.

- [x] **M1.06 Render entry and ref validation.** `catalog/splice.ts` `renderEntry(e)`;
  `validateRef(ref)`: `type:name` with type in skill/agent/prompt, and no `"`, `\` or control
  characters (A11).
  - Rules: EDIT-01, DEP-11
  - Depends: M1.05
  - Done when: every `render/*` case in `splice.json` matches (`rebuild` for the three refused refs).

- [x] **M1.07 Splice: insert into existing sections.** Port `_locate_section`, `_item_starts`,
  `spliceEntry` line for line (`text.split("\n")`, rejoin with `"\n"`); batch add applies it in order.
  - Rules: EDIT-04, EDIT-06, EDIT-07, EDIT-08, EDIT-13
  - Depends: M1.06
  - Done when: every splice-only case in `splice.json` whose expectation is `python` passes.

- [x] **M1.08 Splice: unsupported layouts (D2).** Layout check before any edit; `SPLICE_UNSUPPORTED`
  with the 1-based line.
  - Rules: EDIT-09
  - Depends: M1.07
  - Done when: every case whose expectation is a `SPLICE_UNSUPPORTED` error passes (code and line).

- [x] **M1.09 Splice: create missing sections (D1).**
  - Rules: EDIT-05
  - Depends: M1.08
  - Done when: every case whose input lacks the target section passes.

- [x] **M1.10 Remove (D3).** `removeEntry(text, type, name)`.
  - Rules: EDIT-10, EDIT-11
  - Depends: M1.08
  - Done when: every case containing a `remove` op passes, round trips included.

- [x] **M1.11 Replace (D4).** `replaceEntry(text, type, name, entry)`.
  - Rules: EDIT-12
  - Depends: M1.08
  - Done when: every case containing a `replace` op passes; together with M1.07–M1.10, all 896
    splice cases pass.

- [x] **M1.12 Catalog read.** `catalog/read.ts`: `parseCatalog(text)` with `yaml` (eemeli) in YAML
  1.1 mode; `catalogEntries(data, catalogId)` in section order skills, agents, prompts; field
  validation the CLI lacks: a non-string `name`/`description`/`source`, or a `requires` that is not
  a list of strings, is a typed per-entry problem, not a crash (the CLI turns `requires: skill:b`
  into a list of characters). `verifyEdit(newText, entry, present)` for WRITE-16. `sortedProblems`
  for doctor.
  - Rules: RES-02, WRITE-16, EDIT-14
  - Depends: M1.04
  - Done when: every `read.json` case parses to the same values as PyYAML (strings equal; each
    `{py, repr}` value maps to its declared TS form and is reported as a field problem), and every
    `read.json` error case is a typed parse problem.

- [x] **M1.13 Catalog scaffold.** `scaffoldCatalog(id)`: a text the splice accepts (EDIT-15's
  comments may mention Loadout instead of the CLI).
  - Rules: EDIT-15
  - Depends: M1.07
  - Done when: the scaffold parses to three empty sections and accepts an insert into each.

- [x] **M1.14 Source parsing.** `source/`: `parseSource`, `cloneUrls`, `remoteWeb`; `~` expands
  against `host.paths.home`.
  - Rules: FETCH-01
  - Depends: M1.04
  - Done when: every `source.json` case matches, with `/home/golden` substituted for the sandbox home.

- [x] **M1.15 Config store.** `config/`: `AppConfigV1` zod schema (arch §4.1 as amended: no
  `autopush`, `defaultAddCatalog`, `installDirs`, `gitCommit`), `loadConfig()` returning a typed
  "no catalogs registered" state, `saveConfig()` through `writeTextAtomic`, writes serialized
  through an in-process queue.
  - Rules: LOCK-01
  - Depends: M1.03
  - Done when: round trip; an invalid file is a typed error and is never overwritten; two
    concurrent saves both land in order.

- [x] **M1.16 Registry validation.** `validateRegistry(raw)`, the port of `Config.problems`.
  - Rules: MIG-01
  - Depends: M1.12
  - Done when: every `registry.json` case yields the same problem list, in the same order.

- [x] **M1.17 One-time import.** `planImport(toolDir?)` / `applyImport(plan)`: find the tool dir
  through the `~/.claude/skills/library` symlink (or take one); parse `config.local.yaml` (YAML 1.1);
  refuse when `validateRegistry` reports problems; normalize the legacy `catalog:` form; map
  catalogs (with explicit `protected`, `writable`) and pins; report, without importing,
  `autopush`, `default_add_catalog`, `default_dirs`, `git_commit`, unknown keys and quoted
  booleans (read strictly); remember `<tool dir>/.installs.json` as a classification hint; apply
  writes `config.json` with `imported` and never touches the old file.
  - Rules: MIG-01, MIG-03
  - Depends: M1.15, M1.16
  - Done when: the normalized catalogs match `registry.json`'s `catalogs` for every valid case;
    `quoted-false-flags` reports each coerced flag and imports `false`; the old file's bytes are
    unchanged after apply.

- [x] **M1.18 Registry.** `registry/`: `Registry` over config + catalog data: `active()`,
  `writable()`, `entries()`, `entriesOf(id)`, skip reasons (local file unreadable; remote clone
  absent at `clones/<id>` → "not cloned yet"); loading never touches the network.
  - Rules: RCAT-02, RCAT-08, RCAT-09, RES-18
  - Depends: M1.12, M1.15
  - Done when: one unreadable catalog of several is skipped with its reason while the others serve;
    a single unreadable catalog and an all-unreadable registry report as RCAT-08 describes.

- [x] **M1.19 Name resolution.** `resolve(name, catalog?)`, precedence, pins, `winners()`,
  `candidates(query)`, and resolve-all-before-effect for multi-name requests.
  - Rules: RES-01, RES-02, RES-03, RES-04, RES-05, RES-06, RES-10, RES-11
  - Depends: M1.18
  - Done when: each rule has a test; `NOT_FOUND`/`AMBIGUOUS_NAME` carry candidates.

- [x] **M1.20 Override provenance.** `overrideSplit(entry)`, `overrides`/`overriddenBy`/`pinned`
  on records, per item for multi-name requests (A27).
  - Rules: RES-07, RES-08, RES-09, RES-12
  - Depends: M1.19
  - Done when: each rule has a test (install fields are stubbed until M2.20).

- [x] **M1.21 Dependencies.** `deps/`: `resolveDeps` (post-order, own catalog only), `dependents`,
  `findCycles`; a cycle records the parent that re-entered it (A29); `not_found` and `malformed`
  share one wording (A25).
  - Rules: DEP-01, DEP-02, DEP-03, DEP-04, DEP-05, DEP-06, DEP-08
  - Depends: M1.19
  - Done when: each rule has a test.

- [x] **M1.22 Library facade and reads.** `ops/`: `createLibrary(host)`; `list`, `show`,
  `catalogs`, `search` (W18) with catalog-level fields; input/output zod schemas per op.
  - Rules: RES-04, UPD-07
  - Depends: M1.20, M1.21
  - Done when: two `createLibrary` instances share no state; `show` of an unknown name returns
    `NOT_FOUND` with candidates; `search` matches name or description, case-insensitively.

---

## M2. Install and lifecycle

Exit: every M2 task checked; hermetic git tests pass against `file://` repos; the toggle tests
cover arch §4.5 rules 1–7.

- [x] **M2.01 Git test harness.** Bare repos under the sandbox served as `file://` URLs; a test-only
  `GIT_CONFIG_GLOBAL` with `url.<file://…>.insteadOf` for the https forms of github.com and
  bitbucket.org (ssh forms deliberately unmapped, so the ssh→https fallback runs);
  `GIT_ALLOW_PROTOCOL=file`; helpers to create repos, commit trees and move branches.
  - Rules: none (arch §6)
  - Depends: M1.03
  - Done when: `git clone --depth 1` of `https://github.com/o/r.git` clones the local repo, and a
    clone of any unmapped URL fails without network access.

- [x] **M2.02 Host secrets and HTTP ports.** Add `HostSecrets` (`get`/`set`/`delete`) and
  `HostHttp` (`request`) to the `Host` interface as in arch §2.2; the Node host implements secrets in
  memory (one store per host instance) and HTTP with `fetch` (timeouts and `AbortSignal`); the Tauri
  stub rejects both until M4.
  - Rules: none (arch §2.2, §5.5)
  - Depends: M1.03
  - Done when: the Node host's tests cover both ports, including an aborted and a timed-out request.

- [x] **M2.03 Host API stub.** A local HTTP server for tests that fakes the GitHub and Bitbucket
  endpoints Loadout uses (current user, Bitbucket token refresh, PR create and list, with a duplicate
  answering as each host does), records every request, and can be told to fail; API base URLs are
  injectable in the core for tests only.
  - Rules: none (arch §6)
  - Depends: M2.02
  - Done when: a test drives each endpoint through `Host.http` and reads back the recorded requests.

- [x] **M2.04 Accounts.** `accounts/`: `connect(host, tokenSet)` (what the M4 sign-in flows call),
  `disconnect(host)`, `accounts()`, and `tokenFor(host)`, which refreshes an expired Bitbucket token
  with its refresh token first; tokens only in `Host.secrets`, non-secret facts (login, scopes,
  connected-at) in `config.json`; `whoami` validates a token. No OAuth flow here (M4).
  - Rules: none (arch §5.5)
  - Depends: M2.03, M1.15
  - Done when: connect, refresh, disconnect and an invalid token have tests against the stub; no token
    appears in `config.json` or in any audit event.

- [x] **M2.05 Git client.** `git/`: `GitClient` over `HostProc`: non-interactive env, timeouts and
  `AbortSignal` on every network call, clone (ssh then https, fresh dir per attempt, A30),
  `lsRemoteHead` on `refs/heads/<branch>` exactly (A5), `probeOid` (blobless no-checkout clone +
  `rev-parse`), `revParse`, `pullFfOnly`, `behindCount` returning "unknown" when it could not
  fetch (A6), error summaries that keep the ssh reason (A31). Never writes to a child's stdin (S1).
  For a host with a connected account: https first, with the token passed through a per-command
  credential helper and environment variables (arch §5.5), never in argv, a remote URL or the audit log.
  - Rules: FETCH-02, FETCH-03, UPD-01, UPD-02
  - Depends: M2.01, M2.04
  - Done when: each rule has a test against the harness; a branch `feature/main` never answers for
    `main`; a clone with an injected token succeeds against a `file://` remote that requires the
    helper's credentials, and `.git/config` and the audit log never contain the token.

- [x] **M2.06 Per-operation caches and temp dirs.** `CloneCache` keyed `<kind>:<org>/<repo>@<branch>`,
  `ProbeCache` memoizing failures, `tmp/<op id>/` per operation, removed at the end and swept at
  launch.
  - Rules: FETCH-04, FETCH-09
  - Depends: M2.05
  - Done when: two entries from one repo+branch clone once; a killed operation's temp dir is gone
    after the next launch sweep.

- [x] **M2.07 Content hashing.** `contentHashV1(path)` (the CLI's algorithm, for classifying
  Python-CLI installs) and `fileManifest(path)` (posix relpath → sha256, receipts v2).
  - Rules: none (arch §4.3, §4.4)
  - Depends: M1.04
  - Done when: every `hash.json` tree, materialized in the sandbox, gives the recorded digest.

- [x] **M2.08 Receipts v2.** `receipts/`: `ReceiptStore` (`get`, `put`, `delete`, `all`), file
  sorted by dest, atomic writes behind an in-process queue (A32); an unknown version reads as empty
  and is never overwritten silently.
  - Rules: LOCK-02
  - Depends: M2.07, M1.15
  - Done when: 50 concurrent `put`s all survive; a crash mid-write (simulated) leaves the old file.

- [x] **M2.09 Persistent catalog clones.** `catalogs/`: `refreshCatalogs()` (absent → shallow
  single-branch clone into `clones/<id>`; present → `pull --ff-only`), per-catalog warnings instead
  of failing (A3), origin check before reusing a clone dir (A20), `catalogStatus` with behind
  count or "couldn't check", diverged-clone detection (A4); reads never pull (R12).
  - Rules: RCAT-01, RCAT-03, RCAT-04, RCAT-05, RCAT-06, RCAT-07, RCAT-10
  - Depends: M2.05, M1.18
  - Done when: each rule has a test (RCAT-05 tests the fix: an unclonable catalog is skipped and the
    others still serve).

- [x] **M2.10 Scan.** `scan/`: `destState(dest)` and `scanInstallDirs()` over the fixed install
  dirs (top level only, R9): managed (`installed`/`drifted` with per-file edits), unmanaged with
  origin (`python-cli`, `python-cli-edited`, `parked-by-python-cli`, `symlink`, `foreign`),
  missing; skips dot names and `synced`.
  - Rules: INST-01, SCAN-01, INST-08, SYNC-06
  - Depends: M2.07, M2.08
  - Done when: each origin has a test; a symlink is reported and never followed.

- [x] **M2.11 Fetch sources.** Remote and local fetch into the op's cache: file must exist
  (FETCH-05), skill = its folder (FETCH-06), local sources (FETCH-07), overlap refusal (FETCH-08),
  repo-root skills copied without `.git` (FETCH-10 rebuild), directory sources install the parent
  (FETCH-11), verification in staging (FETCH-12 rebuild: `SKILL.md` or the `.md` file must exist,
  else `VERIFY_FAILED`).
  - Rules: FETCH-05, FETCH-06, FETCH-07, FETCH-08, FETCH-10, FETCH-11, FETCH-12
  - Depends: M2.06
  - Done when: each rule has a test.

- [x] **M2.12 Update detection.** `sourceUnchanged`, `contentUnmoved`, stale detection; advancing
  a receipt's commit when the head moved but the content did not.
  - Rules: UPD-03, UPD-04, UPD-05, UPD-06, UPD-08
  - Depends: M2.11, M2.08
  - Done when: each rule has a test; a repointed source never borrows an oid.

- [x] **M2.13 Plan install.** `planInstall({ names, catalog? })`: resolve all names first, merge
  dependency closures, fetch into the cache, compute a per-destination file-level preview (added,
  removed, modified, and which modified files the user edited locally), mark unmanaged destinations
  as needing consent (Q8 A), mark unreachable items, fingerprint the plan; offline falls back to a
  destination-only preview (Q5 A). An off skill installs normally (DEP-07 rebuild).
  - Rules: RES-05, DEP-06, DEP-07, INST-02, INST-03, INST-05
  - Depends: M2.10, M2.12, M1.22
  - Done when: each rule has a test; per-item override provenance is present (A27).

- [x] **M2.14 Apply install.** `applyInstall(plan, { overwrite })`: re-check the fingerprint
  (`STALE_PLAN`), stage into `tmp/` and rename into place (R14), write a v2 receipt per dest, stop
  at the first failure keeping earlier items, report progress, honor abort, audit each destructive
  fs op. An off skill stays off.
  - Rules: INST-04, INST-06, INST-07
  - Depends: M2.13
  - Done when: each rule has a test; an install interrupted mid-copy leaves the old copy intact.

- [x] **M2.15 Claude settings file.** `claudeSettings/`: `readSkillOverrides()`, and the minimal
  JSON edit with `jsonc-parser` (`modify` + `applyEdits`): refuse unparseable JSON, preserve
  formatting byte for byte outside the key, keep the mode, write next to the **real** file so a
  symlink stays a symlink, re-read and retry once if the file changed, create
  `{"skillOverrides": {…}}` only when the file is missing, honor `CLAUDE_CONFIG_DIR`.
  - Rules: none (arch §4.5 rules 2, 3; its "Tests" paragraph)
  - Depends: M1.03
  - Done when: the six cases in arch §4.5 "Tests" pass (formatting preserved, missing file, empty
    object, invalid JSON refused, symlink preserved, concurrent change detected), plus
    `CLAUDE_CONFIG_DIR`.

- [x] **M2.16 Toggle skills and prompts.** `setSkillState(names, "on" | "off")`: key = entry name
  (rule 1, S10); `"on"` deletes the key; skills and prompts only, agents refused (Q15 A); works for
  unmanaged items (rule 6); `name-only`/`user-invocable-only` reported read-only (Q14 A); a
  report of managed-settings overrides for doctor (rule 4).
  - Rules: none (arch §4.5 rules 1, 4, 5, 6)
  - Depends: M2.15, M2.10
  - Done when: each listed rule of arch §4.5 has a named test.

- [x] **M2.17 Migrate parked copies.** `planMigrateParked()` lists every copy in
  `~/.claude/skills-disabled/`; `applyMigrateParked(plan)` moves each back (rename, or on `EXDEV`
  copy-verify-delete) and writes `"off"`; an occupied destination is left alone and reported.
  The app never writes into `-disabled` folders otherwise.
  - Rules: none (arch §4.5 rule 7, Q16 B; DIS-03's copy-verify-delete)
  - Depends: M2.16
  - Done when: rule 7 has a test, including a simulated `EXDEV` and an occupied destination.

- [x] **M2.18 Uninstall.** `uninstall({ names, forcePaths })`: global destinations only, refuse an
  unmanaged destination unless its exact path is in `forcePaths`, prune receipts of absent dests,
  delete the skill's override and report it (Q17 A).
  - Rules: UNIN-01, UNIN-02
  - Depends: M2.14, M2.16
  - Done when: each rule has a test.

- [x] **M2.19 Sync.** `planSync` / `applySync`: winning copies of managed installs, dependency
  closures, skip when `sourceUnchanged` (unless `force`), unmanaged items skipped and reported
  (A2), per-item failures, missing receipts reported, off skills refreshed in place.
  - Rules: SYNC-01, SYNC-02, SYNC-03, SYNC-04, SYNC-05, SYNC-06
  - Depends: M2.14
  - Done when: each rule has a test (SYNC-03 tests the fix).

- [x] **M2.20 Install state in reads.** `list`/`show` gain `installed`, `state`, `receipt`,
  `locations`, `disabled` (from overrides); `list({ checkRemote })` computes `stale`; `show`
  installs are filtered by type (A26); `scan()` and `refresh()` on the facade.
  - Rules: RES-07, RES-08, UPD-06, UPD-07
  - Depends: M2.13, M2.16, M2.09
  - Done when: each rule has a test.

- [x] **M2.21 Register and unregister catalogs.** `planAddCatalog`/`applyAddCatalog` (clone or
  read to prove it works, `protected` stored explicitly, A21), `initCatalog` (scaffold; a path
  without `.yaml` gets `library.yaml` appended, A18), `removeCatalog` (purge clone; purge installs,
  global only, A19).
  - Rules: RCAT-01, EDIT-15
  - Depends: M2.09, M1.13
  - Done when: each op has a test for its happy path and each listed fix.

- [x] **M2.22 Doctor.** `doctor({ deep })` with the §2.10 checks tagged `mvp` (3, 4, 7–11, 13–31),
  plus: `git --version`, `xcode-select -p`, for each host with a protected catalog a connected
  account whose token still works (replaces check 11; arch §5.3, §5.5),
  managed-settings overrides of catalog skills (arch §4.5 rule 4), diverged clones with a re-clone
  action (A4), unmanaged copies of catalog entries (replacing checks 30–31's wording).
  - Rules: EDIT-14, DEP-04, DEP-05, RCAT-07
  - Depends: M2.20, M2.21
  - Done when: each kept check has a test that triggers it.

- [x] **M2.23 Bitbucket and real-remote smoke (manual).** Run install, sync and doctor against the
  team catalog on Bitbucket from a Finder-launched dev build; record results in
  `docs/spec/spikes.md` as S11.
  - Rules: none (S1 gap)
  - Depends: M2.22
  - Done via M4.16: spikes.md S11.
  - Done when: S11 is written.

---

## M3. Authoring

Exit: every M3 task checked; WRITE and EDIT rules covered; a PR-mode test checks the branch name,
the commit and the PR API request (START-HERE.md said `gh`'s argv; `gh` was dropped, arch §5.5).

- [x] **M3.01 PR API clients.** `git/pullRequests.ts`: `createPullRequest(host, repo, { base, head,
  title, body })` for GitHub (`POST /repos/{owner}/{repo}/pulls`) and Bitbucket
  (`POST /2.0/repositories/{workspace}/{repo}/pullrequests`) through `Host.http` with the account's
  token; a duplicate resolves to the existing PR's URL (QUESTIONS.md Q2); other failures are typed.
  - Rules: none (arch §5.5)
  - Depends: M2.04
  - Done when: create, duplicate, expired-token-then-refresh and server-error cases pass against the
    stub, for both hosts.

- [x] **M3.02 Write target.** `writeTarget(req)`: explicit catalog (unknown, skipped,
  `writable: false`), no catalog (none writable, one, several → `AMBIGUOUS_CATALOG`), and for
  update/remove the catalog the entry resolved from (`AMBIGUOUS_CATALOG` with holders).
  - Rules: WRITE-01, WRITE-02, WRITE-03, WRITE-04
  - Depends: M1.22
  - Done when: each rule has a test.

- [x] **M3.03 Edit pipeline.** `applyCatalogEdit` core shared by all modes: compute the edit
  against the exact bytes being written (WRITE-15), field-level no-op detection, re-parse and verify
  (WRITE-16), plan fingerprint (`STALE_PLAN`), dry-run unified diff (WRITE-17), result shape
  (WRITE-18), atomic write of the catalog file (A32).
  - Rules: WRITE-15, WRITE-16, WRITE-17, WRITE-18, LOCK-03
  - Depends: M3.02, M1.11
  - Done when: each rule has a test; a file changed between plan and apply returns `STALE_PLAN`.

- [x] **M3.04 Local mode.** Write the file; no git (Q11).
  - Rules: WRITE-14
  - Depends: M3.03
  - Done when: WRITE-14 has a test; the result reports `committed: false`, `pushed: false`.

- [x] **M3.05 Direct mode.** Refresh the clone, edit it, commit, `push origin HEAD:<branch>`;
  commit or push failure is a warning and the result says so; a rejected stale push leaves the
  clone for doctor's re-clone (A4, S4).
  - Rules: WRITE-13, WRITE-09
  - Depends: M3.03, M2.09
  - Done when: each rule has a test against the harness, including a stale push.

- [x] **M3.06 PR mode.** Temp single-branch clone, branch `library/<op>-<name>-<%Y%m%dT%H%M%S>`
  with a `-2`… suffix on collision, commit, `push -u`, compare URL; then, when an account for the
  catalog's host is connected, open the PR through M3.01 (GitHub and Bitbucket alike), else return the
  manual result with the compare URL; an API failure is a warning with the compare URL; commit and PR
  copy per WRITE-12. Remove `gh` from the shell scope and from `HostProc`'s program type.
  - Rules: WRITE-07, WRITE-08, WRITE-09, WRITE-10, WRITE-11, WRITE-12
  - Depends: M3.03, M3.01
  - Done when: each rule has a test; one test asserts the exact branch name, commit message and the
    recorded PR request; a repeated write returns the existing PR's URL; with no account connected
    the result is manual with the compare URL; `capabilities.test.ts` allows only `git`.

- [x] **M3.07 Suggest source.** `suggestSource(path)`: a GitHub/Bitbucket browser URL for a local
  file inside a git repo with a matching origin (Q13 b).
  - Rules: WRITE-05
  - Depends: M2.05, M1.14
  - Done when: GitHub and Bitbucket origins (ssh and https) produce the right URL; no origin gives
    none.

- [x] **M3.08 Add.** `planAdd` (one entry or a batch, EDIT-13) following behaviors.md §3.12: type
  inferred from the source, source parsed, local source refused for remote catalogs with the
  suggestion (WRITE-05), local source inside an install dir refused (WRITE-06), refs validated
  (DEP-11), duplicates in the batch and the catalog refused, override warnings, unknown-dependency
  warnings (DEP-10), repo-root skill sources and directory sources refused with an explanation
  (Q13 d, A9).
  - Rules: WRITE-05, WRITE-06, DEP-10, DEP-11, EDIT-13
  - Depends: M3.04, M3.07
  - Done when: each rule has a test; a batch of three lands as one write.

- [x] **M3.09 Update.** `planUpdate` per §3.15: edits through `replaceEntry` (D4), name and type
  fixed, `setSource` validated like add, no-op when fields are equal, unknown-dependency warning
  against the fresh text.
  - Rules: EDIT-12, WRITE-15, DEP-10
  - Depends: M3.08
  - Done when: each rule has a test; an update preserves an unknown key end to end.

- [x] **M3.10 Remove.** `planRemove` per §3.14, with the dependents warning and optional purge of
  installed copies.
  - Rules: DEP-09, EDIT-10
  - Depends: M3.04, M2.18
  - Done when: each rule has a test.

- [x] **M3.11 Push.** `planPush` / `applyPush` per §3.16: send an installed copy's edits back to
  its source (local file, or a PR/branch for a remote source); afterwards the receipt describes the
  pushed content, so the copy no longer reads as edited (A28).
  - Rules: none (§3.16; A28)
  - Depends: M3.06, M2.14
  - Done when: local and remote pushes have tests, and the copy reads `installed` after each.

- [x] **M3.12 Pin and unpin.** `planPin` / `applyPin({ switchInstalled })` with the switch
  assessment, and `unpin`.
  - Rules: RES-13, RES-14, RES-15, RES-16, RES-17
  - Depends: M2.20
  - Done when: each rule has a test.

- [x] **M3.13 Milestone check.** Every WRITE and EDIT rule tagged `mvp` appears in a test title;
  `npm run check` green; the deviation report regenerated and unchanged.
  - Rules: none
  - Depends: M3.05, M3.06, M3.09, M3.10, M3.11, M3.12
  - Done when: the rule-coverage test passes with every M1–M3 task checked.

---

## M4. Desktop host and accounts

Exit: every M4 task checked; `createLibrary` exposes every op of arch §2.3 with input/output schemas;
the app, launched from Finder, runs the core on the Tauri host against real remotes (S11); browser
sign-in connects GitHub and Bitbucket accounts. Screens are the next milestone (open-questions.md
"UI"); M4 ships at most a debug view.

Conventions for the host tasks: `apps/desktop/src/host-tauri/` holds one file per port, tested with
`@tauri-apps/api/mocks` (`mockIPC`) asserting the plugin calls (arch §6); Rust stays glue (arch
§2.4); `test/capabilities.test.ts` grows with every scope added.

- [x] **M4.01 Facade: install lifecycle.** `createLibrary` gains `planInstall`/`applyInstall`,
  `uninstall`, `setSkillState`, `planMigrateParked`/`applyMigrateParked`, `planSync`/`applySync` and
  `discardPlan`, with the signatures of arch §2.3. One context per instance (git client, receipts,
  settings, accounts, API bases) built in `createLibrary`; nothing module-level (arch §8.7). Input
  and output zod schemas in `ops/schemas.ts`; plans are opaque in the schema (a branded object the
  caller hands back, never edited).
  - Rules: none (arch §2.3, §8.2, §8.3)
  - Depends: M3.13
  - Done when: each op has a facade test (happy path plus one refusal) on the Node host; two
    instances still share no state.

- [x] **M4.02 Facade: registry, accounts and maintenance.** `pins()` (name, catalog, holders,
  dangling, resolvesTo; §3.6's list), `doctor`, `recloneCatalog`, `planAddCatalog`/`applyAddCatalog`,
  `initCatalog`, `removeCatalog`, `planImport`/`applyImport`, `accounts`/`connect`/`disconnect`.
  - Rules: none (arch §2.3, §5.5; behaviors.md §3.6 list form)
  - Depends: M4.01
  - Done when: each op has a facade test; `pins()` reports a dangling pin (RES-11's inert cases).

- [x] **M4.03 Facade: authoring.** `planAdd`, `planUpdate`, `planRemove` and one
  `applyCatalogEdit(plan)` as arch §2.3 has it (the plan carries its op, so the three `apply*`
  functions become internal); `discardCatalogEdit`; `planPush`/`applyPush`/`discardPush`;
  `planPin`/`applyPin`/`unpin`; `suggestSource`.
  - Rules: none (arch §2.3)
  - Depends: M4.02
  - Done when: each op has a facade test; a PR-mode plan discarded through the facade leaves no temp
    dir.

- [x] **M4.04 Facade contract.** A test lists the `Library` interface's methods (TypeScript compiler
  API, as `rule-coverage.test.ts` reads titles) and fails if one lacks an exported input or output
  schema (arch §8.2); every result's warnings and error codes parse against `Warning`/`CoreError`.
  An in-memory `Library` fake for the UI tests (arch §6) implements the same interface.
  - Rules: none (arch §6, §8)
  - Depends: M4.03
  - Done when: removing any schema export fails the test; the fake type-checks against `Library`.

- [x] **M4.05 Launch.** `library.launch({ signal })`: `sweepTemp`, load config (the typed
  "no catalogs registered" state), refresh catalogs (warnings per catalog, A3), and report what it
  did; reads before it finishes use the clones on disk (W14).
  - Rules: none (arch §2.5 refresh policy, §5.4; M2.06's launch sweep)
  - Depends: M4.04
  - Done when: a killed operation's temp dir is gone after `launch`, and an offline launch returns
    warnings, not an error.

- [x] **M4.06 Tauri host: fs.** `HostFs` over `@tauri-apps/plugin-fs`: `writeTextAtomic` (temp in
  the same dir + rename), `rename` rejecting `{ code: "EXDEV" }` across volumes, `lstat` that
  doesn't follow links, `makeTempDir` under `<appData>/tmp`. Capability: arch §2.4 option 1
  (`$HOME/**` with the eight denies, `$APPDATA` and `$APPDATA/**`,
  `requireLiteralLeadingDot: false`, S3a).
  - Rules: none (arch §2.2, §2.4; S3, S3a)
  - Depends: M4.05
  - Done when: each method has a `mockIPC` test; the capabilities test fails if a deny is dropped or
    the scope widens past `$HOME`/`$APPDATA`.

- [x] **M4.07 Tauri host: proc, paths, hashing, audit.** `HostProc` over the shell plugin's
  `Command` for `git` only: cwd, env, timeout and `AbortSignal` both kill the child, `durationMs`;
  `paths.home`/`appData` from `@tauri-apps/api/path`; `sha256` via `crypto.subtle`; `audit` into an
  in-memory ring buffer the UI will subscribe to (arch §2.5), with proc start/end events.
  - Rules: none (arch §2.2, §2.5; S1, S2)
  - Depends: M4.06
  - Done when: `mockIPC` tests cover a timeout and an abort killing the child; the audit buffer never
    holds an env value (tokens travel in env, arch §5.5).

- [x] **M4.08 Keychain secrets.** Rust `secret_get`/`secret_set`/`secret_delete` with the `keyring`
  crate (service `com.jhernandezinzunza.loadout`, account `<host>`), the one exception to "no
  commands" (arch §2.4); `HostSecrets` in host-tauri invokes them.
  - Rules: none (arch §5.5)
  - Depends: M4.07
  - Done when: `cargo test` covers the three commands against keyring's mock store; a `mockIPC`
    test covers the TS side; the capabilities file allows only these three commands (and M4.06's
    `real_path`, Q6).

- [x] **M4.09 HTTP.** Add `tauri-plugin-http`; `HostHttp` over its `fetch` with timeout and
  `AbortSignal`; scope exactly `https://api.github.com/*`, `https://github.com/login/*`,
  `https://api.bitbucket.org/*`, `https://bitbucket.org/site/oauth2/*` (arch §2.4).
  - Rules: none (arch §2.2, §2.4, §5.5)
  - Depends: M4.07
  - Done when: `mockIPC` tests cover a timeout and an abort; the capabilities test fails on any other
    URL in the scope.

- [x] **M4.10 PATH cache.** In Rust `main`, before plugins start: use the PATH (and
  `CLAUDE_CONFIG_DIR`) cached in app data at once; probe the login shell in the background (10 s
  timeout, shell PATH first, S2) and write the cache for the next launch; probe inline only when
  there is no cache yet.
  - Rules: none (arch §5.3; Q4)
  - Depends: M4.07
  - Done when: `cargo test` covers cache hit, cache miss, a probe timeout and a corrupt cache file;
    launch time with a warm cache doesn't wait on the shell.

- [x] **M4.11 App wiring and debug view.** `main.ts` builds the Tauri host and one `createLibrary`
  instance, runs `launch`, and shows a throwaway debug view (catalogs, entries with install state,
  the audit log) to prove the host end to end; `apps/desktop/src/spike/` is removed.
  - Rules: none (arch §2.5)
  - Depends: M4.05, M4.06, M4.07, M4.08, M4.09, M4.10
  - Done when: a dev build launched from Finder lists the registered catalogs and their entries, and
    the audit log shows the launch's git calls.

- [x] **M4.12 OAuth redirect spike.** Can both hosts redirect to `loadout://oauth/…` through
  `tauri-plugin-deep-link`, or does one need a one-shot loopback listener? GitHub device flow needs
  no redirect; check whether it is enough on its own. Record the answer as S12 in
  `docs/spec/spikes.md`.
  - Rules: none (arch §5.5)
  - Depends: M4.11
  - Done when: S12 is written with the chosen redirect per host.

- [x] **M4.13 GitHub sign-in.** The flow S12 chose (device flow by default), ending in
  `accounts.connect("github", tokenSet)` (M2.04); cancellable; a denied or expired authorization is
  a typed error.
  - Rules: none (arch §5.5)
  - Depends: M4.12
  - Done when: the flow's HTTP exchanges are tested against an extended API stub (M2.03); a manual
    sign-in connects a real account.

- [x] **M4.14 Bitbucket sign-in.** Authorization-code flow with the redirect S12 chose; the consumer
  key and secret come from build-time environment variables (a GitHub Actions secret in release
  builds, never committed, arch §5.5 and §10 risk 13); ends in `accounts.connect("bitbucket",
  tokenSet)` with the refresh token, which M2.04 already uses.
  - Rules: none (arch §5.5)
  - Depends: M4.12
  - Done when: the exchange and a refresh are tested against the stub; a build without the
    variables reports Bitbucket sign-in as unavailable instead of failing; a manual sign-in connects
    a real account, and Loadout then comes to the front saying who is signed in and that the browser
    tab can be closed (S12: the tab stays on the consent page).

- [x] **M4.15 Accounts in the debug view.** Connect, disconnect and "token still works" for both
  hosts, through the facade (M4.02).
  - Rules: none (arch §5.5)
  - Depends: M4.13, M4.14
  - Done when: a manual run connects and disconnects each host, and `config.json` and the audit log
    never hold a token.

- [x] **M4.16 Real-remote smoke (manual; replaces M2.23).** From a Finder-launched dev build: install,
  sync and doctor against the team catalog on Bitbucket, and one PR-mode write (with an account
  connected if M4.15 is done, else the compare URL); record results in `docs/spec/spikes.md` as S11.
  - Rules: none (S1 gap)
  - Depends: M4.11
  - Done when: S11 is written and M2.23 is checked with a pointer to it.

- [x] **M4.17 Milestone check.** `npm run check` green; the facade contract test passes; the
  capabilities test covers fs, shell, http and the three commands.
  - Rules: none
  - Depends: M4.11, M4.15, M4.16
  - Done when: every M4 task is checked.

---

## M5. Screens: parity with the old app

Exit: every M5 task checked; the old app's screens, wording and design tokens run on the M4 facade
(open-questions.md Q9 A), with the §4.10 gaps fixed; every UI rule tagged `mvp` (UI-01…UI-55, less
the `drop`/`later` ones: UI-06, UI-07, UI-33, UI-40, UI-56) appears in a test title; every old spec
file (`the-library-skill/desktop/src/**/*.spec.ts`, 31 files) is ported or listed as dropped with its
reason; the debug view is gone. New surfaces wait for M6.

Conventions for the screen tasks: components in `apps/desktop/src/components/`, one Pinia store per
area (arch §2.5: catalog, install, registry, activity, plus the view stack), tests next to each
component as `*.test.ts` against the `@loadout/core/testing` fake, which grows stateful mutations as
each screen needs them (never IPC mocks above the host layer). A screen task ports its old specs'
assertions with the UI rule id in the title, takes the old wording verbatim unless a rebuild note or
a §4.10 gap says otherwise, and fixes its own a11y gaps (labels, roles, `aria-expanded`, focus on
inline confirms, Escape closes). Wording helpers (`describePush`, `describeDestState`,
`summarizeChanges`, …) stay in Vue; anything that decides rather than words lives in the core.

- [x] **M5.01 UI test footing.** The rule-coverage test also scans `apps/` for titles; a `mountView`
  helper (Pinia with real stores over a seeded fake, the activity store fed by an audit log); the
  fake gains realistic seed builders (catalogs, records with every install state, pins, accounts).
  - Rules: none (tooling)
  - Depends: M4.17
  - Done when: a UI rule id in an `apps/desktop` test title counts as covered (proved with a fixture
    plan, as M1.01 does); `mountView` renders a component against a seeded fake in one call.

- [x] **M5.02 View logic into the core (W-UI1).** Audit the old `desktop/src/catalog.ts`: each function
  that decides rather than words either maps to a facade result field already there or gains one:
  winner grouping (`allRows`/`winningRows`/`catalogRows`), install status, dependency and dependent
  views, `editableCatalogs` (rebuild: writable and not skipped; remote ones wait for M6),
  `requirableRefs`, `addConsequences`, `editableCopies`, `entryEdits`, `purgeable`, `installPlan`'s
  blocking (drift gate), `installedCopies`. Search ranking (UI-11) and hues (UI-14) stay in the UI.
  - Rules: none (behaviors.md §6 W-UI1; arch §2.5)
  - Depends: M5.01
  - Done when: a table in PROGRESS.md maps every old `catalog.ts` export to its new home; each moved
    rule has a core test; the facade contract test still passes.

- [x] **M5.03 Design tokens and primitives.** Port `assets/tokens.css` and its specs (no colour
  literals, 4.5:1 / 3:1 contrast in both themes), the button scale, `PageHeader`, `Busy`,
  `StatusBanner`, `Toasts`, `ActivityBar`, `AppearanceToggle` (native theme via `setTheme`).
  - Rules: UI-09, UI-50, UI-51, UI-52, UI-53, UI-54, UI-55
  - Depends: M5.01
  - Done when: each rule has a test; the old `tokens`, `contrast`, `buttons`, `theme`, `toasts`,
    `statusFeedback`, `pageChrome` and `AppearanceToggle` specs are ported.

- [x] **M5.04 App shell and view stack.** `App.vue` over the stores: launch (M4.05) then load,
  reload without pulling after writes, Refresh pulls; first-load Busy, dimmed reloads, freshness cue,
  error banner in place of the list; the view stack with its back trail, pruned after reloads;
  launch warnings shown once (per-catalog, A3). Replaces `DebugView.vue` and the M4 `main.ts` wiring.
  - Rules: UI-01, UI-02, UI-03, UI-04, UI-05, UI-08
  - Depends: M5.02, M5.03
  - Done when: each rule has a test; `App.spec.ts`'s surviving assertions are ported (browser-only
    mode dropped: the fake serves dev and tests, W-UI4).

- [x] **M5.05 Command log.** The bottom bar over the host's audit buffer (proc start/end) plus intent
  labels from the stores (W-UI2); never shows env values; Cancel aborts the running op.
  - Rules: UI-49
  - Depends: M5.04
  - Done when: UI-49 has a test; `CommandLog.spec.ts` and `commandActivity.spec.ts` are ported;
    cancelling an install from the bar aborts it (fake honouring the signal).

- [x] **M5.06 Catalog list.** Header with a labelled search, ranked search, rows and tabs, catalog
  hues, summary strip, counts, empty states, cards and install badges.
  - Rules: UI-10, UI-11, UI-12, UI-13, UI-14, UI-15, UI-16, UI-17, UI-18, UI-19
  - Depends: M5.04
  - Done when: each rule has a test; `EntryList.spec.ts` and `catalog.spec.ts`'s list and search
    cases are ported; "Hide overridden" no longer shows on the disabled tab (§4.10).

- [x] **M5.07 On/off switch.** `setSkillState` from the list for skills **and prompts** (Q15 A);
  `name-only`/`user-invocable-only` shown read-only (Q14 A); toasts as today.
  - Rules: UI-20
  - Depends: M5.06
  - Done when: UI-20 has a test; a prompt toggles; a read-only value shows and offers no switch.

- [x] **M5.08 Entry page.** `show` on open and on catalog change; the off note without "Parked at"
  (rebuild); source card; "On this machine"; copies and pins; requires and dependents.
  - Rules: UI-22, UI-23, UI-24, UI-25, UI-29, UI-31
  - Depends: M5.06
  - Done when: each rule has a test; `EntryDetail.spec.ts` and `InstalledCopies.spec.ts` are ported;
    dependency pills use one "installed" test (§4.10).

- [x] **M5.09 Uninstall and push from the entry page.** Two-step uninstall naming the override it
  removes (Q17 A); push with its provenance note and the PR or compare link. Success banners stay
  visible after the control unmounts (§4.10).
  - Rules: UI-26, UI-27
  - Depends: M5.08
  - Done when: each rule has a test; `UninstallControl.spec.ts` is ported.

- [x] **M5.10 Pin.** Two-step pin with the switch assessment, switching the installed copy when
  nothing needs a decision; unpin from the entry page.
  - Rules: UI-30
  - Depends: M5.08
  - Done when: UI-30 has a test; the `Pin` mistyping and the missing unpin status (§4.10) are gone.

- [x] **M5.11 Install.** The install page and preview: source picker when several catalogs hold the
  name; **file-level** preview with locally edited files flagged, destination-only when offline (Q5
  A, replacing UI-34's destination-level list); drift gate; button wording without the project
  scope; `STALE_PLAN` re-plans; unmanaged destinations reported (replacing them is M6).
  - Rules: UI-28, UI-32, UI-34, UI-35, UI-36
  - Depends: M5.08
  - Done when: each rule has a test; `InstallPreview.spec.ts`'s global-scope cases are ported; a
    destination-only preview renders when the fake's fetch fails.

- [x] **M5.12 Bulk install and remove.** Selection on a catalog tab, one preview for all ticked names,
  one drift gate, uninstall of the ticked installed ones.
  - Rules: UI-21, UI-37
  - Depends: M5.11
  - Done when: each rule has a test; `BulkInstall.spec.ts` is ported.

- [x] **M5.13 Sync and Doctor.** Sync plans on open and applies on confirm (A2: unmanaged reported,
  missing receipts listed); Doctor with the deep toggle disabled while running (§4.10) and the
  re-clone action for a diverged clone (A4).
  - Rules: UI-38, UI-39
  - Depends: M5.04
  - Done when: each rule has a test; `Sync.spec.ts` and `Doctor.spec.ts` are ported.

- [x] **M5.14 Catalogs and registration.** Registry level (add, health), pinned names, unregister
  with an in-flight guard (§4.10), a catalog's entries; register an existing catalog, create a new
  one, or add a shared one, with a picker that matches its hint (§4.10).
  - Rules: UI-41, UI-42, UI-43, UI-44, UI-45
  - Depends: M5.04
  - Done when: each rule has a test; `Catalogs.spec.ts` and `RegisterCatalog.spec.ts` are ported.

- [x] **M5.15 Authoring on local catalogs.** Add entry (with the source-URL suggestion, Q13 b),
  edit entry (only changed fields), remove entry (dry-run diff, dependents, purge), each through
  `planAdd`/`planUpdate`/`planRemove` and `applyCatalogEdit`; remote catalogs wait for M6.
  - Rules: UI-46, UI-47, UI-48
  - Depends: M5.14
  - Done when: each rule has a test; `AddEntry.spec.ts` and `EntryEditor.spec.ts` are ported;
    EntryRemove names a button that exists (§4.10).

- [x] **M5.16 Milestone check.** Every M5 rule in a test title; the old-spec port table complete in
  PROGRESS.md (ported or dropped, with reasons); `npm run check` green; a Finder-launched debug build
  walks list → entry → install → toggle → sync → doctor → catalogs → add/edit/remove on a local
  catalog (manual; the owner runs it).
  - Rules: none
  - Depends: M5.05, M5.07, M5.09, M5.10, M5.12, M5.13, M5.15
  - Done when: the rule-coverage test passes with every M1–M5 task checked and the manual walk is
    recorded in PROGRESS.md.

---

## M6. New surfaces

Exit: every M6 task checked; a teammate with nothing set up can go from first launch to a
connected account, an installed skill and a PR on the shared catalog without the Python CLI.

- [x] **M6.01 First run.** With no catalogs registered: import from the Python CLI (its `planImport`
  report shown first, `notImported` included) or add a catalog: paste a repo URL or create a
  personal one (Q12 A). Replaces the old FirstRun's bootstrap half (UI-06 rebuild).
  - Rules: none (open-questions.md Q12 A; arch §4.2)
  - Depends: M5.16
  - Done when: both paths land on a loaded list, tested against the fake.

- [x] **M6.02 Parked skills.** On the first launch that finds copies in `skills-disabled/`, list them,
  then move them back and turn them off (Q16 B); occupied destinations are reported.
  - Rules: none (arch §4.5 rule 7; Q16 B)
  - Depends: M6.01
  - Done when: the list, the migration and an occupied destination are tested.

- [x] **M6.03 Accounts page.** In the header beside Catalogs: per host, the account (login, scopes),
  Sign in (GitHub's code with a restart on `SIGN_IN_EXPIRED`; Bitbucket's redirect bringing the window
  forward and saying the tab can close), Check, Disconnect; the deep-link listener moves into a store.
  - Rules: none (arch §5.5; spikes.md S12)
  - Depends: M5.16
  - Done when: each state and outcome (connected, denied, expired, cancelled, unavailable) is tested.

- [x] **M6.04 Authoring on shared catalogs.** Add, edit and remove on remote catalogs (UI-40
  rebuild): PR mode shows the PR or compare link; direct mode asks before pushing (Q3 A); a PR-mode
  write with no account offers "Connect {host} to open the PR here, or continue and get a link";
  `STALE_PLAN` re-plans.
  - Rules: none (open-questions.md Q3 A; behaviors.md §0.1)
  - Depends: M6.03, M5.15
  - Done when: PR (API and manual), direct (confirm and refusal) and the account offer are tested.

- [x] **M6.05 Content Loadout didn't install.** Per item "Replace with the catalog's copy" that asks
  first, in the install preview, the entry page and doctor's unmanaged findings (Q8 A).
  - Rules: none (open-questions.md Q8 A)
  - Depends: M5.16
  - Done when: replace is offered only for unmanaged destinations and applies only after consent.

- [x] **M6.07 Catalog from a connected account.** Adding a shared catalog (first run and
  RegisterCatalog's shared mode) asks where it lives. GitHub or Bitbucket connects that account in
  place (M6.03's sign-in, as M6.04's write gate does), then picks the repository from the repos the
  account can read, owned or not (GitHub `/user/repos` with every affiliation; Bitbucket the
  workspaces' repos with the member role; every page, type to filter), or "Other": paste a link. The
  link can be a repo page, a deeper browser link (`/tree/<branch>/…`, `/src/<branch>/…`) or a clone
  URL; it is reduced to host/org/repo (clone URLs are rebuilt from that, so no `.git` is needed) and
  a branch or `library.yaml` path in it is taken. The branch defaults to the repo's default
  (editable), and `library.yaml` is checked through the API before anything is cloned; a 404 says
  either the file or access is missing (an org that restricts OAuth apps hides its repos until an
  owner approves Loadout). "Somewhere else" (another host) keeps pasting a clone URL. With the
  account connected, clones go https first with its token (FETCH-02), so a new machine needs no SSH
  key; first run says so. Core: read-only `listRepos(on, { query, signal })`, `repoInfo(on, repo)`
  (default branch), a file-exists check over `Host.http` and `parseRepoLink(url)`, with stub
  endpoints for each (M2.03). Check Bitbucket's current listing endpoint first: its cross-workspace
  listings have been deprecated in stages.
  - Rules: none (arch §5.5; open-questions Q12 A)
  - Depends: M6.01, M6.03
  - Done when: both hosts list, filter (across pages) and pick a repo the user doesn't own against
    the stub; Other accepts a repo page, a deep link (branch and path taken) and a clone URL for
    each host; the branch defaults to the repo's default; a repo without `library.yaml` (or not
    readable) is refused before cloning; a denied, expired or cancelled sign-in leaves pasting
    available; the pasted-URL path still works.

- [x] **M6.06 Milestone check (manual).** On a fresh app-data folder, from a Finder-launched build:
  first run (connect the host and pick the shared catalog), sign in to the other host, install,
  toggle, and one PR on the shared catalog from an add, edit or remove; record it in PROGRESS.md.
  - Rules: none
  - Depends: M6.01, M6.02, M6.03, M6.04, M6.05, M6.07
  - Done when: every M6 task is checked and the run is recorded.

---

## M7. Sidebar (UI pivot before the release)

Exit: every M7 task checked; the list view has the sidebar the owner chose (direction C of the
sidebar proposals, 2026-10-29, without Catalog health and without icons); every list rule keeps a
test with its id; `npm run check` green; the owner walked it in a Finder-launched build.

Decided 2026-10-29: the sidebar is on the list view only (other views stay full width); the type stays
on each card, below the switch; the window gets a minimum size instead of a collapsing sidebar.

- [x] **M7.01 List sidebar and toolbar.** The list view becomes sidebar + list. Sidebar, top to
  bottom: "Loadout" with the appearance toggle; **Browse**: All, Skills, Prompts, Agents, each with a
  count (names of that type, winning copies, across every catalog); **Manage**: Sync, Catalogs (Catalog
  health stays on the Catalogs page); at the bottom, **Accounts**: one row per host with its login, or
  Connect, either opening the Accounts page. Plain text items, no icons. Above the list: the Browse
  choice as the title, the search and Refresh; the header's Catalogs, Accounts and Sync buttons go.
  A toolbar under it: **From** (every catalog, or one, each with its count; a skipped one says so),
  **state** (Any, Installed, Disabled n; Disabled only while something is off), and Hide overridden
  while From is every catalog. One catalog in From shows its summary strip (UI-15) and allows bulk
  selection (UI-21). Type, From, state and search combine. From falls back to every catalog when its
  catalog is unregistered, and state to Any when nothing is disabled any more (UI-13's fallbacks).
  Empty states name the type ("{id} has no prompts yet.").
  - Rules: UI-10, UI-12, UI-13, UI-15, UI-16, UI-17, UI-21 (rebuild, this task: tabs and header
    buttons become the sidebar and toolbar)
  - Depends: M6.06
  - Done when: each listed rule's test is moved to the new layout with its id kept; type, From,
    state and search combine in tests; the Accounts rows show a login or Connect and open Accounts;
    Sync and Catalogs open their views and Back returns to the list with the sidebar choice kept.

- [x] **M7.02 Type below the switch.** On every card the type label sits under the on/off switch
  (alone where there is no switch), instead of above it.
  - Rules: UI-18 (rebuild, this task)
  - Depends: M7.01
  - Done when: a test checks the order on a card with a switch and one without.

- [x] **M7.03 Minimum window size.** `minWidth`/`minHeight` on the main window in
  `tauri.conf.json`, wide enough for the sidebar plus a list card without wrapping its badges.
  - Rules: none
  - Depends: M7.01
  - Done when: a test reads the config and checks the minimum against the sidebar's width.

- [x] **M7.04 Form controls of our own.** A small component library in `apps/desktop/src/components/ui/`:
  `UiCheckbox`, `UiRadio` and `UiSelect`, each a wrapper around the native element (kept for keyboard,
  focus, `v-model` and the native macOS menu) restyled with `appearance: none` from the tokens, to
  match the on/off switch (sizes, border, the switch's on colour, focus ring, disabled opacity). The
  select draws its own chevron. Every native checkbox, radio and select in the app moves to them;
  Hide overridden stays a checkbox (decided 2026-10-29). Attributes fall through to the native
  element, and v-model works as a boolean, an array (the requires lists) and a radio or select value.
  Since 2026-12-28 the list's From menu is `UiMenu`, which the app draws itself, so a demo can film it open.
  - Rules: none (UI-09's consistency)
  - Depends: M7.01
  - Done when: a guard test fails on any native `<select>` or checkbox/radio `<input>` outside
    `components/ui/`; each wrapper has tests for its v-model forms, a disabled state and a passed-through
    attribute; the existing screen tests pass unchanged in what they assert.

- [x] **M7.05 Milestone check (manual).** From a Finder-launched build: each Browse item, From,
  state and Hide overridden together with search; bulk select on one catalog; Sync and Catalogs from
  the sidebar and back; the Accounts rows; the restyled checkboxes, radios and selects in both themes;
  the window stops at its minimum size. Record it in PROGRESS.md.
  - Rules: none
  - Depends: M7.01, M7.02, M7.03, M7.04
  - Done when: every M7 task is checked and the run is recorded.

---

## R. First release to teammates

Exit: every R task checked; `v0.1.0` is a published GitHub Release with its notes and checksums; a
teammate on a clean Mac installs it with `brew install --cask`, gets past the quarantine step the
install notes describe, signs in and installs a skill; the next release reaches them with
`brew upgrade --cask loadout`.

How a release flows (arch §7; Q1: the repo is public, so Homebrew downloads release assets without a
token; Q2 B: ad-hoc signing, the quarantine step is in the cask's caveats):

1. A version PR sets the version everywhere and merges to main.
2. The owner tags that merge `v<version>` and pushes the tag.
3. The release workflow runs the gate, builds the app with the OAuth clients from the `release`
   environment's secrets, and creates a **draft** GitHub Release with the `.dmg`, a SHA-256 file and
   generated notes under a hand-written summary.
4. The owner smoke-tests the draft's own `.dmg`, edits the notes if needed, and publishes it.
5. Publishing triggers the tap workflow, which updates `Casks/loadout.rb` in the tap repository;
   teammates install or upgrade from there.

Decided 2026-10-30 (owner): the first version is `0.1.0` (0.x: early, anything may change); releases are
drafts until a person publishes them; a pre-release (a version with a `-`) never reaches the tap. No
release candidate for 0.1.0 (owner, 2026-10-30, after main reached 0.1.0): the unpublished `v0.1.0`
draft is the dry run, since the tap only changes on publish. The cask lives in a separate `J-HernandezInzunza/homebrew-tap`, one tap for
every tool the owner ships (a repo named `homebrew-<name>` is a tap, and a tap holds any number of
casks and formulae). Ad-hoc signing stays for R (Q2 B, reconfirmed 2026-10-30): teammates run the
quarantine step after installing and after each upgrade; a Developer ID can replace it in any later
release without changing this route.

Homebrew no longer trusts a whole tap on `brew tap` (docs.brew.sh/Taps, "Tap Trust"), so install
instructions use the fully qualified name: `brew install --cask j-hernandezinzunza/tap/loadout`. An
ad-hoc signature changes with every build, so macOS may ask again after each `brew upgrade`; the
caveats and README say to repeat the quarantine step after an upgrade, not only after the first install.

- [x] **R.01 One version, visible.** The version lives in `apps/desktop/package.json`; `tauri.conf.json`
  reads it from there (`"version": "../package.json"`), and a script sets it in the other
  package.json files and `Cargo.toml` (`npm run version:set 0.1.0`). The app shows its version at the
  foot of the sidebar and at the top of Doctor's report, so a bug report can say which build it is.
  - Rules: none (arch §7)
  - Depends: M7.05
  - Done when: a test fails when any of the files disagree; `version:set` is tested on a copy of the
    files; the sidebar and Doctor show the version from `@tauri-apps/api/app` (mocked in tests).

- [x] **R.02 Release workflow.** `.github/workflows/release.yml`, on a pushed tag `v*`: refuse a tag that
  doesn't match the version (R.01); run the gate; build `aarch64-apple-darwin` with
  `tauri-apps/tauri-action@v1` (ad-hoc signed as configured, `releaseDraft: true`,
  `generateReleaseNotes: true`, the summary from R.03 as `releaseBody`, `prerelease` for a tag with a
  `-`); upload `Loadout_<version>_aarch64.dmg.sha256`. The job runs in a GitHub environment named
  `release` (created by the owner 2026-10-30 as "Release", with the three secrets; names are
  case-insensitive; restricting it to `v*` tags is recommended) that holds `LOADOUT_GITHUB_CLIENT_ID`, `LOADOUT_BITBUCKET_CLIENT_ID` and
  `LOADOUT_BITBUCKET_CLIENT_SECRET`, and fails before building if one is missing (a build without them
  would ship sign-in as unavailable). `permissions: contents: write` on this job only.
  - Rules: none (arch §5.5, §7, §10 risk 13)
  - Depends: R.01
  - Done when: a test reads the workflow and checks the trigger, the version check, the environment,
    the draft and pre-release settings and the missing-secret guard; `actionlint` passes; the
    `v0.1.0` dry run in R.07 produced a draft with the `.dmg` and its checksum.

- [x] **R.03 How a release reads on GitHub.** `.github/release.yml` groups the generated notes by PR
  label (Features, Fixes, Docs and chores; `skip-changelog` leaves a PR out), with the labels created
  in the repo; a summary template (`.github/release-summary.md`, used as `releaseBody`) with Install
  (Homebrew, then the `.dmg` below as the fallback), Upgrade, the quarantine step and why it exists, and
  Known issues; a tag ruleset so only the owner can
  create or delete `v*` tags; a bug-report issue form asking for the version from R.01 and Doctor's
  output.
  - Rules: none
  - Depends: R.02
  - Done when: the files exist and a test checks the categories name labels the repo defines (the list
    kept in the test); the ruleset is in place (checked by hand, recorded in PROGRESS.md).

- [x] **R.04 The tap.** A public repository `J-HernandezInzunza/homebrew-tap` (so `brew tap
  j-hernandezinzunza/tap` finds it), scaffolded by `brew tap-new` with its default workflows kept
  (docs.brew.sh/How-to-Create-and-Maintain-a-Tap; owner 2026-10-30), with `Casks/loadout.rb` from
  `brew create --cask`: `version`, `sha256`, `url` to the
  release's `.dmg`, `name`, `desc`, `homepage`, `app "Loadout.app"`, `depends_on macos: :sonoma` (the
  Cask Cookbook's minimum-version form),
  `depends_on arch: :arm64`, `caveats` with the `xattr -dr com.apple.quarantine` command (first install and each upgrade) and a link
  to why, and `zap` for the app's own data (Application Support, Caches, Preferences and WebKit under
  `com.jhernandezinzunza.loadout`) that never touches `~/.claude`.
  - Rules: none (arch §7; Q2 B)
  - Depends: R.02
  - Done when: `brew style` and `brew audit --cask --strict` pass on the tap. Installing the draft's
    `.dmg` through the cask moved to R.07 (owner 2026-10-30): the release is tagged there, after this task.

- [x] **R.05 Tap update on publish.** `.github/workflows/tap.yml`, on `release: published` and only when
  not a pre-release: download the `.dmg`, check it against the published `.sha256`, rewrite `version`
  and `sha256` in the tap's cask and push the commit with a fine-grained token (`TAP_TOKEN`, contents
  write on the tap repository only, stored in the `release` environment).
  - Rules: none (arch §7)
  - Depends: R.04
  - Done when: a test reads the workflow (trigger, pre-release guard, checksum comparison); the cask
    edit is a script with tests on a fixture cask; publishing `v0.1.0` produced the tap commit (R.08).

- [x] **R.06 Install and release docs.** README: what Loadout is; Install with Homebrew first (the
  fully qualified install, the quarantine step and why), then the `.dmg` from the latest release for
  anyone without Homebrew (drag to Applications, the same quarantine step, how to check it against the
  `.sha256`, and that updates then mean watching Releases); a heading "Opening Loadout the first
  time", which the cask's caveats link to (`#opening-loadout-the-first-time`), with two ways in: System
  Settings → Privacy & Security → Open Anyway, and the `xattr` command (owner 2026-10-30, after the
  R.07 run: many teammates won't use Terminal); moving from a `.dmg` install to Homebrew
  (`--adopt`, verified against Homebrew's docs first); Upgrade; Uninstall (and what `zap` removes);
  sign-in; where to report a bug. A
  release runbook in CONTRIBUTING.md: the version PR, tagging, checking the draft, publishing,
  announcing (a short Slack post linking the release), and what to do when a release goes wrong
  (delete the draft and the tag, or publish a fix version; never move a published tag).
  - Rules: none
  - Depends: R.03, R.05
  - Done when: the runbook was followed for R.07 and R.08 without a step missing from it.

- [x] **R.07 Dry run on the v0.1.0 draft (manual).** No release candidate (owner 2026-10-30). Tag
  `v0.1.0` from main (already at 0.1.0); check the draft's assets, checksum and notes without
  publishing it; install its `.dmg` on a clean macOS user account (no Homebrew tap yet, no
  `~/.claude`, no keychain items); run the quarantine step, first run, sign-in, install and toggle;
  record it in PROGRESS.md. Installing through the cask moved again, to R.08 (a draft's asset URL is a
  404, so the cask can't fetch it until the release is published).
  A problem that needs a code fix means deleting the draft and the tag, fixing on main, and tagging
  again (CONTRIBUTING, Releasing step 6).
  - Rules: none
  - Depends: R.02, R.03, R.04, R.06
  - Done when: the run is recorded, and every problem found is a task or fixed.

- [ ] **R.08 v0.1.0 (manual).** Publish the draft R.07 checked; the tap
  commit lands; on this machine the old dev build goes to the Trash and the cask installs the release; a teammate installs with `brew install --cask j-hernandezinzunza/tap/loadout`
  and reaches a signed-in, installed skill; the release is announced. Record it in PROGRESS.md.
  - Rules: none
  - Depends: R.05, R.07
  - Done when: every R task is checked and the teammate's install is recorded.

---

## M8. Content Loadout didn't install

Exit: every M8 task checked; the sidebar's Unmanaged item lists what sits in `~/.claude` without a
receipt, says where each item came from as far as Loadout can tell, and turns skills and prompts on
and off; the owner walked it in a Finder-launched build.

Decided 2026-11-02:

- Claude Code doesn't load `~/.agents/skills` (its skills docs; on this machine the `plannotator-*`
  skills that live only there don't load). `~/.agents` is used only as an origin: `npx skills`
  (vercel-labs/skills) keeps its copies in `~/.agents/skills/<name>/` and links them into
  `~/.claude/skills`. Skills only in `~/.agents` aren't listed.
- The view is read-only plus on/off (skills and prompts; agents aren't toggled, Q15 A), Reveal in
  Finder, and a link to the catalog entry of the same name. Adopting an item into a catalog is
  not in M8: for a link it means replacing it (breaking `npx skills update`) or keeping two sources.
- Symlinks: the scan resolves where a link points and what kind of thing is there; it still never
  reads, moves or deletes the content (amends arch §4.4's "never followed").
- Listed: every unmanaged item, catalog name or not, the ones sharing a catalog name marked.
  Not listed: `parked-by-python-cli` (M6.02's view handles those).
- Which tool put an item there comes from detectors, one per tool, in `scan/tools.ts`, each reading
  only files its tool is known to keep (today `npx skills`' lock and BrowserOS's
  `.browserclaw-managed.json`). The result is a generic, display-only attribution, so a new tool is a
  new detector with no schema or UI change, and `origin` stays the field behaviour depends on.
  Decided 2026-11-03, after first building it as a closed list of tools.
- The lock is read at `~/.agents/.skill-lock.json` only. The CLI writes it under
  `$XDG_STATE_HOME/skills/` when that is set, which a Finder-launched app can't see; those users get
  the `npx skills` origin from the link's path without its source and dates. Known gap, accepted.

- [x] **M8.01 Link targets.** `scan/`: an unmanaged item that is a symlink carries
  `link: { target, kind: "dir" | "file" } | { target: null, broken: true }`, from `realPath` and an
  `lstat` of the target (one level: no reads inside it). Each item gets `loadable`: a skill's target
  is a dir, an agent's or prompt's `.md` target is a file, a `commands/<ns>` target is a dir; a broken
  link never is. `topLevel` lists a link in `commands/` whose target is a dir as a namespace item (it
  is dropped today) and a link in `skills/` to a file as an item that isn't loadable (listed as a
  skill today). The `scan` op's schema (`ScanReport`) carries both fields. Amend arch §4.4 step 1 and
  the `symlink` origin's line to match.
  - Rules: SCAN-01 (rebuild, this task: link targets are resolved, never read)
  - Depends: M7.05
  - Done when: tests cover a linked skill dir, a link to a file in `skills/`, a linked prompt
    namespace, a linked agent `.md`, a broken link and a link chain; none read the target's files.

- [x] **M8.02 Attributions from other tools.** `scan/tools.ts`: a `Detector` per tool, asked in
  order by `attribute()` (first match wins), each returning `{ tool, source, installedAt, updatedAt }`
  (details null when the tool doesn't say) or null; the scan sets `attribution` on unmanaged items
  only, and the `scan` op's schema carries it. Two detectors: `npx skills`, for a link whose target
  lies under `~/.agents/skills/`, with details from `~/.agents/.skill-lock.json` keyed by the target
  folder's name (not the link's), none when the lock is missing, unreadable, not `version: 3` or has
  no entry (as `readLegacyInstalls`: never an error); BrowserOS, for a real dir in `skills/` holding
  `.browserclaw-managed.json`.
  - Rules: none (arch §4.4 as amended by M8.01)
  - Depends: M8.01
  - Done when: each detector's tests cover what it names and what it passes on (fixture copied from
    skills@1.5.18's lock; the lock missing, malformed, at another version and without the entry; a
    link and target named differently; a link outside `~/.agents`); `attribute()`'s order and
    first-match are tested with stand-in detectors; the scan attributes unmanaged items only.

- [x] **M8.03 Scan in the app.** A store holds `scan()`'s unmanaged items (without
  `parked-by-python-cli`), loaded with the catalog and again after every load, install, uninstall,
  sync, toggle and Refresh; a failed scan shows as the view's error, not a toast on every reload.
  - Rules: none
  - Depends: M8.02
  - Done when: the reload points and the parked filter are tested against the fake.

- [x] **M8.04 Unmanaged in the sidebar.** Browse gets **Unmanaged** with its count, after Agents;
  it shows in the list pane with the sidebar kept (M7.01's layout), grouped by type. Each row: name,
  path, and its origin in words ("From {tool} · {source} · installed {date}" for any attribution,
  e.g. "From npx skills · vercel-labs/skills · installed 2026-09-25", "Installed by the old Python CLI", "Edited since the Python CLI
  installed it", "Linked to {target}", "Added by hand or by another tool"); "Claude Code can't load
  this" with the reason when `loadable` is false; "Shares a name with {catalog}'s {type}; installing
  it asks before replacing" opening that entry's page; the on/off switch for skills and prompts
  (`setSkillState`); Reveal in Finder (`revealItemInDir`; the link itself, not its target). The
  search applies; From and state don't (they're catalog filters), so the toolbar hides them. Empty
  state: "Everything in ~/.claude was installed by Loadout."
  - Rules: none
  - Depends: M8.03
  - Done when: each origin's wording, the unloadable and shared-name lines, the switch (absent on
    agents), Reveal, the count, search and the empty state are tested.

- [x] **M8.05 Milestone check (manual).** From a Finder-launched build on this machine: Unmanaged
  lists `find-skills` and `orchestration` as from npx skills with their sources, `browseros-neo` as
  from BrowserOS, and `library` as a link; a hand-made broken link and a link to a file say they can't
  load; turning one off and on reaches the next Claude Code session. Record it in PROGRESS.md.
  - Rules: none
  - Depends: M8.01, M8.02, M8.03, M8.04
  - Done when: every M8 task is checked and the run is recorded.

---

## M9. Loadouts

Exit: every M9 task checked; a user saves named loadouts of catalog entries, launches one with
`loadout run <name>` or its copied command, and two Claude Code sessions launched at once each get
their own loadout on top of the user's global setup; the owner walked it in a Finder-launched build.

Decided 2026-11-04 (owner; spikes.md S13, ROADMAP.md):

- A loadout is a layer: it adds its members to one session and switches nothing off. `~/.claude`,
  bundled skills, plugins and MCP servers load as usual. "Only this loadout" is a roadmap item.
- Applied per session, by a launch command: `claude --add-dir <loadout folder>`. No change to
  `~/.claude` or Claude Code's settings.
- Saved locally, in `config.json`. Sharing (a plugin export, loadouts in a catalog) comes later.
- Members are installed into the loadout's own folder by the install pipeline with another root:
  `<appData>/loadouts/<name>/.claude/{skills,commands,agents}`, with that loadout's own receipts, so
  fetching, verification and staleness work as for installs. Not symlinks into clones: a remote
  entry's source lives in its own repo, outside any clone.
- A member brings its `requires`, as an install does (DEP-06), shown as added for that member.
- A member resolves by the usual catalog order and pins; a member can name its catalog instead.
- Names are slugs (lowercase letters, digits, hyphens): the name is the folder, and the folder is the
  prefix Claude Code gives a member whose name clashes with a global item (`<loadout>:<name>`).
- Defaults, reversible: Loadouts is a sidebar item under Manage; a loadout's folder is rebuilt when it
  is saved and by Sync; there is no rename (delete and create).

Decided 2026-11-06 (owner, after M9.01 and a look at how desktop apps ship command-line tools and how
developers launch tools with preset flags):

- A loadout is launched with `loadout run <name> [args…]`, a command-line tool inside the app: a
  POSIX `sh` script at `Contents/Resources/bin/loadout` (Tauri `bundle.resources`), put on PATH by the
  Homebrew cask's `binary` stanza. No admin prompt and no edit to shell startup files; `brew
  uninstall` removes the link. Not a compiled binary (a script carries no signature to check, and a
  quarantined one still runs from a shell, S13) and not a third-party command runner (one more
  dependency for every user).
- Its contract, which scripts and other launchers will call: `run` execs `claude --add-dir='<folder>'`
  (M9.01's form) with every argument after the name passed through untouched; `list` prints the
  names; an unknown or unbuilt name exits non-zero and says to open Loadout. It finds the folder from
  the name alone and reads nothing else: no `config.json`, no staleness (the app shows that).
- No shell function: a user who wants a shorter name writes an alias. The app's copyable forms are
  `loadout run <name>` and the bare command (`claude --add-dir='<folder>'`) for a `.dmg` install,
  which gets `loadout` with `brew install --cask --adopt`. Installing the command from the app and a
  loadout that is always on in one repo are roadmap items.

Decided 2026-11-07 (owner, after M9.08 showed a clashing prompt can't be reached and S13 showed a
subfolder namespaces one): a loadout prompt that clashes with a global prompt or skill when the
loadout is built goes under `commands/<loadout>/`, so it is `/<loadout>:<name>`, as a clashing skill
is; the others keep their bare names. Accepted cost: a global prompt installed later hides the
loadout's bare one until the next Sync or save. Added as M9.09, after the walk.

Decided 2026-11-07 (owner): a loadout syncs on its own, from its card, in one click: its folder is
Loadout's, so there is nothing of the user's to review first. The global Sync view still syncs
everything. Added as M9.10.

- [x] **M9.01 The command's form.** Extend S13: with a path holding a space (the Application Support
  path), launch with `--add-dir '<path>'` followed by a prompt, `--add-dir=<path>`, `--add-dir '<path>'
  --` and the flag last, and record which keep the path to one directory and the prompt a prompt.
  Choose the command and a shell function form (`lo-<name>() { … }`) that take the user's own
  arguments safely.
  - Rules: none (spikes.md S13)
  - Depends: none
  - Done when: S13 records each form's result and the chosen command and function.

- [x] **M9.02 Loadouts in the config.** `config.json` gains optional `loadouts`: name → `{ members:
  { type, name, catalog? }[] }` (absent means none, so existing configs read unchanged). Ops:
  `loadouts()`; `planSaveLoadout` / `applySaveLoadout` (create or replace one loadout, with a
  fingerprint; a new name that exists is `DUPLICATE`; a name that isn't a slug is refused; members no
  catalog defines are kept and reported, as a dangling pin is); `planDeleteLoadout` /
  `applyDeleteLoadout` (the config entry and the loadout's folder, which only Loadout writes).
  Document loadouts in arch (new §4.6).
  - Rules: none (arch §4.6, this task)
  - Depends: none
  - Done when: create, replace, delete, a duplicate, a bad name and an unknown member are tested, and
    a config without `loadouts` reads and saves unchanged.

- [x] **M9.03 Building a loadout's folder.** The install context gains a destination root (the home
  for global installs, the loadout's folder otherwise) and the receipt store a file
  (`<appData>/loadouts/<name>/receipts.json` for a loadout). Building a loadout plans an install of
  its members and their requires into its folder and removes what it holds that left the loadout
  (only paths with that loadout's receipt). `applySaveLoadout` builds; a failed build keeps the saved
  loadout and reports which members didn't land. Global installs, sync, the scan and `list()` keep the
  home root and the global receipts.
  - Rules: none (DEP-06's closure, applied to a loadout)
  - Depends: M9.02
  - Done when: a build installs members and requires under the loadout's folder only; a removed
    member is removed; another loadout's and the global install dirs are untouched; a failed fetch
    reports the member; the global receipts never see a loadout's paths.

- [x] **M9.04 Keeping loadouts current.** `loadouts()` reports each member's state from its loadout's
  receipts (built, stale against its catalog, missing, failed). Sync's plan lists stale loadout
  members per loadout and applies them with the rest (`sourceUnchanged` skips as for installs).
  - Rules: none (UPD-04/05's skip, applied to a loadout)
  - Depends: M9.03
  - Done when: a catalog change makes a member stale, Sync rebuilds it, and an unchanged member is
    skipped, tested against the git harness.

- [x] **M9.05 Launch command.** `launchCommand(name)`: `loadout run <name>`, the bare command from
  M9.01 with the folder quoted, and the clashes: members whose type and name match an item Claude
  Code loads globally (an installed or unmanaged item in `~/.claude`, from the scan), each with the
  name it will have in the session (`<loadout>:<name>`). Bundled and plugin clashes aren't knowable
  from the disk and are not claimed.
  - Rules: none
  - Depends: M9.01, M9.03
  - Done when: quoting (space, single quote), both forms and the clash list are tested.

- [x] **M9.06 The `loadout` command.** A POSIX `sh` script in the desktop app, bundled to
  `Contents/Resources/bin/loadout` through `bundle.resources`, with the contract decided above. The
  folder is `$HOME/Library/Application Support/<the app's identifier>/loadouts/<name>`; unbuilt means
  it holds no `.claude`. No arguments or `--help` prints usage; `claude` missing from PATH exits
  non-zero and says so. The README documents it (installed with Homebrew; a `.dmg` install gets it
  with `--adopt` or uses the copied command). CONTRIBUTING's release runbook gains a one-time step:
  after the first release that ships the script is published, add
  `binary "#{appdir}/Loadout.app/Contents/Resources/bin/loadout"` to the tap's cask (the stanza fails
  on a missing source, and `bump-cask.ts` rewrites only the version and sha256, so it stays).
  - Rules: none
  - Depends: M9.01, M9.03
  - Done when: tests run the script under a temp `HOME` with a stand-in `claude` on PATH that prints
    its arguments: a prompt, flags, the user's own `--` and a quoted argument pass through unchanged;
    `list`, usage, an unknown name, an unbuilt one and a missing `claude` each behave as above; the
    script passes `sh -n`.

- [x] **M9.07 Loadouts screen.** Manage → Loadouts. The list: each loadout's name, member count and
  state, with Copy `loadout run <name>`, Copy command (labelled for a `.dmg` install without the
  `loadout` command), Edit and Delete (which asks). The editor: name (slug, checked as typed), members
  picked from the catalog with search and the type filter, each member's requires shown as added for
  it, and each clash shown with what the session makes of it (its prefixed name, the global prompt it
  hides, that it won't load, or for an agent that it's unchecked); Save builds and shows the result in the view's
  StatusBanner. A stale loadout says so and offers Sync. The Sync view counts and lists loadout
  members too (`SyncPlan.loadouts`, `SyncReport.loadouts`, per loadout), so a run where only loadout
  members changed isn't shown as nothing to do.
  - Rules: none
  - Depends: M9.04, M9.05
  - Done when: create, edit, delete, both copies, a clash, a stale state, a failed build and the Sync
    view's loadout lines (plan and report) are tested against the fake.

- [x] **M9.08 Milestone check (manual).** From a Finder-launched build: two loadouts with different
  members, one with a member named like a global skill; in two terminals at once, launch one with the
  built app's `Contents/Resources/bin/loadout run <name>` (the bundle kept the script executable) and
  the other with its copied command; each session's `/skills` lists its loadout's members and the
  global set unchanged, the clash under its prefixed name; `loadout list` names both; change a
  member's catalog, Sync, and a new session gets the change. Record it in PROGRESS.md.
  - Rules: none
  - Depends: M9.01, M9.02, M9.03, M9.04, M9.05, M9.06, M9.07
  - Done when: every M9 task is checked and the run is recorded.

- [x] **M9.09 A clashing prompt gets the loadout's namespace.** A loadout's prompt, member or
  requirement, whose name matches a loadable global prompt or skill in `~/.claude` (from the scan)
  installs at `commands/<loadout>/<name>.md`, which Claude Code shows as `/<loadout>:<name>` (S13);
  the others stay at `commands/<name>.md`. Decided at each build and Sync: Sync moves a prompt whose
  clash came or went (the new place written, the old one removed), and `loadouts()` reports a member
  whose place no longer matches as stale. `launchCommand`'s clash for such a prompt becomes
  `prefixed`, with `/<loadout>:<name>`. First check whether a global skill turned off still hides a
  namespaced prompt, as it hides a prefixed skill, and word that case from what Claude Code does.
  - Rules: none (S13)
  - Depends: M9.04, M9.05
  - Done when: a build places a clashing prompt under the namespace and the others bare; a global
    prompt installed after the build makes the member stale, and Sync moves it there (and back when
    the global one goes); the clash reads prefixed; the owner reruns the clash test and the loadout's
    prompt runs as `/<loadout>:<name>` with the global one unchanged.

- [x] **M9.10 Sync one loadout.** `planSync({ loadout })` plans that loadout alone: no global
  installs, no other loadout, no missing-receipt report; an unknown name is `NOT_FOUND`. Each loadout
  card gets Sync, which plans and applies at once and says in the view's banner what it updated,
  moved and removed, or what didn't update and why.
  - Rules: none
  - Depends: M9.04, M9.07
  - Done when: a loadout syncs without touching the global installs or another loadout (git harness),
    an unknown name is refused, the card's Sync and its banner wording are tested against the fake,
    and the owner syncs one loadout from its card.

---

## M10. A clearer Loadouts screen

Exit: every M10 task checked; a loadout's card offers the one command that works on this machine,
and the editor and the list show a loadout's members by type; the owner checked both in a built app.

Decided 2026-11-07 (owner, after using the Loadouts screen): a card offers one command, picked for the
machine by whether `loadout` is on the PATH Loadout sees, in a field with its Copy button inside; Sync
shows only when the loadout needs it. The editor shows members in a tinted column per type, stacked
into groups when narrow, and the list card counts members by type. The tints are teal, indigo and
orchid washes; if they fight the status or catalog colours, neutral columns with a type dot are the
fallback.

Decided 2026-11-09 (owner, from a mockup of three ways to peek): a card opens its members in place,
read-only, in the editor's columns, rather than a hover popover or names always on the card. Added as
M10.04.

- [x] **M10.01 One command per card.** `HostProc` gains `which(cmd)`: the path of an executable named
  `cmd` in a directory of the process PATH, or null. The desktop host answers it in Rust, from the
  PATH `path.rs` repaired from the login shell (the shell scope allows only git and the fs scope stops
  at `$HOME`); host-node reads `PATH`. A library op reports whether `loadout` is found, and the view
  reads it with the list, so Copy still writes with no await. Each card shows one command in a field
  with Copy inside it: `loadout run <name>` when found, else the bare command and a line saying
  Homebrew gives the short one. A successful copy turns the button into "Copied" for 1.5 s instead of
  the toast; a failed one still toasts. Sync shows only when `needsSync`, beside the stale line; Edit
  and Delete move to the card's head; the lead says to paste the command into a terminal in the
  project's folder.
  - Rules: none
  - Depends: M9.07, M9.10
  - Done when: `which` finds an executable and misses a plain file and an absent name in a temp PATH
    (host-node); against the fake, a card shows `loadout run` when found and the bare command with
    its line when not, Copy writes the shown text and flips its label, a rejected write toasts, and
    Sync is absent on an all-built loadout and present on a stale one; the owner copies from a card
    in a Finder-launched build and the pasted command starts a session.

- [x] **M10.02 A loadout's makeup by type.** The editor's members sit in three columns, Skills, Agents
  and Prompts, each with its count, a tint from new `--type-{skill,agent,prompt}-*` tokens (light and
  dark, in `tokens.css`), and "No agents yet" (and so on) when empty. A tile shows the name, its
  catalog, what it adds, and a short clash line from `clashShort()` (beside `clashText()`, one per
  outcome) with the full sentence as its title and accessible description; × removes it, named
  "Remove <name>". A column's "+ Add" sets the picker's type and focuses its search; each picker row
  carries its type's dot. Below about 560px of editor width (a container query) the columns stack into
  groups (removed in M10.04: the window's 860px minimum keeps the editor near 780px, so it never
  applied). The list card's summary counts by type with the same dots: `8 skills · 3 prompts · 1 out
  of date`.
  - Rules: none
  - Depends: M9.07, M9.09
  - Done when: against the fake, members land in their type's column with the right counts, an empty
    column says so, "+ Add" sets the filter and focuses the search, adding and removing update the
    counts, and each outcome's short line and full title are tested; `loadoutSummary` counts by type
    and keeps its state parts, and an empty loadout says it has no members; `contrast.test.ts` covers
    tile text on each tint in both themes and `buttons.test.ts` admits the ×; the owner edits a
    loadout in the built app, wide and narrow.

- [x] **M10.03 Unsaved edits say so.** Nothing in the editor is saved until Save, which builds the
  folder. Save and Cancel sit at the top right of the editor, beside its title, and while the draft
  differs from what the editor opened (a member added or removed; for a new loadout, a name or a
  member) "Unsaved changes" shows beside them. Cancel, or Back on the Loadouts screen, with such a
  draft open asks in a modal dialog: "Discard your changes to <name>?" (or "Discard this new
  loadout?") with Keep editing and Discard, and Escape keeps editing. Discard closes the editor, and
  after Back leaves the screen too; with an unchanged draft both act at once. A member added and
  removed again leaves the draft unchanged.
  - Rules: none
  - Depends: M10.02
  - Done when: against the fake, the line appears after an add and after a remove and goes when the
    draft is back as opened; Cancel and Back on a changed draft open the dialog as a modal, Keep
    editing and Escape keep the draft, and Discard closes the editor without saving (and after Back
    leaves the screen); Cancel and Back with an unchanged draft or an untouched new loadout act at
    once; the owner tries both in the built app.

- [x] **M10.04 Peek at a loadout.** A card's summary is a button that opens the loadout's members in
  place, read-only, in the editor's three tinted columns (the column shell becomes one component both
  use): each member with its state when it isn't built (out of date, not built, in no catalog) and its
  short clash line, with the full sentence as its title and accessible description. The clashes come
  from `launchCommand` the first time a card opens after each load, so the columns show at once and
  the lines follow. Several cards can be open, and stay open while the screen is. Member names don't
  open entry pages yet: Back from one returns to the catalog list, not here.
  - Rules: none
  - Depends: M10.02
  - Done when: against the fake, the summary opens and closes the peek, with `aria-expanded`; members
    land in their type's column with their state; clash lines appear once `launchCommand` answers,
    asked once per card per load; the editor's column tests pass on the shared shell; the owner
    peeks in the built app.

- [x] **M10.05 Check for updates says what it found.** The Loadouts screen's "Check sources" becomes
  "Check for updates", and when it finishes the view's banner says what it found: "Every loadout is
  up to date.", or how many members need Sync in how many loadouts, with each listed by loadout in the
  banner's detail. A remote source that can't be reached is neither: UPD-06 leaves its member built,
  so an offline check would read as up to date. With `checkRemote`, `loadouts()` marks such a member
  `unchecked` (`remoteHeadUnknown` beside `isStale`, on the same cached head, so `list()` is
  unchanged), and the banner says how many couldn't be checked instead of claiming everything is
  current.
  - Rules: none
  - Depends: M10.01
  - Done when: a git-harness test shows a member whose remote is gone reads built and `unchecked` with
    `checkRemote`, and not without it or when the remote answers; the banner's wording is unit-tested
    for nothing to sync, one loadout, several, and members that couldn't be checked; the button's
    label and banner are tested against the fake, and a failed read shows no outcome; the owner
    checks for updates in the built app.

- [x] **M10.06 A shorter editor.** Editing opened tall: the catalog picker's list showed at once, under
  a Name field that can't change. The picker is closed by default behind an "Add from the catalog"
  button; a column's "+ Add" opens it set to that type, with the search focused, and it stays open
  while members are added, until Close or Escape. A new loadout opens with it open, since adding is
  what it's for. When editing, the Name field and its help go; the title already names the loadout.
  - Rules: none
  - Depends: M10.02, M10.03
  - Done when: against the fake, editing opens with the picker closed and no Name field; the button
    and each column's "+ Add" open it (the latter with its type set and the search focused); adding
    keeps it open; Close and Escape close it; a new loadout opens with it open; the owner edits a
    loadout in the built app.

- [x] **M10.07 The editor is a page of its own.** With the editor above the list, the loadout being
  edited was still on screen below it, and its peek showed a second copy of what was changing. The
  Loadouts screen now shows the list or the editor, never both: the editor takes the whole page, under
  the shared page header with "← Loadouts", "Edit <name>" or "New loadout" as its title, and Save,
  Cancel and "Unsaved changes" as the header's actions. "← Loadouts" from the editor closes it, as
  Cancel does, behind the same unsaved-changes dialog (so M10.03's Back now returns to the list rather
  than leaving the screen); "← Loadout" from the list leaves as before. Saving returns to the list with
  the save's banner.
  - Rules: none
  - Depends: M10.03, M10.06
  - Done when: against the fake, opening Edit or New loadout hides the list and shows the editor's
    header; Back and Cancel on an unchanged draft return to the list, and on a changed one open the
    dialog, whose Discard returns to the list without leaving the screen; Save returns to the list
    with its banner; the owner edits and creates a loadout in the built app.

---

## M11. Fewer Keychain reads

Exit: every M11 task checked; git commands against a signed-in host read the account's token from
the Keychain at most once every 15 minutes.

Decided 2026-11-07 (owner): 15 minutes, the default of git's own credential cache, rather than the
whole session.

- [x] **M11.01 Keep an account's token for 15 minutes.** `createAccounts` keeps each host's token
  set for 15 minutes after it reads it from `Host.secrets`, for the life of its Library instance, in
  memory only (never on disk, in logs or in the audit log); after that the next call reads the
  Keychain again. `connect` and a Bitbucket refresh replace it, `disconnect` drops it, and
  `checkAccount` reads the Keychain again. Expiry and refresh work as today.
  - Rules: none (arch §5.5, amended by this task)
  - Depends: none
  - Done when: tests with a counting `HostSecrets` and the host's clock show one read across several
    `tokenFor` calls inside 15 minutes, a fresh read after 15 minutes and after `connect`,
    `disconnect`, a refresh and `checkAccount`, and the token in no audit event; arch §5.5 says how
    long the token is held in memory.

---

## M12. Rename a loadout

Exit: every M12 task checked; a renamed loadout launches under its new name with nothing fetched
again; the owner renamed one in a built app.

Decided 2026-11-10 (owner, from the ROADMAP item):

- Rename is its own plan/apply pair, as save and delete are. The editor runs it, then saves the
  members if they changed too; a rename that lands before a failed save is reported as such.
- The old name is gone after a rename, with nothing left behind (no forwarding link), and is free to
  reuse. The editor warns first that sessions already running with it, and `loadout run <old>` in
  aliases and scripts, stop working.
- Always warn: the app doesn't look for running sessions (that would take a new Rust command).
- A spike first checks what a running session does when its folder moves, so the warning says what
  happens.
- Defaults, reversible: the folder moves on disk and its receipts are rewritten, so nothing is
  fetched; the folder moves before `config.json` changes and moves back if the config can't be
  saved; an unlisted folder already at the new path is replaced (only Loadout writes there); the
  editor's title keeps the old name until Save.

- [ ] **M12.01 A running session whose loadout moves.** Extend S13: start a session with `loadout run
  <name>` on a loadout holding a skill, a bare prompt and a namespaced prompt; rename its folder; in
  that session run each member and `/skills`. Then start a new session from the moved folder, as it is
  with no rebuild, and run them again.
  - Rules: none (spikes.md S13)
  - Depends: none
  - Done when: S13 records what the running session and the new one did, and the wording M12.03's
    dialog uses for running sessions.

- [ ] **M12.02 Rename in core.** `planRenameLoadout(from, to)`: REFUSED for a name that isn't a slug or
  is the loadout's own, NOT_FOUND for an unknown loadout, DUPLICATE for a taken name; the plan holds
  the loadout as saved and both folders. `applyRenameLoadout`: STALE_PLAN when `from` changed or `to`
  was taken since; moves `<appData>/loadouts/<from>` to `<to>` (audited), rewrites the dests in its
  `receipts.json`, moves `.claude/commands/<from>/` to `commands/<to>/` with their receipts, then
  re-keys `config.json` with the members unchanged; if the config can't be saved, the folder moves
  back. A loadout never built changes in config only. Returns the new `LoadoutRecord`. Library ops,
  schemas and the fake gain the pair.
  - Rules: none (arch §4.6, amended by this task)
  - Depends: none
  - Done when: tests show every member built under the new name with no git process in the audit
    log, a namespaced prompt under `commands/<to>/` with its clash read as `<to>:<name>`, the old
    folder gone and its name free to save again, a never-built loadout renamed, each refusal,
    STALE_PLAN, and a failed config save leaving the old name with its folder; arch §4.6 says how a
    rename moves the folder.

- [ ] **M12.03 Rename from the editor.** When editing, the Name field is back and editable; the taken
  check skips the loadout's own name, and a changed name counts as unsaved. Save with a new name asks
  first in `ConfirmDialog`, with M12.01's wording for running sessions and that `loadout run <old>`
  stops working; then it renames and, if the members changed too, saves them. The banner says
  "Renamed <old> to <new>." with the build's summary; a rename that lands before a failed save says
  the loadout was renamed and its members weren't saved. Cancel in the dialog keeps the draft.
  - Rules: none
  - Depends: M12.01, M12.02
  - Done when: tests against the fake show the field when editing, the taken check, the dialog and
    its Cancel, a rename alone, a rename with member changes, and the partial failure's banner.

- [ ] **M12.04 Rename in the built app (manual).** In the `app:build` bundle, Finder-launched, the
  owner renames a loadout holding a namespaced prompt; a new session from the card's new command
  loads its members and runs the prompt as `/<new>:<name>`, and `loadout run <old>` exits pointing at
  Loadout.
  - Rules: none
  - Depends: M12.03
  - Done when: the owner's walk is recorded in PROGRESS.md and every problem found is a task or fixed.

---

## M13. A loadout in a running session

Exit: every M13 task checked; S13 records what adding a loadout's folder to a running session loads,
and what launching with `--add-dir` loads on the current Claude Code; the owner has chosen what, if
anything, a card offers for it.

Decided 2026-11-10 (owner, from the ROADMAP item for a `loadout` skill for agents):

- The need behind that item is using a loadout in the session already running, not starting a second
  one. The skill is parked: a headless run already works as `loadout run <name> -p "…"`, and an
  agent opening a pane saves little over typing the command.
- Spike first. Claude Code's docs (checked 2026-11-12) say `/add-dir` during a session loads the
  folder's `.claude/skills`, `commands` and `agents` as `--add-dir` does, and that only the skills of
  a folder passed at launch reload live. What a card offers is planned from the results, within M10's
  one command per card.

- [ ] **M13.01 A loadout added to a running session.** Extend S13 on the current Claude Code, in a
  terminal (`/add-dir` is typed in an interactive session), with a loadout holding a skill, a bare
  prompt, a namespaced prompt, an agent and a skill that clashes with a global one. At launch:
  `loadout run <name>`, and which members load. Mid-session: in a session started with plain `claude`
  in a project, `/add-dir` with the loadout's folder; record which members load, and whether at once
  or only after a restart; the clashing skill's name; how the path, with its space, has to be typed;
  what `/add-dir` asks (this session only, or remembered for the project, and where that is saved,
  since `permissions.additionalDirectories` loads no skills); whether a second loadout can be added
  beside it; whether the loadout's Sync during the session reaches it; and whether it can be taken out
  again.
  - Rules: none (spikes.md S13)
  - Depends: none
  - Done when: S13 records each result with the Claude Code version; a member that no longer loads at
    launch is a task (it changes M9's prompts and agents, and M12.01, which uses the same fixtures);
    and the owner has chosen what the card offers, planned as the next M13 tasks, or the ROADMAP says
    why there is nothing to offer.

---

## M14. Does the skill list fit

Exit: every M14 task checked; S14 records how Claude Code budgets the skill list on this machine,
against Loadout's own count; the owner has chosen where the measure shows and what it offers.

Decided 2026-11-10 (owner, from the ROADMAP items on context cost):

- The measure is whether the skill list fits, not what it costs. Claude Code caps the list Claude
  reads each turn (1% of the context window by default, `skillListingBudgetFraction`, or a fixed
  `SLASH_COMMAND_TOOL_CHAR_BUDGET`; each entry's `description` and `when_to_use` cut at
  `skillListingMaxDescChars`, 1,536 by default). Past the cap the least-used skills lose their
  descriptions: Claude can still call them but doesn't see when to. One measure covers the global set
  and a loadout on top of it. `/doctor` already estimates the list's cost and its largest entries
  inside a session; Loadout's measure is for before one starts, where the global set and loadouts are
  chosen.
- Characters, not tokens: Claude Code budgets in characters, and Loadout counts them exactly, with no
  tokenizer and no network.
- Counted: skills and prompts in `~/.claude`, a loadout's folder, and installed plugins' skills.
  Claude Code's bundled skills and a project's own aren't, and the measure says so.
- Spike first, as M13 does.

Chosen after the spike: where the measure shows (the global list, the loadout editor) and what it
offers beside a large entry: off, a move into a loadout, a shorter description in its catalog,
`name-only` (Q14 A shows it read-only), or a larger budget.

- [ ] **M14.01 How the skill list is budgeted.** A new spike, S14, on the current Claude Code:
  Loadout's count (each skill's and prompt's name, arguments, `description` and `when_to_use`, cut at
  the cap) against what `/context`, `/doctor` and `/skill-doctor` report here, for the global set
  alone and with a loadout added. Record how the 1% becomes characters, and for which context window
  (each model this machine uses); whether plugin and bundled skills share the budget; what a prompt's
  entry is made of; what an `off`, a `name-only` and a `user-invocable-only` entry count; and, with
  the list over budget, whether a loadout's members are the first to lose their descriptions.
  - Rules: none (spikes.md S14)
  - Depends: none
  - Done when: S14 records each result with the Claude Code version; Loadout's count matches the
    reported one within a stated margin, or the difference is explained; and the owner has chosen
    where the measure shows and what it offers, planned as the next M14 tasks.

---

## M15. Off globally, on in its loadouts

Exit: every M15 task checked; an item Loadout installed can be switched off so that it is absent
from `~/.claude` and still loads, under its own name, in a loadout that holds it; switching it on
puts it back with nothing fetched when its entry's source hasn't been repointed; the owner walked
it in a built app.

Decided 2026-11-14 (owner, from the ROADMAP item; spikes.md S15):

- Off means absent. `~/.claude` holds what is switched on, as a loadout's folder holds its members,
  so a loadout's copy of an off item has nothing to clash with and loads under its bare name, at
  launch and in a session already running (S15). For what Loadout installed, this replaces the
  `skillOverrides` switch (arch §4.5), which is by name and hides a loadout's copy too (S13).
- Copies, not symlinks. S15 measured both in `~/.claude`: they load, reload and lose a switched-off
  skill's script alike. Links to one target would list an item once when it is on globally and in a
  loadout, where copies list it twice. Against that, a linked skill's file reads need its target
  allowed, which asks in a loadout where a copy asks nothing, and links need a link command in the
  host, a scan that knows Loadout's own links, and a shared store with clean-up. What listing twice
  costs is M14's to measure; links stay a ROADMAP item until then.
- Off moves the copy and its receipt into a cache in app data. On moves them back, with no fetch,
  when the entry's source hasn't been repointed (and, for a local source, hasn't changed), so on
  works offline and local edits survive. Otherwise on is an install, with its preview. Sync never
  refreshes the cache; a remote source that moved is Sync's to find once the item is back, as for
  any install.
- A requirement is asked about, not kept. Switching off an item that a switched-on item requires
  lists those items and offers to switch them off too, or cancel. Switching an item on, installing
  one or syncing one switches its off requirements on with it, and says so. So nothing switched on
  requires something off.
- Overrides convert once. At launch the app lists the items Loadout installed that an `off` under
  `skillOverrides` hides (Loadout never recorded which keys it wrote, so any such key counts).
  After the user has seen the list, each moves to the cache and its key is deleted, as arch §4.5
  rule 7 did for parked skills.

Defaults, reversible (from the ROADMAP item, not asked again; say so in review if one should
change):

- On and off are saved in `config.json`, as an `off` list of `{ type, name }`; the disk is the
  result. So an off item and one deleted by hand differ: the second reads as missing. A build from
  before M15 refuses a config holding the key, as one from before M9 refuses `loadouts`.
- Only what Loadout installed. Content it didn't install, links included, keeps the
  `skillOverrides` switch, and the UI says that switch also hides a loadout's copy of that name.
- Agents get the switch, the same way and with no deny rule. A loadout's agent already replaces a
  global one of its name (S15), and its clash line says so.
- The cache is `<appData>/off/`, laid out as a loadout's folder is, with its own `receipts.json`.
- Switching an item off leaves what it requires switched on.
- Accepted: a session already running loses a switched-off skill's script (S15); Claude Code's
  `/skills` can't switch such an item back on; and a loadout prompt built bare while a global item
  was off is hidden once that item is switched on, until the next Sync or save (as M9.09).

- [ ] **M15.01 Off in the config, and the cache.** `config.json` gains optional `off`: `{ type, name
  }[]` (absent means none, so existing configs read unchanged; removing the last drops the key).
  `offDir(appData)` is `<appData>/off`, and `offCtx(ctx)` is an `InstallCtx` whose `dest` is
  `destFor(offDir, …)` with receipts at `<appData>/off/receipts.json`, as `loadoutCtx` is for a
  loadout. `offEntries()` returns each off item with what the cache holds for it: `cached` (a copy
  with its receipt) or `empty`. Library ops, schemas and the fake gain it.
  - Rules: none (arch §4.1, §4.5, amended by this task)
  - Depends: none
  - Done when: tests show a config without the key reading and saving byte for byte, one with it
    round-tripping, and `offEntries()` reporting a cached and an empty item; arch §4.1 lists the
    folder and the key.

- [ ] **M15.02 Switch off in core.** `planSwitch({ names, state: "off" })`: every name resolves first
  (RES-05), by its catalog winner, else by its receipt; NOT_FOUND for a name neither knows; REFUSED
  for content Loadout didn't install (no receipt, or a link), saying the override switch is the one
  for it; an item already off is `unchanged`. Each planned item holds its destination, its
  fingerprint and `requiredBy`: the switched-on items outside the batch whose requirements include
  it (`dependents`). `applySwitch`: REFUSED while any item's `requiredBy` isn't empty; STALE_PLAN
  when a destination changed since the plan; then, per item, the copy moves to the cache (a rename;
  across volumes copy, verify by manifest, delete, as `moveBack` does), replacing an older cached
  copy, its receipt moves to the cache's store with the dest rewritten, and the item joins `off`.
  If the config can't be saved, the copies and receipts move back. A copy edited since it was
  installed moves as it is. Library ops, schemas and the fake gain the pair.
  - Rules: none (arch §4.5, amended by this task)
  - Depends: M15.01
  - Done when: tests show a skill, a prompt and an agent each gone from the home and cached with
    its receipt, with no git process in the audit log; an edited copy's edits in the cache; each
    refusal; `requiredBy` filled, REFUSED, then applied once the batch holds the requiring items;
    STALE_PLAN; a move across volumes; and a failed config save leaving every item switched on.

- [ ] **M15.03 Switch on in core.** `planSwitch({ names, state: "on" })`: a name that isn't off is
  `unchanged`; each name's requirements that are off join the plan with `requiredBy` set. A cached
  item whose receipt's source is still its entry's (and whose local source is unchanged), or whose
  entry no catalog defines any more, is `reuse`: no fetch, no `ls-remote`. Any other is a `PlanItem`
  built as an install builds one, its preview against the cached copy (so `editedLocally` shows
  what a fresh copy would discard); an off item with nothing cached is one too, and NOT_FOUND when
  no catalog defines it. A home destination something else has taken since needs consent, as an
  unmanaged destination does. `applySwitch`: every check before the first effect (STALE_PLAN,
  REFUSED without consent); a `reuse` item's copy and receipt move back; a fresh one is installed
  and its cached copy and receipt are removed; each leaves `off`. One item's failure doesn't stop
  the rest, and it stays off.
  - Rules: none (arch §4.5, amended by this task)
  - Depends: M15.02
  - Done when: tests show a remote item switched on with no git process in the audit log and its
    edits intact; a repointed entry and a changed local source each planned as an install with a
    preview; an empty cache; an off requirement switched on with its `requiredBy`; a taken
    destination refused without consent and replaced with it; STALE_PLAN; and a failed item left
    off beside ones that succeeded.

- [ ] **M15.04 Install, Sync, uninstall and removing a catalog.** A global install whose closure holds
  an off item switches it on as M15.03 does (reused or fresh), marked `switchedOn` in the plan and
  the report, and installing an off item by name is switching it on; a loadout's build never looks
  at `off`. `planSync` doesn't target off items and never refreshes the cache; a target's
  requirement that is off is switched on and reported with the dependencies. `uninstall` of an off
  item removes its cached copy, its receipt and its `off` entry, and reports it as deleted.
  `removeCatalog({ purgeInstalls })` purges that catalog's cached copies and `off` entries with its
  installs. Switching an installed item's pin leaves an off one cached, to be found repointed when
  it is switched on.
  - Rules: none (arch §4.5, amended by this task)
  - Depends: M15.03
  - Done when: tests show an install and a Sync each switching an off requirement on and saying
    so; a Sync leaving an off item's cached copy at its old commit; a loadout built while a member
    is off globally, with `off` unchanged; an off item uninstalled; a purge emptying the cache of
    that catalog's items only; and a pin switch followed by switch on planned as an install.

- [ ] **M15.05 What the lists, loadouts and doctor read.** `list()` and `show()` read an off item as
  installed and off, from the cache's receipt, never as missing; `EntryRecord` says which off
  applies (the `off` list, or a `skillOverrides` key as today). The scan is unchanged: an off item
  isn't in `~/.claude`, so it isn't loadable there, a loadout's skill of its name has no clash and
  its prompt no namespace. A clash's `hidden` is left for a global skill off by override; an agent
  member named like a global agent is `replaces` (the session uses the member, S15), in place of
  `unknown`. Doctor warns of an off item with nothing cached, and of a cached copy `off` doesn't
  list. Arch §4.5 is rewritten around the new switch, keeping the rules that still govern the
  override for content Loadout didn't install; §4.6 gains the clash outcomes.
  - Rules: none (arch §4.5, §4.6, amended by this task)
  - Depends: M15.02
  - Done when: tests show an off entry's record; a loadout holding a skill, a prompt and an agent
    of an off item's names with no clash and the prompt built bare; `hidden` only under an
    override; `replaces` for an agent; both doctor warnings; and arch §4.5 and §4.6 say the above.

- [ ] **M15.06 Convert overrides in core.** `planConvertOverrides()` lists every item with a receipt,
  present in `~/.claude`, whose user-level override is `off`, each with the switched-on items that
  require it. `applyConvertOverrides(plan)` re-checks each; one that a switched-on item requires is
  left in place and reported with those items; the rest are switched off as M15.02 does, then their
  keys are deleted in one settings edit (arch §4.5 rule 2). If the settings can't be edited, the
  items stay switched off and the keys are reported as left. `name-only` and
  `user-invocable-only` are never touched. `setSkillState(…, "off")` refuses an item Loadout
  installed, pointing at the switch; `"on"` still deletes a key that was left.
  - Rules: none (arch §4.5, amended by this task)
  - Depends: M15.02
  - Done when: tests show an overridden skill and prompt converted, with `settings.json` changed
    only by the deleted keys; a required one left in place; a `name-only` key untouched; a settings
    file that can't be written; and an empty plan when nothing is overridden.

- [ ] **M15.07 The switch in the app.** In EntryList every installed, winning entry has the switch,
  agents too. Off plans first: when items require it, `ConfirmDialog` lists them with "Switch off
  these too" (a new plan holding them) and Cancel. On applies at once when every item is reused,
  and opens `InstallPreview` when one is a fresh install or needs consent. The toast names what
  moved and what was switched on with it, and says a session already open follows within seconds
  and loses a switched-off skill's scripts (S15), in place of `SESSION_TIMING`. EntryDetail says an
  off item isn't in `~/.claude` and that loadouts holding it still load it; UninstallControl says
  an off item's cached copy goes too. UnmanagedList keeps the override switch, and says it also
  hides a loadout's copy of that name. `clashText` and `clashShort` word `hidden` for the override
  alone and gain `replaces`.
  - Rules: none
  - Depends: M15.04, M15.05
  - Done when: tests against the fake show an agent's switch; the dialog, its Cancel and "Switch
    off these too"; on applied at once; on through the preview; each toast; the detail and
    uninstall wording for an off item; UnmanagedList's wording; and both clash lines.

- [ ] **M15.08 The conversion list at launch.** As ParkedSkills does: at startup the app plans the
  conversion and, when it lists anything, shows the items with one button that converts them; the
  ones left in place are named with the items that require them, and the list returns only while
  such items exist.
  - Rules: none
  - Depends: M15.06, M15.07
  - Done when: tests against the fake show no list when the plan is empty, the list and its button,
    the report of converted and left items, and the catalog reloaded afterwards.

- [ ] **M15.09 Off in the built app (manual).** In the `app:build` bundle, Finder-launched, the owner
  switches off a skill that a loadout holds: a new session from `loadout run <name>` runs it under
  its bare name, a plain `claude` session doesn't list it, and a session already open drops it
  within seconds. Then: switch it on with the network off; switch off a skill another requires and
  take both answers; switch an agent off and on; and, with an `off` key written by hand for an
  installed skill, relaunch and convert it, with `settings.json` otherwise unchanged.
  - Rules: none
  - Depends: M15.08
  - Done when: the owner's walk is recorded in PROGRESS.md and every problem found is a task or
    fixed.

---

## M16. Debug profiles for demos and troubleshooting

Exit: every M16 task checked; `npm run app:profile -- <dir>` seeds an empty folder from the demo
repos and opens the real app on it in a debug build, with every install state the app draws; `npm
run flows` drives the real app through every flow over WebDriver and passes; `npm run record --
<flow>` writes a video of the app's real window on the desktop that the owner judged fit for a
README; a release build holds none of it.

First planned 2026-11-18 as browser mode: the app in a browser over the real core through a bridge
host, driven and recorded by Playwright. M16.01 to M16.05 built it. Set aside 2026-11-19 (owner): it
needed a growing list of stand-ins (answers for the Tauri calls the UI makes, a Chromium font alias,
loading the core through Vite's module runner, path mapping next), each a place where the demo
differs from the app. M16.04 and M16.05 were reverted in 21254c3; S16, `@loadout/sandbox` and
`seedDemo` stay.

Decided 2026-11-19 (owner):

- The real app on a profile, in debug builds only, not a mode. A profile is a folder whose `home/`
  the app is launched with as `HOME`: S17 found its `.claude`, app data and fs scope all follow
  `HOME`, and so does the Keychain: a profile gets its own keychain in its home, and the app needs
  no change at all (the keychain was replaced on 2026-11-20 by a debug-only secrets file; see Defaults). Only the WebDriver plugin is debug-only, behind a Cargo feature (S17). Nothing
  is stood in for: the shipped WKWebView, git, Keychain and network.
- Remote states come from a real demo repo, `J-HernandezInzunza/loadout-demo` on GitHub (public):
  the team catalog in PR mode, with its skills, agent and prompt beside `library.yaml`, as the
  owner's own catalog is laid out (owner, 2026-11-19, over a Bitbucket catalog with sources in a
  second repo). No stubs, so a demo needs network, and Send edits back opens a real PR there.
- One command: `npm run app:profile -- <dir>` seeds the folder when it is empty, then runs `app:dev`
  on it.
- Flows drive the real app over WebDriver, and the same flow records (owner, over recording by
  hand): WebdriverIO's Tauri service with `tauri-plugin-wdio-webdriver`, the WebDriver server
  embedded in debug builds, which its docs list as supported on macOS. Unverified here, so S17 comes
  first. WebDriver records nothing, so a recording is a screen capture of the app's window on the
  desktop, which brings the real frame and shadow.

Defaults, reversible (say so in review if one should change):

- A profile's tokens are in `<dir>/secrets.json` (owner-only), which a debug build launched on the
  profile reads and writes instead of the Keychain (owner, 2026-11-20, replacing a keychain of the
  profile's own with its password beside it: on macOS 26, CI's runner, a moved `HOME` can't have a
  keychain that is both its default and unlockable). Release builds compile that path out. Flows no
  longer exercise the app's Keychain code, which stays unit-tested in Rust.
- The launcher sets `HOME` for the app's process only: cargo, rustup and npm keep the real one.
- `release-notes`'s source lives on the repo's `demo-stale` branch, which the seed resets to the
  `demo-stale-v1` tag before installing and moves to `demo-stale-v2` after: a force push to the demo
  repo, with the owner's git credentials, on every seed, and no new commits.
- The seed doesn't connect GitHub, having no token to give: connecting once in the app is a demo's
  first step, and the profile's secrets file keeps it. Flows take a token from an owner-only,
  git-ignored file, filled once by `npm run flows:connect` through the core's device flow (owner,
  2026-11-19: once, through Loadout's own OAuth app).
- A flow that opens a PR on a demo repo closes it before it ends, so the repos don't fill up.
- Seeding runs the core under plain Node, with the Node host over the profile. `seedDemo` keeps its
  content and is still tested hermetically: the sandbox maps the demo repos' URLs to local bare repos.

- [x] **M16.01 Spike: screencast on this app.** Record the current read-only screens (the dev build
  over the in-memory fake, `mockIPC` answering plugin calls in a plain browser) at 1100×760 with the
  cursor, click highlights and one chapter card. Compare `page.screencast`'s WebM with its JPEG frames
  piped to ffmpeg as H.264, for legible text in the catalog list and in a diff. Check whether the
  screencast works on Playwright's WebKit (closer to the app's WKWebView) or only on Chromium, and
  whether `mockIPC` covers every plugin call the UI makes. With the app in an iframe on a larger
  page, check that the cursor, click highlights and chapter cards still land on the right elements
  and that a modal's backdrop stays inside the iframe. Record it as S16 in `docs/spec/spikes.md`.
  - Rules: none (spike)
  - Depends: none
  - Done when: S16 records the encoder chosen (and whether ffmpeg is needed, from where), the
    browser for verifying and for recording, file sizes for a one-minute flow, the plugin calls
    `mockIPC` can't answer, and whether the in-page frame works or the ffmpeg fallback is needed;
    the owner judged the chosen encoder's output legible.

- [x] **M16.02 The sandbox outside Vitest.** Move the path confinement in `packages/core/test/
  sandbox.ts`, the git harness's remotes and the API stub's server into code that runs in plain
  Node, with clean-up passed in instead of `onTestFinished`; the test helpers become thin wrappers
  over it. Nothing it contains may reach a release build.
  - Rules: none (tooling)
  - Depends: none
  - Done when: every existing test passes unchanged in substance, and a Node script (no Vitest)
    creates a sandbox, a remote and the stub, then removes them all.

- [x] **M16.03 A seeded sandbox.** `seedDemo(sandbox)` registers a local `personal` catalog and a
  remote `team` catalog (`bitbucket.org/acme/catalog`, PR mode), and installs through the real core
  so receipts are real. Then it edits one copy (drifted), copies one in by hand (unmanaged), moves
  one source ahead (stale), switches one off, pins one name, and connects a GitHub account through
  the stub. Names and descriptions read as real content, since recordings show them.
  - Rules: none (tooling)
  - Depends: M16.02
  - Done when: a Node test seeds a sandbox and `list` and `show` report every one of those states.

- [x] **M16.04 The bridge host (reverted in 21254c3).** `createBridgeHost(base)` implements `Host` in the browser with
  one POST per call; bytes travel as base64, an `AbortSignal` aborts the request, and a rejection
  keeps its `code` (`ENOENT`, `EXDEV`, `AbortError`, `TimeoutError`). A Vite plugin, applied only in
  browser mode, answers those calls with the sandbox's Node host and serves `POST /__demo/reset`,
  which replaces the sandbox with a freshly seeded one. It listens on loopback only, and a path
  outside the sandbox root is refused.
  - Rules: none (tooling)
  - Depends: M16.03
  - Done when: tests round-trip every `Host` method through the plugin's handler, show each error
    code kept, a path outside the root refused, and reset giving back the seeded state.

- [x] **M16.05 Browser mode (reverted in 21254c3).** `npm run demo` (`vite --mode browser`) loads `src/main.browser.ts`:
  `createLibrary` over the bridge host, `apiBases` pointing at the stub, and `mockIPC` for the
  plugin calls, recording opener calls on the page. `main.ts` and release builds don't import it.
  - Rules: none (tooling)
  - Depends: M16.01, M16.04
  - Done when: the app opens in a browser on the seeded sandbox, an install and a remove change the
    sandbox's files, and a test fails if the release bundle (`vite build`) contains the bridge or
    the sandbox code.

- [x] **M16.06 Spike: drive the real app on macOS.** In a debug build with `tauri-plugin-wdio-webdriver`
  (registered under `cfg(debug_assertions)`), drive the app from WebdriverIO's Tauri service: find
  elements by role and label, click, type, open and close a modal, read the window's rect, take a
  screenshot. Then record it: capture the screen around the window (window, shadow and a margin of
  desktop) with ffmpeg's avfoundation input while a script runs, and compare ways to show a cursor
  (WebDriver's pointer actions, a cursor drawn in the page, the system cursor moved to each target)
  and to show a chapter card. Note the macOS permissions each needs (Screen Recording,
  Accessibility, Keychain prompts for a debug binary), whether a release build is free of the plugin,
  and what can't be driven (the native file dialog, Finder). Record it as S17 in `docs/spec/spikes.md`.
  - Rules: none (spike)
  - Depends: none
  - Done when: S17 records whether WebDriver drives this app on macOS and what it can't do, the
    capture command and its output, the cursor and chapter-card approach chosen, the permissions, and
    the release build checked free of the plugin; the owner watched a recording and judged the
    approach worth building on.

- [x] **M16.07 The core under plain Node.** `LibraryError` declares its fields instead of using
  parameter properties (the only non-erasable syntax in the repo), and `tsconfig.base.json` sets
  `erasableSyntaxOnly`, so Node's type stripping runs every package and a script can use the core with
  no loader. The plain-node script imports `@loadout/sandbox`'s index again.
  - Rules: none (tooling)
  - Depends: none
  - Done when: `npm run check` passes with the flag on, and the plain-node test passes importing the
    index.

- [x] **M16.08 The demo repo.** `tools/demo-repo.ts <dir>` writes the team content from `seedDemo`'s
  lists into a local repo: on `main`, `library.yaml` and every team entry, sources pointing into the
  repo itself; the `demo-stale-v1` tag on that commit and `demo-stale-v2` one commit on, changing
  `release-notes`; `demo-stale` at v1. Then it's created on GitHub and pushed (owner OK'd `gh`).
  - Rules: none (tooling)
  - Depends: M16.07
  - Done when: the repo holds that content, and registering it as a catalog in a scratch home lists
    every team entry.

- [x] **M16.09 A profile's home and keychain.** `tools/profile.ts init <dir>` makes `<dir>/home` with
  its own login keychain, made that home's default; `tools/profile.ts open <dir>` unlocks it and runs
  the built debug app with `HOME=<dir>/home`. No app change.
  - Rules: none (tooling)
  - Depends: M16.06
  - Done when: an app opened on a profile writes only under `<dir>/home`, and the real default
    keychain, search list and Loadout items are unchanged afterwards (checked before and after).

- [x] **M16.10 Seeding a profile.** `seedDemo` takes a Node host over the profile and the demo repo's
  URL instead of a sandbox and the API stub, and keeps its states: drifted, unmanaged, stale (the
  `demo-stale` reset and push), switched off and pinned, with GitHub left to connect in the app.
  `npm run app:profile -- <dir>` builds the debug app, makes and seeds `<dir>` when it is empty (with
  a git identity in its home, for commits), then opens the app on it (M16.09). The seed test keeps running against a local bare repo at the same URL.
  - Rules: none (tooling)
  - Depends: M16.07, M16.08, M16.09
  - Done when: from an empty folder the command opens the app on the seeded machine showing every
    state, the demo repo untouched apart from `demo-stale`; the owner walked it.

- [x] **M16.11 The first flows.** WebdriverIO specs in `apps/desktop/flows/`, one file per workflow;
  `npm run flows` builds the debug app once and runs each flow on a freshly seeded copy of a
  connected profile. Two flows: install a skill from the catalog, through its preview; and an
  installed copy on its entry page: Send edits back on the drifted copy (its modal, the diff, a real
  PR on the demo repo, closed after) and Remove (its modal, the files gone).
  - Rules: none (tooling)
  - Depends: M16.06, M16.10
  - Done when: both flows pass twice in a row, and the release build is checked free of the
    WebDriver plugin.

- [x] **M16.12 Recording.** `npm run record -- <flow>` runs one flow at recording pace while the
  capture S17 chose films the app's window on the desktop, with the cursor and chapter cards S17
  chose and S16's encoder (H.264), written to `apps/desktop/demo/out/<flow>` (git-ignored). Add a
  "Profiles, flows and recordings" section to CONTRIBUTING.md: seeding a profile, connecting GitHub
  once, running and recording flows, the permissions to grant, and troubleshooting by copying
  someone's `config.json` and `.claude` into a profile.
  - Rules: none (tooling)
  - Depends: M16.11
  - Done when: both flows record; the owner watched both and judged them fit for a README.

- [x] **M16.13 The skill.** A project skill, tracked at `.claude/skills/`, that runs or records a named
  flow, or writes a new flow from steps the user describes.
  - Rules: none (tooling)
  - Depends: M16.12
  - Done when: the skill wrote a flow from described steps that passes, and recorded it; its runs are
    in PROGRESS.md.

---

Roadmap (not planned): `docs/ROADMAP.md`.
