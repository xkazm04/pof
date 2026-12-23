# State Management, Persistence, and API Patterns

> **Removed 2026-12-22.** The module, navigation, character blueprint, loot tuning, encounter draft, item genome,
> HUD design and deep-eval stores, `useCRUD` and `useIsMounted` were deleted with the module UI (step A3a of the
> [descope plan](pipelines-descope-plan.md)). Their tables and routes stay where a section below still names them.

How PoF stores client-side state, persists it to SQLite, and communicates between
server and client through a uniform API envelope.

---

## Key Files

| File | Purpose |
|------|---------|
| `src/stores/projectStore.ts` | Active project config, dynamic scan context, recent-projects list |
| `src/stores/activeGameStore.ts` | The game the Floor Plan and the lab show |
| `src/lib/project-progress-db.ts` | The one owner of the `project_progress` row |
| `src/components/cli/store/cliPanelStore.ts` | Terminal sessions, tab order, inline-height preference |
| `src/services/projectTransition.ts` | The one project-flip owner: enumerated triggers + ordered outgoing-project teardown |
| `src/lib/db.ts` | `getDb()` singleton — creates `~/.pof/pof.db`, WAL, all DDL |
| `src/lib/catalog-db.ts` | `catalog_lifecycle` + `catalog_entities` table helpers (pattern representative) |
| `src/lib/pipeline-artifacts-db.ts` | `pipeline_artifacts` + `pipeline_artifact_revisions` table helpers |
| `src/lib/visual-verification-db.ts` | `visual_verifications` table helpers |
| `src/types/api.ts` | `ApiResponse<T>` discriminated-union envelope type |
| `src/lib/api-utils.ts` | `apiSuccess`, `apiError`, `respondFromResult` (Result→envelope), `withRoute` (route try/catch wrapper), `apiFetch`, `tryApiFetch` |
| `src/types/result.ts` | `Result<T, E>` type + constructors |
| `src/lib/constants.ts` | `getAppOrigin`, `getOriginFromRequest`, `UI_TIMEOUTS` |
| `next.config.ts` | `serverExternalPackages: ['better-sqlite3']` |

---

## How It Works

### 1. Zustand Store Layer

The persisted stores use `zustand/middleware`'s `persist` with `createJSONStorage(() => localStorage)`.
Each store has a `partialize` selector that explicitly controls what reaches localStorage.

#### Module progress (server only)

No client store holds checklist progress any more. The server keeps it, and `POST /api/checklist/complete` is how a CLI
run marks an item done.

**Completion ledger.** A checklist tick records THAT an item is done, never WHEN, so it cannot drive a velocity. The
row therefore also holds a stamp per done item (`completed_json`, schema 5; pure helpers in
`src/lib/roadmap/completion-ledger.ts`). A save unions the sent ledger with the stored one (`mergeLedgers`, earliest
stamp wins) and prunes it to done items. `/api/checklist/complete` stamps `Date.now()` on a completion; an item
already done keeps its first stamp or stays undated.

**One progress ledger (`src/lib/project-progress-db.ts`).** The only owner of the `project_progress` row;
`/api/project-progress`, `/api/checklist/complete` and `/api/recent-projects` are thin callers. The row id
is `progressRowId(path) = sha256(normalizeProjectId(path)).slice(0,16)` — equal to the old per-route hash for
every canonical spelling (no row is re-keyed), while `C:/x/PoF/` and `c:\x\pof` now share one row. A row
stored under the legacy hash of a non-canonical spelling (`legacyProgressRowId`) is still returned for that
spelling: `readProgress` projects it in, the next write copies it into the canonical row and records its id in
`folded_json` so it folds exactly once. The fold is lossless (a `true` is never overwritten by `false`,
earliest stamp wins) and the legacy row is never deleted or rewritten. A stored blob that no longer parses
counts as empty in the merge; its text is copied to `project_progress_damaged` and logged before the save. `saveProgress` is the one merge
(per-key checklist, orphan-key migration on every write, ledger union, keep-or-replace for
health/verification/history); `markComplete` is the CLI's dated mark. The switcher's % is
`countAllChecklists` over `readProgress` (declared items only); `recent_projects.checklist_json` is only the
fallback for a project with no progress row. The health engine (`computeProjectHealth(..., ledger, now)`)
derives weekly velocity, the burn-up and milestone ETAs from these stamps only; done items without a stamp
are reported as `velocitySample.undated`, never bucketed, and with no dated completion `avgVelocity` and
every `predictedDate` are `null`. No series is simulated (the former seeded RNG is gone).

#### `useProjectStore` (`src/stores/projectStore.ts`)

Owns project identity (`projectName`, `projectPath`, `ueVersion`, `isSetupComplete`, `isNewProject`,
`setupStep`), the `dynamicContext` scan cache (5-minute freshness: `SCAN_CACHE_MS`),
transient scan runtime state (`isScanning`, `scanError`), and `recentProjects`.

Persisted keys (via `partialize`):
`projectName`, `projectPath`, `ueVersion`, `isSetupComplete`, `isNewProject`, `setupStep`,
`dynamicContext`, `scannedPath`.

**`isScanning`, `scanError`, and `recentProjects` are not persisted** — `recentProjects` is always
re-fetched from SQLite; `isScanning`/`scanError` are transient runtime state that must not survive
a reload.

The store has one reader today, `src/components/layout-lab/NewHome.tsx`. The setup and switch screens that called the
actions below are gone.

`completeSetup` auto-saves to recents and then branches: new projects call
`saveModuleProgress`, existing ones call `loadModuleProgress` — both delegated to the bridge.

`switchProject` saves the current project to recents, hands the outgoing-project teardown to the
flip owner (`transitionProject({ kind: 'switch' })`, section 2b), touches the target's
`last_opened_at` in SQLite, restores target state, then calls `loadModuleProgress` for the target.
`resetProject(trigger = 'new' | 'delete')` runs the same teardown before clearing the identity. The
store does not import the CLI panel store or any other per-project cache.

The store registers itself at module scope:
```ts
registerProjectStore(useProjectStore);
```

#### `useCLIPanelStore` (`src/components/cli/store/cliPanelStore.ts`)

Owns terminal session objects, `tabOrder`, `activeTabId`, `maximizedTabId`, and
`inlineTerminalHeight`.

Persisted keys (via `partialize`):
`sessions`, `tabOrder`, `activeTabId`, `maximizedTabId`, `inlineTerminalHeight`.

**Custom `merge` resets transient session fields on rehydration**: after each page
reload, every persisted session has `isRunning`, `lastTaskSuccess` and `currentTaskId` reset to
`false`/`null` (no run is observed by a fresh page — without this, a session stuck in
`isRunning: true` would prevent any new dispatches), and the run-door fields `runPhase`/`runSeq`
to `'idle'`/`0`. **`currentExecutionId` is kept**: it names the server execution the session's run
lives in, which survives a reload (cli-service keeps it in a `globalThis` map, running up to 100 min
and replayable for 1 h after it ends).

**No screen starts a run in this store today**: the terminal that called `beginRun`, `settleRun` and `endRun` was
removed. `useLeaveGuard` and the project teardown still read it.

`createSession` enforces a soft cap of `MAX_SESSIONS = 8`. At cap, the least-recently-
active **idle** session is reused. Running sessions are never clobbered.

#### `useLabPipelineStore` (`src/components/layout-lab/labPipelineStore.ts`)

The `/layout` lab's per-step artifacts under the `pof-lab-pipeline` key. Its persist options live in
`src/components/layout-lab/labPipelinePersistence.ts` (`labPersistOptions`). **It persists the
OUTBOX, not the in-memory map:** server rows are re-fetched and re-hydrated whenever an entity is
opened, so `partialize` (`outboxOf`) writes every step EXCEPT one proven, by a server observation in
this session, to be an exact copy of the row just observed — `done`, `ueAssets` and `data`
INCLUDING the local-only `genHistory` canonically equal, no `error`, no `syncError` (`_provenance`
is excluded: the server stamps it on every write). `hydrateEntity`, `refreshEntity` and
`adoptServer` record each observation (`observeServerRow`); the proof is a `WeakMap` keyed by the
artifact object, so any later write un-proves the step, a rehydrated (or legacy full-mirror) blob is
unproven until a hydrate proves it, and neither the in-memory nor the persisted shape changes. Do
not swap in `isServerDerived` as the admission rule: it is true for an adopt that kept local
`genHistory`, for a never-synced produce whose `syncError` a newer server row cleared, and for
drifted content — all local-only work. The storage adapter (`quotaSafeLocalStorage`) never throws:
a refused write (quota) used to escape `set()` and skip the produce write-through; it is now
recorded in the non-persisted `persistError` and shown as one line in `ProduceLogPanel`.
A failure MARKER (`done: false`, `data: {}`, `error`) holds no content: `stepRecord.ts` is the one
decoder of the record for the store and every reader (`contentOf`, `hasUnsyncedLocalWork`,
`isServerDerived`, `adoptOnto`). Hydrate/refresh adopt the server row onto a marker keeping
`error`/`errorAt` (so it stays in the outbox — an `error` is never a proven copy), and a refresh
never reports a marker as local work or stamps it `SERVER_MISSING_REASON`. Shape and version unchanged.

#### `useCatalogStore` (`src/stores/catalogStore.ts`) — seed provenance

The lab's catalog entities under the `pof-catalog` key. **A persisted copy never shadows a code seed
by default:** it used to mirror all ~503 seeded entities and let every persisted copy win forever,
so a seed correction (Vael crit ×2.5, bestiary loot links 5→14) never reached a returning browser
and the lab previewed/graded content the server (`seededEntities`) no longer holds. `partialize`
(`persistableSeedState`, `src/lib/catalog/seedSync.ts`) writes only entities NOT byte-equal to
their code seed (server overlays, edits, `user-<slug>` rows) plus `seedHashes` (`catalog/id` → the
content hash of the seed each copy was written against; overlays `lifecycle`/`ueAssets`/
`lastTestResult`/`lastVerifiedAt` excluded) and the drafts. `merge` runs `planSeedMerge` per
entity in `canonSync`'s closed vocabulary: `fresh`/`follow` (untouched → code content, overlays
kept), `edited` (kept, silent), `conflict`/`unrecorded` (kept, ask), `local` (kept), `orphaned`
(untouched retired seed removed, edited one kept; both reported). Asking findings land in the
non-persisted `seedDrift` and render as `SeedDriftNotice` atop `CatalogTree`, answered in bulk by
`adoptShippedSeeds` (code wins, overlays kept) or `keepMine` (records the current seed hash, so the
copy reads `edited` until the code moves again). **Persist version stays 0** — no bump, no
`migrate`: a blob without `seedHashes` IS the legacy case (`unrecorded`, never auto-overwritten),
and zustand 5 discards a version-mismatched blob that has no `migrate`, so a bump would make a
revert silently drop local rows and browser-only drafts.

#### Text the owner has not sent

`src/hooks/useUnsent.ts` is `useState` for something typed and not sent. The value is kept in sessionStorage under a name
the caller gives, so another screen, a reload or a crash does not lose it, and it is dropped when it is changed back,
saved or cancelled. A copy typed over another starting value is not shown. Users: the direction of a production step
(`CliProduce`, one per catalog, entity and step through `steps/shared/stepPlace.ts`), a canon rule in the editor, and in
Studio the message of each thread and the name of a new one. The Matrix keeps its filter the same way, one per catalog.
`useHasUnsent` tells which names hold text, so the button that leads back to it can say so. The Hall
(`hall/hallMemory.ts`), the Night, Decisions and Art rooms (`cockpitDraft.ts`) and a casting round keep their own.

### 2. Project-flip owner (`src/services/projectTransition.ts`)

Everything that must happen to the OUTGOING project when the open project changes lives in one
ordered list, `TEARDOWN_STEPS`, run by `transitionProject({ kind, projectPath })`:
`clear-cli-sessions` → `cancel-open-session-log` (fire-and-forget) → `clear-activity-feed`.

- **Triggers** are enumerated: `PROJECT_FLIP_TRIGGERS = ['switch', 'new', 'delete']`. Each runs the
  full list. A caller uses the store action only; it never clears a cache itself.
- **Recorded exclusion**: `PROJECT_FLIP_EXCLUSIONS = ['rename']`. Rename changes `projectName`
  only and never rewrites `projectPath` (no folder moves on disk), so it runs no teardown.
- **Placement**: the owner sits below both the identity store (`projectStore` calls it) and the
  caches (it imports `cliPanelStore` and `activityFeedStore`).
- **Isolation**: each step runs in its own try/catch. A throwing step is reported through
  `logger.warn` and the flip still completes. The steps are done when `transitionProject`
  returns, so the caller can set the new identity at once.
- **Checklist progress** is not a client cache any more: the module store went on 2026-12-22 and the
  bridge to it on 2026-12-23. `project_progress` is written by `/api/checklist/complete` and
  `/api/project-progress`, and the recent list counts from it.
- **Adding a per-project cache** means adding one entry to `TEARDOWN_STEPS`. The activity feed is
  on the list because its events carry Fix prompts written for the project that was open.

---

### 3. SQLite Persistence Layer

**Single instance** at `~/.pof/pof.db` managed by `getDb()` in `src/lib/db.ts`. The singleton
is module-scoped (`let db: Database.Database | null`). On first call it: creates the `.pof/`
directory if missing, opens the database, sets `PRAGMA journal_mode = WAL`, then runs all `CREATE
TABLE IF NOT EXISTS` DDL (plus inline column-migration `ALTER TABLE` guards for schema evolution).
A database behind `SCHEMA_VERSION` is upgraded in one `BEGIN IMMEDIATE` transaction that re-reads
`user_version` under the lock, so two processes that open it at once upgrade it once and a failed
upgrade leaves the file as it was.

**Two migration shapes, in this order.** Prefer **additive**: a `PRAGMA table_info(...)` probe plus
`ALTER TABLE ... ADD COLUMN` for a new nullable column (the pattern used throughout `*-db.ts`). A store
that owns its table calls `addMissingColumns(db, table, { name: declaration })` from `src/lib/db-utils.ts`,
which looks again under the write lock, so two processes can not both add the column.

**Reading a JSON column.** Never `JSON.parse` a cell inside `rows.map`: one damaged row would take the whole
list. `parseJsonColumn(raw, fallback, where)` (`src/lib/db-utils.ts`) reads a damaged cell, or JSON of another
kind than the fallback, as the fallback and logs the table, row and column. In SQL, guard `json_extract` and
`json_type` with `json_valid`: they fail the whole statement on one bad cell. Where an empty value would read
as good news (an AI test without steps, an artifact's verdict), show the row as an error instead, and where a
save would write over the damaged text, keep the text first (`project_progress_damaged`).
SQLite cannot alter a `CHECK` constraint or drop `NOT NULL` in place, so widening either needs a
**table rebuild** — create the new shape under a `__rebuild` suffix, copy every row, count the copy
against the original *inside the same transaction* (a mismatch throws and rolls back, leaving the old
table untouched), then drop and rename. Gate it on the stored DDL from `sqlite_master` so a second
run is a no-op, and suspend `PRAGMA foreign_keys` around it (never inside the transaction — SQLite
ignores the change there). `migrateFindingsTable` in `game-director-db.ts` and
`migrateOccurrencesTable` in `regression-tracker.ts` are the reference implementations; both keep one
parameterised `CREATE TABLE` string so the rebuild cannot drift from the bootstrap DDL.

**`better-sqlite3` is externalized** in `next.config.ts`:
```ts
serverExternalPackages: ['better-sqlite3']
```
This tells Next.js not to bundle it — it is loaded natively by Node at runtime only (never in
the browser or edge runtime).

**Core tables created in `db.ts`** (partial list):

| Table | Purpose |
|-------|---------|
| `settings` | Key/value app settings |
| `feature_matrix` | Per-module/feature implementation status + quality scores. Every row carries `source` (`review` = CLI review import · `verify` = UE5 auto-verify · `fix` = CLI fix PATCH · `seed` · `unknown` for legacy rows) and `last_reviewed_at`, stamped by every write path — the compliance engine reads these as evidence provenance, and a PATCH stamps `last_reviewed_at = now` + `source='fix'` (a dated but weaker-class assertion, since the actor that made the change is the one reporting it). `reviewedAt` on import is validated as ISO-8601 before any write. Under a named project an owned row SHADOWS its legacy (`''`) twin on read (`shadowedScopeSql` in `getFeaturesByModule`/`getFeatureSummary`/`getAllFeatureStatuses`/`getAllModuleAggregates`): nothing is deleted, an unscoped read and `getProjectScopeReport` still see the twin. `upsertFeatures` adopts a legacy row only when the project owns none (adopting beside an owned row violated the `(project_id, module_id, feature_name)` key). CLI callbacks into project-scoped routes stamp the run's project: feature-review/feature-fix `staticFields` carry `projectId: normalizeProjectId(ctx.projectPath)`, and `cli-callback-scope-guard.test.ts` fails any descriptor whose route uses `normalizeProjectId`/`projectScopeSql`/`isInProjectScope` without `projectId`/`projectPath`. |
| `review_snapshots` | Point-in-time module health snapshots for trending. Captured only when a write actually changed rows; an identical-timestamp re-capture updates the row in place; retention bounded to 200/module (module-scoped prune, so a quiet module never loses its only point). `getReviewHistory` returns the RECENT window. Each point also carries `feature_states` (schema 6; nullable JSON `[{featureName, status, quality, source}]`, counted with the matrix's shadowed scope so an owned row hides its legacy twin); `getLatestReviewDelta` diffs the newest pair through `src/lib/feature-review-delta.ts` (missing < partial < implemented < improved; unknown -> X is `assessed`, X -> unknown is `cleared`) and the per-module history route returns it as `delta`, or `measured: false` with a reason when either side predates the column. |
| `eval_findings` | Module Scan findings. `resolved_at` (nullable, schema 4 — `SCHEMA_VERSION` bumped so existing DBs gain it) is the durable resolution: `PATCH /api/module-scan/import {moduleId, ids, resolved}` stamps or clears it (undo), and unknown ids come back in `missing`. `pass` is one of `EVAL_PASS_VOCABULARY` (`module-eval-prompts.ts`, the keys of `PASS_LABELS` — the only pass list; the route's zod enums, `ScanFinding.pass` and the callback hint derive from it). db.ts still creates the older 3-pass `CHECK`, so the POST first runs `ensureEvalFindingsPassVocabulary` (`src/lib/evaluator/scan-findings-db.ts`, once per connection): a count-verified rebuild of the stored DDL with only the pass `CHECK` widened, which also re-creates the table's indexes/triggers (`DROP TABLE` drops them). `module_scans.finding_count` counts rows actually stored — `INSERT OR IGNORE` swallows a `CHECK` violation silently. |
| `module_scans` | One row per Module Scan run, **including a clean one** (`finding_count 0`), written in the same transaction as its findings: `scan_id`, `module_id`, `passes_json` (every pass the scan RAN, from the callback's `passes` staticField — any `EvalPass`, so the 4-pass default incl. ground-truth is accepted), `created_at`. `GET ?view=delta` reconciles the newest scan against the findings still unresolved before it with the pure `reconcileScan` (`src/lib/evaluator/scan-reconcile.ts`): new / persisting / cleared / notRescanned — a pass that did not run clears nothing. |
| `build_history` | Headless UBT build records |
| `recent_projects` | Project switcher history. The listed % is counted from the project's `project_progress` row (see the progress ledger above); its own `checklist_json` snapshot is only the fallback when no row exists. A new path takes `progressRowId` as its id; an already-listed path keeps its id. |
| `project_progress` | Full module state (checklist/health/verification/history) per project, keyed by `progressRowId`. Schema 5 added `completed_json` (the completion ledger, `{module: {item: epoch ms}}`) and `folded_json` (legacy non-canonical row ids already folded in) — additive, defaults `'{}'`/`'[]'`. Owned by `src/lib/project-progress-db.ts`. |
| `session_log` | Audit trail linking CLI sessions to modules and projects |
| `request_log` | Idempotency-key replay detection for import/mutation routes |
| `session_analytics` | Per-CLI-session prompt/outcome telemetry (`/api/session-analytics`). The CLI hook that wrote it is gone, so no new rows arrive. `completed_at` is stored as ISO UTC; reporting periods are cut from it by one authority (see the note below). |
| `telemetry_snapshots` | Genre-evolution signal snapshots |
| `genre_suggestions` | Detected sub-genre suggestions (pending/accepted/dismissed) |
| `checklist_metadata` | Per-item priority and notes |
| `milestone_deadlines` | User-set target dates for deliverables |

> **Reporting windows.** Every "which day / week / month is this row" decision for the session
> ledger goes through `src/lib/analytics/report-window.ts`: `reportZone()` is the single declared
> accessor (the server process's resolved Intl zone = the operator's calendar in this single-user
> desktop app), and `dayKey` / `monthKey` / `weekKey` / `weekWindow` take the zone explicitly.
> Windows are half-open `[start, end)` cut at zone midnight (DST-safe), weeks are Monday-first, and
> calendar arithmetic runs on keys. The spend ledger is its reader today; tests pin an explicit zone.

> `session_analytics` / `telemetry_snapshots` / `genre_suggestions` were previously
> bootstrapped divergently (an unguarded per-call `CREATE TABLE` in `session-analytics-db.ts`
> and a memoized `initialized` flag in `telemetry-db.ts`). Their DDL now lives here; the
> consumer modules keep only the lightweight `ensureTables()` → `getDb()` guard shared with
> `session-log-db.ts`.

**`*-db.ts` pattern**: domain-specific helpers (e.g. `catalog-db.ts`, `pipeline-artifacts-db.ts`,
`visual-verification-db.ts`) call `getDb()` and run `CREATE TABLE IF NOT EXISTS` in a local
`ensureTable()` guard before every operation. They own row mapping (`rowToArtifact`, `rowToLifecycle`,
etc.) and expose typed CRUD functions. No ORM — raw prepared statements throughout.

**`catalog_entities`** (`src/lib/catalog-db.ts`, same `ensureTable()` guard) is the durable record
of a **user-created** catalog entity — keyed `(catalog_id, entity_id)` with `data` (the whole
`StoredCatalogEntity` as JSON), `source` (`'user' | 'one-shot' | 'ingest'`), `created_at` and `updated_at`.
An `'ingest'` row carries `entity.provenance` (`EntityProvenance`: source game, project, file, row and a
**per-row licence note**) — written by the legacy-game ingest chassis (`src/lib/catalog/ingest/`, see
`docs/research/legacy-game-ingest-spec.md`). **The payload must be JSON-safe:** `upsertEntity` stringifies it,
and a React component or `Map` survives as a hollow `{}` that still passes every presence check
(`ArchetypeConfig.icon` did exactly this until it became `iconKey` + `ARCHETYPE_ICONS`, 2026-09-22). `jsonUnsafeKeys`
(`src/lib/catalog/entityPayload.ts`) names such keys in a `logger.error` at the write. The route's accepted-source list is DERIVED from the union
(an exhaustive `Record<CatalogEntitySource, …>`), so widening the type cannot leave the API rejecting it.
Before it, the one-shot flow created a `draft-<catalog>-<ts>` entity in the browser store
(`catalogStore.addDraft`, persisted to `localStorage`) while writing its ~11 pipeline artifacts to
SQLite, so the server could never resolve the entity again: `seededEntities` missed it,
`listEntitySummaries` omitted it, the server `CheckerContext.has()` said false, and the
static-verify resolver returned `null` — **an L2 static gate could never run for user-created
content, so absence read as exemption.** `seededEntities` (`src/lib/catalog/seed.ts`) now returns
the **union** of the code seeds and these rows, with one-directional precedence: a persisted row
can never shadow a code seed (the walker, the drain and the judge all resolve the reviewed,
version-controlled definition), and a colliding id is reported by `entityCollisions` + a one-time
`logger.warn` rather than silently merged. Writes go through `POST /api/catalog-entities` (never a
direct client DB write, and a code-seed id is refused 409); the browser store is the cache, and a
draft the server did not accept is flagged `browserOnly` and rendered `BROWSER-ONLY` in the catalog
tree. `deleteEntity` returns the real `changes()` count, and the lab's discard calls
`DELETE /api/pipeline-artifacts` first so a discarded entity leaves no orphaned artifact rows. The
entity's `catalog_lifecycle` row goes with it once no code seed and no artifact is left under that id.
Reads use an explicit column list (never `SELECT *`).
**The lab reads these rows back.** `usePersistedEntityHydration` (mounted in `LayoutLab`) calls
`GET /api/catalog-entities?all=1` once and merges the rows into the draft cache through the pure
`mergePersistedDrafts` (`src/lib/catalog/persistedHydration.ts`): a row never shadows a code seed,
a server row replaces a stale cached copy, and a browser-only draft the server does not know is kept.
Before it, the store's "cache of `catalog_entities`" was filled only by the same browser session's
`addDraft`, so a persisted entity from anywhere else was gate-resolvable and invisible. A failed read is kept
in `usePersistedEntityRead` and stated with Retry by `SavedEntitiesNotice` (beside the tree and in the Matrix):
a game without code seeds has only these rows, and an unread list is not an empty one. An `ingest`
row renders an **INGEST** tag in the tree with its provenance and licence note in the tooltip.

**`reference_wrappers` + `reference_ingest_runs`** (`src/lib/catalog/reference/wrappers-db.ts`,
injected `db` handle) hold ingested reference-game rows for the `/diablo` loop: each wrapper keeps
the RAW source record (`raw`, `raw_hash`, the reading `technique`) apart from its current projection
into a catalog entity (`projection`, `projection_hash`, `mapping_version`), so a mapping adjustment is
a counted re-projection rather than a re-read. `upsertWrappers` reports `created / rawChanged /
reprojected / unchanged` (the projection hash ignores `provenance.ingestedAt`, so an identical re-run
is `unchanged`); every run's summary (coverage, gaps, undecoded sentinels, unresolved links) is kept in
`reference_ingest_runs`. Promotion into `catalog_entities` (`source: 'ingest'`) is selective and refuses a
JSON-unsafe payload. The raw values are another studio's design data and live only in the local DB,
never in the repo. Consumers that need the reference's NUMBERS read the wrapper's `raw` row, not a
produced step artifact (a produced Stat Block's inner shape is unconstrained — /diablo W07 found 3
`damage` shapes in 5 rows): `reference/playerScale.ts` converts a monster's raw HP/damage/resistance to
PoF's scale through two named player anchors (hits-to-kill preserved both ways, a loss grade per field)
for the UE stat rows `scripts/diablo/stats.ts` writes, and `reference/behaviourScale.ts` derives each monster's walk speed and attack cadence from its animation frames plus its AI routine (engine-derived laws parsed from the diablo1 canon; an unmodelled routine is refused), applied as the per-entity `MoveSpeedOverride`/`AttackCooldownOverride` on the UE enemy; a table spec may also DERIVE (`reference/derive.ts`, D29): values computed at ingest from mapped columns plus engine-derived canon laws land in the projection as `data.derived` in the reference's own units (a missing input or an unmodelled routine is a declared gap), and the derivation's version — code revision plus the law texts it reads — is part of the mapping version so a law edit re-projects; `reference/spellLaw.ts` (W13, D33) does the same for a SPELL, whose damage/to-hit/cast timing are engine code, not data — per-spell damage laws plus one `d1-spell-cast-law`, evaluated for a named reference caster read from the class tables at seed time (`ingest.ts --seed-steps spellbook --root`), refusing an unstated number or level; `reference/familyHead.ts` derives a family head from
the mapped `data.artSet`; `reference/ueRoot.ts` gives each entity its gitignored `/Game/Diablo` folder,
disambiguating display names another source row also carries.

**`pipeline_artifact_revisions`** (`src/lib/pipeline-artifacts-db.ts`, same guard pattern) is the
version history behind `pipeline_artifacts`. The live table is keyed
`(catalog_id, entity_id, step)` and upserted, so before this every re-produce **destroyed** what a
step previously held — gallery steps survived because their candidate batches live inside
`data.genHistory`, but a static step's prior output was simply gone. `upsertArtifact` now archives
the row it is about to overwrite, but **only when `contentChanged`** (`data` / `ue_assets` differ):
a gate drain, `verify-static` and `verify-packaging` all re-upsert identical data with a new
verdict, and archiving those would bury the handful of real produce versions. History is bounded to
`MAX_REVISIONS` (20) per step, and each row keeps its own `updated_at` (when that version was
*written*) alongside `archived_at`.

**`GET /api/pipeline-artifacts/summary`** (2026-08-18) is the blob-free projection of the same rows —
`status`/`tier`/`reason`/`updatedAt` plus `contentHash` (`stepContentHash`, the judge binding) and
`driftHash` (`labContentHash`, the drift fingerprint), through the single `toStepSummary` projection in
`src/lib/catalog/stepSummary.ts`. It exists for whole-project readers: the lab's cross-catalog coach reads
every registered catalog on first paint. Measured against the real DB (817 artifacts / 33 catalogs,
live server, warm, concurrency 6, median of 3) the full route answers that fan-out with **7.47 MB** of
produce bodies and this one with **191.5 KB** — a 39.9× reduction, and browser `JSON.parse` drops from
13.4 ms of main-thread work to under 1 ms with retained cache heap falling ~7.4 MB → ~190 KB.
**It is not a wall-time win on localhost** (157 ms → 202 ms): the projection computes two content
hashes the full route never computes, measured at 47 ms of canonicalization + FNV per pass. Persisting
those hashes as columns at write time would make it strictly better and is the recorded follow-up. A
route-level memo was deliberately rejected — the only available key (`updated_at`) has 1-second
resolution, so two writes in one second would serve a stale row, and silent staleness is worse than
47 ms. The summary is a projection, **never a second source of truth**: anything that grades still goes
through `resolveStepAcceptance`. `labArtifactCache` holds it as a second half sharing one listener set,
version signal and invalidation path. Known divergence, measured: a step existing only on the server
reports the persisted verdict rather than a client re-grade — 786 of 817 rows identical, all 31
differences in `items`, the one bespoke catalog the server cannot grade.

**`?all=1`** (2026-12-23) answers every catalog in one request, `{ catalogs: { [id]: { rows } | { error } } }`:
one unreadable catalog reports for itself and the others still answer. It must be said (an absent or empty
`catalogId` stays a 400) and takes no other scope. `labArtifactCache.ensureSummaries` uses it when more
catalogs are missing than the browser reads side by side (6), and keeps one entry, sequence and error per
catalog. /status reads this way: 39 API requests on first load -> 5. The gain is request overhead only:
35 requests against one took 1044 ms -> 31 ms on a dev server whose database was EMPTY (median of 9,
interleaved), while on a seeded 1,679-row DB the handlers themselves cost the same (14.4 ms -> 12.9 ms) and
send the same 263 KB. The home page's coach reads this way too.

**Stored content hash** (2026-09-29, the follow-up above, done): `pipeline_artifacts.content_hash` is a
stored read model of `data` (`stepContentHash`). `upsertArtifact` stamps it in the same upsert; `ensureTable`
adds the column to an old-DDL DB and backfills every NULL or foreign-`CONTENT_HASH_SCHEME` row in one
transaction; the `artifacts_content_hash_invalidate` trigger NULLs the hash when a writer that bypasses the
door changes `data` without restamping (it compares values, `NEW.data IS NOT OLD.data`, so identical drain /
verify re-upserts keep the hash; the door restamps a hash the trigger NULLed on a `_provenance`-only
rewrite). `listArtifactVerdicts` reads verdicts without selecting `data` and re-hashes only NULL /
foreign-scheme rows (an unparseable blob yields no `contentHash`, never a hash of `{}`); `/summary` and
`/changes` read through it, wire shapes unchanged. Measured on a 1,679-row DB copy: whole-project summary
fan-out 212.6 ms -> 8.7 ms, 0 parity mismatches, one-time backfill 265 ms. Rollback:
`DROP TRIGGER IF EXISTS artifacts_content_hash_invalidate` (the nullable column is inert to old code).

**`GET /api/pipeline-artifacts/changes?catalogId&since`** (2026-08-18) answers "what moved since I was
last here" from stored rows and archived versions ONLY. `revisionsSince > 0` is *proof* of a content
change, since a version is archived only when content differed; `0` means the row was written and
nothing more can be claimed — a verdict-only write archives nothing, and the digest says exactly that
rather than implying no change. `historyTruncated` marks a step at the `MAX_REVISIONS` cap, where the
count is a floor, and the row says so. The baseline is `LabPrefs.lastVisitByCatalog`, frozen per page
session by `hooks/useLastVisit.ts` so a visit cannot become its own baseline; a **missing baseline is
refused with a 400**, never treated as "everything changed". Each row also carries **`priorStatus`** (2026-10-01): the verdict archived with the EARLIEST version superseded after `since`, i.e. what the step held right before its first content change since the baseline. It is absent when nothing was archived since, and absent at the `MAX_REVISIONS` cap when no surviving version predates `since` (the baseline-era version may have been pruned), so the value is never guessed. The response echoes `catalogId`.

Read + restore go through **`GET/POST /api/pipeline-artifacts/revisions`**. A restore is *not* a raw
copy: it re-runs the step's Checker via `gradeArtifact` exactly as the produce POST does, because an
archived verdict can be stale and trusting a stored `status` would re-open the fabricated-pass hole
that route closed. It returns `regraded` + `archivedStatus` so the UI can say when a restored version
did **not** come back with the verdict it was archived under. A restore is itself a content-changing
upsert, so the version it displaces is archived in turn — reverting is undoable. Surfaced per step by
`layout-lab/steps/shared/StepHistoryPanel.tsx` (loaded on demand, not on mount across ~342 steps); the panel adopts the restored row into the lab store, because hydration never overwrites local content. `POST {revisionId, dryRun: true}` is the compare-before-restore preview: the same read-only
`gradeArtifact` run and **no upsert** (nothing archived, no history slot spent), answering the RAW
`wouldStatus`/`wouldTier`/`wouldReason` the restore would persist; the panel shows it beside a
`revisionDiff.ts` field diff against the on-screen artifact.

**Dependency-injected variant** (`src/lib/visual-gen/asset-library-db.ts` — the local Asset Library
backing `audio-asset-db.ts`'s style): the helpers take an explicit `Database` argument so they can be
unit-tested against an in-memory DB (`new Database(':memory:')`), and a thin server-only
`library-db-conn.ts` binds them to the shared `getDb()` and guards schema creation once. Tables:
`asset_library` (every downloaded asset — source/category/license/tags/thumbnail, favorite flag,
`UNIQUE(source, assetId)` so re-downloads upsert), `asset_collections`, and `asset_collection_items`
(many-to-many membership, `ON DELETE CASCADE`). Search and
filter are the pure `library-filter.ts`. `GET /api/visual-gen/browse/files` lists a source's real
format x resolution files with sizes (pure `download-variants.ts`, cached per id). `downloadUrl` records the picked variant's main file, never the `api.polyhaven.com/files/<id>` JSON
listing (`isListingUrl`), since `libraryReference.ts` cites it into prompts as
already downloaded.

**Audio persistence uses the same door** (`src/lib/audio-db-conn.ts`, 2026-09-30): `getAudioDb()` is
`getDb()` plus a one-time guard for `audio_sets` / `audio_assets` / `audio_gen_usage` (`createAudioAssetDb`)
and `audio_import_runs`; `audio-import-db.ts`, `api/audio-gen` and `api/audio-codegen` call it instead of
the three private `new Database(~/.pof/pof.db)` blocks they used to carry, which walked past `POF_DB_PATH`
and leaked every audio test fixture into the operator's DB. Clip bytes follow the DB: `resolveAudioDir(env)`
= `POF_AUDIO_DIR` else `audio/` beside `resolveDbPath(env)` (exported from `db.ts`), i.e. `~/.pof/audio` in
production and a temp dir under the vitest floor; asset rows keep paths relative to it. Ratchet:
`db-containment.test.ts` pins `src/lib/db.ts` as the ONLY non-test `new Database(` site.

**`headless_builds`** (the UBT build ledger: a row is written `queued` at enqueue, `running` before the spawn, then its result; history and health read settled rows only, see runtime-patterns "Headless UE builds") follows this same guard pattern but is
owned by `src/lib/ue5-bridge/build-pipeline.ts` (`ensureHeadlessBuildsTable()`) — the sole reader/writer —
**not** `db.ts`. `src/lib/ue5-bridge/build-health.ts` reads it to derive the
build health read (`/api/ue5-bridge/build-health`, and per game
`/api/games/[gameId]/build-health`): success rate, duration trend, slowest targets, recurring error
fingerprints, and rolling-baseline regression alerts (a build is compared only with earlier builds of its
own lane; durations count successful builds only; `createdAt` leaves as UTC with a `Z`). Recurring errors come from the same project-scoped
rows' own `diagnostics_json` (selected only where `error_count > 0`), fingerprinted by the pure
`build-error-recurrence.ts` and judged resolved **per lane** (target | target type | configuration |
platform: still failing while the latest finished, parseable build of any lane it hit carries it) — not
from `error_memory`, which has no project column and which no build writes without a `moduleId`. When the
builds counted errors that carried no parseable diagnostic, the card says so instead of an all-clear.

**`ai_test_run_history`** (`src/lib/ai-testing-db.ts`, same `ensureAITestingTables()` guard, additive:
no existing column or row is touched; `ON DELETE CASCADE` from `ai_test_scenarios`) retains the AI
Testing Sandbox's per-scenario run outcomes, which every run used to overwrite in place. One row per
**(scenario, runId)** — `status` (`passed | failed | error`), `ran_at`, `definition_hash` (FNV-1a of
description + stimuli + expected actions as graded) and the head of the graded output. It is written by
**one door only**, `recordRunVerdicts(runId, ranAt, verdicts)`, which `POST record-run-results` calls
with the verdicts `deriveRunVerdicts` read from UE's `index.json` — so history holds report-graded
outcomes, never the CLI's claim. Grading the same run twice (callback + view close) upserts one row.
`updateScenario`, `bulkUpdateScenarioStatus` (dispatch `running`, the ungraded bulk `error` fallback) and a
client-set `status` never record a run. `getAllSuites` / `getSuite` attach the 8 newest as
`scenario.history` (`RUN_HISTORY_LIMIT`); the pure `src/lib/ai-testing/run-trend.ts` derives
`classifyTrend` (never-run | steady-pass | steady-fail | regressed | fixed, plus `afterEdit` when the
definition hash changed between the last two runs) and `summarizeTrends`. There is deliberately **no "flaky" kind**: the BT/C++ under test is not
fingerprinted, so a pass/fail flip on an unchanged scenario is the designer's break/fix loop, not
evidence of non-determinism. No `SCHEMA_VERSION` bump: that version gates `db.ts` migration probes, and
this table is a lazy `CREATE TABLE IF NOT EXISTS` with no probe.

**`cli_spend` + `cli_spend_budget`** (`src/lib/cli-spend-db.ts`, same guard pattern) capture the
token/cost `result` event every Claude Code CLI run emits — previously parsed but thrown away.
`cli-service.ts` normalizes the result usage/cost via the pure `result-metrics.ts` (tolerant of both
the top-level `total_cost_usd`/`usage` and legacy nested `cost_usd`/`result.usage` shapes) and records
the row **server-side** (`recordExecutionSpend`, from the `emitEvent` choke point, once per execution)
so EVERY spawn is counted — interactive, queued, autonomous (one-shot propose/refine/step,
batch-review), and failed/aborted/synthetic runs — not just clean client results. Each row carries an
additive `status` column (`completed`|`failed`|`aborted`; idempotent ALTER-if-missing, legacy rows
default `completed`). Attribution `{ moduleId, taskType, taskLabel, sessionKey }` is threaded into the
spawn: the query route reads it from the request, and the autonomous routes pass their own `taskType`.
`getSpendDashboard()` (`GET /api/cli-spend`, and the Floor Plan's reader) returns per-run, per-module and
per-task-type rollups, a daily trend and a daily/monthly **budget guard** (limits in `cli_spend_budget`). The pre-flight guardrail
(`src/lib/cli-spend/preflight.ts`, pure) reads `getTaskTypeEstimate`, which averages only
`status='completed' AND cost_usd>0` rows so failed/aborted zero-cost rows never bias the estimate; it
classifies expensive task types (live-editor runs + broad scans + the strict **judge** classes) and refuses only under real
budget pressure. Its callers are `/api/cli-spend`, `judge-run` and the rejudge plan.

The budget guard **echoes its enforced windows** (2026-09-29). `getBudgetStatus()` returns
`periods: { zone: 'UTC', day, month }` (half-open ISO instants) built by `budgetPeriods` in
`src/lib/cli-spend/budgetPreview.ts` from the same `report-window.ts` day/month keys it sums over, so the
period the UI shows IS the one `/api/cli-spend`, `judge-run` and `judge-one` enforce (the enforcer
dictates the zone: UTC, unlike the session ledger's reporting zone). The field is additive; no enforcement
reads it.

The **judge fleet** (`scripts/judge-run.ts`, `scripts/judge-one.ts`) reaches the same seam. Those
harnesses spawn the Claude CLI themselves (Opus/high per draw, one spawn per entity×step×median), so
until they were metered the spend total was structurally incomplete after any fleet run and no
budget could refuse one. They now run `--output-format json` and pass the parsed envelope through
`src/lib/judge/spendMeter.ts` (`parseCliJsonRun` → `judgeSpendRecord`) into `recordSpend` — module
`judge`, task type `judge-content`/`judge-visual`, one row per DRAW labelled
`catalog::step [entity] draw i/N`, so cost is attributable per run. `judgeBudgetGate` runs the same
`evaluatePreflight` engine before every step; because a headless harness has nobody to answer a
confirm dialog, a `warn` is a hard refusal (`--force-budget` overrides), checked again per step so a
budget crossed mid-fleet stops the remaining spawns. Spend is written direct to SQLite, adding no
dev-server coupling beyond the artifact/verdict fetches the harness already needs. A spawn whose cost
the CLI did not report is still recorded, labelled `(cost unreported by CLI)` rather than presented as
a measured $0.

A mid-run budget stop **drains, never kills** (2026-08-18). `runDrainPool` stops claiming new targets
and `drawJudge` refuses to start a further median draw, but spawns already in flight are awaited: a
draw's cost only arrives in the CLI's closing JSON envelope, so killing one burns the tokens *and*
makes them unmeasurable, and half-read stdout could parse into a partial verdict. A counted overshoot
beats an invisible one. The overshoot is bounded rather than merely reported — the drained width is
observed at claim boundaries and returned as `drainedAtStop` (measured: 12 post-stop draws before,
4 after, at concurrency 4 × median 3). The closing report (`summarizeJudgeSpend`) states spend against
the run's starting headroom (`judgeSpendCeiling`), or says plainly that no budget was configured so
the run had no ceiling to hold; it names any `CEILING EXCEEDED by $X`, the spend recorded *after* the
stop, and any `costKnown:false` spawns — which make the printed total a **floor**, not a measurement.

**Judge calibration** (`--calibrate` on `scripts/judge-run.ts`) measures the judge against the
human-labelled targets in `src/lib/judge/calibration.ts` without writing to `judge_verdicts` —
measuring the judge must not re-grade live content. Runs append to `~/.pof/judge-calibration.jsonl`
(override with `POF_JUDGE_CALIBRATION_PATH`), and `calibrationDrift()` compares consecutive runs.
`CALIBRATION_THRESHOLD` is 0.85 and enforcement is scoped to **non-provisional** labels only:
`unrun` / `stale` / `unscored` / `provisional` / `undersampled` (fewer than
`CALIBRATION_MIN_CONFIRMED` = 10 confirmed) are explicit not-proven standings, never a green, and
the guard fails the build only on `enforced-fail`. The seed targets in `CALIBRATION` stay
`provisional`; a target is confirmed only through the **calibration bench**: the operator labels the
artifact they are looking at (fail / placeholder / shippable) in the /status Evidence modal
(`CalibrationLabelBar`), and `POST /api/judge-calibration` stores it in the additive
`judge_calibration_labels` table (`src/lib/judge/calibration-labels-db.ts`, one row per
catalog/entity/step) bound through `currentStepBinding` to the artifact's `stepContentHash` and the
`RUBRIC_VERSION` in force — 400 when no artifact is on record, 409 when the content moved since the
modal opened. `GET /api/judge-calibration` resolves the measured set with the pure
`resolveCalibrationTargets` (`src/lib/judge/calibrationLabels.ts`): a label that still binds
confirms its target, a label whose content or rubric moved is `excluded` with its reason and never
counted, and `progress` counts confirmed labels by band toward the floor so a lopsided set shows.
`judge-run --calibrate` reads that route through `calibrationTargetsFromResponse` — no fallback to
the seed constant. The bar hides the judge's band for a target until a human label exists
(anti-anchoring). Nothing in acceptance or `statusModel` reads the label table: labels measure the
judge and never change a grade.

`judge-run` also **plans before it spawns** (`src/lib/judge/fleetPlan.ts`, pure). It fetches the
catalog's stored verdicts alongside its artifacts and, per (entity, step, judge class), asks
`judgeSkipDecision` whether the standing verdict still binds: same `stepContentHash` **under the
current scheme** (`isComparableHash` first — a legacy/absent/older-scheme hash MUST re-judge) and the
same `RUBRIC_VERSION`. A bound verdict is SKIPPED with a printed reason (never on a timestamp, and
never silently — a skipped step must not read as a judged one); `--rejudge` forces the sweep. The
survivors run through `runPool` at `DEFAULT_JUDGE_CONCURRENCY` (4, the same ceiling
`deep-eval-engine.ts` uses — these are real CLI processes), results kept in input order so output
reads as the old serial loop did. Note that every verdict stored before the `content_hash` column
existed is NULL, so nothing skips until a fresh run stamps hashes: that is the conservative
behaviour, not a broken skip.

**`prompt_variants` + `prompt_ab_tests`** (`src/lib/prompt-evolution/evolution-db.ts`, same guard
pattern) make the Prompt Evolution engine durable. The engine (`prompt-evolution/engine.ts`) used to
keep variants and A/B tests in module-scoped `Map`s, so a server restart silently wiped every
experiment; it now delegates all variant/test storage to these two tables (template families remain
cheap in-memory derived data). `prompt_variants` carries the `parentId`/`mutationType` lineage plus an
`active` flag (exactly one current version per checklist item, enforced by `setActiveVariant`).
`getVersionHistory(moduleId, itemId)` projects this into a **version timeline**: a lineage forest, each
node annotated with its aggregated A/B success rate (computed across every test the variant joined), and
`restoreVariant(id)` is the one-click rollback that flips `active`. Both are
actions of `/api/prompt-evolution`; the screen is gone.

---

### 4. API Envelope

**Type** (`src/types/api.ts`):
```ts
type ApiResponse<T> =
  | { success: true; data: T }
  | { success: false; error: string; details?: unknown }
```

**Server side** (`src/lib/api-utils.ts`):
- `apiSuccess<T>(data, status=200)` → `NextResponse.json({ success: true, data })`
- `apiError(message, status=500, details?)` → `NextResponse.json({ success: false, error, details? })`
- `respondFromResult(result, okStatus=200, errorStatus=502)` — collapses a `Result<T>` into the
  envelope: `ok` → `apiSuccess(data, okStatus)`, `err` → `apiError(error, errorStatus)`. Centralizes
  the upstream-error code routes delegating to a service would otherwise copy-paste; shape the success
  payload first with `mapResult` (e.g. `respondFromResult(mapResult(result, (assets) => ({ assets })))`).
  The blender-mcp routes are the reference adopters.
- `withRoute(handler, fallbackMessage)` — wraps a route handler so any **thrown** error becomes a
  logged `500` envelope (`logger.error` + `apiError(error.message ?? fallbackMessage, 500)`). Use it
  instead of hand-rolling the identical try/catch in every handler — the body stays the happy path
  plus its own validation (`apiError(..., 400)` short-circuits are returned, not thrown, so they pass
  through untouched). `export const GET = withRoute(async (req) => { … }, 'Failed to read X')`.

**Client side** (`src/lib/api-utils.ts`):
- `apiFetch<T>(url, init?)` — unwraps the envelope; **throws** `new Error(json.error)` on
  `success: false`. Use for fire-and-forget or places already inside try/catch.
- `tryApiFetch<T>(url, init?)` — returns `Result<T, string>`; never throws. Use when the caller
  needs to branch on success/failure without try/catch boilerplate.

---

### 5. URL Construction

All client-side API calls use **relative URLs** (`/api/...`). The absolute-URL helpers are only
needed when embedding a callback URL in a CLI prompt or in a server-side route handler.

- `getAppOrigin()` (`src/lib/constants.ts`) — returns `window.location.origin` on the client;
  falls back to `http://localhost:${process.env.PORT || '3000'}` on the server.
- `getOriginFromRequest(request)` (`src/lib/constants.ts`) — derives the origin from the
  incoming request's `Host` + `x-forwarded-proto` headers; falls back to `getAppOrigin()`.

---

## Conventions and Gotchas

**Do not persist transient runtime state.** `isRunning`, `isScanning` and `scanError`
must not appear in `partialize`. Persisting them causes snapshot instability on rehydration:
e.g. a session stuck `isRunning: true` after a crash blocks all future dispatches.
`cliPanelStore` handles this with a custom `merge` that resets those fields after rehydration;
`projectStore` simply omits them from `partialize`.

**Scan findings live in the database.** `eval_findings` is authoritative, resolutions included; a client must replace its
copy with the server's, not merge it. A fix run that exits 0 resolves nothing: only a later scan of the same passes
that no longer finds the issue does.

**Deep-eval history lives in `evaluator_results`** (`src/lib/evaluator/evaluator-results-db.ts`, one row per completed
scan: findings, module set, failed modules, timings and severity counts), written and read through
`/api/evaluator/results`. See [module-system.md](module-system.md).

**A set that changes nothing returns the same state.** Mutations in `cliPanelStore` return the existing `state` object
when no change is needed, so Zustand does not notify subscribers. Mirror this in conditional mutations.

**`better-sqlite3` is synchronous.** All DB helpers block the Node.js event loop. Keep queries
fast; avoid large scans in request handlers. WAL mode (`PRAGMA journal_mode = WAL`) allows
concurrent reads alongside a single writer without full-table locks.

**`*-db.ts` tables are lazily created.** `ensureTable()` is called on every access, not on app
startup. This means a table will be created on first use even if the app has been running for a
while. It also means `getDb()` in `db.ts` need not know about every domain table.

**`Result<T, E>` vs thrown errors.** Use `tryApiFetch` + `Result` for operations where the caller
must handle both paths (e.g. a form submit that shows an inline error). Use `apiFetch` (throws)
where the call is already wrapped in try/catch.

**Paid in-flight work the browser cannot keep lives in a server ledger, not a persisted store.**
A client that forgets a Blender-MCP generation's provider job id could only recover by paying again.
`src/lib/blender-mcp/generation-ledger.ts` is a `globalThis`-anchored in-process map (the
visual-gen `*-job-store.ts` idiom) of `{ jobId, provider, prompt, createdAt, state }` — ids and
state only, no credentials, no SQLite table. `POST /api/blender-mcp/generate` records, `/status`
moves state, `/import` runs once per job (`ledger.importOnce`: a repeat or concurrent caller is
answered from the ledger with `alreadyImported: true`), and `GET /api/blender-mcp/generate/jobs`
lists resumable jobs plus a per-process `ownerEpoch`. A changed `ownerEpoch` means the server restarted; do not read it as "nothing in flight".

**A paid cloud Tripo task is recovered by its provider-side id, never re-bought.** Unlike the
MCP ledger, the handle needs no server memory: `tripo-job-store` records `providerTaskId` through
`runTripo`'s `onTaskCreated` hook the moment Tripo accepts the task, and `GET
/api/visual-gen/generate/status` projects it (plus `recoverable`) on every poll, so a client
can keep it even when a restart later 404s the job. An attempt whose task is still live (poll window
spent, unreadable polls - `isRecoverableTripoFailure`, not a Tripo `failed` verdict) stops the
best-of-N loop and errors `recoverable` instead of buying another task. POST `/api/visual-gen/generate/recover` `{ providerId, taskId,
assetClass }` (the dispatch entry's `recover`, tripo3d only) starts `startTripoRecoveryJob`, which runs `awaitTripoTask` (GET `/task/{id}` + download, no
create, no upload) through the same Tier-1 gate and class face budget a fresh job gets, and 202s a
`jobId` on the same status poller.

**Feature done = `isFeatureDone`.** A feature-matrix status is done when `isFeatureDone(status)`
(`src/lib/feature-done.ts`) says so: implemented OR improved. The feature-fix callback lands work as `improved`, so a
reader that counts only `implemented` never sees it. `computeBlockers` uses the rule. `gdd-synthesizer.ts` imports it
too. `improved` is the fixing run's self-report, not a review.

**UI_TIMEOUTS is the single source for all timing constants.** Inline `setTimeout(fn, 3000)` or
similar literals are a lint target. Import `UI_TIMEOUTS` from `@/lib/constants`.

---

## See Also

- [Overview](overview.md)
- [Runtime Patterns](runtime-patterns.md)
- [SQLite↔UE data contract](../catalog/WIRING-AND-ACCEPTANCE.md)
