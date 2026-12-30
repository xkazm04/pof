# Tiger Scope — Catalog Pipeline & `/layout` Studio (`src/lib/catalog`, `src/components/layout-lab`)

**Thesis:** Turn the Catalog Pipeline and `/layout` studio from a collection of isolated, single-shot step graders into a dependency-aware, self-healing design engine where repairs edit the saved draft with full judge/checker feedback, upstream sibling and canon changes surface their exact cross-catalog blast radius, and every completion badge reflects true L0–L4 evidence.

---

## Core Items (Essential to the Thesis)

### C1 — Draft-Aware, Self-Healing Repair Loop & One-Click CLI Fix
- **Cluster:** `[P22, P20, P27, P11, P08, P18, P03]` (Lead: `P22` · **4/4 council seats converged** · Peer mean up to `8.7/10`)
- **Effort:** `M` · **Dependencies:** None
- **Standard:** `game-production:catalog-pipeline-authoring/direction-as-first-class-produce-input`, `game-production:content-drift-and-revision/produce-direction-stamping`, `software-engineering:structured-output/schema-validation-and-repair`, `software-engineering:quality-gates/refusal-names-a-reachable-remedy`
- **Outcome:** When any step fails a checker or craft judge, clicking Fix in `/layout` (even on the 344 direction-blind text steps with global live mode off), fetching `pof_get_step`, or running `/api/one-shot/step` / `retryFailed` feeds the step's saved draft, un-truncated judge `FIX:` directive, and saved operator direction into the repair prompt, and runs up to 2 bounded `--resume` repair turns in the same Claude session so repairs edit the existing work instead of starting over from scratch.
- **Mechanism & Anchors:**
  1. **Draft & failure injection (`src/lib/catalog/stepPrompt.ts:50-71, 108-146`, `src/lib/catalog/headless.ts:445-482`, `src/app/api/one-shot/step/route.ts:261-285`):** Add `repair?: { draft: Record<string, unknown>; reason?: string; fixDirective?: string }` to `StepPromptInput` (stripping `NON_CONTENT_KEYS` via `src/lib/judge/payload.ts:12-27`, capped at 6k chars) so preview, headless recipe, and one-shot dispatch render `# CURRENT DRAFT (revise it, do not restart)` and `# WHAT FAILED`.
  2. **Full judge `FIX:` extraction & desk ungating (`src/lib/catalog/acceptance/judgeBridge.ts:160-174`, `src/components/layout-lab/steps/ux/judgeVerdictRecord.ts:38-88`, `src/components/layout-lab/steps/ArchetypeStep.tsx:405-412`):** Replace `v.findings.trim().slice(0, 200)` with `parseFindings(v.findings)` so `judgeBridge` puts the extracted `FIX:` directive into the failure reason and `JudgeVerdictDesk` activates automatically whenever a bound judge failure exists (without requiring `?ux=judge-verdict`).
  3. **One-click `liveOnce` CLI fix & direction persistence (`src/components/layout-lab/steps/shared/useStepProduceDoor.ts:52-75`, `src/components/layout-lab/steps/ArchetypeStep.tsx:275-299, 446-472`, `src/components/layout-lab/steps/StaticStepFrame.tsx:88-95`):** Add `liveOnce?: boolean` to `useStepProduceDoor` and `'live-once'` to `fixEffectOf` so produced direction-blind CLI-eligible steps (`brief`, `graph`, `rules`) offer a `Fix with CLI (1 dispatch)` button without setting `localStorage['pof-lab-live-produce']`; forward `fixDirection` in `StaticStepFrame.tsx:94`; and restore `readProduceDirection(art?.data)?.direction` on remount in `ArchetypeStep.tsx:461`.
  4. **Bounded `--resume` repair turns (`src/app/api/one-shot/step/route.ts:275-305`, `src/lib/one-shot/orchestrator.ts:53-82, 210-221`, `src/lib/claude-terminal/cli-service.ts:245-260`):** When `gradeStep` returns `fail` (or `pending` with `resubmit`/`fill-gap` settlement) and `sessionId` is present, run up to 2 short `--resume` turns with `fixDirectionFor` + missed `requiredFieldsOf` keys, stamp `attempts` in `_provenance`, and pass the prior `StepResult.reason` direction in `orchestrator.retryFailed()`.
- **Verify:**
  1. Golden/unit test: when a step has a stored draft and a judge/checker failure, `buildStepProducePrompt`, `buildStepRecipe`, and `/api/one-shot/step` produce byte-identical `# CURRENT DRAFT` (with `_provenance`/`produceDirection` stripped) and `# WHAT FAILED` containing the parsed `FIX:` directive from `parseFindings`.
  2. Component test: with global live mode off, a produced direction-blind `brief`/`graph`/`rules` step renders the `live-once` CLI Fix button, dispatches `POST /api/one-shot/step` once with `repair: true` and the corrective direction, leaves `localStorage['pof-lab-live-produce']` unset, `StaticStepFrame` forwards `fixDirection`, and `ArchetypeStep` restores `produceDirection` on remount.
  3. Route/orchestrator test: a mocked CLI session that returns miskeyed JSON on turn 1 and corrected JSON on `--resume` turn 2 persists one passing row with `_provenance.attempts === 2` (leaving `TEMPLATE`/`deferred` rows un-resumed), and `retryFailed()` sends a non-empty `direction` containing the prior failure reason.

### C2 — Input-Snapshot Lineage & Sibling/Link-Bound Judge Freshness
- **Cluster:** `[P07, P24, P04, P15, P12]` (Lead: `P07` · **4/4 council seats converged** · Peer mean up to `8.3/10`)
- **Effort:** `M` · **Dependencies:** None
- **Standard:** `game-production:quality-verdict-integrity/sibling-context-projection`, `game-production:quality-verdict-integrity/content-hash-binding`, `game-production:content-drift-and-revision/content-hash-vs-status-drift`, `game-production:wiring-contract-doctrine/cross-catalog-link-resolution`, `software-engineering:prompt-assembly/context-budgeting`
- **Outcome:** Every produced artifact records the exact sibling hashes its prompt consumed (`_provenance.inputs`), every craft judgment binds to both the target `content_hash` and the `context_hash` of the sibling projection it actually inspected at dispatch time, and editing an upstream sibling or cross-catalog link flags downstream dependents as `'upstream moved'` / `'context-changed'` in `/layout` and `rejudgePlan` while injecting live linked artifact summaries into downstream produce prompts.
- **Mechanism & Anchors:**
  1. **Sibling input lineage & budget ordering (`src/lib/catalog/siblingSteps.ts:39-75`, `src/lib/catalog/stepPrompt.ts:108-146`, `src/lib/catalog/artifactCommit.ts:134-150`, `src/lib/provenance.ts:12-33`, `src/components/layout-lab/steps/ux/siblingReconcile.ts:19-23, 73-88`):** Sort siblings referenced in `crossReferences`/`links` ahead of unreferenced siblings before applying `SIBLING_STEPS_MAX_CHARS` (12,000), return `inputs: { siblings: Record<string, string>; omitted: string[] }` (`label -> stepContentHash`), stamp `_provenance.inputs` on commit (echoed via `buildStepRecipe` / `pof_submit_artifact`), and surface carried vs. budget-dropped siblings across all steps.
  2. **Dispatch-bound `context_hash` on `judge_verdicts` (`src/lib/judge/siblingContext.ts:63-91`, `src/lib/judge/stepBinding.ts:18-34`, `src/lib/status/judge-verdicts-db.ts:62-90`, `scripts/judge-run.ts:329-343, 395-415`, `src/app/api/judge-verdicts/route.ts:112-120`, `src/lib/judge/bindingRule.ts:55-81`, `src/lib/judge/rejudgePlan.ts:107-160`):** Compute `contextHash = sha256(siblingContext)` at prompt build time; add nullable `context_hash TEXT` to `judge_verdicts`; pass `{ contentHash, contextHash }` from `judge-run.ts` at dispatch so edits during judgment never bind to unseen content; and classify `verdict.contextHash !== current.contextHash` as `staleReason: 'context-changed'` (keeping legacy `null` rows `unknown`).
  3. **Lineage drift coaching & live cross-catalog link projection (`src/components/layout-lab/coachLadder.ts:39-42`, `src/lib/catalog/reference/linkedReferences.ts:44-103`, `src/lib/catalog/acceptance/linkCheckers.ts:28-51`):** Add `lineageDrift(artifact, siblingsNow)` feeding `COACH_LADDER`'s `'drift'` rung (with one-click acknowledge/re-stamp), and upgrade `collectLinkedReferences` / `linkedReferenceBlock` to merge step-authored `readLinks(data)` with seed `entity.links` and append a compact summary of each target entity's latest passing `pipeline_artifacts`.
- **Verify:**
  1. Lineage & judge-binding test: produce `Concept Brief` then `Stats`, record a judge verdict on `Stats` (stamping `contentHash` + `contextHash`), then re-produce `Concept Brief` with changed content -> `lineageDrift(Stats)` returns `['Concept Brief']`, `classifyBinding` on `Stats` returns `state: 'stale', staleReason: 'context-changed'`, and a judgment dispatched before an edit does not bind to post-edit hashes. Re-producing `Concept Brief` with identical content or reordering JSON keys triggers zero drift.
  2. Cross-catalog link projection test: authoring a step artifact with `links: [{ catalogId: 'affixes', entityId: 'fire-res' }]` causes `linkedReferenceBlock` on subsequent steps of that entity to include both the `fire-res` seed fields and its latest passing `pipeline_artifacts` summary.

### C3 — Unified Verification Preview, Settle Door & Honest Completion Spine
- **Cluster:** `[P23, P02, P17, P16]` (Lead: `P23` · **3/4 council seats converged** · Peer mean up to `7.7/10`)
- **Effort:** `M` · **Dependencies:** None
- **Standard:** `game-production:content-acceptance-tiering/config-complete-vs-runtime-verified`, `game-production:wiring-contract-doctrine/no-gray-box-rule`, `game-production:acceptance-verdict-spine/three-layer-merge-order`, `software-engineering:hitl-approval/consent-gates`, `software-engineering:mcp-tools/tool-schema-design`
- **Outcome:** Both `/layout` (`NextStepCoach` and `CatalogMatrix`) and headless MCP (`pof_settle_catalog`) preview and execute staged L1/L2/packaging settlement (`bind-icons -> verify-static -> verify-packaging`) and L3/L4 drain queues (`boots editor` vs `skipped: no test name`, plus `projectedLifecycle` and `drainCanVerify`) from one panel, while the completion spine stops calling L0-only or partially-drained entities `'All steps are done.'` or `'verified'` without regressing server-proven L2 verdicts.
- **Mechanism & Anchors:**
  1. **Honest completion & L2/L3/L4 overlay spine (`src/lib/catalog/lifecycle.ts:120-153`, `src/components/layout-lab/labGlossary.ts:80-85`, `src/components/layout-lab/CatalogMatrix.tsx:247-249`, `src/lib/catalog/acceptance/resolveStepAcceptance.ts:23-35`):** Require `gatePasses > 0 && gatesUndrained === 0` before `deriveEntityLifecycle` promotes to `'verified'` (otherwise stay `'wired'` and name both counts); update `plainEntitySummary` and `CatalogMatrix` so config-complete all-L0/L1 rollups read `'Shape-complete, runtime unproven.'` while keeping `configComplete` boolean unchanged; and restrict `serverVerdictOverlay` to `persisted.tier` in `'L2' | 'L3' | 'L4'` so persisted L2 static/packaging passes still supersede browser `deferred` while persisted L0 passes cannot mask local L2 deferrals.
  2. **Unified Settle + Drain preview (`src/app/api/pipeline-artifacts/settle/route.ts:43-116`, `src/app/api/pipeline-artifacts/drain/route.ts:18-26`, `src/components/layout-lab/labArtifactClient.ts:154-160`):** Extend `GET /api/pipeline-artifacts/settle` to return the `collectDeferred` `GateJob[]` queue for the same filter, `projectedLifecycle` from `stagedIO`, and `drainCanVerify` (`false` when any undrained gate lacks a `testName`).
  3. **MCP `pof_settle_catalog` & `NextStepCoach` wiring (`tools/pof-mcp/src/tools/pipeline.ts:158-205`, `src/lib/catalog/stepSettlement.ts:56-75`, `src/components/layout-lab/coachSettlement.ts:122-127`, `src/components/layout-lab/NextStepCoach.tsx:86-125`, `.claude/skills/pof-mcp/SKILL.md:45-47`):** Add `pof_settle_catalog` wrapping `GET`/`POST /api/pipeline-artifacts/settle` (with `confirmDrops` protection), set `tool: 'pof_settle_catalog'` on `kind: 'settle'`, and wire `NextStepCoach` so `settle` and `drain` preview lifts, drops, and skip-vs-boot jobs and execute in place.
- **Verify:**
  1. Spine & overlay test: an all-L0 config-complete entity stays `'wired'` with summary `'Shape-complete, runtime unproven.'`; an entity with 1 L3 pass + 1 L3 deferred stays `'wired'`; all L3/L4 gates passing yields `'verified'`; a persisted L2 static pass supersedes a local `deferred`, while a persisted L0 pass does not.
  2. Settle/Drain preview & MCP test: `pof_settle_catalog({ catalogId, entityId, dryRun: true })` and `GET /api/pipeline-artifacts/settle` return staged pass counts, `GateJob[]` identical to `GET /api/pipeline-artifacts/drain`, `projectedLifecycle`, and `drainCanVerify: false` when a gate has no `testName`; confirming in `NextStepCoach` settles L1/L2 steps in place.

---

## Supporting Items (Amplify the Core)

### S1 — Inline Blind-First Judge Calibration in `/layout` & GlobalCoach
- **Cluster:** `[P06]` (Lead: `P06` · Peer mean `7.0/10`)
- **Effort:** `S` · **Dependencies:** None
- **Standard:** `game-production:quality-verdict-integrity/calibration-against-confirmed-labels-only`, `software-engineering:hitl-approval/oracle-before-gate`
- **Outcome:** While reviewing any step with real content in `/layout`, the operator can label it `fail`, `placeholder`, or `shippable` blind-first (before the judge's band is revealed), and `GlobalCoach` surfaces the next unlabelled step that best balances the 10-label calibration floor needed to unblock the paused quality program.
- **Mechanism & Anchors:**
  1. Mount `CalibrationLabelBar` (`src/components/status/CalibrationLabelBar.tsx:32-126`, currently only in `src/components/status/EvidenceModal.tsx:287`) inside `src/components/layout-lab/steps/ArchetypeStep.tsx:536-548` (and `StaticStepFrame`/`GenerativeStepFrame`) when `StepFact` has a judge class and the artifact holds real content (not `[template]`, `[sourced]`, or `UNGRADED:`).
  2. Add a low-priority `'calibration'` candidate to `src/components/layout-lab/globalCoachModel.ts:84-96` (ranked below `fail` and `drift`) that selects the next unlabelled judgeable artifact filling the thinnest band or deliverable class (`src/lib/judge/calibrationLabels.ts:72-79`, `src/lib/judge/calibration.ts:38-52`) until 10 confirmed labels exist.
- **Verify:**
  1. Component test: `ArchetypeStep` renders `CalibrationLabelBar` (with judge score hidden until labelled) on a judgeable step with real content, and omits it on `[template]`, `[sourced]`, or `UNGRADED:` rows.
  2. Coach & API test: `globalCoachModel` recommends the thinnest-band unlabelled artifact when no `fail`/`drift` issues preempt it, and recording 10 confirmed labels across bands transitions `/api/judge-calibration` standing out of `'unrun'`.

### S2 — Unify Items 18-Step Split Across `/layout` and Headless/MCP
- **Cluster:** `[P19]` (Lead: `P19` · Peer mean `6.0/10`)
- **Effort:** `M` · **Dependencies:** None
- **Standard:** `game-production:acceptance-verdict-spine/three-layer-merge-order`, `software-engineering:mcp-tools/tool-schema-design`, `game-production:catalog-pipeline-authoring/step-archetype-taxonomy`
- **Outcome:** The `/layout` studio rail, `pof_get_pipeline`, `pof_get_step`, `pof_submit_artifact`, and `nextEntityStep` walk the same 18 ordered `items` steps (`13` bespoke + `5` registry-only), so headless agents can no longer finish the 11 registered steps and report an item complete while 7 bespoke steps sit empty in the UI.
- **Mechanism & Anchors:**
  1. Extract a server-safe step manifest resolver from `src/components/layout-lab/catalogManifest.ts:75-172` and `src/lib/catalog/acceptance/stepGradability.ts:14-33` (`ITEMS_BESPOKE_CHECKERS` in `src/lib/catalog/acceptance/itemsBespokeCheckers.ts:279-287`) that returns the 18-step ordered union for `items` and the profile-scoped `CatalogPipeline.steps` for all other catalogs.
  2. Wire `src/lib/catalog/headless.ts:397-411, 520-529` (`listEntitySummaries`, `nextEntityStep`, `buildStepRecipe`, `submitStepArtifact`) and `src/lib/catalog/stepSettlement.ts:96-108` (`firstUnsettledStep`) through this resolver, generating checker-contract + canon recipes for the 7 bespoke-only labels without renaming any persisted DB keys.
- **Verify:**
  1. On an `items` entity whose 11 registered steps pass and whose 7 bespoke-only steps (`Attributes`, `3D Generation`, `Material / Texture`, `Animations`, `VFX`, `SFX`, `Inventory UI Integration`) are empty, `nextEntityStep` and `submitStepArtifact`'s `next.entityStep` return `'Attributes'` (matching the `/layout` coach), and `GET /api/catalog/step-recipe?catalogId=items&entityId=iron-sword&step=Attributes` returns 200 with the `ITEMS_BESPOKE_CHECKERS['Attributes']` contract.

### S3 — Executable Multi-Entity Closure Commissions
- **Cluster:** `[P13]` (Lead: `P13` · Peer mean `5.0/10`)
- **Effort:** `M` · **Dependencies:** None
- **Standard:** `software-engineering:scoring-rubrics/gap-ranking`, `software-engineering:scoring-rubrics/rubric-stability`, `software-engineering:fleet-orchestration/durable-fleet-state`
- **Outcome:** Designers can commission the greedy set-cover closure plan (`planClosure`) in one reviewed batch with a hard model-dispatch ceiling, resumable child entity runs, policy-version-pinned landing checks, and gap coverage reported separately for planned, config-complete, and verified entities.
- **Mechanism & Anchors:**
  1. Pin the plugin policy version in `src/lib/catalog/gap-analysis/landing.ts:87-110` and extend `analyzeCatalog` (`src/lib/catalog/gap-analysis/index.ts:92-121`) to break down cell counts by artifact acceptance tier (`planned` vs `configComplete` vs `verified`).
  2. Turn `planClosure` (`src/lib/catalog/gap-analysis/closurePlan.ts:58-86`) in `src/components/layout-lab/one-shot/CatalogPickerForm.tsx:63-86` into an executable multi-entity commission backed by `src/lib/one-shot/runPlan.ts:57-68` and `src/lib/one-shot/orchestrator.ts:200-221` with a parent dispatch budget ceiling and per-child resume.
- **Verify:**
  1. In the 2D rarity × type gap fixture (`src/__tests__/lib/catalog/gap-analysis/closurePlan.test.ts:16-57`), commissioning the 2-entity closure plan creates both child entities, enforces the parent dispatch ceiling `N`, resumes only the remaining child after interruption, and counts the gap closed at `configComplete` only when both entities' artifacts pass L0–L2.

---

## Leaps (Bold, High-Leverage Evolutions)

### L1 — Live Profile Canon Law Compiler, Formula-Tagged Contracts & Staged Blast-Radius Simulator
- **Cluster:** `[P26, P21, P10, P05, P01, P25]` (Lead: `P26` · **4/4 council seats converged** · Peer mean up to `8.0/10`)
- **Effort:** `M` · **Dependencies:** None (amplifies `C1` and `C3`)
- **Standard:** `game-production:design-canon-as-executable-law/canon-as-single-source-of-thresholds`, `game-production:design-canon-as-executable-law/parse-thresholds-from-prose`, `game-production:wiring-contract-doctrine/contract-injection-into-prompts`, `game-production:judgeable-spec-authoring/enumeration-closure-as-arithmetic`, `software-engineering:quality-gates/prose-rule-drift`
- **Outcome:** Editing a balance or economy canon rule for any game profile (`pof`, `diablo1`, `gtai`) compiles its prose into live numeric thresholds, previews the exact cross-catalog `pass <-> fail` flip list in memory before saving, enforces the saved numbers in live checkers (healing the `CanonDriftPanel.tsx:79` split-brain), and injects the exact mathematical formula and bounds into `# ACCEPTANCE CONTRACT FOR THIS STEP` across all 34 pipelines (eliminating `VALUE_GRADED_LINE`).
- **Mechanism & Anchors:**
  1. **Dynamic per-profile law compile (`src/lib/catalog/acceptance/invariants.ts:23-76`, `src/lib/catalog/acceptance/canonLaw.ts:26-70`, `src/lib/catalog/acceptance/types.ts:73-94`, `src/lib/catalog/canon/validation.ts:28-42`):** Replace module-load `CANON_SEED` constants with `compileCanonThresholds(rules, profileId)` read from `CheckerContext.rules` (returning `UNGRADED:` naming the rule if a law's prose fails to parse rather than silently falling back to a hardcoded default), and surface parse diagnostics in `validateRuleDraft`.
  2. **Symbol forwarding & formula-tagged contracts (`src/lib/catalog/acceptance/canonLaw.ts:46-52`, `src/lib/catalog/acceptance/invariants.ts:100-415`, `src/lib/catalog/acceptance/dataCheckers.ts:122-282`, `src/lib/catalog/acceptance/requiredFields.ts:46-127`, `src/lib/catalog/contractPrompt.ts:150-214`):** Copy `Object.getOwnPropertySymbols(checker)` in `canonLawChecker` (matching `canonLawShapeChecker` at `:66-69`) and tag all 15 `invariants.ts` checkers and 4 quantitative `dataCheckers.ts` checkers (`withinPercent`, `withinAbsolute`, `dpsConsistent`, `maxWordsPerEntry`) with `tagRequiredFields` carrying the compiled formula and bounds so `VALUE_GRADED_LINE` disappears across all 34 pipelines.
  3. **Zero-write blast-radius simulator (`src/lib/catalog/acceptance/regrade.ts:88-127`, `src/components/layout-lab/CanonRuleEditor.tsx:22-55`, `src/components/layout-lab/CanonDriftPanel.tsx:64-97`, `src/app/api/catalog/simulate-impact/route.ts`):** Extend `stagedIO` to accept draft `rules`, expose `POST /api/catalog/simulate-impact`, and render the `stagedIO` pass/fail flip list and compiled constants in `CanonRuleEditor` and `CanonDriftPanel` before Save.
- **Verify:**
  1. Contract & parity test: compiled `pof` thresholds match today's `CANON_SEED` constants (`POWER_TARGET = 100`, `POWER_TOL_PCT = 10`, `PRICE_RATIO = [0.8, 1.2]`, etc.), and iterating all 34 registered pipelines asserts that every quantitative/canon-law step produces non-empty `requiredFieldsOf(step.accept)` formula shapes and zero occurrences of `VALUE_GRADED_LINE`.
  2. Blast-radius & live-grade test: calling `POST /api/catalog/simulate-impact` with `proj-balance` changed from `±10%` to `±5%` leaves SQLite untouched while listing every stored `items`/`enemies` step that flips `pass -> fail`; after saving the rule to `project_rules`, both `buildStepProducePrompt` and `powerWithinTierTarget` enforce `±5%`, and a `diablo1` or `gtai` profile with a valid `proj-balance` rule grades `pass`/`fail` instead of `UNGRADED`.

### L2 — Pluggable Engine Host Adapter & Godot 4.7 Headless Verifier for `gtai`
- **Cluster:** `[P09]` (Lead: `P09` · Peer mean `5.3/10`)
- **Effort:** `L` · **Dependencies:** None
- **Standard:** `game-production:engine-host-contract`, `game-production:content-acceptance-tiering/config-complete-vs-runtime-verified`, `game-production:wiring-contract-doctrine/no-gray-box-rule`
- **Outcome:** `gtai` (locked on Godot 4.7.2) gains real L2 static checks (`.godot`, `.gd` `class_name`, `.tscn` node paths, `.tres` resources) and a `godot-headless` L3 batch `GateExecutor` so PoF's engine-truth guarantee holds across multi-game workspaces instead of deferring every `gtai` step with `"PoF's engine bridge is UE-only"`.
- **Mechanism & Anchors:**
  1. Generalize `src/lib/games/ueBinding.ts:18-29` and `src/lib/catalog/acceptance/staticVerify.ts:70-91` into a per-game engine binding (`{ kind: 'ue5' | 'godot', root }`) and add Godot L2 static checkers reading `project.godot`, `.gd` `class_name` declarations, `.tscn` node paths, and `.tres` resources under the bound Godot project root.
  2. Implement a `godot-headless` `GateExecutor` in `src/lib/test-gate-runner/executors.ts:42-50` and `src/app/api/pipeline-artifacts/drain/route.ts:41-81` whose `prepareBatch` executes `godot --headless --path <root> --script res://pof/gate_runner.gd -- <gate ids>` once per batch and records observed JSON verdicts per gate.
- **Verify:**
  1. Against a fixture Godot 4.7 project root: a `gtai` step whose L2 check names a missing `.gd` `class_name` or `.tscn` node path transitions from `deferred` to `fail` (naming the missing symbol) and to `pass` once added; a batch of L3 gates runs through `godot-headless` in a single boot and settles verdicts through `drainAll`; and `staticVerify` outputs for `pof` (UE 5.8) entities remain byte-identical.

---

## Deliberately Left Out

- **`P14` (Make player journeys executable acceptance contracts — `leap`, Effort `L`, peer `4.7/10`)**: Requires new C++ runtime observation adapters in the UE plugin (`GateAssertion` for quest/gold/faction state), which is out of scope per `brief.md:75` (no live Unreal Editor in this environment).
- **LLM-extracted law parameters (`P10`) & custom expression DSL (`P25`)**: Replaced by `L1` (`P26`/`P21`), which compiles canon prose into dynamic thresholds and prompt formulas deterministically at Effort `M`.
