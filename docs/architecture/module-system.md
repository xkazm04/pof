# Module System

A **module** is a game-development domain such as `arpg-combat` or `materials`. Three static registries say what each module contains: its checklist, its features and how to evaluate it. They are data. No screen renders a module any more; prompts, the evaluator, the harness, the GDD tools and pof-mcp read the registries.

> **Removed 2026-12-22.** The module UI (`src/components/modules/`), the shell that hosted it, the Next Best Action engine, the Evaluator, Game Director and Project Setup screens, and the hooks, stores and libs only they used were deleted (steps A3a and A3b of the [descope plan](pipelines-descope-plan.md)). The screens are now the Floor Plan at `/`, plus `/status`, `/story`, `/3d`, `/sim`, `/voice` and `/art`. UE know-how from the old views was kept in `docs/knowledge/ue5/`. Git history holds the rest.

---

## Key files

| Path | Responsibility |
|------|---------------|
| `src/types/modules.ts` | `SUB_MODULE_IDS`, `SubModuleId`, `ChecklistItem`, `KnowledgeTip`, `SubModuleDefinition`, `CategoryDefinition`, `PartialModuleMap` |
| `src/lib/module-registry.ts` | `SUB_MODULES` (checklists, knowledge tips), `CATEGORIES`, `SUB_MODULE_MAP`, `CATEGORY_MAP`, `MODULE_LABELS`, `getModuleChecklist` |
| `src/lib/feature-definitions.ts` | `MODULE_FEATURE_DEFINITIONS`, `MODULE_PREREQUISITES`, `CHECKLIST_FEATURE_MAP`, `MODULE_WIRING_ASSETS`, `buildDependencyMap`, `computeBlockers` |
| `src/lib/evaluator/module-eval-prompts.ts` | `MODULE_CONTEXTS`, `EVAL_PASSES`, `getPassesForModule`, `buildEvalPrompt` |
| `src/lib/feature-done.ts` | `isFeatureDone`: implemented or improved. The one done rule |
| `src/lib/checklist-progress.ts`, `src/lib/checklist-progress-keys.ts` | Counting ticks, and which progress keys a module may write |
| `src/lib/checklist-expectations.ts` | The C++ classes and members a checklist item must leave on disk |

---

## Who reads the registries today

| Registry | Readers |
|----------|---------|
| `module-registry.ts` | knowledge tips in dispatch prompts (`src/lib/knowledge/knowledge-tips.ts`), checklist tasks (`src/lib/cli-task-handlers.ts`), progress counts and keys, the GDD synthesizer and compliance audit, the project health engine (`src/lib/health-engine.ts`), the harness (`src/lib/harness/plan-builder.ts`, `executor.ts`), the deep-eval and batch-review routes, and the leave warning (`src/lib/shell/leaveRisk.ts`) |
| `feature-definitions.ts` | the feature-matrix routes (`batch-review`, `import`, `progress`), the harness plan builder and executor, the GDD compliance audit (`mappedFeaturesFor`), and prompts that list editor-authored assets (`getWiringAssets` in `src/lib/cli-task.ts`, `src/lib/knowledge/wiring-requirements.ts`) |
| `module-eval-prompts.ts` | the deep-eval engine and job, and the module-scan task in `cli-task-handlers.ts` |

`getRecommendedNextModules`, `getUnmetPrerequisites`, `buildDependencyMap`, `getDependentCounts`, `computeBlockers` and `resolveItemFeatures` have no reader outside `feature-definitions.ts` and the tests. Their screens are gone.

---

## The registries

### Identity: `SubModuleId`

`SUB_MODULE_IDS` lists every module slug and `SubModuleId` is derived from it. A new module starts there. Routes that take a module id check it against this list (`/api/feature-matrix`, `/api/module-scan/import`).

The comment above `ModuleSchema` still names a store key and a component factory as two more places to update. Both are gone.

### Registry 1: sub-module definitions (`src/lib/module-registry.ts`)

Each `SubModuleDefinition` has:

- `id` and `categoryId`
- `checklist?: ChecklistItem[]`: ordered steps `{ id, label, description, prompt }`, plus optional `dependsOn` (item ids in the same module), `features` (feature names from registry 2) and the flags `visualCheck`, `lightingCheck` and `characterCheck`
- `knowledgeTips: KnowledgeTip[]`: put into dispatch prompts by `formatKnowledgeTips()`

`CATEGORIES` has seven entries, and every category declares its members in `subModules`:

| Category ID | Label | Modules |
|-------------|-------|---------|
| `project-setup` | Project Setup | none |
| `core-engine` | Core Engine | `CORE_ENGINE_IDS`: the `arpg-*` modules and the `core-engine-plan` pseudo-module |
| `content` | Content | models, animations, materials, level-design, ui-hud, audio |
| `game-systems` | Game Systems | ai-behavior, physics, multiplayer, save-load, input-handling, dialogue-quests, packaging, blueprint-transpiler |
| `evaluator` | Evaluator | game-design-doc |
| `game-director` | Game Director | none |
| `visual-gen` | Asset Studio | asset-viewer, asset-forge, material-lab, blender-pipeline, asset-browser, import-automation, auto-rig, procedural-engine, scene-composer |

### Registry 2: feature dependency graph (`src/lib/feature-definitions.ts`)

`MODULE_FEATURE_DEFINITIONS` is a `PartialModuleMap<FeatureDefinition[]>`; not every module has an entry. A `FeatureDefinition` has a `featureName` (unique in its module), a `category`, and `dependsOn` entries written as `'featureName'` (same module) or `'moduleId::featureName'` (another module).

`MODULE_PREREQUISITES` is a separate, coarser graph from module to module. The harness plan builder orders its areas by it. The two graphs are maintained by hand and can disagree.

`buildDependencyMap()` turns the features into a `Map` keyed `moduleId::featureName`. `computeBlockers(depMap, statusMap)` returns a copy with `blockers` and `isBlocked` filled in; a dependency blocks unless `isFeatureDone(status)`.

### Registry 3: evaluator prompts (`src/lib/evaluator/module-eval-prompts.ts`)

`EVAL_PASSES` is the standard sequence: `ground-truth`, `structure`, `quality`, `performance`. A module whose context has a `tracePass` (`arpg-combat`) also gets `combat-trace`, through `getPassesForModule`.

`MODULE_CONTEXTS` maps a module id to its focus and its structure, quality and performance checks. A module without an entry gets the generic pass descriptions. `buildEvalPrompt(params)` joins the context with `FINDING_SCHEMA`, which asks for a JSON array of findings.

---

## Deep eval: a scan is a server job

`src/lib/evaluator/deep-eval-job.ts` holds one job per project on `globalThis`, behind `/api/evaluator/deep-eval`:

- POST `{ projectPath, ueVersion, projectName?, moduleIds?, scanId?, model?, effort? }` starts a job and answers `{ scanId, job }`. It answers 409 while one runs for that project.
- GET `?project=<path>` answers the job snapshot (`status`, `progress`, `result`).
- DELETE `?project=<path>` cancels it and kills every CLI pass in flight. The run settles with its honest partial result: unfinished modules are failed, never evaluated.

POST and DELETE are operator-guarded, because a start spawns the Claude CLI. The tab that called this route was removed; no screen or pof-mcp tool calls it today.

- **The engine has no transport.** `runDeepEval` in `deep-eval-engine.ts` takes an injected `executePass`. The job's default spawns each pass through the cli-service with the `judge-content` model class and `taskType: 'deep-eval'` for spend. Tests inject a fake, so the orchestration runs at zero model cost.
- **A pass that says nothing parseable is unmeasured, not clean.** `parseFindingsStrict` (`finding-collector.ts`) returns `[]` for a clean pass and an error for output with no JSON findings array. The result carries `passStatuses` and `passErrors` per module.
- **Passes persist as they end.** `deep-eval-pass-ledger.ts` writes one row per finished (scan, project, module, pass) to `deep_eval_passes`. A job started with an earlier `scanId` replays the passes recorded as `done` and runs the rest.
- **The finished scan is stored by its caller.** `POST /api/evaluator/results` writes one row to `evaluator_results` (`evaluator-results-db.ts`); GET `?limit=N` reads the history and `?latest=1` the newest. The job itself does not write there.
- **Two scans compare by fingerprint.** `fingerprintFinding(f, { includeLine })` keys on the line within one scan and ignores the line across scans, so a finding that only moved reads as persisting. `diffScans` and `mergeBaseline` in `regression-diff.ts` are pure and compare only the modules that were evaluated again. Only their tests call them today.

---

## Judge verdicts: history and standing

- **History is append-only.** `judge_verdicts` keeps one row per catalog, entity, step and judge, so a second judgment replaces the first. `src/lib/status/judge-verdicts-db.ts` writes every judgment to `judge_verdict_history` as well, in the same transaction and with the same `judged_at`. It keeps the newest `VERDICT_HISTORY_LIMIT` (20) per step and judge class and never prunes the current one. Acceptance does not read the history.
- **The trend is one projection.** `GET /api/judge-verdicts/history?catalogId&entityId&step[&judge]` reads it, and `buildVerdictTrend` in `src/lib/judge/verdictTrend.ts` turns it into points, delta and direction. A rise between two judgments of the same `contentHash` is judge variance, not a fix.
- **Standing decides what counts.** `GET /api/judge-verdicts` attaches a server-computed `provenance` to each row, because only the server holds the artifacts it is compared with. `isStanding` in `src/lib/judge/verdictStanding.ts` is the set acceptance condemns on. A figure about current quality must count that set only. Rows outside it are evidence: keep them visible, do not count them.
- **Dimension scores have one renderer.** `src/components/ui/DimensionScoreBars.tsx` draws the per-dimension scores in the `/status` evidence modal.
- **The evidence modal opens on the entity that holds the step down.** `src/lib/status/cellLedger.ts` runs the map's own `buildSwimlane` over one entity at a time and orders blocked first, then lowest rung, then entity id. A failed verdict read marks every row unavailable, never "no judgment". The ledger never feeds a grade.

---

## Game Director: playtest sessions over the API

The Game Director has no screen. Its sessions are written and read through `/api/game-director`. `?action=all-findings` answers `{ findings, total }`: the newest 200 of every session and how many there are.

**External ingest.** `src/lib/game-director/external-ingest.ts` turns a harness run (`game-plan.json` plus `progress.json`) into a session stamped `external`. Run it with:

`node scripts/game-director/ingest-run.mjs <state-dir-or-run.json> [--origin http://localhost:3001] [--project <path>] [--dry-run]`

The script only reads the files and POSTs `{ action: 'ingest-external', run }`, so the mapping has one implementation. It was built and verified against committed harness records, not against a live UE run.

**Stored runs.** `GET ?action=harness-runs&projectId=` lists a project's runs from `harness_runs`. `POST preview-harness-run` shows what an import would write and writes nothing. `POST ingest-harness-run` imports one run; a second import of the same run answers 409 with the session that holds it.

The mapping follows the registry subject `game-production/craft-judgment/playtest-signal-to-defect`. The contract is a gate:

- A record with no build identity, no declared coverage or no timeline is refused with its reason and writes nothing.
- A finding carries an evidence pointer or is refused. Frequency is stated with its denominator and never multiplied into severity.
- The harness's own narration goes to `suggestedFix` as interpretation and never reaches the router.
- A finding no module owns becomes a named `unrouted` entry, not a default bucket.
- Coverage, screenshots and playtime are `null`, meaning not measured.

**Findings go back to the feature matrix.** On completion, `routeFindingsToMatrix` (`matrix-routing.ts`) appends one line per owning module to that module's weakest matrix row. The line is appended, never overwriting; it is stamped `[game-director <sessionId>]`, so a second completion changes nothing; and it says when a session was simulated. An unscoped write-back is refused. Every outcome lands on the session's timeline.

**One session clock.** `game-director-db.ts` orders sessions by `datetime(created_at), rowid`; the rowid breaks ties within a second. `getHealthTrend(limit)` returns the newest `limit` completed sessions, oldest first.

**Regression analysis moves forward in session time.** `processSession` in `src/lib/regression-tracker.ts` stamps `regression_analyzed_at` and picks a mode. A session at or after the newest analyzed one runs `forward`: occurrences, status changes, the fixed sweep and alerts. An older one runs `backfill`: occurrences and counts only. So no order of analysis can mark `fixed` a fingerprint that the newest analyzed session contains. It is not order-independence: S1{X} S2{} S3{X} analyzed S1, S3, S2 ends `open`; in time order it ends `regressed`.

`simulate`, `ingest-external`, `ingest-harness-run` and `complete` all end in `completeSessionPipeline`: routing first, then the regression analysis, each written to the timeline, failures included. pof-mcp reads the tracker through `/api/regression-tracker`.

---

## Conventions and gotchas

**Knowledge tips reach dispatch prompts.** `buildProjectContextHeader()` (`src/lib/prompt-context.ts`) calls `formatKnowledgeTips(module, promptKind)` whenever a module is in context, beside the filtered `UE_GOTCHAS`, the binary-content tripwire and `formatKnownAssets(domains)`.

**`core-engine-plan` is a pseudo-module.** It has `isSpecialItem: true` and an empty checklist.

**The maps are mutable.** `SUB_MODULE_MAP` and `CATEGORY_MAP` are not frozen. Callers must not change them.

**`buildDependencyMap()` is memoized for everyone.** Do not annotate the shared map; `computeBlockers()` returns a copy.

**`ChecklistItem.dependsOn` stays inside its module.** It holds item ids such as `'ae-1'`, not feature keys. Order between modules belongs in `MODULE_PREREQUISITES` or `FeatureDefinition.dependsOn`.

**Checklist ids repeat across modules.** `arpg-inventory` and `ai-behavior` both define ai-1 and ai-3. Every entry in `CHECKLIST_EXPECTATIONS` names its owner `moduleId`; look it up with `getExpectationsFor(moduleId, itemId)`. `POST /api/filesystem/verify-semantic` takes `{ projectPath, items: [{ moduleId, itemId }] }`, checks each item against its owner's expectations, and names headers it could not read in `unreadable[]`. pof-mcp calls it.

**The UE toolchain requirements have one declaration.** `TOOLCHAIN` in `src/lib/project-setup/toolchain.ts` has the rows `engine`, `vs`, `msvc`, `wsdk` and `dotnet`. `/api/filesystem/browse` builds its detectors' ids and names, `generate-bootstrap` (`buildBootstrapPlan`) and `export-manifest` (`buildEnvironmentManifest`) from it. A new requirement is one row. Guard: `src/__tests__/api/filesystem-browse-toolchain.test.ts`.

**The UARPGSaveGame fields have one authority.** `src/lib/save-schema/fields.ts` feeds the save-points pipeline steps (`persistedFieldLines`, `ephemeralFieldLines`), the as-1 expectations (`saveGamePropertyNames`) and the as-1 checklist prompt (`AS1_SAVE_GAME_PROMPT`). So the class as-1 generates is the class as-1 verifies. Changing a save field is one edit there, plus a `SAVE_SCHEMA_VERSION` bump and a `MigrateSaveGame` migration. Known gap: the as-3 and as-4 prompts still gather location, XP and zone, which the class no longer carries.

---

## Blueprint transpiler

`/api/blueprint-transpiler` turns a Blueprint export into C++ or diffs it against existing C++; `/api/blueprint-transpiler/write` writes the files. The screen is gone, the routes and libs stay.

**Blueprint codegen and the Semantic Diff are two projections of one C++ member model.** `src/lib/blueprint-cpp-surface.ts` `deriveCppSurface(asset)` is the single record of what a Blueprint becomes: class name/prefix, each UPROPERTY with its specifiers, every UFUNCTION tagged by origin (`bp-function` / `custom-event` / `onrep-handler`), resolved event overrides (unknown and duplicate events kept as lists) and the replication block (`replication-scaffolder.ts`). It also holds `resolveEventOverride`/`deriveFunctionSignature` (re-exported from codegen) and `isEditorExposed` (the Edit* family only; `BlueprintReadWrite` exposes to graphs, not the Details panel). `generateCppFromBlueprint` renders the header and source from it; `computeSemanticDiff` compares the parsed header (`parseHeader`) against it. So diffing the transpiler's own output reports nothing, a header missing a custom event is `add`/`event`, a `ReplicatedUsing` that names an undeclared OnRep handler is an `add`/`function` conflict (UHT rejects it), and only UFUNCTIONs outside the surface count as C++-only. Custom-event and OnRep parameter lists are checked for presence only. Guard: `src/__tests__/lib/blueprint-semantic-diff.test.ts`. Names go through `cppMemberName` (spaces and punctuation removed; two names that collide are an error-severity warning). The parent resolves to its C++ name (`cppParentName`); a class that is neither actor nor component gets no constructor and its own override table (`OBJECT_OVERRIDES`: `Tick` is `NativeTick` on a widget). Custom events keep their parameters, and every function output after the first is a reference parameter. The parser gives pins and variables one type rule (`exportedType`: struct, class, enum, container and float precision), merges every event graph page into one, and lists macro graphs in `asset.macros`, which codegen reports as not translated. The construction script becomes an `OnConstruction` override.

**Transpile fidelity is counted per node.** The node walker records a disposition for every node it reaches: `emitted`, `consumed` (a VariableGet that an emitted statement reads), `structural` (the event or function entry), or `refused` (a `// TODO` stub with the reason, stamped `(node <id>)`). A node never visited is `unreached` and names the node in front of it. The result carries the list as `TranspileResult.nodeLedger`. Whoever counts it leaves structural nodes out of the denominator and never counts an unreached node as translated.

**Exec wires follow the same rule.** A Sequence emits each output in order. Any other node with several exec outputs and no rule of its own (cast, switch, loop macro) emits none of them. A wire that loops back or leaves the export leaves a stub and a warning. A wired `self` pin is the object acted on: a variable becomes `if (Mesh) Mesh->Call();`, anything else is refused, never emitted as a call on this. A call into an engine function library (`/Script/Engine.KismetMathLibrary`) is written with its class and header. A latent call (Delay, or any node with a `LatentInfo` pin) is refused together with what follows it, because C++ would run that in the same frame.

**An overwrite is judged by member, not by line.** `reviewOverwrite(header, source, className)` in `src/lib/blueprint-transpiler/overwrite-review.ts` returns `new-file`, `no-loss` or `loses-members`, with the lost members, the changed specifiers and the lost definitions. A reordered header is `no-loss`. No caller uses it since the write dialog was removed; the write route does not run it.

---

## See also

- [Overview](overview.md)
- [Prompts and CLI](prompts-and-cli.md)
- [Project status](project-status.md)
- [Catalog pipeline index](../catalog/index.md)
