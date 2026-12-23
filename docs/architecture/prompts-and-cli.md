# Prompt System and CLI / Task System

Composable prompt construction for every Claude Code invocation, plus the unified
`CLITask` abstraction that ensures callers never hand-build prompts or embed HTTP
calls in strings.

> **Removed 2026-12-22.** The terminal in the browser (its task queue, run arbiter, post-run bar and build cards), the
> `useModuleCLI` hook, the module views that dispatched through it, the prompt inspector and the prompt-evolution
> screens were deleted (step A3a of the [descope plan](pipelines-descope-plan.md)), with seven of the per-module prompt
> builders. Claude runs now start on the server. Section 4 lists where.

---

## Key files

| File | Purpose |
|---|---|
| `src/lib/prompt-context.ts` | `buildProjectContextHeader()` — single source of truth for project metadata, engine paths, build commands, dynamic scan, and error memory |
| `src/lib/engine-facts.ts` | `getEngineFacts(ueVersion)` — version-keyed engine truths (MSVC toolchain, Substrate, MegaLights, PCG, State Tree, Iris, Nanite displacement). The ONE place a prompt's UE claims live |
| `src/lib/prompts/prompt-builder.ts` | `PromptBuilder` — fluent builder enforcing a fixed section order |
| `src/lib/prompts/module-knowledge.ts` | `moduleKnowledge(moduleId)` — the ONE seam that routes `promptKind` + `module` + `knownAssetDomains` into a **standalone** builder's context header |
| `src/lib/prompts/animation-checklist.ts` | Per-module builder (animation); illustrates `.withProjectContext()` + `.withRawTask()` + `.withRawBestPractices()` |
| `src/lib/prompts/material-configurator.ts` | Per-module builder (materials); illustrates `.withBestPractices()` |
| `src/lib/cli-task.ts` | `CLITask` type hierarchy, `TaskFactory`, `buildTaskPrompt()`, callback registry (`registerCallback` / `extractCallbackPayload` / `resolveCallback`) |
| `src/lib/claude-terminal/cli-service.ts` | `startExecution()` — spawns Claude Code CLI, stream-json parsing, `CLIExecution` lifecycle, `buildCliArgs()` (model/effort pinning) |
| `src/lib/claude-terminal/callbacks.ts` | the `@@CALLBACK` format: `TaskCallback`, `parseCallbackMarker()` / `parseAllCallbackMarkers()`, `mergeCallbackBody()`, `postCallbackBody()` (`cli-task.ts` re-exports them) |
| `src/lib/claude-terminal/run-callbacks.ts` | `settleRunCallbacks()` — the server settles a terminal run's declared `@@CALLBACK`s once each, POSTing only to their `/api/` path on the app's own origin; `sanitizeCallbackDescriptors()` for the query POST |
| `src/lib/model-policy.ts` | Model-policy registry (WS0): `getModelPolicy(taskClass)`, `taskClassForDispatchType()`, `resolveDispatchModelChoice()` — the single source of truth for which model + effort powers each task class |
| `src/lib/prompt-evolution/dispatch-resolve.ts` | `composeTaskDispatch()` / `resolveActivePrompt()` — swaps the served prompt-evolution variant in before the prompt is built; `STATIC_VARIANT_ID` sentinel |
| `src/lib/prompt-evolution/engine.ts` | `resolveDispatchVariant()` (serve) / `recordTrialForServedVariant()` (record) / `concludeTest()` (decide) — the A/B loop |
| `src/lib/prompt-evolution/verdict.ts` | THE A/B verdict seam — `readFitness()` / `readTestVerdict()` (basis, rates, band, tie, per-arm shortfall, `canConclude`) and `decideWinner()` (the one crowning rule) |
| `src/lib/prompt-evolution/judge-fitness.ts` | `stampPromptVersion()` / `computeVersionFitness()` — joins judge verdicts to the quality-pack version that produced the artifact |
| `src/lib/prompts/quality/index.ts` | Quality pack + `PROMPT_VERSION` (hand-bumped) + `packFingerprint()` drift detector |
| `src/components/cli/skills.ts` | 12 `SkillPack` records; `buildSkillsPrompt()` / `resolveSkillsFromPatterns()` |
| `src/components/cli/store/cliPanelStore.ts` | Terminal session records. No screen starts a run in it today; the leave guard and the page title still read it |
| `src/components/layout-lab/steps/ArchetypeStep.tsx` | Catalog pipeline: `CliProduce.buildPrompt` prepends Project Canon before dispatching |

---

## How it works

### 1. Composable prompt system

#### `buildProjectContextHeader()` (`prompt-context.ts`)

The function branches on `ctx.dynamicContext?.projectType`:

- **`ue5` (default)**: Emits `## Project Context` with project name, UE version,
  module name, API export macro, engine path, required MSVC version, source root.
  Appends up to four optional sections in order:
  1. `## Existing Project State` — class/plugin/Build.cs scan from `DynamicProjectContext`
     (grouped by UE prefix A/U/F/E) (`prompt-context.ts`)
  2. `## Past Build Errors` — per-category error warnings from `ErrorContextEntry[]`
     (`prompt-context.ts`)
  3. `## Build Command` — full `UnrealBuildTool.exe` invocation derived from engine path
     (`prompt-context.ts`)
  4. `## Rules` — standard UE rules + optional `extraRules` from the caller
  
  After the rules block, four knowledge injections fire unconditionally (when non-empty):
  - `formatGotchas(promptKind, module)` — UE pitfall list from `src/lib/knowledge/ue-gotchas.ts`, scoped to the module's domains
  - `formatBinaryContentTripwire(promptKind)` — binary-file guard
  - `formatKnownAssets(domains)` — domain-scoped asset inventory
  - `formatKnowledgeTips(module, promptKind)` — the module's authored `KnowledgeTip`s (best-practice + feasibility) from `src/lib/knowledge/knowledge-tips.ts`, injected when a `module` is in context

- **`nextjs` / `generic`**: Routes to `buildWebAppContextHeader()` which emits
  framework, database, and API route / MCP tool instructions instead.

The function also exports helpers consumed by `buildTaskPrompt`:
- `getModuleDomainContext(moduleId, ueVersion?)` — resolves a `DOMAIN_CONTEXT` map
  keyed by `SubModuleId` (content, game-systems, and core-engine aRPG sub-modules).
  The map is **built from the engine facts for `ueVersion`** (memoized per engine
  version); the task handlers pass `ctx.ueVersion`, other callers get
  `DEFAULT_UE_VERSION`.
- `getRequiredMSVCVersion(ueVersion)` — a thin projection over `getEngineFacts().msvc`.

#### Engine facts (`engine-facts.ts`)

Every claim a prompt makes about Unreal Engine lives in ONE version-keyed record,
selected by the project's actual `ProjectContext.ueVersion`. Before this, 5.7-era
framing was hard-coded in three files while the live project ran UE 5.8, so daily
prompts taught the model stale truths (most loudly "MegaLights (beta)", which 5.8
promoted to production-ready).

| Fact | Consumed by |
|---|---|
| `msvc` | `getRequiredMSVCVersion` → the header's `Required MSVC toolchain` line |
| `substrate`, `substrateSlabHint` | `DOMAIN_CONTEXT.materials`, `material-configurator.ts` (Substrate half of the shading-model line + best practices) |
| `megaLights`, `pcg` | `DOMAIN_CONTEXT['level-design']` |
| `stateTree` | `DOMAIN_CONTEXT['ai-behavior']` |
| `iris` | `DOMAIN_CONTEXT.multiplayer` |
| `naniteDisplacement` | `material-configurator.ts` tessellation feature text |

Rules for changing it:

- **It is not a capability database.** Add a field only when a prompt already
  asserts that fact. Everything else stays out.
- **Conservative when unknown.** Where this repo records nothing about a feature's
  status on a newer engine, the older claim is carried forward and the text SAYS
  it is unverified (see `iris`) — never an invented promotion.
- **Sourcing.** Feature maturity comes from
  `docs/ue5-capability-integration-candidates.md`; the MSVC ranges come from the
  installed engine's `Engine/Config/Windows/Windows_SDK.json`
  (`MinimumVisualCppVersion` / `BannedVisualCppVersions` /
  `PreferredVisualCppVersions`). 5.8 has an **explicit** branch: minimum is
  14.38.33130, but 14.39–14.43 are banned outright, so `14.44` is the lowest
  family that is both allowed and preferred.
- Substrate and the Mixamo download contract each exist as exactly ONE literal
  (`engine-facts.ts` / `prompts/_shared.ts` `MIXAMO_DOWNLOAD_CONTRACT`). Do not re-state them.

#### `PromptBuilder` (`prompt-builder.ts`)

Fluent builder that assembles up to 7 sections in a fixed order:

| # | Section | Method | Required |
|---|---|---|---|
| 1 | Project Context | `.withProjectContext(ctx, opts)` or `.withRawProjectContext()` | Yes |
| 2 | Domain Context | `.withDomainContext(text)` | No |
| 3 | Task Instructions | `.withTask(title, body)` or `.withRawTask()` | Yes |
| 3.5 | Asset Specification | `.withAssetSpec(entity)` | No |
| 3.6 | Wiring Requirements | `.withWiringRequirements(reqs)` | No |
| 4 | UE5 Best Practices | `.withBestPractices(list)` or `.withRawBestPractices()` | No |
| 5 | Output Schema | `.withOutputSchema(text)` or `.withRawOutputSchema()` | No |
| 6 | Success Criteria | `.withSuccessCriteria(list)` | No |

`build()` throws if `projectContext` or `taskInstructions` are absent. Sections are
joined with `\n\n` — no caller manages separator whitespace. (`prompt-builder.ts`)

`audit()` returns a `{section, present}[]` row per builder section so the UI can
surface which sections were actually populated. For prompts that don't go through
`PromptBuilder` (hand-rolled strings), the same
shape is recoverable via `auditPromptString(prompt)` — it detects canonical
section markers by header keywords and returns `{section, label, present, required}[]`
plus a one-line `summarizeAudit()` summary. No screen shows either today.

The Asset Specification section (3.5) serialises a catalog entity's identity and
typed `data` payload as a JSON block. The Wiring Requirements section (3.6) always
emits granting / activation / dependency / verification sub-prompts and a `wiring`
output-field instruction; known hints render as a table when `reqs` is non-empty.

#### Per-module builders (`src/lib/prompts/`)

Each builder is a single function that wires a domain-specific config into `PromptBuilder`:

**Knowledge routing (`module-knowledge.ts`).** The standalone builders call `buildProjectContextHeader` directly rather than going through
`buildTaskPrompt`. Every one of them spreads `moduleKnowledge(moduleId)` into its
header options:

```ts
buildProjectContextHeader(ctx, { ...moduleKnowledge('materials'), extraRules: [...] })
```

`moduleKnowledge` derives the same three routing fields the `CLITask` handlers
pass — `promptKind` (`'ue-cpp'`; every standalone builder emits C++), `module`
(scopes `formatGotchas` to the module's domains **and** recovers its authored
`KnowledgeTip`s), and `knownAssetDomains` (`knownAssetDomainsForModule`, which
also maps the content modules `animations` / `ui-hud` / `level-design`). Because
the routing is kind- and module-scoped, joining it typically makes a builder's
prompt *shorter*: a materials prompt no longer hauls the GAS / Niagara /
motion-matching pitfalls it can never hit. Five builders are left: `level-design`
→ `level-design`; `material-configurator` and `post-process` → `materials`;
`animation-checklist` → `animations`; `ai-testing` → `ai-behavior`. The rail
`src/__tests__/lib/prompts/standalone-builder-knowledge.test.ts` iterates one
shared fixture table (`builder-fixtures.ts`) and fails if a builder file is added
without joining the routing.

**Header callers outside `src/lib/prompts/`** join the same routing: `evaluator/deep-eval-engine.ts` (the pass
prompt, extracted as the pure `buildDeepEvalPassPrompt` so it is testable) and `harness/executor.ts`'s
`buildAreaPrompt` (scoped to `area.moduleId`). A caller that passes only `extraRules` gets the full pitfall list
and no tips or known assets.

**The open project's module.** A dispatched prompt names the source folder, the class paths and the log file of the open
project (`getModuleName(ctx.projectName)`), not PoF's. Text written against PoF's own module (known assets, the catalog
recipes, the ability bundle contract) goes through `pathsForModule(text, moduleName)` (`lib/knowledge/module-paths.ts`),
which returns it byte for byte for PoF. `task-prompt-golden.test.ts` builds every task type for a second project and
fails on a `Source/PoF`, `/Script/PoF` or `Saved/Logs/PoF` in it. Step prompts of the catalog lab carry no project and
still name PoF's module.

**Two builders are also task types.** `TaskFactory.materialConfigurator` and `TaskFactory.postProcess` return their
builder's text unchanged: the builder already emits its own header, so the handler adds no second header, no wiring
block and no callback section. Each has a variant key that digests the whole configuration, because the prompt embeds
it. `task-material-configurator.md` and `task-post-process.md` in the golden rail are byte-identical to their
builder's own pin. `buildPostProcessPrompt(spec)` is the only post-process builder; its input is
`toStackSpec(effects, resolution)` in `lib/post-process-studio/stack-spec.ts`, and it prints the GPU budget. The old
server-side builder (`POST /api/post-process-studio`) answers 400; GET presets stays.

**One surface spec behind the material prompt.** `lib/materials/surface-spec.ts` is the single per-surface table
(prompt label, Roughness and Metallic defaults, default features, base sampler and instruction cost, shading path)
plus `resolveShadingModel(surface, features)`, `shadingModelLabel` and `FORBIDDEN_COMBINATIONS` / `refusalFor`. The
cost estimator (`lib/material-cost-estimator.ts`) and `buildMaterialConfiguratorPrompt` both read it, so the budget and
the `Shading model:` line name the same UE model, and the prompt carries a `### Shader Budget` section. The optional
`config.parentMaterial` makes the instance branch name the parent asset and its exact parameter set ("override only").

**Checklist runs are scored by the judge fleet, not by their own report (phase 1).** A checklist callback POSTs
`{ completed }` to `/api/checklist/complete`, which books the A/B trial with `success = completed !== false`: the run
grades itself. So an **experimental** checklist run (one served a real prompt-evolution variant, never the static path)
emits a second `@@CALLBACK`, to `/api/pipeline-artifacts`, filing its work product under `catalogId: 'checklist-runs'`,
`entityId: <moduleId>`, `step: <itemId>`, with `promptVersion` and `promptVariantId` in `staticFields`.
`status: 'pending'` and `tier: 'L0'` ride there too and win over the model's JSON, so a run can never grade its own
work. No checker is registered for this catalog; the judge fleet supplies the verdict. A static run emits nothing
extra. `verdict.readFitness(test, judged)` uses judged pass rates when both arms clear
`MIN_JUDGED_VERDICTS_PER_VARIANT`; otherwise it falls back to the self-reported completions and says which basis it
used. **Not yet done:** `step-facts.json` has no `checklist-runs` rows, so the judge fleet does not enumerate the
catalog.

**One verdict reading.** `lib/prompt-evolution/verdict.ts` is the only place an arm's rate, the 0.05 tie margin
(`TIE_MARGIN`), the z-test band (`strong|moderate|weak|none`), the decide-now shortfall and the basis are computed.
`decideWinner(test, reading)` is the single crowning rule: a gap of at least the margin wins on results; closer is a
tie broken by the lower average duration. `evaluateTestWithBasis` (auto) and `forceConclude(test, judged)` (decide
now) both crown through it, so a tie never falls to slot A by position. `readTestVerdict(test, judged)` is computed at
read time and never stored.

- `buildAnimationChecklistPrompt(step, ctx)` — injects animation-specific `extraRules`,
  builds the task from `ChecklistStep.{number, title, description, details, prompt}`,
  then appends a raw best-practices block covering `NativeUpdateAnimation`, montage
  delegates, the single-sourced Mixamo download contract, and commandlet automation
  gotchas (stamped with the project's engine version from `engine-facts.ts`).
  (`animation-checklist.ts`)

- `buildMaterialConfiguratorPrompt(config, ctx)` — resolves the shading model from surface
  + features via `lib/materials/surface-spec.ts`, adds render-feature instructions and
  the estimator's Shader Budget section, generates a three-file task description (master
  material or MID variant), then calls `.withBestPractices()` with UMD / TSoftObjectPtr /
  Substrate 5.7+ tips. (`material-configurator.ts`)

---

### 2. Unified CLI task abstraction

#### `CLITask` and `TaskFactory` (`cli-task.ts`)

Every CLI invocation is typed as a `CLITask` (`cli-task.ts`). The base interface
carries `type`, `prompt` (raw, before context injection), `moduleId`, and `label`.
Extended subtypes carry type-specific fields:

| Factory method | Task type | Extended fields |
|---|---|---|
| `TaskFactory.checklist()` | `checklist` | `itemId`, `appOrigin` |
| `TaskFactory.quickAction()` | `quick-action` | — |
| `TaskFactory.askClaude()` | `ask-claude` | — |
| `TaskFactory.featureFix()` | `feature-fix` | `featureName`, `status`, `nextSteps`, `filePaths`, `qualityScore`, `appOrigin` |
| `TaskFactory.featureReview()` | `feature-review` | `moduleLabel`, `features[]`, `appOrigin` |
| `TaskFactory.moduleScan()` | `module-scan` | `passes[]`, `previousFindings`, `appOrigin` |
| `TaskFactory.wbpStarter()` | `wbp-starter` | `targetClass`, `appOrigin` |
| `TaskFactory.procgenDungeon()` | `procgen-dungeon` | `roomCount`, `seed`, `appOrigin` |
| `TaskFactory.scatterBiome()` | `biome-scatter` | `density`, `seed`, `appOrigin` |
| `TaskFactory.mixamoImport()` | `mixamo-import` | `importDir`, `targetSkeleton`, `appOrigin` |
| `TaskFactory.characterSetup()` | `character-setup` | `source`, `playerMesh`, `enemyMesh`, `animBlueprint`, `enemyMaterial`, `appOrigin` |
| `TaskFactory.importAudioSet()` | `audio-import` | `setName`, `eventKey`, `surface`, `assets[]`, `appOrigin` |
| `TaskFactory.generate()` | `generate` | `entity`, `step`, `appOrigin` |
| `TaskFactory.evaluateTrack()` | `evaluate-track` | `entity`, `trackId`, `appOrigin` |
| `TaskFactory.draftAbilitySpec()` | `draft-ability-spec` | `catalogId`, `entityId`, `ref`, `instruction`, `appOrigin` |
| `TaskFactory.generateGasEffects()` | `generate-gas-effects` | `ref`, `effects[]`, `tagRules[]`, `scalars`, `catalogId`, `entityId`, `appOrigin` |

The `generate-gas-effects` task closes its loop with a callback to
`POST /api/ability-spec/codegen` (staticFields `catalogId`/`entityId`): the agent
reports `filesWritten` / `buildOk` / `seedRan` / `dataTableRows` / `missingTags`,
the route validates the raw JSON through `parseCodegenReport`
(`@/lib/ability/codegen-report`) and DERIVES the terminal status — a run that
skipped the seeder or saved 0 rows is `failed` with a reason, whatever it claims.
The report persists as the spec's `codegen` provenance (`ability_specs.codegen`).

The `run-ai-tests` task (`TaskFactory.runAITests(..., runId)`) never lets the
agent grade itself. Every sandbox prompt names a scenario's UE test through ONE
identity (`@/lib/ai-testing/test-identity`: `AI.BehaviorTests.<Class>.S<id>_<Slug>`,
matched by the rename-proof, prefix-free `S<id>_` prefix). The run prompt spells a
single headless boot via `buildBatchAutomationArgs` (pure, in
`test-gate-runner/batchAutomationArgs.ts` so client prompt builders can use it)
with `-ReportOutputPath=<project>/Saved/Automation/PoF-AITests/<runId>`. The
callback's staticFields carry `runId` / `reportDir` / `scenarioIds`, and
`record-run-results` checks the dir's shape (400 on `..` or any other path),
reads UE's `index.json` (`readReport`) and derives each scenario through
`deriveRunVerdicts` (`@/lib/ai-testing/run-verdict`): report pass means passed,
fail means failed, and an unmatched test or a missing report means error. The
agent's claim survives only as a note. A caller whose run ends without a
confirmed callback must POST `record-run-results` with `results: []`, or its
scenarios stay `running`.

An `ability_specs` row carries five slices —
`effects` / `tag_rules` (required) plus the additive, nullable `attributes` /
`relationships` / `loadout` columns that feed `AttributeSet.h` and
`GameplayTags.h` codegen. Legacy rows read those three back as
`undefined`. A POST is a **slice-merge**, not
a row replace: `upsertSpec` reads the row and applies `mergeSpecWrite`
(`@/lib/ability/spec`, inside one `db.transaction`) — `effects` / `tagRules`
replace, and each of `attributes` / `relationships` / `loadout` / `provenance`
is **kept when the key is absent**, replaced when named, and cleared only by an
explicit `null` (the route preserves absent vs `null`). So a writer
never destroys what it did not send, and the `draft-ability-spec` callback clears the forge provenance via
`provenance: null` in its staticFields. `upsertSpec` deliberately **never**
writes the `codegen` column: that audit trail is owned solely by the codegen
callback, so no other write can clobber it.

**One tag dialect.** UE5 spells every gameplay tag twice — a C++ identifier
(`Ability_Fire_Fireball`) and a tag string (`Ability.Fire.Fireball`). The app
speaks **dotted** everywhere: specs, spellbook data and the tag audit.
`@/lib/ability/tag-dialect` (`toDottedTag` / `toDottedTags`) is the single mapper,
re-exported from `ue5-source-parser.ts` for server code.
The tag audit (`@/lib/ability/tag-audit`) accordingly takes **three** sources:
declared C++ tags, tags referenced by parsed UE5 ability rules, and — via
`GET /api/ability-spec/tags` → `specTagReferences(listSpecs())` — the tags
app-authored specs reference, reported separately as `appReferenced`.

**One tag-rule direction.** A `TagRule` is **ability-owned**: `sourceTag` is the
ability the rule lives on, `targetTag` the gating tag, and `type` the GAS
container it lands in (`blocks` → `ActivationBlockedTags`, `requires` →
`ActivationRequiredTags`, `cancels` → `CancelAbilitiesWithTag`) — what GAS
stores on the ability, and what `deriveDefaultSpec`, forge adoption, the
draft-spec callback schema and `buildGenerateAbilityBundlePrompt` (which reads
only `targetTag`) all speak.

**One cooldown rule.** `buildGenerateAbilityBundlePrompt` resolves the ability cooldown through
`resolveGenerateCooldown` (`@/lib/ability/effect-codegen-prompt`). An effect named "Cooldown" that
disagrees with it is dropped and never becomes a GE Period.

Tasks whose `prompt` is empty (e.g. `featureReview`, `moduleScan`) rely entirely on
`buildTaskPrompt` to assemble all content from the extended fields.

**Batch feature review is scoped.** `POST /api/feature-matrix/batch-review` (body typed as
`BatchReviewStartRequest` in `src/types/batch-review.ts`) runs `featureReview` tasks one
module at a time; an optional `moduleIds` subset limits the batch (validated by
`resolveBatchModules` in `src/lib/evaluator/stale-review-plan.ts` — an unknown id is a 400
naming it, nothing starts), omitted = every module with definitions. Its client is
`scripts/review-module.mjs`.

#### `buildTaskPrompt(task, ctx)` (`cli-task.ts`)

The single code path for all prompt assembly — a switch on `task.type`:

1. Calls `buildProjectContextHeader(ctx, …)` (with `knownAssetDomains` derived
   from the module).
2. Appends `## Domain Context` from `getModuleDomainContext(task.moduleId)` when
   non-null.
3. For task types in `WIRING_TASK_TYPES` (`checklist`, `quick-action`, `feature-fix`)
   and UE5 projects, appends `formatWiringRequirements()` with module-specific wiring
   assets from `getWiringAssets()`.
4. For callback-bearing types, calls `registerCallback()` to get a `cb-<ts>-<n>` ID,
   then calls `buildCallbackSection(cb)` to produce the `## Submission` block.
5. Returns the assembled string. No caller builds prompts manually.

**Loud fallbacks.** Two degraded paths used to be indistinguishable from a normal
dispatch:

- A task type with **no registered handler** fell back silently to the raw
  `task.prompt` (no context, no knowledge, no callback). It now `logger.warn`s and
  stamps the prompt with `UNKNOWN_TASK_TYPE_MARKER` (`@@UNKNOWN_TASK_TYPE:<type>`)
  plus `UNKNOWN_TASK_TYPE_NOTE`, so the degradation is visible in the transcript.
- A `generate` task for a **catalog with no registered recipe** returns the bare
  `entity.name` — a one-word "prompt". The return value is unchanged (callers are
  unaffected) but it now warns and names the missing catalog.

Both are covered by the golden rail's `loud fallbacks` suite.

---

### 2b. The golden rail (`src/__tests__/lib/prompts/`)

Byte-level regression armour for every composed prompt, because concurrent fleet
sessions edit prompt text constantly and drift is otherwise invisible.

| File | Role |
|---|---|
| `golden.ts` | `expectGolden(name, actual)` — file-backed pin; on mismatch names the drifted markdown **section** before showing the line diff (via `lib/text-diff.ts`) |
| `__golden__/*.md` | The recorded prompts — reviewable in a normal diff, not an opaque `.snap` |
| `task-prompt-golden.test.ts` | One pin per `CLITaskType` (all of them, with a coverage guard against `taskPromptHandlers`) + one per standalone builder, + the loud-fallback suite |
| `builder-fixtures.ts` | The shared standalone-builder fixture table (also drives the knowledge rail) |

Re-record an intentional change with:

```
POF_UPDATE_GOLDEN=1 npx vitest run src/__tests__/lib/prompts
```

Every golden must be re-recorded **deliberately** and the diff explained in the
commit — an unexplained golden update is a silent prompt regression.

---

### 3. `@@CALLBACK` flow (numbered sequence)

The callback system replaces embedded `curl` calls. One shared parser owns the
marker format — `parseCallbackMarker(text)` in `claude-terminal/callbacks.ts` (regex + `JSON.parse`).
`extractCallbackPayload` (`{ callbackId, payload }`) and the server-side `awaitCallback`
(`cli-service.ts`, which wants the parsed object) both go through it, so the wire format can never drift between the two paths. The regex:

```
/@@CALLBACK:(\S+)\s*\n([\s\S]*?)\s*@@END_CALLBACK/
```

The id is any non-whitespace run — `cb-…` from `registerCallback` **or** `step-…`
from the one-shot routes — so the prefix is intentionally unconstrained.

**One run settlement (server, `run-settle.ts`).** Every server path that spawns a CLI run
and waits for it — `awaitCallback` (one-shot propose/refine/step), batch review
(`/api/feature-matrix/batch-review`) and the deep-eval job's executor — settles through
`settleExecution(executionId, { expect: 'callback' | 'end', timeoutMs?, signal? })`. It never
rejects: it returns `Result<{ text, callback }, { reason, message }>` with a closed reason
union `no-callback | no-result | timeout | cancelled | exit-nonzero | error-result | spawn-error |
not-found`. It reads the execution's event backlog and status at subscribe time (a spawn
that failed synchronously settles `spawn-error` at once), then listens live and on the
process `close`, so a run that ended cleanly without a marker settles `no-callback` the moment
it ends instead of holding the caller for the whole window. A CLI that exits without a `result`
line still ends the run for every listener: with text said, the service writes the result itself;
with nothing said, it emits an `error` event marked `noResult: true`, which reads `no-result`
(`no-callback` when a callback was expected). Only a still-`running` run is aborted — on the caller's timeout or signal
— so no taskkill hits an exited PID and a `completed` run stays `completed`. `awaitCallback`
throws the seam's message (`ended without a callback`, `callback timeout … (execution
aborted)`), and takes the request's `signal`: the three one-shot routes pass `req.signal`, so the
panel's Cancel (or a closed page) stops the session's process tree; batch review writes `mod.error = "<reason>: <message>"` (a callback-less or
rejected-callback run is `error`, never `completed`) on `UI_TIMEOUTS.batchReviewTimeout`,
and its abort is an `AbortController` the seam honours; deep eval passes its job signal, so
a cancel kills every in-flight pass. The runaway guard's error event carries
`timedOut: true` and reads `timeout`.

**Full sequence:**

1. **Caller** calls `TaskFactory.<method>()` to create a `CLITask` with `appOrigin`
   set to the running app's base URL. (`cli-task.ts`)

2. **`buildTaskPrompt`** calls `registerCallback({ url, method, staticFields, schemaHint })`
   which generates `id = "cb-<Date.now()>-<counter>"`, stores the entry in the
   module-level `_callbackRegistry` Map, and returns the ID. (`cli-task.ts`)

3. **`buildCallbackSection(cb)`** emits a `## Submission` markdown block instructing
   Claude to output a JSON object **wrapped** in `@@CALLBACK:<id>` / `@@END_CALLBACK`
   markers on their own lines. The `staticFields` are listed as fields Claude must
   NOT include (they will be merged server-side). (`cli-task.ts`)

4. **The caller starts the run**: a server route through `startExecution`, or any client through
   `POST /api/claude-terminal/query`.

5. **`startExecution()`** in `cli-service.ts` spawns `claude.cmd -p - --output-format
   stream-json --verbose --dangerously-skip-permissions`, writes the prompt to stdin,
   and emits `CLIExecutionEvent` objects for every parsed stream-json line.
   (`cli-service.ts`)

   `POST` and `DELETE /api/claude-terminal/query` start and stop a session, so both go through
   `requireOperator` (a cross-site origin, or a missing operator token when one is set, is
   refused). `GET /api/claude-terminal/stream` only watches a run by `executionId`; it never
   starts one.

   The `POST /api/claude-terminal/query` route resolves the **model policy** for the run
   before spawning: `resolveDispatchModelChoice({ taskType, taskClass?, model?, effort? })`
   maps the task type in the request body to a policy class via
   `taskClassForDispatchType`, reads `getModelPolicy(class)`, and passes the resulting
   `{model, effort}` to `startExecution` so `buildCliArgs` appends `--model`/`--effort`.
   Only content-aligned task types map (`feature-fix → fix-content`, `module-scan` /
   `feature-review` / `evaluate-track → judge-content`, `generate` / `draft-ability-spec`
   / `detect-stimuli → produce-text`, `generate-gas-effects` / `run-ai-tests →
   author-ue-test`); every other type (`checklist`, `quick-action`, `ask-claude`,
   free-typed `interactive`, …) is unmapped → no args appended → identical to the
   pre-wiring default. The route echoes the resolved pin back. Scripts / autonomous spawns can
   pass an explicit `model`/`effort` (validated; unknown values dropped) which wins.

   The final `result` line is normalized through the pure `result-metrics.ts`
   (`extractResultMetrics`) so the run's token usage + dollar cost surface as clean
   camelCase regardless of CLI result shape. **Spend is recorded SERVER-SIDE** in
   `cli-service` (`recordExecutionSpend`, fired from the `emitEvent` choke point on the
   run's terminal `result`/`error` event, guarded to record exactly once per execution),
   so the `cli_spend` ledger counts EVERY spawn — interactive, queued, autonomous
   (one-shot propose/refine/step, batch-review), and failed/aborted/synthetic runs — not
   just clean client results. Each row carries a `status` (`completed`|`failed`|`aborted`)
   and best-known attribution: the query route threads `{ moduleId, taskType, taskLabel,
   sessionKey }` from the request, and the autonomous routes pass their own `taskType`. Pre-flight estimates read only `status='completed'
   AND cost_usd>0` rows so failed/aborted zero-cost rows never drag the average down. See *state-and-persistence →
   `cli_spend`*.

6. **The run declares its callbacks; the SERVER settles them** (settlement lives with
   the run, not with a tab). The query POST carries the descriptors of every callback in the
   prompt (`callbackIdsIn(prompt).map(getCallback)`). The route keeps well-formed
   descriptors (`sanitizeCallbackDescriptors`) and passes them, with
   `appOrigin = getOriginFromRequest(request)`, to `startExecution`, which stores them on
   the execution. A run that declares none is unchanged (one-shot, batch review, free-typed
   prompts).

7. **`settleRunCallbacks({ text, callbacks, appOrigin })`** (`run-callbacks.ts`) runs in
   `cli-service` when the run's `result` arrives (or on a clean exit without one), once per
   execution (`callbacksSettling` latch): it parses **every** marker in the run's text
   (`parseAllCallbackMarkers`), keeps only declared ids, POSTs each id **once** (a repeated
   marker never double-POSTs), merges `staticFields` over the payload (`mergeCallbackBody` —
   static fields win), and is bounded per POST by `UI_TIMEOUTS.callbackSettleMax`. **The
   server is never a relay:** a descriptor is POSTed only to its `/api/…` path resolved
   against the app's own origin; one naming another host (or a path outside `/api/`) is
   `failed` and never fetched. The verdict (`confirmed` / `failed` / `missing`, plus the
   failed `{ callbackId, payload, error }[]`) is recorded as `execution.callbackStatus` /
   `callbacksFailed` and emitted as a `callbacks` event. The stream route forwards it as a
   `callbacks` SSE frame and, for a run that declared callbacks, closes after that frame
   instead of after `result`; `GET /api/claude-terminal/query` returns `callbackStatus`,
   `callbacksFailed` and `isError` alongside `status`.

8. **A client only reads the verdict**, from the `callbacks` frame or from `GET /query`. It never
   settles a callback itself. `resolveCallback` stays for server routes that registered their own
   callbacks (batch review).

**Callback truth.** The run's `callbackStatus` is `confirmed` (every marker's POST succeeded), `failed`
(a marker was emitted but its POST was rejected) or `missing` (no marker at all). Treat work as done
**only on `confirmed`**: a run that ended cleanly without a confirmed callback stored nothing.

---

### 4. Where Claude runs start today

| Door | Starts |
|---|---|
| `src/lib/dispatch/runner.ts` | a thought sent from the Floor Plan ([dispatch.md](dispatch.md)) |
| `src/lib/studio/threadRunner.ts` | a Studio conversation ([studio.md](studio.md)) |
| `/api/one-shot/propose`, `/refine`, `/step` | the one-shot flow |
| `/api/games/[gameId]/intake/run` | a game's intake |
| `/api/feature-matrix/batch-review` | feature reviews, one module at a time |
| `/api/evaluator/deep-eval` | a deep-eval job |
| `POST /api/claude-terminal/query` | any prompt a client sends. No screen of the app calls it today |

Of the `TaskFactory` methods, only `featureReview` is dispatched by the app (batch review). `askClaude` builds the tasks
`/api/ue-test-scaffold` returns, which it does not start. The other task types and their handlers are kept, pinned by the golden rail.

### 4.5 Prompt-evolution A/B loop (serve → record → conclude)

> `composeTaskDispatch` lost its caller with the module UI, so no new run is served a variant today. The routes that
> record and conclude trials stay.

A checklist dispatch does not blindly send the registry prompt. `composeTaskDispatch`
(`prompt-evolution/dispatch-resolve.ts`) resolves the variant first, and the resolved id
is stamped onto the task as `promptVariantId` — which `cli-task-handlers`'s checklist
handler puts into the callback's `staticFields`. The loop has three legs:

1. **Serve** — `resolveActivePrompt` POSTs `{ action: 'resolve-dispatch-variant' }`.
   Server-side `resolveDispatchVariant(moduleId, checklistItemId)`:
   - **A running A/B test on the item** → picks an arm with the epsilon-greedy
     `pickVariant` (`ab-testing.ts`: A and B each get 2 forced explore trials, then
     ε=0.2 exploration / exploit-by-success-rate with a faster-average tie-break).
     Returns `{ variant, testId, slot }` — the SERVED variant's id is what gets stamped.
   - **No running test** → the adopted/active variant (unchanged pre-existing path), or
     `null` so dispatch falls back to the task's static prompt and stamps `'static'`.
2. **Record** — the run's `@@CALLBACK` POST lands on `/api/checklist/complete`, which
   carries `promptVariantId` through the static fields. Any id other than `'static'` is
   handed to `recordTrialForServedVariant`, which finds the running test the variant is an
   arm of and books a success/fail trial against that slot (`recordTrialAndEvaluate` — an
   atomic SQL increment + `evaluateTest` inside one transaction). Booking is best-effort:
   a failure is logged and never blocks marking the item complete. The response reports
   `trialRecorded` so the loop is observable.
3. **Conclude** — `evaluateTest` may auto-conclude once the z-test/volume gate opens.
   The manual "decide now" path (`concludeTest` → `forceConclude(test, judged)`) returns
   `Result<ABTestView, string>`, crowns on the same reading and tie rule as auto-conclude, and **refuses below `MIN_TRIALS_PER_VARIANT` (3) trials per
   arm**, naming the shortfall; the API surfaces that as a 409 so the UI can say why
   nothing was decided. Previously it crowned slot A at zero trials (`rateA >= rateB`
   with both rates 0) — a coin flip dressed as evidence.

Adopting a winner / restoring a version flips the `active` flag, which changes what leg 1
serves once no test is running.

**One running test per item.** `engine.startABTest` returns `Result<ABTest, string>` and
refuses — naming the running test — while another test is still `running` on the same
(module, item); `start-ab-test` answers **409** with that reason. The reason: leg 1 serves
from the NEWEST running test (`running[running.length - 1]`) while leg 2 books to the
FIRST running test the served variant is an arm of (`getABTestsForItem` is `created_at ASC`),
so two concurrent tests sharing a baseline were served by one and counted on the other,
and the older test's challenger was never served again. Conclude (or let auto-conclude
finish) before starting the next test on the item.

**Leg 0 — fuel (baseline auto-seeding).** On a fresh DB there are no variants at all, so
leg 1 returned `null` forever and the rail never fired. A real dispatch
(`composeTaskDispatch(task, ctx, { seed: true })`) therefore
captures the prompt it just served as the item's **v1**: `resolveActivePrompt` fires
`{ action: 'seed-baseline-variant' }` **fire-and-forget** (never awaited — dispatch latency
must not pay for the write, and a failed seed never blocks a run). Server-side
`seedBaselineVariant` is **idempotent**: an item that already has ANY version is a no-op
read (`{ variant, seeded: false }`), so repeated dispatches cannot fork a second baseline
or disturb an adopted version. The seeded variant's text is byte-identical to the static
prompt (`origin: 'seeded'`), so the static golden rail is unchanged — only the stamped
`promptVariantId` moves from `'static'` to the baseline id on later runs. A preview
passes no options and therefore never seeds.

**Which task types are under test.** Variant serving covers `checklist` **and the
recipe-driven types** (`generate`, `evaluate-track`) — the latter matter because the
generate path is the only one whose OUTPUT the judge fleet scores, so its A/B can be
settled by an independent verdict instead of a self-reported success flag. Two mechanics
make that work:
- **Key** (`variantKeyForTask`): `\<catalogId\>::\<step\>::\<entityId\>` (tracks:
  `\<catalogId\>::track:\<trackId\>::\<entityId\>`). The entity id is part of the key on
  purpose — a recipe prompt embeds that entity's own spec, so a variant seeded for one
  entity must never be served to another.
- **Body** (`taskVariantBody` in `cli-task-handlers.ts`): these tasks carry `prompt: ''`
  and compose their text inside the handler, so there was nothing for a variant to
  replace. `composeTaskDispatch` now materializes the recipe body first (seeding captures
  THAT, not an empty string) and the handlers prefer a non-empty `task.prompt`. With no
  variant resolved the body equals what the handler would have recomputed, so the static
  prompt is byte-identical (asserted, and the `task-generate` golden is unmoved).

**Leg 2 on the recipe path.** The generate callback posts to `/api/catalog` with a
lifecycle payload that carries no prompt key, so the served id travels alone in the static
fields (added ONLY for a real variant — `'static'` adds no field) and the route books the
trial via `recordTrialForVariantId`, which finds the running test the id is an arm of.
A `verify` step counts as a success only when its `testResult` passed.

**Judge verdicts per variant.** `/api/pipeline-artifacts` POST accepts an additive
`promptVariantId` (read off the raw body — it is a provenance stamp, not graded input) and
`stampPromptVersion` writes it to `data._provenance.promptVariantId` beside
`promptVersion`, preserving one a producer already wrote. `computeVariantFitness`
(`get-variant-fitness`) then aggregates judge scores on that key with the same honesty
rule as version fitness: unjudged is `null`, never `0`, and static-prompt artifacts are
excluded because they belong to no experiment. An A/B test reads it through
`judgeScoresByTest()`, which counts only verdicts given since the test began: a variant
served earlier does not enter the test with old scores. Both tables are read once however
many tests are shown.

---

### 4.6 Judge verdicts → prompt fitness (the WS1 improvement loop)

The quality pack (`lib/prompts/quality/index.ts`) is prepended to every generative Produce
prompt, and the judge fleet scores what it produces — but the two were never read back
together, so a pack revision could not be shown to have helped. `lib/prompt-evolution/judge-fitness.ts`
is that join:

```
judge_verdicts (catalogId, entityId, step)
  ⋈ pipeline_artifacts (same primary key)
    → data._provenance.promptVersion     ← the fitness axis
```

- **Making the axis real.** `/api/pipeline-artifacts` POST — the produce `@@CALLBACK` target —
  now stamps `data._provenance.promptVersion` via `stampPromptVersion(data, promptVersion?)`.
  An explicit `promptVersion` in the payload (a replay/drain reporting the pack its artifact
  really ran under) wins; otherwise the pack version in effect at write time is recorded. An
  existing `_provenance` stamp is merged, never clobbered. **Grading is unaffected**: the
  server grades the *submitted* `data` and the stamp is added only to what is persisted, so
  acceptance can never move because of it (the additive-key pattern).
- **`PROMPT_VERSION` is a real, hand-bumped pack version.** Change any pack content and you
  must bump it to the next `q<n>`; `src/__tests__/lib/prompts/quality-pack-version.test.ts`
  pins the pair `{PROMPT_VERSION, packFingerprint()}` and fails loudly if content moved
  without a bump. (`packFingerprint()` is a pure FNV-1a over the whole pack — a *drift
  detector*, not the version. A hash-as-version was rejected: it would mint a new bucket on
  every typo fix and shatter the score history into single-artifact fragments, and `q1`/`q2`
  is what a human reads in the UI.)
- **Aggregation.** `computeVersionFitness(artifacts, verdicts)` (pure) returns
  `PromptVersionFitness[]`: produced/judged artifact counts, verdict count, mean score, pass
  rate, and `isCurrent`. Artifacts with no stamp are **excluded** rather than guessed into a
  bucket. `getPromptVersionFitness()` is the DB-backed entry point behind the
  `get-prompt-fitness` action.
- **Honest unknown.** A version whose artifacts nobody has judged reports `avgScore: null`,
  never 0. A genuine score of 0 is a measurement, `null` is not. Adoption stays manual.

Until artifacts are produced under a second pack version this shows a single bucket. That is
the expected steady state — the loop exists so the comparison is available the moment
`PROMPT_VERSION` bumps.

---

### 5. Skills packs (`skills.ts`)

12 domain-specific `SkillPack` records each have a `context` string (a compact
`## Skill: …` markdown block with concrete implementation patterns). Skills activate
in two ways:

- **Accepted sub-genres** (always active): `souls-like → souls-combat`,
  `diablo-like → loot-itemization`, etc. (`skills.ts`)
- **High-confidence pattern detections** (≥ 60% by default): `multiplayer-sync →
  networking-replication`, `procedural-generation → pcg-procedural`, etc. (`skills.ts`)

`buildSkillsPrompt(skillIds)` concatenates the `context` strings of all active packs
with `\n\n` and appends a trailing `\n\n` for inclusion as a prompt prefix.
(`skills.ts`)

`POST /api/telemetry` with `{ action: 'resolve-skills' }` answers the active `SkillId[]` for a project.

`injectSkillsIntoPrompt({ basePrompt, enabledSkills, resumeSession, runLabel })` (`skills.ts`) is the single
injection path. It prepends the enabled packs on the first run only (`resumeSession === false`), never on a
`--resume` continuation. Its callers were the terminal's two dispatch paths, so nothing injects a pack today.

---

### 6. Catalog pipeline — `ArchetypeStep` and Project Canon (`ArchetypeStep.tsx`)

For catalog pipeline steps that use the generic archetype renderer, `CliProduce.buildPrompt`
is:

```ts
(dir) => {
  const canon = canonContextFor(canonRules, catalogId, canonCategoriesForStep(spec));
  const pack = qualityPack(cls, catalogId);
  const contract = stepContractBlock(spec, entity);   // the step's OWN wiring contract + criteria
  return [pack, canon, contract, `Produce ${spec.label} for ${entity.name}. ${dir}`]
    .filter(Boolean).join('\n\n');
}
```

`canonContextFor` injects Project Canon rules as a structured prefix before the user's
free-text direction — the catalog pipeline's equivalent of the module system's
`buildProjectContextHeader`. **Category scope** comes from `canonCategoriesForStep`
(`@/lib/catalog/contractPrompt`): a step whose checker is a **content invariant**
(`isContentInvariant` — a wrong NUMBER fails it) gets the FULL in-scope canon so the
threshold it will be graded by is visible; a shape-only step keeps its narrower
`ARCHETYPE_CANON` slice (`brief → ['game']`, `schema → ['project','game']`).

**Canon profiles select the WORLD before categories** (`@/lib/catalog/canon/profiles.ts`, 2026-09-22).
A rule belongs to one profile (`ProjectRule.profile`, absent = `pof`, PoF's own world); a profile may
inherit named `pof` rules explicitly by id (engineering conventions — never category-wide, because
`project` mixes engineering law with design law). The profile is resolved PER ENTITY, never by a global
switch: an ingested entity's `provenance.canonProfile` (stamped from its `ReferenceSource`) travels on
`LabEntity.canonProfile` — set by every constructor through `canonProfileOf` — and
`buildStepProducePrompt` calls `rulesForProfile` before `canonContextFor`. An unknown profile throws.
The one-shot DESIGN prompt (a new entity is PoF's) filters to `pof`. `project_rules.profile` stores it
(additive migration runs before seeding); each profile seeds ONCE under its own marker, and a later edit to
a shipped rule's TEXT is reconciled by **canon drift** (next paragraph). Threshold checkers
(`acceptance/invariants.ts`, `balance/canon-conformance.ts`) still read PoF's `CANON_SEED` and are NOT
profile-aware yet — **superseded (W02):** the 8 law-backed invariants are wrapped by
`canonLawChecker(lawId)` and return `pending` + `UNGRADED:` where the entity's profile (`CheckerContext.canonProfile`)
has no such law; every step's `accept` is wrapped once at `registerCatalogPipeline` by the SOURCED guard (a seeded
artifact never grades `pass`). Markers live in `acceptance/markers.ts`.

**Canon drift: provenance-hashed sync with an operator review** (`@/lib/catalog/canon/canonSync.ts`, 2026-09-29).
Checkers and derivations read the SHIPPED law text; every produce prompt cites the `project_rules` copy. Each row
records `shipped_hash` (additive, nullable): `canonTextHash` of the shipped text it was last written FROM. Only
shipped-text writes stamp it (fresh seed, profile offer, restore-defaults, adopt, keep-mine); an operator upsert
never touches it. The pure `planCanonSync(shipped, rows, offeredIds)` gives each rule one verdict from a closed
vocabulary: `fresh` (equal; stamped if the stamp is stale) · `follow` (row still equals its recorded offer, shipped
moved) · `edited` (operator edit, shipped unmoved; no finding) · `conflict` (operator edit AND shipped moved) ·
`unrecorded` (legacy NULL stamp, differs) · `missing` (shipped, never offered) · `orphaned` (a seed id no longer
shipped). An offered-then-deleted id gets no verdict (a deleted rule never returns). **Only `follow` and the `fresh`
stamp are applied automatically** (`ensureTable`, once per process, so the machine-global DB tracks the shipped canon
of whichever checkout ran last); everything else ASKS: `GET /api/project-rules?view=drift` groups findings by profile
→ verdict with both texts, and `POST ?action=adopt-shipped | keep-mine | undo-adopt {ids}` (behind
`requireOperator`) answers them. **Adopt is reversible:** it archives the replaced row (every column, or its
absence) in `project_rules_adopted` first, and undo-adopt restores it byte-for-byte. keep-mine stamps the current
shipped hash, so the rule asks again (`conflict`) only when the shipped text moves again. Orphans are only surfaced;
removal is the explicit Delete. The lab's Canon view banners the active profile's drift and opens
`CanonDriftPanel` (old vs shipped per rule, per-rule Adopt / Keep mine, bulk "Adopt shipped for all N unrecorded"
with a count preview before the write, and Undo per adopted rule). The stamp is a `contentHash` of the canon
fields; changing that hash makes every stamped row read as edited, which only ever asks (never auto-writes).

**Canon law reach + refusal at authoring time** (`@/lib/catalog/canon/ruleReach.ts`, 2026-09-30).
`ruleReach(rule, pipelines)` → `{ scopeKnown, stepCount, steps, byCatalog }` is exactly the set of Produce prompts a
law enters, derived from the SAME `rulesForProfile` (own profile + profiles inheriting it) × `stepsForProfile` ×
`canonCategoriesForStep` × `selectRules` that `buildStepProducePrompt` uses — a parity test pins reach == the steps
whose built prompt carries the law (a global `game` law reaches 253 prompts; the same law as `art`, 77).
`validateRuleDraft(draft, pipelines)` (`canon/validation.ts`) is the ONE upsert check, run by the editor before POSTing
and by `POST /api/project-rules`: schema, registered profile, and scope ∈ `global` ∪ registered catalog ids — an
unregistered scope is refused `400 Unknown scope "<scope>"` (it used to be stored with 200 and reach nothing). The
route imports `pipelines/registry.generated` itself, so catalog scopes resolve in its own import graph.
`useCanonStore.upsert` is server-first: it POSTs, commits locally only on success and returns the `Result` — lab
previews read the store while dispatch reads the DB, so the old optimistic write cited laws the dispatch never
carried. `CanonRuleEditor` shows the live reach line, picks scope from a list, and stays open with the refusal;
'+ Add rule' is a local draft, so Cancel writes nothing.

**A produce prompt names everything its checker grades** (`acceptance/requiredFields.ts`): `fieldsPopulated` keys,
`minLength` text fields, `minCount` lists and the `wiringContract` STRUCTURE are tagged on the checker, collected
through `allOf`, and rendered FIRST in the step contract (`## Required fields`) so the size cap cannot drop them.
Before this, 102 of 114 key-graded steps hid at least one graded key from the producer. A value equal to
`REFERENCE_GAP` ("not in the reference") is graded as missing. An INGESTED entity also gets a `# REFERENCE VALUES`
section (`referenceValues.ts`) with its source row (REPRODUCE); since W03 (D11) an AUTHORED entity gets the same
section as `# ENTITY VALUES` (`entityValuesBlock` — stay CONSISTENT, state any change), so every entity's own design
data reaches its produce prompts. `labIdentityOf` gives every `LabEntity` constructor its canon profile and reference
in one place. **Linked references (2026-09-27, /diablo B33):** beside the sibling steps, a produce prompt also carries
the reference data of entities LINKED to this one in other catalogs (`src/lib/catalog/reference/linkedReferences.ts`:
incoming root links plus outgoing links to depth 2 — e.g. a character → its dialog tree's behaviour ledger → the quests
its handlers reference), under a "Linked reference … ground truth" heading, capped at 16,000 characters with an
explicit truncation marker. Threaded through `stepPrompt.ts`, `headless.ts`, the one-shot step route and the lab data
path so lab, headless and preview prompts stay identical. Why: a character producer that never saw the NPC's quests
and services DENIED them when told not to invent (27 % contradicted claims, W65). Profile-dependent keys (D14): a canon profile declares its damage-element set
(`canon/elements.ts`: pof fire/ice/lightning/chaos, diablo1 magic/fire/lightning); `resistancesPopulated` grades
`<element>Res` for the entity's profile and `requiredFieldsOf(checker, canonProfile)` names those keys in the prompt.

**Wiring contracts reach prompts** (`src/lib/catalog/contractPrompt.ts`). Pipelines author
137 `wiringContract` blocks + per-step `criteria` inside their produce bodies; for a long
time the ONLY consumer was the acceptance checker, so a CLI was asked to author an artifact
without being told the contract it would be graded against. `stepContractBlock(spec, entity)`
closes the gap: it renders the step's **declared** contract — `StepSpec.contract` (a
`StepContractDecl`: granted/activated/dependencies/verification, world-neutral, `{slug}`/`{name}`
filled for the entity) and `StepSpec.criteria` — as a capped `# ACCEPTANCE CONTRACT FOR THIS
STEP` block. It used to extract the contract by RUNNING the produce stub, which injected one PoF
entity's content (a specific ability, loot table, item, tuned number) into every entity's live
prompt; /diablo W02 produced three Diablo zombies with PoF's Ground Slam and the shape-only checker
passed them. Since W03 (D12) a stub never reaches a prompt: a step with no declaration injects no
contract (its graded structure still reaches the prompt via `## Required fields`). Declarations
are guarded by `src/__tests__/catalog/contract-declarations-neutral.test.ts` (no seeded entity id
or name of any catalog; the declaration sits where the checker grades the contract) and counted by
`npx tsx scripts/diablo/contract-coverage.ts`. Three seams share the block so the prompt is
identical wherever a step is driven:

| Seam | File | What it injects |
|------|------|-----------------|
| generic lab step (~330) | `ArchetypeStep.buildPrompt` | that step's own contract + criteria |
| headless / pof-mcp step | `catalog/headless.ts` `buildStepRecipe` | same block, same canon scope. The recipe's `example` is the body's output stamped by `stampTemplate` like any stub write, so a non-exemplar entity's data-blind example carries `data.template` and grades `pending` with a `TEMPLATE:` `exampleReason` (never handed over as passing data); `settle` and submit's `next: { settle, entityStep }` name the act that settles a verdict (`catalog/stepSettlement.ts` `settlementOf`: resubmit / fill-gap / produce / produce-live / drain / settle route / none for UNGRADED) and the lab coach ladder's next step (`pickLadderIssue` over persisted verdicts) |
| four-phase generation recipe | `catalog/recipe.ts` `recipeBuilder` | the **whole catalog's** contract-bearing steps as a `## Wiring Requirements` table + `## Success Criteria` (a `GenerationRecipe` phase has no defined mapping onto a named pipeline step, so all are injected) |

It is **injection only** — nothing re-derives, re-validates or grades a contract, so no
acceptance verdict can move. Everything is size-capped (`MAX_STEP_CONTRACT_CHARS`,
`MAX_CATALOG_CONTRACT_ROWS`, `MAX_CRITERIA_LINES`, `MAX_CLAIM_CHARS`) and the caps are
asserted against the LIVE registry by `src/__tests__/lib/catalog/contractPrompt.test.ts`.
Golden pins live in `src/__tests__/lib/prompts/__golden__/contract-*.md` /
`recipe-*.md`. `PromptBuilder.addSuccessCriteria` (appending) exists so a shared builder can
seed criteria a later phase adds to — `withSuccessCriteria` replaces the section.

See [../catalog/index.md](../catalog/index.md) for the full pipeline program.

---

### Codex CLI as a reviewed executor (`src/lib/codex-exec/`, `scripts/codex/dispatch.ts`)

A second CLI, OpenAI's `codex` (0.155.1), is driven headlessly as an EXECUTOR under Claude's review —
used by the `/diablo` loop for large volumes of well-specified work. It is not an app subsystem: no
route or UI spawns it; the overseer runs the dispatcher from a session.

- **Pure core:** `routing.ts` (tier → model/effort: `bulk` → `gpt-5.6-sol` low/medium, `complex` →
  Sol high/xhigh, `visual` → `gpt-6-astra`), `args.ts` (argv with the probed traps encoded — stdin
  closed / brief via `-- -`, `--` fencing the variadic `-i`, `--approve-for-me` instead of `-s` for
  tasks that run tests because Windows `workspace-write` refuses child processes), `events.ts`
  (`--json` stream → thread id, commands with exit codes, usage, completed-or-cut-off), `brief.ts`
  (repo laws travel IN the brief; schema-enforced report with `deviations` + `openQuestions`),
  `ledger.ts` (first-pass / accepted rates per tier · model · task class).
- **Dispatcher lifecycle:** `run` (own worktree `../pof-codex/wt/<id>` + branch `codex/<id>`, a
  `node_modules` junction, the generated pipeline registry) → `diff` → `resume` (same session,
  schema-enforced) → `land` (patch into the WORKING TREE only — never the shared index; refuses files
  with foreign WIP; warns on out-of-scope files) → `record` → `discard` (junction removed with
  `rmdir`, never recursively). Codex never commits; the overseer commits with a pathspec.
- **Process hygiene** (registry `subprocess-lifecycle`): wall-clock timeout and a stall watchdog
  (no events from THIS run for `POF_CODEX_STALL_MIN`, default 10 min) reap the child's process TREE
  with a polite → forced `taskkill /T` ladder scoped to its own PID, and the run status records which
  rung was needed (`timeout (forced kill)`). `list` flags a run whose host died mid-flight.

## Conventions / gotchas

- **Never hand-build prompts in caller code.** Use `TaskFactory` + `buildTaskPrompt`,
  or `PromptBuilder` for per-module builders. This keeps `@@CALLBACK` marker
  registration and context injection in one code path.

- **`staticFields` override Claude's output.** In `mergeCallbackBody` (server settlement and `resolveCallback`), the merge is
  `{ ...parsed, ...cb.staticFields }` — static fields win. This prevents prompt
  injection from spoofing `moduleId`, `entityId`, etc.

- **`appOrigin` must be set for callback-bearing tasks.** Use `getAppOrigin()` on the
  client (`src/lib/constants.ts`) or `getOriginFromRequest(request)` in server
  handlers to get the absolute URL. The server settles a terminal run's callbacks
  against its own origin and accepts only `/api/` paths there — a callback to another
  host is refused, never relayed.

- **`checklist`, `quick-action`, `feature-fix` get Wiring Requirements.** The set
  `WIRING_TASK_TYPES` gates the wiring block. Other task types (`ask-claude`,
  `feature-review`, `module-scan`, etc.) do not receive wiring context.
  (`cli-task.ts`)

- **UE5 vs web-app branching is transparent.** `buildProjectContextHeader` and
  `buildTaskPrompt` both gate UE-specific sections on
  `!dynamicContext?.projectType || projectType === 'ue5'`. Adding `dynamicContext`
  with `projectType: 'nextjs'` switches the entire prompt layer to web-app mode.

- **The callback registry is module-level and in memory.** It only supplies the descriptors a
  run declares at dispatch; the server settles the run itself. The registry auto-deregisters on a successful `resolveCallback`.

- **100-minute hard timeout.** `startExecution` sets a 6 000 000 ms `setTimeout`
  that kills the child process if Claude does not finish. (`cli-service.ts`)

- **Headless editor tasks judge success by log, not exit code.** Task types like
  `procgen-dungeon`, `biome-scatter`, `mixamo-import`, and `character-setup` embed
  this rule in their prompt text because `UnrealEditor-Cmd` exits non-zero on the
  known PillarsOfFortuneBridge shutdown null-deref.

---

## See also

- [overview.md](overview.md)
- [module-system.md](module-system.md)
- [../catalog/index.md](../catalog/index.md)
