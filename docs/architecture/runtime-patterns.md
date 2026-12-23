# Runtime Patterns & Coding Conventions

> **Removed 2026-12-22.** The legacy shell and every module view were deleted (steps A3a and A3b of the
> [descope plan](pipelines-descope-plan.md)). With them went the module cache that kept hidden panes mounted, the
> workflow dispatcher, the state machine, level flow, audio scene and combat editors, the Asset Forge screens and
> their poll rail, the Build Health tab and the live editor channel. Their patterns are in git history.

Infrastructure that several parts of the app share: the typed event bus, the `Lifecycle<T>` protocol, the suspend hooks, the server jobs and the scheduler, the provider and bridge seams, the combat laws, and the coding conventions that ESLint enforces.

---

## Key files

| File | Purpose |
|------|---------|
| `src/lib/event-bus.ts` | Singleton `EventBus` class + exported `eventBus` instance |
| `src/types/event-bus.ts` | `EventMap` interface (all typed channels), `BusEvent<C>`, handler types |
| `src/lib/lifecycle.ts` | `Lifecycle<T>` protocol + three factories |
| `src/lib/state-emitter.ts` | `createStateEmitter<T>()` — shared subscribe/notify/getState primitive for the bridge singletons |
| `src/hooks/useSuspend.ts` | `SuspendContext`, `useSuspendableEffect`, `useSuspendableSelector` |
| `src/hooks/useLeaveGuard.ts` | Work that leaving the page would interrupt, and the leave warning |
| `src/lib/logger.ts` | Thin `logger` wrapper — `info`, `warn`, `debug`, `log` |
| `src/lib/chart-colors.ts` | Full semantic color palette: `STATUS_*`, `ACCENT_*`, `MODULE_COLORS`, helpers |
| `src/lib/constants.ts` | `UI_TIMEOUTS`, `Z_INDEX`, `MOTION`/`CLI_ANIM`, `getAppOrigin()` |
| `src/types/result.ts` | `Result<T, E>` discriminated union, `ok()`, `err()`, `mapResult()`, `unwrapOr()` |
| `eslint.config.mjs` | Enforced rules: no-console (warn), no hardcoded hex (warn), no explicit any (warn) |

---

## Event bus

### What it is

`src/lib/event-bus.ts:26` defines `class EventBus` and exports one instance as `eventBus`. It is a typed pub/sub bus with three subscription modes, a rolling replay buffer, and handler-error isolation.

### Channel namespaces

All channels are defined in `src/types/event-bus.ts` as a merged `EventMap` interface. The namespaces and their channels are:

| Namespace | Channels |
|-----------|---------|
| `cli` | `cli.task.started`, `cli.task.completed`, `cli.session.created`, `cli.session.removed` |
| `eval` | `eval.scan.completed`, `eval.recommendation`, `eval.visual` |
| `build` | `build.started`, `build.completed`, `build.queued`, `build.progress`, `build.succeeded`, `build.failed`, `build.aborted` |
| `checklist` | `checklist.item.changed`, `checklist.module.completed` |
| `file` | `file.changed`, `file.verified` |
| `nav` | `nav.module.changed`, `nav.tab.changed` |
| `ue5` | `ue5.connected`, `ue5.disconnected`, `ue5.error`, `ue5.ws.*` (6 WebSocket channels) |
| `pof` | `pof.connected`, `pof.disconnected`, `pof.error`, `pof.manifest.updated`, `pof.test.completed`, `pof.snapshot.captured`, `pof.compile.completed` |
| `gate` | `gate.verdict.changed` (emitted by `drainOne` when an L3/L4 test-gate verdict moves; carries `from`/`to`/`regression`) |
| `oneshot` | `oneshot.started`, `oneshot.step-completed`, `oneshot.completed`, `oneshot.failed` |

The type `EventChannel = keyof EventMap` means TypeScript enforces payload shapes at call sites.

A declared channel is not a live one. Today only the `build.*` queue events (`queued`, `progress`, `succeeded`, `failed`, `aborted`), `ue5.connected` / `disconnected` / `error`, `pof.connected` / `disconnected` / `error`, `gate.verdict.changed` and `oneshot.*` are emitted. Two places subscribe: the gate notifier (`src/lib/notify/gate-notifier.ts`) and the one-shot toasts. The other channels lost their producers with the module UI.

### Subscription modes

```ts
// 1 — Exact channel
const unsub = eventBus.on('cli.task.completed', (event) => { /* event.payload.success */ });

// 2 — Namespace prefix (matches all cli.* channels)
const unsub = eventBus.onNamespace('cli', (event) => { /* any CLI event */ });

// 3 — Wildcard (every event — use for devtools/analytics only)
const unsub = eventBus.onAny((event) => { /* event.channel, event.payload */ });
```

All three return an `Unsubscribe` function. Pass it to a `Lifecycle` or call it in a `useEffect` cleanup.

### Replay buffer

The bus keeps the last 200 events in memory (`maxReplaySize = 200`, `src/lib/event-bus.ts:31`). Nothing reads it today; a debugging tool can with:

```ts
eventBus.getReplayBuffer('cli.task.completed');   // exact channel
eventBus.getReplayByNamespace('eval');            // namespace prefix
```

### When to use the event bus

Use it for **decoupled notifications**, when a producer should not import a consumer (the gate drain emits `gate.verdict.changed`; the webhook notifier listens). Prefer Zustand store subscriptions for tightly coupled UI state; use the bus for broader lifecycle signals, telemetry, and devtools.

---

## Lifecycle protocol

### Protocol (`src/lib/lifecycle.ts:23`)

```ts
interface Lifecycle<T = void> {
  init(): T;       // start the resource
  isActive(): boolean;
  dispose(): void; // safe to call multiple times
}
```

Nothing uses the three factories today: the last caller, the auto-save timer of the deleted module store, went on 2026-12-23.

### Factories

| Factory | File:line | Use case |
|---------|-----------|---------|
| `createLifecycle(factory, teardown)` | `lifecycle.ts:38` | Single disposable resource with controlled-monopoly: calling `init()` again disposes the previous instance before creating a new one |
| `createGuardedLifecycle(setup)` | `lifecycle.ts:71` | One-time initialization guard: re-calling `init()` is a no-op while active; must `dispose()` to re-init |
| `createTimerLifecycle(callback, delayMs)` | `lifecycle.ts:100` | Debounced timer (e.g., auto-save); `init()` starts/restarts, `dispose()` cancels |

## State emitter (`src/lib/state-emitter.ts`)

`createStateEmitter<T>({ initial, label, clone? })` is the shared observable-state primitive behind the bridge singletons. It owns the subscribe/notify/getState trio so callers don't re-roll it:

```ts
const emitter = createStateEmitter<ConnState>({
  label: '[PoF-CM]',            // prefixes subscriber-error warnings
  initial: { status: 'disconnected', /* … */ },
  // Optional — override the default shallow clone when state holds a Map etc.
  clone: (s) => ({ ...s, propertyWatches: new Map(s.propertyWatches) }),
});

emitter.getState();             // defensive copy (clone), safe to hand to subscribers
emitter.peek();                 // live ref — for the owner's own hot internal reads only (read-only)
emitter.setState({ status });   // shallow-merge, then notify all subscribers
const unsub = emitter.subscribe(handler);  // returns an unsubscribe fn
```

`notify` iterates subscribers with a per-handler `try/catch` (a throwing subscriber is logged via `logger.warn` under `label` and never blocks siblings) — the same isolation the event bus gives. **Compose, don't inherit**: hold it as a private field and delegate `getState`/`onStateChange`, expose internal reads through a `private get state() { return this.emitter.peek(); }` getter. Used by `pof-bridge/connection-manager.ts` and `ue5-bridge/connection-manager.ts`.

---

## Suspend hooks and pane holds

The module cache that kept hidden panes mounted is gone, so **nothing provides `SuspendContext` today** and its default `false` applies everywhere: every pane counts as visible. The hooks stay because about 15 polling reads use them, and they pause those reads again as soon as a host provides the context.

### `useSuspendableEffect` (`src/hooks/useSuspend.ts`)

Drop-in replacement for `useEffect` that pauses while suspended. Use it for timers and polls:

```ts
useSuspendableEffect(() => {
  const timer = setInterval(poll, UI_TIMEOUTS.pollInterval);
  return () => clearInterval(timer);
}, [poll]);
```

When `suspended` becomes `true`, the cleanup runs. When it becomes `false`, the effect runs again.

### `useSuspendableSelector`

Drop-in for Zustand's `useStore(selector)` that freezes while suspended. It has the same rule as a Zustand selector: return a stable reference or a primitive. No component uses it today. If you do, use it only for a slice that is written at a high rate and only displayed. A frozen read must never reach a write path (host, port, token, id), and the code that feeds the store must stay subscribed.

### The leave warning

`useLeaveGuard` (mounted in `src/app/page.tsx`) asks before the page closes when a running CLI session or a one-shot phase in flight would be interrupted; `src/lib/shell/leaveRisk.ts` builds the reasons. A reason is a warning the user can override, never a block.

---

## Packaging pre-flight: a verdict states its own coverage

`POST /api/packaging/preflight` runs the checks a cook depends on: config sanity, the WITH_EDITOR audit, a build verify and asset validation (`src/lib/packaging/preflight-runner.ts`, with the pure rules in `preflight.ts`). pof-mcp calls it, and the nightly runner calls the same code.

- The **map-exists** check validates the maps the cook will ship. `resolveCookMaps()` prefers the profile's `cookSettings.mapsToInclude` (the list UAT receives as `-map=A+B`), falls back to `GameDefaultMap` only when that list is empty, and returns `{ source, checked, missing }` so `checkConfigSanity` can name the set it looked at. The route takes `mapsToInclude`.
- The **WITH_EDITOR audit** passes only on sources it read. A missing or invalid `.uproject`, a listed module with no source folder, an unreadable file or the `MAX_AUDIT_FILES` stop makes it `warn` and name what was not read; a violation it did find still fails.

Standard: ai-registry `game-production/ship-pipeline-gating`. Absence of measurement is its own status, never a pass.

---

## Server-side scheduler (cron)

`src/instrumentation.ts` is the one place the app runs work on a wall-clock interval **without a browser**. Next.js calls its exported `register()` once per server start; guarded to `NEXT_RUNTIME === 'nodejs'` (better-sqlite3 is node-only) and to a `globalThis.__pofSchedulerStarted` flag (no double-register on dev HMR). It starts a 1-minute `setInterval` (`UI_TIMEOUTS.scheduleTick`, `.unref()`'d) that calls `tickScheduler()` and `tickPurgeExpiredKeys()`. It also registers the gate-verdict webhook listener, marks thoughts the last process left running as interrupted, and starts the drain worker only when `POF_DRAIN_WORKER_AUTOSTART` is set.

The main consumer is **scheduled nightly builds** (`src/lib/packaging/scheduled-build-runner.ts`):

- **Config + state** live in the `settings` table via `build-schedule-store.ts` — a disabled-by-default `BuildSchedule` (time, weekdays, profile, skip-if-unchanged, **and the captured project target** so the server cron can run unattended), plus last-run `ScheduleState`. The single-flight guard is the cook job registry (next bullet); `isRunning()` = a `nightly` job is active (plus a manual `setRunning` hold).
- **`tickScheduler()`** reads the schedule, asks the pure `isDueAt()` (`build-scheduler.ts`) whether a slot is due, and fire-and-forgets `runScheduledBuild()` if so. The schedule is off by default. The screen and route that turned it on were deleted, so today nothing calls `setSchedule`; a stored schedule still runs.
- **Cook jobs (`src/lib/packaging/cook-jobs.ts`).** A cook is a server job, not a request: one job per project (key = path with `/` separators, no trailing slash, lower-cased) on `globalThis`, shared by the interactive cook route and the nightly runner (the repo's server-job pattern, as `deep-eval-job.ts`). `runCookJob(spec, run)` locks the project synchronously or refuses naming the holder (`an interactive cook|a nightly build is already running for this project (job <id>)`); `startCookJob(ctx, {executor, finalizeDeps})` is the interactive body (stream the executor, then `finalizeCook` and append `recorded`/`record-error` + size events); `startScheduledRun` runs the WHOLE nightly chain (pre-flight, cook, smoke, finalize) as a `nightly` job, streaming its cook events and appending `recorded {buildId}`. Every event carries a monotonic `seq` in a ring bounded on log lines only (`MAX_JOB_LOG_EVENTS`); `subscribeCookJob(jobId, fromSeq)` replays then follows live, and a settled job stays readable by id for `SETTLED_TTL_MS` so a late reattach still gets `recorded`. Detaching never cancels: only `cancelCookJob` aborts the executor, which kills the UAT tree (`killProcessTree`) and yields `error{status:'cancelled'}`; the job still finalizes, so the row is recorded `cancelled`. HTTP: `POST /api/packaging/execute` starts + streams (SSE body unchanged, job id in the `X-Cook-Job-Id` header, 409 naming the holder when busy); `/api/packaging/cook-jobs` GET `?projectPath=` (the ACTIVE job or null), `?jobId=` (settled too), `?attach=<id>&from=<seq>` (SSE resume), DELETE `?jobId=` (cancel, 404 unknown). No screen starts a cook today; the route stays.
- **`runScheduledBuild(ctx, deps)`** runs the full chain — skip-if-unchanged (git HEAD vs last built commit) → fast pre-flight (`preflight-runner.ts`) → cook → smoke (Win64) → finalize (size-budget + version + record to `build_history`). Every side-effect is injected, so the orchestration is unit-tested without spawning anything; `defaultRunnerDeps()` wires the real implementations.
- **A green cook has files.** When UAT exits 0 but the stage folder it named is missing or empty, `cookExecutor` ends in `error{status:'failed'}`, so no build without a package is recorded green or versioned.
- **One cook finalizer.** Every automated `build_history` write — the nightly runner's three outcomes (pre-flight fail, cook fail, cooked) and the interactive cook route `/api/packaging/execute` — goes through `finalizeCook(outcome, ctx, deps)` in `src/lib/packaging/finalize-build.ts`. It owns the rules both paths must share: the size baseline RECORD is captured before the insert and scoped to the project and the build configuration (so a verdict names build #N, never an "unidentified" size), and only a build recorded green is versioned (bump-per-green-cook; failed, cancelled and smoke-failed builds stay unversioned). `ScheduledRunDeps` extends its `FinalizeDeps`; a new finalization rule is added there once, not ported per caller.
- **Smoke by build id.** The interactive smoke test takes ONE identity: `POST /api/packaging/smoke-test {buildId}`, the id the cook stream reported as `recorded`. The route reads outputPath/platform/config from that row (404 unknown, 400 non-Win64, 409 non-green, no `.exe` output path, a stage folder already under test or a cook of the same project in progress, before anything spawns), derives the game image from the recorded exe basename, and attaches the verdict to that row with `attachSmokeResultToBuild(id, note, status)` (appends the note, condemns on fail, never rewrites the version). `runSmokeTest` (also the nightly runner's smoke) watches and kills only processes whose executable sits under the build's stage dir (an injected `ProcessProbe`, default `Get-CimInstance Win32_Process`), by PID, then the bootstrap tree; a same-named process elsewhere neither passes the build nor gets killed, and there is no by-image kill. A process list that cannot be read is no verdict: `runSmokeTest` rejects, the route answers 500 and leaves the row alone, and the nightly records its cook green with a `smoke-test: not run` note. `attachSmokeResultToLatestBuild` survives only as a resolver that delegates to the by-id attach; no route calls it.
- **Version authority is per project, derived from `build_history`.** `src/lib/packaging/version-manager.ts` is the one door for every version writer (`finalizeCook` via `FinalizeDeps.nextVersion(projectPath)` for the interactive and nightly cooks, and the manual `record` in `/api/packaging/history`) and reader (the history route's `dashboard` and `version` actions, which `pof_package_history` calls). A named project's current version is the max semver over EVERY versioned row in its scope (own + unattributed rows), whatever the row's status: a build that a later interactive smoke test condemns (by id, `attachSmokeResultToBuild`) keeps its number, so that number is burned and never reissued. `nextVersionFor(projectPath)` gives the pending bump intent (`build_version_next:<projectId>`) when one is ahead of current, and otherwise current + patch. `bump-version` sets that intent relative to current (minor after 0.1.2 means the next green cook is 0.2.0, and pressing it twice still means 0.2.0). The unscoped `''` caller keeps the legacy global `build_version` counter, and every assignment advances that key to max(stored, assigned). Accepted trade-off: deleting a project's newest versioned row lets its number be issued again.
- **One size verdict, readable budgets.** `src/lib/packaging/size-verdict.ts` is the pure, client-safe half of the size gate (types, `DEFAULT_BUDGETS`, `judgeBuildSize`, the `[SIZE_BUDGET]` note helpers, `budgetInputError`); `size-budgets.ts` keeps the `build_size_budgets` settings I/O, re-exports the pure half and wraps it (`evaluateBuildSize` = `judgeBuildSize` with the stored config by default), so every reader judges with one function. The history `dashboard` reports `budgets` `{budgets, failOnRegression, unreadable}` (a corrupt row is reported, not hidden) and POST `set-budget` retunes one canonical platform (budget > 0, growth 1-100, `failOnRegression` untouched; a corrupt row is refused with 409). The budgets stay informational: nothing reads `failOnRegression`.
- **Platform identity is canonical.** The UE `PlatformId` token (`Win64`, `IOS`, …) is the single id used for storage, size-budget lookup and history filtering. `build-profiles.ts` owns the `PLATFORM_LABELS` id→label map plus `normalizePlatformId()` (collapses any friendly/legacy spelling to the token) and `platformLabel()` (token→display name). `insertBuild` normalizes on write and `size-budgets.ts` normalizes on lookup, so a build cooked as `Win64` resolves the same budget a `Windows` record would — no double-keyed budget maps.

The second consumer is **request-log hygiene**: `tickPurgeExpiredKeys()` (`src/lib/request-log.ts`) deletes expired `request_log` idempotency rows so that table stays bounded. It self-throttles to one `DELETE` per TTL window (1h), so most ticks are a cheap `now`-comparison no-op; the first tick after a restart always purges.

When adding another scheduled job, register it the same way (cheap when idle, guarded, `.unref()`'d) rather than spinning a second interval.

## 3D provider dispatch: one runner table

Which 3D providers PoF can actually start is written down ONCE. `RUNNER_PROVIDER_IDS` (`src/lib/visual-gen/providers.ts`) is the const tuple of runner-backed providers; each registry entry's `runnerBacked` is derived from membership (entries are typed without it), and `providerExecution()` reads that flag.

- **`RUNNER_DISPATCH`** (`src/lib/visual-gen/runner-dispatch.ts`, server-only) `satisfies Record<RunnerProviderId, RunnerDispatch>`: per provider its `modes`, `start(input) → Result<{ jobId, extras }, string>` (each provider keeps its own pins and budget rules), and `getJob(id)`. An id added to the tuple without an entry fails `npm run typecheck`;
- **`POST /api/visual-gen/generate`** runs its shape and Tier-0 input gates, then `runnerDispatchFor(providerId)`. A miss refuses with `runnerRefusal()`, which is `providerExecution(...).reason`.
- **`GET /api/visual-gen/generate/status`** resolves a job through `resolveRunnerJob(jobId)` over the same table, so any provider the route can start is one the poller can find.

Adding a provider is one tuple id plus one table entry (and its job store) — not edits to the route, the status chain and the flags. Before the table, those were separate copies and TRELLIS.2 was offered as runnable by the forge, then refused by the route.

**Local generators: one process seam.** The local runners (TripoSR, Hunyuan3D, TRELLIS.2, ARDY, SkinTokens) spawn through `runLocalProcess(cmd, args, { timeoutMs, env?, cwd? })` (`src/lib/visual-gen/local-process.ts`, server-only). It returns a `ProcessOutcome` `{ stdout, code, timedOut?, spawnError? }`, so a kill by our own timer and a failure to start are no longer both `code: null`; it settles on `close` (bounded grace after `exit`) so the last output line is not lost. At the time limit it ends the whole process tree (`stopTree`), because a venv `python.exe` or a `.cmd` shim is only a launcher and the process doing the work is its child. It does not reach a process inside a WSL distro, so a TRELLIS run there is started under coreutils `timeout` (`wslArgv`), which ends it inside the distro at the limit; the limit on the Windows side comes 20 s later, and exit 124 is reported as the timeout it is. A run that printed no script marker takes its error from the pure `processFailureReason(outcome, { tool, timeoutMs })`: could not start / timed out after N min / exited with code X / exited 0 without reporting a result, plus the last <=300 chars of output (NULs from wsl.exe's UTF-16 stripped). Runners use it as `markerError ?? processFailureReason(...)`, so a script's own `POF_*_ERROR` still wins, and the forge never shows a bare "generation failed" for a marker-less ending. SkinTokens treats `timedOut` / `spawnError` as terminal before `isCrashExit` is asked, so only a real native crash is retried. The headless-Blender spawns (finish / split / views) run through it too, with tool `Blender (<script>)`: a marker-less crash is `exited with code 1 — last output: … MemoryError`, a killed split is `timed out after 10 min`, never "no part above the speck threshold" (that reason now needs a printed DONE), and a Blender that never started says `could not start`. The Tier-1 critic (`mesh-critique`) runs through it as well: a run that printed no marker is `unavailable` with the reason, so a retry loop stops after one paid roll instead of buying a second for the same broken critic.

**Spawned scripts: one declared marker contract.** The scripts PoF spawns itself print `POF_<P>_<KEY>=<value>` lines, and each script's vocabulary is declared once in `SCRIPT_MARKERS` (`src/lib/visual-gen/script-markers.ts`, pure): `triposr`, `hunyuan`, `trellis`, `meshFinish`, `meshSplit`, `meshViews`, each `{ script, prefix, keys: { KEY: result | error | metric | path | reason | diagnostic | repeat }, templates? }` (`BAKE_{map}`, `BAKE_{map}_ERROR`, the views' `{n}`). Every parser reads through `readMarkerBlock(id, stdout)` → `{ get, num, all, slots, diagnostics?, undeclared }`: `get` throws on a key the script does not declare; a printed key the declaration does not know lands in `undeclared` and `diagnostics` instead of vanishing; `diagnostic` keys (preview / CLIP errors, load and gen seconds, `PALETTE_SKIPPED`) are always surfaced verbatim; markers are read only at line start. `script-markers.test.ts` reads each script's source and fails when a key is printed but undeclared or declared but never printed. What that buys: a bake that ran and threw is `MeshFinishResult.bakeFailed[{ map, reason }]` next to `bakeSkipped` (refused before running), and `GET /api/visual-gen/mesh-finish/status` forwards both, so a missing map path is never ambiguous; `previewError` (Hunyuan3D, TRELLIS.2), `fidelityError` (TripoSR CLIP) and `diagnostics` ride on the runner results. `readMarker` (full key) lives here and `local-process.ts` re-exports it. `pof_txt2img.py`, ARDY, SkinTokens and fbx-convert are not declared yet. The operator Tripo CLI is declared too (`tripo`: `pof_tripo.mjs`, keys printed by its `source` `src/lib/visual-gen/tripo-cli.ts`, which the drift test reads instead). That CLI is a thin door over the app's one Tripo client: `planTripoCli(args, tripoModelFor(), { smartLowPoly: SMART_LOW_POLY_VERDICT, isTripoTaskId })` → `create | dry | resume | refuse` (every create pinned to the audited model, `--model` warned unaudited, `--smart-low-poly` refused without `--force-smart-low-poly`), and `executeTripoCli(plan, deps)` runs `runTripo` / `awaitTripoTask` with the optional `TripoDeps.onStatus` / `onImageUploaded` hooks: `--dry` prints the exact create body (`POF_TRIPO_DRY`) with no key and no network, `--resume <taskId>` collects a paid task without creating one, and a recoverable failure prints `POF_TRIPO_RESUME=` with the exact flags.

Two stdout contracts, side by side, not merged: the `POF_<P>_*` vocabulary above is for SUBPROCESSES PoF spawns (`runLocalProcess`, Blender resolved by `locateBlender`) and is read with `readMarkerBlock`; the `POF_RESULT=` JSON receipt below is for code sent to the operator's LIVE Blender over MCP and is read with `readReceipt`. A new spawned script declares its keys in `SCRIPT_MARKERS`; a new MCP generator ends with `pyReceipt`.

**Blender: one locator.** Every headless Blender runner (`runMeshFinish` and its Finish-in-Blender remedy, `runMeshSplit`, `runMeshViews` under the view gate and icon-from-mesh, `runFbxConvert`) and `GET /api/visual-gen/blender/detect` resolve the executable through `locateBlender` (`src/lib/visual-gen/blender-locate.ts`, pure over `env` / `platform` / `exists` / `listDir` / `which` seams): explicit `blenderPath` → `POF_BLENDER` → each `%ProgramFiles%/Blender Foundation/Blender X.Y` from the directory listing, newest first → fixed Steam / unix / mac paths → a PATH scan (no process spawned) → none. It returns `{ path, source: explicit|env|install|path, probed[] }`, and a miss is the one `blenderNotFound(probed)` error (count and list probed, plus `POF_BLENDER`). `resolveBlenderPath(explicit, env, exists, seams?)` is a delegate and `BLENDER_CANDIDATES` is derived (fixed paths only), so no hand-written version list exists; a runner's deps inject the same seams. Detect adds `blender --version` and answers `{ path, version, source, probed }` for exactly the path the runners spawn. `scripts/diablo/render.ts` still pins its own 4.2 path.

**Blender: one queue.** Those runners also spawn through one door, `runBlenderProcess` (`src/lib/visual-gen/blender-process.ts`): at most two headless Blender processes run at once, later runs wait in order, and a run's time limit starts when the run starts. The live Blender behind the MCP bridge is not in this queue.

**Graphics card: one generation at a time.** TripoSR, Hunyuan3D, TRELLIS.2, ARDY and SkinTokens spawn through `gpuRun(onWaiting)` (`src/lib/visual-gen/gpu-process.ts`), which is a second line in the same `runInLane(name, max, work, onWaiting)` (`process-lane.ts`) that Blender uses, with `max` 1. A run that ends in any way hands its place on. Its time limit and its `durationMs` start when it starts. While a job waits, its store sets `waiting` to a sentence, and `GET /api/visual-gen/generate/status` returns it next to `status: 'running'`. Not in this line: the ARDY preflight probe, a SkinTokens run with `device: 'cpu'`, and the CPU mesh critic. A new local model that needs the card must use `gpuRun`.

**Blender MCP: one receipt envelope.** A script sent to the operator's live Blender ends, after any `raise`, with `pyReceipt(kind, fields)` (`src/lib/blender-mcp/receipt.ts`): one `print('POF_RESULT=' + json.dumps({...}))` line whose field values are Python expressions (`pyStr` for a literal). A 200 from the addon only means it accepted the code. `service.executeCode` normalises the reply and parses receipts once, and a caller asks `readReceipt(..., kind, expect)` for `confirmed`, `unconfirmed` or `mismatch`; only `confirmed` counts as success. The last receipt of the kind wins and every `expect` field must match exactly. Two scripts print receipts today: `compositor-stack.ts` and `dungeon-to-geometry.ts`.

**Blender file jobs never use the live session.** A file-to-file transform runs in its own `--background --factory-startup` Blender, never over the MCP bridge (which is the operator's open scene). FBX -> GLB is `runFbxConvert` (`src/lib/visual-gen/fbx-convert.ts` + `scripts/visual-gen/pof_fbx_convert.py`, spawned through `runLocalProcess`): import, bake rotation/scale on unparented meshes, triangulate, export GLB with Draco opt-in (the app's `SceneViewer` has no Draco decoder). It is `converted` only when the `POF_FBXCONV_DONE` receipt names a GLB that is on disk and newer than the run; a marker-less ending carries `processFailureReason`. `POST /api/visual-gen/fbx-convert` takes `{ inputPath, draco? }` (absolute, `.fbx`, exists — else 400/404), writes only into `generated/converted/` (an `ASSET_DIRS` row): `<stem>.glb`, or `<stem>-<6 hex>.glb` when that file came from another FBX (`takeFbxOutput` in `fbx-output-name.ts`; each GLB's source is written beside it as `<name>.source.json`, and the same FBX always replaces its own GLB), and answers `{ converted: true, url, meshes, tris, bytes }` or `{ converted: false, reason }`. `fbx-convert.test.ts` guards 0 occurrences of `read_factory_settings` under `src/lib/blender-mcp/scripts`.

**Rig check: a produced rig against every target.** `POST /api/visual-gen/rig-check` takes `{ name, dir, morphology? }` and resolves the file ONLY through the generated-asset allow-list (`safeAssetDir` + `safeAssetName`, `.glb` only — never a caller-named path; 400 on a bad name, dir or morphology, which lists the seven, and 404 on a missing file). It runs `gateRig(path, { morphology })` once (free and local: the glTF JSON chunk plus two accessors, no Blender, no model, no paid call). It answers `summarizeRigCheck(gate, RIG_PRESETS)` (`src/lib/visual-gen/rig-check.ts`, pure and client-safe, with only type imports from `rig-gate.ts`): `state` `rigged | not-rigged | unreadable` (the last two are 200 answers, not errors), naming class, joint, vertex and morph counts, the gate `verdict`, and one row per preset from `bindRigToPreset` `{ status, bound, required, unboundChains, reason }`. `recommended` is the first remap preset in `RIG_PRESETS` order whose binding is `bound`. Otherwise it is `null` and a `recommendationReason` names the positional names or the broken chains, and a conform target is never recommended.

## Tier-1 mesh gate: one gate request

What a generated mesh is held to is derived ONCE. `gateRequestFor({ assetClass, stage, targetExtentM?, sentBudget? })` (`src/lib/visual-gen/gate-request.ts`, pure) returns `{ deps, gradedAs }`: the class from `resolveAssetClass` (absent / unrecognised is stated in `gradedAs`, never graded class-blind in silence), ceilings from `critiqueThresholdsFor`, size from `targetExtentM ?? nominalExtentFor`, orientation from `expectsUprightFor`, and a budget ONLY when one was actually sent.

- The job-store builders are thin delegates that add only what their producer owns: `localCritiqueDeps` (TripoSR / Hunyuan / remediate: `raw`, no budget), `critiqueDepsForSpec` (Tripo: `raw`, the sent `faceLimit` in quads or triangles), `trellisGateDeps` (`raw`, the sent `decimation_target`), `critiqueDepsForFinish` (`finished`, `targetFaces`). A new producer is one call, not a fifth copy.
- `CritiqueDeps.orientation` is forwarded by `critiqueMesh` to `scoreMesh`, so a lying character now draws `orientation-lying` on its job verdict, and the /3d inspector shows the same WARN (below). It is a WARN (-15) that always carries its reason. Re-roll (`isAcceptable`), finish routing and remediation read fail codes only, so it never buys a paid roll or routes a finish.
- `MeshFinishJob.gradedAs` is projected by `GET /api/visual-gen/mesh-finish/status`, so a finished mesh says what it was held to.
- **The viewer grades through the gate.** The pure scorer lives in node-free `mesh-score.ts` (`mesh-critique.ts` re-exports it). `gradeViewerAsset` (`src/components/studio-3d/viewer/assetGrade.ts`) builds its request with `gateRequestFor({ assetClass, stage: 'unknown', targetExtentM })` and grades with `scoreGeometry({ faces, verts, bbox }, deps)` = `scoreMesh` unchanged on clean-topology metrics, so its `findings` equal the job verdict's on the six geometry codes (`GEOMETRY_CODES`). `StudioInspector` paints each row with that severity (over-ceiling is a WARN, not a failure), shows an orientation row, and a geometry-only roll-up naming `GATE_ONLY_CODES` as measured only by the Tier-1 gate; class-blind with no findings is `unmeasured`, never pass. Remaining follow-up: the class-blind MCP gate (`blender-mcp/mcp-gate.ts`).

## Delivered mesh: the verdict names its remedy

A delivered card answers "fixable locally, or pay again?" instead of leaving it to the operator. `remedyFor({ critique, assetClass, meshPath })` (`src/lib/visual-gen/delivery-remedy.ts`, pure, server-side) projects the two existing decisions (`assessStage`, `planFinishFromCritique`) onto one of three kinds. It never changes a verdict.

- `finish` ($0): basename + `generated/<dir>` of the mesh, `addresses` / `unaddressed`, and the planner's note. This also covers the budget-DEFERRED (`max-then-finish`) character whose `warn` reads as a green Complete.
- `reroll` (paid; `empty-mesh` / `degenerate-bbox`): a note only, with no button. Nothing re-rolls by itself.
- `none`: the reason (floater-only, critic unavailable, mesh outside `ASSET_DIRS`). `undefined` when nothing needs a remedy, so a clean card stays quiet.
- `GET /api/visual-gen/generate/status` projects `remedy` for a `done` job, because the client never receives `findings`. The MCP status path omits it.
- `POST /api/visual-gen/mesh-finish/remediate` with `{ name, dir, assetClass }` runs the free fix. A `routed: false` answer states why and starts nothing; a 202 is followed on `/mesh-finish/status`.

## Style DNA: one canon-aware resolver

Which Style DNA reaches a 2D prompt, and why not, is resolved ONCE on the server: `src/lib/visual-gen/style-apply.ts`. Call sites hand it typed inputs, `styleRequestOf(body)` → `{ apply, canonProfile?, catalogId? }`, never pre-rendered style text.

- `resolveStyle(db, req)` → `{ fragment, applied: { id, name } | null, withheld }`. The profile comes from `styleDnaForProfile`: the project's active style for PoF's own entities (no canon, or `pof`), and only that canon's style for any other canon (a DB binding, else the shipped per-subject-class variant picked by `subjectClassOf(catalogId)`). A canon-bound style never leaves its canon, and the project style never reaches another one. A canon with no style is `withheld` with the reason. `db` may be a thunk (`getDb`), and `apply: false` never opens it.
- `styledPrompt(prompt, res, max)` is `applyStyleFragment`. `applyStyle(db, prompt, req, max)` is a prompt route's whole style step and returns `{ prompt, styleDnaApplied, styleDnaWithheld, styleDnaDropped }`. `styleDnaDropped` is `styleFragmentPreview(...).dropped`, the same sentences the Style DNA editor shows. The length cap cuts the style, never the prompt: when the prompt leaves no room, it is sent as written and the style is `withheld` with the reason. `styleClause(db, req)` returns the fragment as a sentence clause for a prompt with its own style slot.
- Adopters: `/api/leonardo` (image mode, Leonardo's cap), `POST /api/visual-gen/generate-2d` (the 2D front) and `POST /api/visual-gen/contact-sheet` (the resolved clause becomes the sheet's `Style/medium:`; absent or withheld, the medium is `style` or the default as before). All three accept the fields as optional and report the outcome beside the result. Absent `applyStyleDna`, the provider gets the prompt byte-identical. A guard test fails if `src/app` or `src/components` calls `styleDnaForProfile` directly.
- `scripts/diablo/media.ts` keeps its own resolution (ablation flags). It is script-owned.
- `icon-set-plan.ts` (pure) derives which entities of a (catalog, step) still need an icon, groups them by `canonProfile`, splits each group into the fewest exact-fill grids of at most 16 cells (`SHEET_GRIDS`), and owns `SHEET_DEFAULTS` and `SHEET_PROVIDER_ID`, which the contact-sheet route reads. A blank brief is refused and the refusal names the entity. The route's uncut 502 carries `details: { sheetUrl, verdict, ...style outcome }`, so a paid sheet the gate would not cut stays reachable.

## PoF plugin routes: probes only read

A health check may only read. A POST of `{}` to `/pof/compile/live` or `/pof/snapshot/capture` IS the real request, so the Bridge Doctor's `probeHttpRoute` (`src/lib/bridge-doctor/probes.ts`) sends GETs only, and a route that changes something is never probed.

## Bridge transport: one kernel, the failure kind is a field

`bridgeFetch(url, {method, body, headers, timeoutMs, signal, fetchImpl, parseErrorBody, label})` (`src/lib/bridge/transport.ts`) is the one HTTP transport to the UE editor plugins. Three hosts delegate to it and keep their own public shapes and wording: `proxyToPofBridge` (`pof-bridge/proxy.ts`, every `/api/pof-bridge/*` route), `runPython` (`bridge/run-python.ts`, with `parseErrorBody: true` because the plugin answers its `{ok, data|error}` envelope on 4xx/5xx too) and `bridgeRequest` (`ue5-bridge/shared.ts`, behind `PofBridgeClient` and `RemoteControlClient`). A host never calls fetch or arms its own `AbortController`; `transport.test.ts` greps the three for it.

- It returns `{ok: true, status, data}` or a failure with `kind` (`unreachable` | `timeout` | `aborted` | `auth-rejected` | `http-error` | `malformed-body`), `reachable` (the plugin answered), `indeterminate`, `status` (the upstream status, or 502 / 504 / 499) and `detail` (snippets capped at 200 chars). An empty 200 is `malformed-body` unless the caller passes `emptyBodyOk`; only the Remote Control property write does, because the engine answers it with no body.
- The body is read as text and parsed outside the transport catch, so a live plugin that answers garbage is `malformed-body` (reachable), never `unreachable`. 401/403 are `auth-rejected` everywhere, and `pofProxyError` names the auth token.
- The deadline is composed with the caller's signal (either one ends the call) and holds even when a fetch ignores its signal. A timed-out or cancelled non-GET is `indeterminate`: the plugin may already have written the file or started the compile. Its detail says the outcome is unknown and must be checked before retrying. A timed-out GET is a definite failure.
- `bridgeRequest` returns `BridgeRequestResult<T>`: a `Result<T, string>` whose failure also carries `kind`, `reachable`, `indeterminate` and `status`. Callers that only read `error` (the connection managers, `/api/ue5-bridge/query`) keep working, and a consumer branches on `kind`, never on the sentence. The Bridge Doctor (`bridge-doctor/probes.ts`) and the test-gate executor still run their own fetch; they are the next adopters.

## Headless UE builds: the row precedes the spawn

`POST /api/ue5-bridge/build` starts a headless build; pof-mcp (`pof_ue_build`) is its caller since the Build Health tab was deleted.

- `start` and `rebuild` share `validateBuildTarget` (`src/lib/ue5-bridge/build-run.ts`).
- **Build ledger: the row precedes the spawn.** `BuildQueue.enqueue` inserts the `headless_builds` row as `queued` (`recordQueuedBuild`) before the build can spawn; when that insert fails, `POST start` returns 500 naming the record failure and nothing runs. `processNext` flips the row to `running` (`markBuildRunning`) before `executeBuild`, whose close handler upserts the full result; the queue then writes the summary only onto a row still queued/running (`settleBuildRow`: a lost write, a thrown executor, or a queued abort, which settles `aborted` with no duration). `GET ?buildId` answers every stage through the pure `resolveBuildStatus` (`build-status.ts`) over the live item and `getBuildStatusRow` (summary columns, never the log): a live item wins (`owned: true`); a settled row answers its summary; an unowned `running` row reads `running, owned: false` until it is older than `UI_TIMEOUTS.buildProcessTimeout`, then `failed, interrupted`; an unowned `queued` row is `failed, interrupted` at any age (the queue is in memory, so it can never start). 404 means the id was never recorded. `getBuildHistory` and `getHealthBuilds` (so the recurring-errors view too) read settled rows only (`TERMINAL_BUILD_SQL`), and health also skips a queued abort, so success rate is unchanged. The pof-mcp build wait settles on real builds with no pof-mcp change (it reads the same top-level `status`).
- `BuildQueueItem.progress` (additive, optional) holds the running item's latest `onProgress` line, so a status read shows it. The `build.progress` event still fires.
- **What the stored log says.** Each output stream hands over whole lines, so a cut chunk never splits an error or a `[N/M]` line. A build that could not start, or that ran past `UI_TIMEOUTS.buildProcessTimeout`, ends its log with that reason.
- `POST /api/ue5-bridge/build {action:'rebuild', buildId}` re-enqueues the recorded request (`getBuildRequestById` in `build-pipeline.ts`: target, type, configuration, platform, engine and `additionalArgs`; the finished result updates the row and keeps them). An unknown id returns 404. The lookup stays out of the route because pof-mcp's project-scope guard lists this route as `scoped: false`.

## Combat sweeps: one kernel, run as a job

The Predictive Balance sweep (`src/lib/combat/predictive-balance.ts`) owns no fight loop. Every heatmap cell and sensitivity step is one `runCombatSimulation` call into `src/lib/combat/simulation-engine.ts`, so its survival / TTK (`summary.avgFightDurationSec`) / DPS numbers describe the same fight the Combat Simulator, goal-seek and feedback comparison resolve. EHP and the canon one-shot facet are read from the engine's own exported `buildPlayerAttributes` / `buildEnemyAttributes`. A sensitivity step pins one player attribute through `OverrideCombatScenario.playerAttributeOverrides`, which is applied after scaling. Each cell keeps its own seed (`sweepCellSeed(archetypeId, level)`, `sens|attr|step`), so results do not depend on order.

- `planPredictiveSweep(config, enemies?)` is pure: it returns `{ registry, units: { scenario, sim }[], assemble(summaries, durationMs) }`, with units in report order. It runs no fights.
- `runPredictiveBalance` (sync, for tests and headless callers) and `runPredictiveBalanceAsync(config, enemies?, { signal, onProgress })` (the job) drain the same plan, and the job's report deep-equals the sync one apart from `durationMs`. The job calls `onProgress(0, total)` before its first cell and then `(k, total)` after each cell. Each cell goes through `runCombatSimulationBatched` in batches of `SWEEP_BATCH_SIZE` (200). It yields between batches and between cells and checks the signal at every yield. An abort resolves `{ aborted: true }` and never produces a partial report. `runCombatSimulationBatched` accepts `signal` for any caller. `yieldToEventLoop` uses `setImmediate` in Node and a `MessageChannel` task in the browser, because a nested `setTimeout(0)` is clamped to 4 ms per yield.
- New sweep features (solve and goal-seek over the sweep) drive this job or its plan. They do not add a second fight loop or a synchronous sweep on the UI thread.
- The economy routes follow the same rule on the server: `POST /api/economy-simulator/sweep` and `/goal-seek` run `runSensitivitySweepAsync` / `solveEconomyFlowForTargetAsync`, which yield before every full simulation and stop when the request's signal aborts. Their sync twins share the same steps and answer the same numbers. An async metric goes through `solveForAsync` (`src/lib/balance/goal-seek.ts`).
- The report carries its own axes: `levels`, `encounters[{ index, label, archetypeId }]` and `midLevel` (the swept level nearest the middle of the range, used by the headline, the DPS breakdown and the sensitivity steps), and each `HeatmapCell` carries `encounterIndex`. Encounter labels are unique (a collision gets `(Lv+N)`, then `#i`). A reader renders from the report alone, never from the live config.
- Tuning one cell (`src/lib/combat/sweep-tuning.ts`). `solveCellTuning(config, enemies, { level, encounterIndex }, lever, target, { signal, onEval, range })` narrows the config to one cell. Because of the per-cell seed, that narrowed run is the full-sweep cell. It first runs a 5-point pre-sweep over the lever's band (`COMBAT_TUNING_LEVERS`) and refuses a non-monotonic curve or an unreachable target, naming the sweep's numbers (`applicable: false`). It then runs the shared `solveFor` by replay: `solveFor` runs synchronously over a memo of evaluated lever values; a miss interrupts it, that value is evaluated as one `runPredictiveBalanceAsync` job, and `solveFor` re-runs. The tolerance is `max(solver default, 1/iterations)`, and an abort resolves `{ aborted: true }`. `diffSweeps(base, next)` returns per-cell survival/TTK deltas, alert churn by message, and canon status flips.
- The simulator screens are gone; `predictive-balance.ts` and `sweep-tuning.ts` have only tests as callers. The shared engine and the batched runner serve `/api/combat-simulator`.

## Encounter bands: one law, every surface reads it

A fight's survival rate and mean fight length become a verdict in one place, `src/lib/balance/encounter-bands.ts`. `difficultyBand(rate)` returns easy (≥ 0.9), fair (≥ 0.6), tough (≥ 0.35) or brutal; the cuts are `SURVIVAL_BAND_CUTS`. `fightLengthBand(ttkSec)` returns instant (< 1s), healthy, long (> 20s) or stall (> 45s), from `FIGHT_LENGTH_CUTS`. `bandSeverity` / `fightLengthSeverity` map a band to good, warning or critical (fair and healthy are good, brutal and stall critical). `isFlaggedSeverity` is the "this is a problem" test, and `survivalTone(rate)` is the colour of that severity. `SURVIVAL_TARGET` (0.65) and `TTK_TARGET_SEC` (4) are the tuning targets inside the good bands.

- Readers: the fight report (`src/lib/combat/fight-report.ts`, headline band) and the weapon comparison (`src/lib/combat/weapon-matchup.ts`), which grades each weapon's time to kill with `fightLengthBand` / `fightLengthSeverity`.
- A new surface that grades a fight (a solver target, a badge, an alert) imports these constants and functions. It never restates a cut inline.

## Encounter findings: one pacing authority

The encounter simulation (`src/lib/combat/choreography-sim.ts`) reports every balance alert and pacing defect through one module, `src/lib/combat/encounter-findings.ts`. `simulateEncounter` computes the tension curve first, then `deriveEncounterFindings(facts, curve)` returns `EncounterFinding[]` = `{ kind, severity, message, timeSec, endTimeSec? }` (`ChoreographyAlert` is an alias). What an enemy does on the timeline is the fight simulator's own rule: `chooseEnemyAbility` and `regenMana` in `simulation-engine.ts` serve both, and a stun holds in both.

- Balance kinds (`unknown-archetype`, `player-death`, `spongy`, `trivial`, `tedious-hp`, `burst-spike`) are read from sim facts against `ENCOUNTER_ENVELOPE`, the one threshold table. Its `bucketSec` is also the tension curve's default `windowSec`, so the two cannot drift.
- Pacing kinds are a 1:1 promotion of the curve's `tone: 'issue'` beats (`dead-zone`, `anticlimax`, `flat-pacing`). The curve is the only pacing detector: do not add a second one in the sim. A beat's tone comes from `BEAT_TONE` (`tension-curve.ts`), and `PACING_FINDINGS` is keyed on the derived `IssueBeatType`, so a new issue beat does not compile until it is mapped.
- Match findings across tuning passes by `kind` (plus time), never by message text: messages embed numbers.
- Tension intensity sits on a fixed basis: window flux divided by the effective player max HP, clamped to 1, never by the fight's own peak. `curve.basis` declares `{ windowSec, sampleStepSec, intensityReference, observedPeakFlux }` (the observed peak is diagnostic only). A fixed basis can saturate, so the climax is the LAST sample at peak tension. Peak tension therefore compares across passes and encounters.

## UE damage execution: one mirror, canon beside it

`src/lib/combat/ue-damage-execution.ts` is the one home of what `UARPGDamageExecution::Execute_Implementation` computes as shipped C++. It holds `UeExecInputs`, `evaluateUeExecution(inputs)` (raw = BaseDamage + AttackPower x Scaling; crit when `critRoll < critChance` at x(1 + CriticalDamage), uncapped; armour through `legacyArmorMitigation`, the retired pre-canon curve; floor 0), the C++ `EXEC_SNIPPETS`, and `UE_EXECUTION_STEPS`, a declared 13-row step table (id, phase, label, snippet, optional calculator input, worked expression, value).

- The shipped curve is never the verdict. `compareWithCanon(inputs)` runs the same inputs through `computeHit` (one Physical bucket, the same pinned crit roll) and returns `delta`, `deltaPct` and `divergences` (`armour-curve`, `crit-cap`). Defaults: shipped 53.85, canon 64.47 (+19.7%).
- The mirror models the documented formula. The open AttackPower-adds-zero defect (`docs/superpowers/specs/2026-09-22-combat-attackpower-adds-zero.md`) quotes the same expected hit (28.85).
- Do not spell the retired curve anywhere else. Guard: `src/__tests__/lib/combat/ue-damage-execution.test.ts`.

## Asset scan: edges are guesses

`POST /api/filesystem/scan-assets` lists a project's `Content/`. Its `inferDependencies` guesses edges from shared base names (mesh to material, material to texture). Present them as guesses; only UE's own manifest declares a reference.

## Weapon throughput: one law, canon crit and armour

`src/lib/combat/weapon-throughput.ts` is the one weapon-DPS law. `parseWeaponStats(w)` is the only parser of a weapon row's display strings (`'8-14'`, `'1.4s'`, `'5%'`) and returns `Result<WeaponStats>`: a malformed field is an `err` naming it (`baseDamage: expected "lo-hi", got "12"`), never NaN. `expectedWeaponHit` puts the damage midpoint in one Physical bucket and resolves it through the canon kernel's `computeHit` twice (non-crit, forced crit), weighed by the crit chance clamped to `CRIT_CHANCE_CAP`. So the ×2.5 crit, the 95% cap and the armour soft-cap are read from `canon-kernel.ts`, never restated. `dps = expectedHit / interval`.

- Options: `attributes: { str, dex }` applies `ATTRIBUTE_WEAPON_LAW` (+2 damage per STR over 10; −0.02 s per DEX over 10, floored at 0.3 s; +1% crit per 2 DEX over 10). `armour` is the target's armour rating on canon's curve (Titan Warhammer 18.82 → 17.55 DPS at armour 15). A target-aware readout (a weapon-vs-enemy matchup) passes `armour`; it does not write a fourth formula.
- `weaponDps(w, opts)` is the number (0 for a malformed row; `weaponThroughput` carries the reason). `weaponRoster(weapons, opts)` returns the rows sorted by DPS, category `groups` (avg/max, in `categoryOrder`), `best`, `meanDps`, `globalMax` and the `invalid` rows with their reasons, excluded from every figure. `WEAPON_ROSTER` (`src/lib/seed-data/sub_combat/data-metrics.ts`) is the no-target, no-attribute roster.
- Weapon vs target (`src/lib/combat/weapon-matchup.ts`, pure). `MATCHUP_TARGETS` is a no-armour dummy plus one row per `ENEMY_ARCHETYPES` entry (HP and armour read from `baseAttributes`). `rankForTarget(weapons, target)` runs `weaponRoster` with the target's `armour`, so DPS stays the one law; TTK = HP / DPS is graded by `fightLengthBand` / `fightLengthSeverity`, with `rankDelta` against the dummy ranking and `bandCounts`. `outOfBand(rows, n)` returns the flagged ids worst-first (severity, then log distance from `TTK_TARGET_SEC`). Armour reorders the roster: against the Hollow Knight (200 HP, armour 15) Twin Fangs (22.7 DPS unarmoured) kills in 11.64 s, slower than the Titan Warhammer (18.8 DPS, 11.39 s); 24 of 44 weapons change rank and Walking Staff stalls at 45.8 s. Elemental weapons stay in the one Physical bucket, so armour reduces them. Tests: `src/__tests__/lib/combat/weapon-matchup.test.ts`.
- Tests: `src/__tests__/lib/combat/weapon-throughput.test.ts`.

---

## Who may call a writing route

A page on any website can POST `text/plain` to this machine with no CORS preflight, so every route handler that
writes checks where the request came from, first thing. Three checks exist:

- `requireOperator` (`@/lib/api-auth`): the route spends money, starts a process, reads a folder the request names, or
  drives the engine. Refuses another website, and any caller without `POF_OPERATOR_TOKEN` when it is set.
- `refuseCrossSite` (`src/app/api/_lib/crossSite.ts`): the route keeps the app's own records (progress, canon, ledgers).
  Refuses another website only, so the app's own pages keep saving when a token is set.
- Both, and the page-token gates below, also refuse a request whose `Host` is not a name of this machine: a page can
  point its own DNS name here, and then its `Origin` and `Host` agree. `localhost`, IP addresses and the machine's own
  name (with or without `.local`) pass; list any other name in `POF_ALLOWED_HOSTS` (comma separated). A caller with
  the operator token is not asked.
- The page-token gates (`@/lib/game-status/gate`, `@/lib/voice/gate`): only the owner's click may do it.

A folder or file a request asks a visual-gen route to WRITE goes through `writeTargetRefusal`
(`src/app/api/visual-gen/_lib/writeTarget.ts`): inside `generated/` or the configured UE project, else a 400.

`src/__tests__/api/cross-site-writes.test.ts` walks every `route.ts`: a new writer without a check fails there, and its
`STILL_OPEN` list names the older ones that have none yet. That list may only get shorter.

## Coding conventions

These are enforced by `eslint.config.mjs` and the patterns in the codebase. Follow them in all new code.

### Import alias

Always use `@/` (maps to `src/`). Never use relative `../../` paths.

```ts
// correct
import { logger } from '@/lib/logger';
// wrong
import { logger } from '../../lib/logger';
```

### Logger, not raw console

`src/lib/logger.ts` exposes `logger.info`, `logger.warn`, `logger.debug`, `logger.log`. ESLint warns on `console.*` except `console.error`, which remains allowed as the standard error-reporting path.

```ts
import { logger } from '@/lib/logger';
logger.info('session started', sessionId);
// console.error('something broke') — still allowed
```

### No hardcoded hex colors

ESLint warns on any string literal matching `#[0-9a-fA-F]{6,8}`, and refuses one under the Floor Plan's own override. Instead:

- **Semantic status**: `STATUS_SUCCESS`, `STATUS_WARNING`, `STATUS_ERROR`, `STATUS_INFO`, `STATUS_BLOCKER` from `@/lib/chart-colors`
- **Severity/score tokens**: `SEVERITY_TOKENS.critical/high/medium/low` (bundles `color`, `bg`, `border`); `qualityColor(score)` maps 1–5 quality scores. A 0–100 score has ONE table, `SCORE_BANDS` in chart-colors (≥80 positive/ok, ≥60 medium/warn, ≥50 high/warn, else critical/bad; `scoreBand(s)`). Every score helper derives from it: `scoreBandToken(score)` (4-band severity token), `scoreStatusToken(score)` (status-token, 3-level ok/warn/bad with glyph) and `successRateColor(score)` (its colour). Never restate the cuts inline: `src/__tests__/lib/no-inline-score-ladder.test.ts` holds migrated files at zero and ratchets `src/components` at a pinned BASELINE. A cut may only move so a score reads less flattering, never more (`score-band-authority.test.ts` checks every retired ladder over 0..100)
- **Calm severity cards**: `severityAccentCard(token)` — for finding/gap/issue rows, prefer a neutral `bg-surface` card with `border-l-[3px] border border-border` + this helper's left-rule style over a full translucent `token.bg` fill (a wall of saturated red flattens hierarchy). Reserve `token.color` for the leading icon and the small badge.
- **Module accents**: `MODULE_COLORS.core/content/systems/evaluator` etc.; `TAB_ACCENT` for per-tab colors
- **Opacity**: `withOpacity(color, OPACITY_20)`, `statusBg(color)`, `statusBorder(color)` — never hand-roll `${hex}33`; the helpers accept any CSS color (a `var()` becomes a `color-mix()`, a raw suffix would be invalid CSS)
- **Dynamic class bug**: Tailwind JIT cannot process template-literal arbitrary classes (`bg-[${expr}]`). Use `style={{ backgroundColor: color }}` for runtime-dynamic colors.
- **CSS variables**: Use `var(--text-muted)`, `var(--glow-success)` etc. for theme-relative values in non-SVG contexts

### Timing constants from UI_TIMEOUTS

All delay/interval values come from `UI_TIMEOUTS` in `@/lib/constants.ts`. Do not hardcode millisecond values.

```ts
import { UI_TIMEOUTS } from '@/lib/constants';
setTimeout(reset, UI_TIMEOUTS.copyFeedback);  // 1500 ms
setInterval(poll, UI_TIMEOUTS.pollInterval);  // 3000 ms
```

Key entries: `toast` (3 s), `copyFeedback` (1.5 s), `raceConditionBuffer` (50 ms), `batchItemDelay` (800 ms), `heartbeatInterval` (2 min), `ue5HealthCheck` (30 s), `buildProcessTimeout` (10 min).

### Result\<T, E\> for fallible operations

`src/types/result.ts` defines `Result<T, E = string>` as `{ ok: true; data: T } | { ok: false; error: E }`.

```ts
import { ok, err, type Result } from '@/types/result';

function parse(raw: string): Result<ParsedData> {
  try { return ok(JSON.parse(raw)); }
  catch (e) { return err(String(e)); }
}

// Client-side API calls
const result = await tryApiFetch<Data>('/api/thing');
if (result.ok) { use(result.data); } else { logger.warn(result.error); }
```

Prefer `Result` over `throw`/`try-catch` for expected failure modes (API errors, parse failures, validation).

### React 19 ESLint gotchas

**Client-only render guard** — The `react-hooks/set-state-in-effect` rule errors on `useEffect(() => setMounted(true))` mount guards. Use the `useSyncExternalStore` hydration trio instead:

```ts
// Correct — no ESLint error, correct SSR/client split
const hydrated = useSyncExternalStore(
  () => () => {},  // subscribe (no-op)
  () => true,      // client snapshot
  () => false,     // server snapshot
);
```

Use it to gate portals and `document` access.

**Purity rule** — `Date.now()` and `Math.random()` in render (including `useMemo`) error under `react-hooks/purity`. Derive time windows from record timestamps (e.g., `createdAt`) rather than reading wall-clock time. Derive random seeds from stable props rather than calling `Math.random()` in render.

---

## See also

- [overview](overview.md) — high-level architecture map
- [ui shell](ui-shell.md) — the screens and their layout
- [state and persistence](state-and-persistence.md) — Zustand stores, SQLite, persist middleware, the project-flip owner
