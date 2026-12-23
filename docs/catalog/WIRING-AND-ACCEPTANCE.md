# Wiring & Acceptance — UE ↔ SQLite balance, acceptance tiers, parallel-CLI model

Research feeding the multi-pipeline plan. Answers four operator questions: (1) what data lives in the UE project vs SQLite, (2) acceptance for Leonardo/Blender (human gallery selection), (3) how far an automated UE "live check" can go (live run + codebase analysis), (4) how 5–9 parallel CLIs each operate maximally with the live-UE step as an **accepted, skippable gap**. Grounded in the existing code — much of the plumbing is already present.

## 0. What already exists (so we extend, not rebuild)

**SQLite (`~/.pof/pof.db`, `src/lib/*-db.ts`):**
- `catalog_lifecycle` — `(catalog_id, entity_id)` → `lifecycle`, `ue_assets[]` (JSON), `last_test_result`, `last_verified_at`. The `@@CALLBACK` system → `POST /api/catalog` records the step's `ueAssets` (`upsertLifecycle`, `catalog-db.ts`) and then defers to the derivation (`syncEntityLifecycle`) — there is no `resolveTransition` ladder; see "One lifecycle writer" below.
- `catalog_entities` — `(catalog_id, entity_id)` → the whole `StoredCatalogEntity` as JSON + `source` (`user|one-shot|ingest`; an `ingest` row carries per-row `provenance` incl. a licence note — `src/lib/catalog/ingest/`). The durable record of a USER-created entity; `seededEntities()` returns the union of the code seeds and these rows (a persisted id can never shadow a code seed — the collision is reported by `entityCollisions`, never merged). Four writers, through `upsertEntity` (`catalog-db.ts`), its first-read restore, or (the contracts sync alone) their own statement: `POST /api/catalog-entities` (`user`/`one-shot`), the contracts sync (`games/quests/questMirrorDb.ts`, source `ingest`), the game-intake import (`game-intake-db.ts`, source `user`), and the `games/<id>/entities.json` file restore that inserts rows on first read. Without it a one-shot draft lived in `localStorage` while its artifacts went to SQLite, so no server path could resolve it and every gate silently exempted it.
- `pipeline_tracks` — per-entity production-track state (`not-started|in-progress|done|blocked`).
- `ability_specs` — GAS authoring state (`effects[]`, `tag_rules[]`, optional `provenance` JSON: adopted-forge C++ + prompt) → `POST /api/ability-spec`. The B3 codegen input. The editors that loaded and saved it were deleted 2026-12-22; the route stays.
- `headless_builds` — **a UE build queue/results table** (`/api/ue5-bridge/build`). Already a single-resource serialization point.
- `visual_verifications` — **agentic screenshot + Gemini HUD verdicts** (`/api/verify/visual`). The visual-gate infra already exists.
- `balance_baselines`, `session_analytics`, `error_memory`, plus run-history (`procgen/scatter/mixamo/audio_import`).

**Not in SQLite:** the catalog entity's typed `data` payload (ItemData, SpellbookAbility…) lives in **seed files** (`src/lib/catalog/seed-*.ts`) + client localStorage. Only *lifecycle + assets + verdicts* are server-persisted.

**UE project (`C:\Users\kazda\Documents\Unreal Projects\PoF`, UE 5.8):**
- Modules: `PoF` (runtime), `PoFEditor` (editor, has PythonScriptPlugin/AssetTools/IKRig).
- Source-of-truth structs: `FARPGAbilityCatalogRow`, `FARPGGeneratedAbilityRow`, `FARPGAttributeInitRow`, `FARPGCurrencyDef`, `UARPGAttributeSet` (the stat schema), GAS `UGE_*`/`UGA_*`.
- DataTables: `DT_AbilityCatalog` (written by `Content/Python/seed_ability_catalog.py` in the Unreal project; the app constant it was synced from, `CHARACTER_ABILITIES`, no longer exists), `DT_GeneratedAbilities` (from `Effects/Generated/manifest.json` + generated `GA_/GE_` C++ via `seed_generated_abilities.py`).
- Verification: `AARPGFunctionalTestBase` (phased) + ~15 `VS*Test` subclasses; headless via `UnrealEditor-Cmd … -run=pythonscript`/`-run=ContentValidation`/PIE, judged by **`-abslog` markers, not exit code** (headless shutdown null-derefs).

## 1. The UE ↔ SQLite balance (what lives where)

The dividing line is **intent vs. realization**:

| | **SQLite (`~/.pof/pof.db`)** — *authoring & pipeline system-of-record* | **UE project** — *realized engine truth* |
|---|---|---|
| Holds | The spec/intent + where we are: per-step produced artifacts, lifecycle, acceptance verdicts (per tier), the asset-path manifest, human selections, test/visual verdicts | What actually exists & runs: compiled C++ (`GA_/GE_`, structs), DataTable rows, assets (meshes/textures/Niagara/cues), GAS wiring |
| Authority | Authoritative for *pipeline state* and *design intent* | Authoritative for *runtime data + schema* |
| Example | "Iron Longsword: brief ✓, stats authored, icon `cand 0` selected, test deferred" | `DT_Items` row `IronLongsword`, `SM_IronLongsword_LOD0`, `MI_IronLongsword_Blade`, `A_IronLongsword_Equip` (one Items asset-path table: `src/lib/catalog/itemAssetPaths.ts`) |

**Direction of truth — schema down, content up:**
- **Schema + math flow UE → app** (validate, don't re-author). The attribute schema is `UARPGAttributeSet`; row shapes are the `F*Row` structs; the damage formula is `ARPGDamageExecution`. The app's Attributes/Economy steps read these and **validate** against them — they don't define them. (Matches the existing "UE is source of truth" rule.)
- **Content/spec flows app → UE** via the existing pipes: TS catalog → seed script → DataTable (the `DT_AbilityCatalog` `SYNC SOURCE` pattern), or app spec → `manifest.json` + generated C++ → `seed_generated_abilities.py`.
- **A drift diff** reconciles the two (the SYNC SOURCE comment is today's manual version) — a step's acceptance can include "app spec == UE DataTable row".
- **The schema-down snapshot is live (2026-09-24, /diablo W10, D6).** `npm run snapshot:ue-schema` (`scripts/snapshot-ue-schema.ts`) parses every UE header with ONE parser (`parseUeTypes` in `src/lib/catalog/ue-schema.ts`: table rows and data assets, export macros, multi-line `UPROPERTY` meta, defaults, templates) into `ue-schema.generated.json`, and REFUSES when the UE root is missing (it used to write `{}` and report success — the snapshot sat empty for four months). A step declares the UE type and fields its data realizes with `StepSpec.ue` (`{ type, fields: { '<data dot-path>': '<UE field>' } }`); `src/__tests__/catalog/ue-schema-parity.test.ts` fails when a declared field does not exist in the snapshot. Refresh the snapshot after a UE header change; the items `Base Type & Rarity` and `Damage / Implicit` steps are the first declarations (`UARPGItemDefinition`).

**Recommendation — one new table, generalize the lab store.** The lab's `labPipelineStore` (per-entity/per-step `{data, ueAssets, error, done}`) is exactly the missing server table. Promote it to SQLite as **`pipeline_artifacts`** (mirrors the `catalog-db.ts` shape):

```
pipeline_artifacts (
  catalog_id, entity_id, step,           -- PK
  data         TEXT  DEFAULT '{}',        -- the step's produced payload (JSON)
  ue_assets    TEXT  DEFAULT '[]',        -- asset paths this step produced
  status       TEXT  DEFAULT 'pending',   -- pass | pending | fail | deferred
  tier         TEXT,                       -- highest acceptance tier reached (L0..L4)
  reason       TEXT,                        -- failure/deferral reason (Rule 4)
  updated_at   TEXT
)
```

- **Do not** duplicate the full typed `data` in both stores. Authoring spec lives in `pipeline_artifacts`; realized values live in UE DataTables; seed files become *initial import* only. `catalog_lifecycle.ue_assets` stays the rolled-up manifest (union of step `ue_assets`).
- Reuse what exists: GAS specs → `ability_specs`; UE builds → `headless_builds`; visual verdicts → `visual_verifications`. The new table is just the per-step generic artifact + acceptance.

## 2. Acceptance model: three kinds, and the acceptance ladder, L0 to L4

Acceptance is **derived** (never a manual toggle) but the *source* of the derivation differs by step. Three kinds:

- **A. Data-derived** — read the artifact in SQLite (char-count ≥ N, all schema fields populated, power within ±10%, cost on curve). No external dependency.
- **B. Human-selection** *(Leonardo / Blender)* — generation produces candidates; **the user selects one from the gallery**, and the selection (+ chosen asset) persists. Acceptance grades the **selected candidate**. This is the operator's point #2: art steps are **human-gated**, not auto-judged. (The lab's Icon 2D already works this way.)

  > **The gallery grades the ASSET (2026-07-29).** Acceptance used to be "a selection exists": `selected()` was `typeof v === 'number' && v >= 0` and examined nothing else, so a gallery step went green whether or not anything had ever been generated — **44 of the 47** registered gallery steps were provably insensitive to any change in their own content (measured with the two mutation probes of `step-facts-derived.test.ts`). `selected()` now delegates to `gradeGallerySelection` (`acceptance/galleryArtifact.ts`), which resolves the selection against `data.genHistory` and grades the candidate it names:
  >
  > | Selected candidate | Verdict |
  > |---|---|
  > | carries a REAL generated asset — `imageUrl`, `payload.glbUrl` / `assetPath`, or a gap-loop-injected `swatch: url(data:…)` | **pass** (L1); the detail names the asset |
  > | a deterministic **swatch** placeholder | **deferred (L4)** with a reason — no generator has run, and no local edit can conjure one. *Honesty over greenness*: deliberately not a pass |
  > | resolves to no kept candidate, or projects an index other than the graded field | **fail** — the graded value is not the selected candidate's (cannot arise from a clean Produce) |
  > | resolves to a candidate that carries no index | graded on its asset like any other; the detail says the index was not compared |
  > | no `genHistory` at all | **deferred (L4)** — the index alone proves nothing |
  >
  > Rule 5 still holds (`pass \| deferred`, never `fail`/`pending` after a clean Produce), and the deferral is reported at **L4** because what is missing is a *visual* asset — which is what the walker's deferred-banner rule expects. Every `gallery` produce stub now seeds the same artifact shape the lab writes, via `gallerySeed(field, count)` — one kept batch of honest swatch candidates, auto-selected — so the stub is faithful and the fleet metric is measurable. Two consequences for authors: (1) compose `selected(...)` **LAST** in an `allOf` for readability — since 2026-11-08 `allOf` reports the first `fail`/`pending` before any `deferred` (`spokeIndex`), so a deferral can no longer mask a genuinely failing link / value / wiring check whatever the order; (2) a gallery step reads green only once its generator has actually run. Ratchet: `src/__tests__/catalog/galleryGrading.test.ts` (0 of 47 shape-only, down from 44).

  > **Auto-picked is not human-chosen (2026-07-27).** `appendBatch` auto-selects the new batch's first candidate, so the `selected(...)` gate (~47 gallery steps, 45 of which still browse deterministic swatches) is satisfied the instant Produce is clicked once. Acceptance is deliberately **unchanged** — requiring a click would break the e2e walker's terminal-status rule — but the CLAIM is now honest: `GenHistory` records `autoSelected` (set by `appendBatch`, cleared by `selectCandidate`, including when a human clicks the machine's own pick), `selectionSource(history)` classifies it `none | auto | human | unrecorded` (a history persisted before the flag reads `unrecorded`, never back-filled as human), and `ArchetypeStep` passes it to `StepFrame` → `ProvenanceStrip`, which renders a colorblind-safe `SELECTION: AUTO` / `SELECTION: HUMAN` chip (glyph + word via `StatusTag`, never hue alone). The strip now renders for a step with **no** audited `StepFact` too, so fact-less gallery steps still carry the claim.
- **C. UE-verified** — proven against the UE project, on a tiered ladder (next section).

**The acceptance ladder** (a step declares which tiers apply; status is one of `pass | pending | fail | deferred`):

| Tier | Proves | How | Shared resource? |
|---|---|---|---|
| **L0 Data** | The spec is complete & in-budget | SQLite artifact (kind A) | none — always available |
| **L1 Selection** | A human chose the asset | gallery pick persisted (kind B) | none — user action |
| **L2 Config/Static** | The claimed C++ class / DataTable row / asset path **exists in source** | codebase analysis (grep / Clang AST / JSON-schema on `manifest.json` + seed CATALOG); app-spec == UE DataTable diff | none — **read-only, parallel-safe** |
| **L3 Runtime** | It **loads, spawns, applies** | headless `UnrealEditor-Cmd` — Python `load_class`/`load_asset`/CDO (cheap) or `AARPGFunctionalTestBase`/`VS*Test` via PIE (expensive), judged by `-abslog` | **yes — one editor/PIE on the shared tree** |
| **L4 Visual** | It **renders** correctly | RHI screenshot + Gemini verdict → `visual_verifications` | yes — RHI + Gemini |

Two meaningful milestones fall out: **config-complete** = L0–L2 reached; **runtime-verified** = L3 (+L4 for presentation). A step at L2 with L3 `deferred` is *legitimately progressed*, not failed.

**Checker context (cross-step / cross-catalog).** A `Checker` (`src/lib/catalog/acceptance/types.ts`) takes an OPTIONAL second argument, `CheckerContext` — `{ catalog, siblings, has(catalog, entity) }`. It is backward-compatible (every single-argument checker is unchanged) and is threaded by **both** resolution paths: the lab acceptance path (`ArchetypeStep` builds `has` from the catalog store; `resolveAccept` forwards it) and the headless server path (`headless.ts` builds `siblings` from persisted artifacts and `has` from the seeded entities). This lets an **L2 data-integrity** check resolve declared cross-catalog links *in accept* rather than only in the display banner: `linksResolve()` (`linkCheckers.ts`) → satisfied links `pass`, a broken link `deferred` naming the unresolved target (never a hard fail — the target may be authored later). Compose it onto a step's shape check with `allOf(...)` (`combinators.ts`). **Fleet-wide since 2026-07-27:** EVERY step that declares cross-catalog links composes `linksResolve()` on top of its existing checks (66 steps across 26 pipelines) — enforced by rule (h) of the fleet spec linter (`src/__tests__/catalog/pipeline-spec-linter.test.ts`), which fails a step that declares links its acceptance never reads. Rule (i) of the same linter runs every step's `accept` under a seed-backed context and asserts a cleanly-produced step never grades `fail`, and that no L0–L2 step defers on unresolved links (Rule 5). A checker that reads context must **degrade gracefully when it is absent** (a ctx-free rollup path supplies none) — never regress a satisfied step.

**One context for the whole lab (2026-07-27).** The lab used to build that context in three places with three different answers — the banner (`ArchetypeStep`) passed `siblings: {}` + a live `has()`, while the write-through that PERSISTS the verdict (`Baseline/useBaseline`) and the rail/matrix recompute (`deriveEntityArtifacts`) passed real siblings + `has: () => false`. A sibling-aware checker could therefore show one verdict on screen and store another, and every link-aware checker persisted a pessimistic `deferred` while the banner read `pass`. All three now go through **`src/components/layout-lab/labCheckerContext.ts`**: `buildLabCheckerContext(catalogId, entitySteps, entitiesByCatalog)` (pure) and `labCheckerContext(catalogId, entityId)` (live snapshot, for the non-React write-through). Unified semantics: `siblings` = **every** persisted step of the entity, including the step being graded (mirroring the server's `serverCheckerContext`, which lists all of the entity's artifacts), and `has` = the **live catalog store** `entitiesByCatalog` (the lab's counterpart of the server's `seededEntities`) — `() => false` is not a neutral default, it asserts "no entity anywhere exists". The write-through grades through the single entry point `labGrade(catalogId, entityId, step, data)`, so the persisted status is by construction the status on screen.

**A failed write-through says WHY (2026-07-29).** The write-through is optimistic — the local
artifact is written first and `postArtifact` runs in the background — so its FAILURE reporting is the
only thing standing between "produced" and "produced somewhere no one else can see". Three holes are
closed. (1) `postArtifact` returns a `Result<PipelineArtifact, string>` instead of a boolean, and the
POST route folds zod's issue detail INTO the envelope's `error` string (the standard `tryApiFetch`
client surfaces `error` and drops `details`), so a rejected payload names its offending fields.
`LabStepArtifact.syncError` therefore holds a sentence, not a flag. (2) A produce dispatched with NO
sync sink registered — `setLabSync` is a module singleton the Baseline shell nulls on unmount —
records `NO_SYNC_SINK_REASON` instead of writing local-only in complete silence. (3) `hydrateEntity`
CLEARS a recorded `syncError` when the server returns a row at least as new as the local artifact
(the claim "your work never got there" has been disproved); a strictly older server row is a previous
produce and leaves the flag alone. The reason surfaces in two places: the rail dot's `⚠` title, and an
`InlineErrorRetry` banner in the work canvas directly ABOVE the step's acceptance banner, reading
"Acceptance below is LOCAL ONLY — <reason>" with Retry (re-POSTs the stored artifact) and Dismiss.

**The lab applies the judge bridge and the drain verdict.** `ArchetypeStep` derives its banner through `resolveStepAcceptance` — **checker → `serverVerdictOverlay` → `bridgeJudgeVerdict`** — then layers remediation copy. `serverVerdictOverlay(local, persisted)` (same file) is the ONE place a server verdict may win: only a local `deferred` (all a pure Checker can say about an unrun L3/L4 gate) is resolved by a concrete server `pass`/`fail`, carrying the server's tier + reason — the server never overrides a checker that could decide for itself. That server verdict reaches the client because `LabStepArtifact` now carries optional `status`/`tier`/`reason` (additive) which `hydrateEntity` merges onto an existing local artifact — **content stays add-only**, only the verdict is adopted — so running a gate drain visibly resolves the step instead of leaving it frozen at `deferred`. Judge verdicts come from `useStepJudgeVerdicts` (one cached `/api/judge-verdicts?catalogId=` read per catalog, non-throwing → no overlay on failure), so a current-rubric matching-class judge FAIL down-grades the on-screen banner exactly as it already did for `/status` and the headless recipe.

**Content invariants (L0/L2) — beyond shape.** A plain shape checker (`fieldsPopulated`, `minCount`) passes a config that *populates* its fields even when the numbers VIOLATE a design law. `src/lib/catalog/acceptance/invariants.ts` adds deterministic content assertions that read the actual numbers and check them against law THRESHOLDS **parsed from the canon rule bodies in `canon/canon-seed.ts`** (single source of truth — never hardcoded; a canon edit flows through, and a parse that no longer matches throws at module load). Covers price/power `0.8–1.2×` and power-target `±10%` (`proj-balance`), faucet/sink `±15%` (`proj-economy`), required-level band (`arpg-item-level`), rarity affix budget (`arpg-item-rarity`), XP growth rate (`arpg-leveling`), monster life multipliers (`arpg-monster-rarity`), plus structural `componentsSumTo` / `sumReconciles` / `arithmeticReconciles` (a stated total must equal its parts / product / quotient). Each non-pass emits a SPECIFIC reason (which law, actual vs allowed). Compose an invariant onto a step's existing shape check with `allOf(...)`. Extends the `withinPercent` precedent in `dataCheckers.ts`.

**Self-consistency invariants (canon-independent).** Most numeric steps declare their OWN ceiling/band/ladder in the artifact and then graded a literal copied from the prose — so the DECLARED budget was never enforced (a produce could write `cap: 8` next to `measured: 11` and pass). Three invariants close that: `budgetWithinCap(objPath, valueKey, capKey)` (measured ≤ the cap the artifact declares), `valueWithinDeclaredBand(objPath, valueKey, minKey, maxKey)` (a value inside its own declared band — also fails an INVERTED band), and `descendingSeries(objPath, keys, label, valueKey?)` (a budget ladder that must actually get cheaper: LOD0 > LOD1 > LOD2 tris, low-health > critical threshold). Where a step had no declared target, the target is now WRITTEN on the artifact (`economySim.marginTargetPct`, `gameTier.sizeCapMB`) and graded — one number, not a prose claim plus a literal.

**Adoption is enforced, not aspirational.** Every checker in `invariants.ts` is tagged via `acceptance/contentInvariant.ts` (`markContentInvariant` / `isContentInvariant`), and `allOf` propagates the tag, so composition is machine-detectable. The fleet spec linter therefore enforces rule **(k)**: every `archetype: 'balance'` step must compose ≥1 content invariant, plus a ratchet on fleet-wide adoption (`INVARIANT_ADOPTION_FLOOR`, currently 20 of 32 pipelines). Wired sites: all 16 balance steps (ambient, bestiary, character-pipeline, combat-map, crafting-recipes, currencies, items, loot-tables, materials, music, progression-curves, save-points, spellbook, status-effects, vendors, vfx) plus numeric non-balance steps (props LOD ladder, hud-elements state thresholds, input-schemes deadzone, zone density). `src/__tests__/catalog/content-invariants.test.ts` corrupts one graded number per wired step and asserts the verdict flips to `fail` — the invariants demonstrably BITE, they don't just exist.

**Actionable reasons.** Every shape checker (`dataCheckers.ts` / `graphCheckers.ts`) now emits a SPECIFIC structured `reason` on any non-pass — the offending field name + what failed + what was expected (e.g. `field "stats" missing: damage, armor`) — not a bare `pending`. That reason flows to the `StepFrame` banner's `why`/`suggestion` via `genericFixCopy` (used only as the fallback when a step has no bespoke `StepSpec.copy`). And `safeAccept` (`headless.ts`) no longer swallows a thrown checker into an opaque "unverified": it degrades to `pending` (never an optimistic pass) but SURFACES the real throw message (truncated) as the reason.

**The fix direction is never empty.** One-click "Produce fix" resolves its direction down a three-rung ladder — a step's bespoke `StepSpec.copy(...).fixDirection` → its `StepSpec.defaultDirection` → the direction **derived from the failing checker itself** (`fixDirectionFor`, `steps/shared/genericFixCopy.ts`). The last rung always returns a non-empty instruction, so a corrective produce can never run with no direction (it used to, for every step whose checker returned no `reason` — 0 of 344 steps author either of the first two rungs). The derived text names only the step's label, its archetype's authored corrective act (9 blocks, one per archetype — the largest unit that can say something concrete without inventing catalog content), the criterion label the checker reported and the checker's own `reason`; it never states a target value the checker did not. The exact string is **previewed in the banner's `suggestion` before dispatch**, so the operator reads what is about to be sent. `deferred` still gets no fix button and no direction — a runtime/visual gate is not locally fixable. Locked by `src/__tests__/components/layout-lab/genericFixCopy.test.ts`, which walks every registered step in every non-pass, non-deferred status. Acceptance grading is untouched: this is produce input only.

**Judge → acceptance bridge (one truth).** The acceptance ladder (a step's shape Checker) and the judge honesty-overlay (`judge_verdicts`) are two separate truths; `statusModel.deriveCell` merges them ONLY for the /status map, so the pipeline's own `AcceptanceResult` — what the lab, the headless recipe, and the gate-drain consume — used to show a bare checker-pass while a matching-class judge had scored the content FAIL. `src/lib/catalog/acceptance/judgeBridge.ts` (`bridgeJudgeVerdict`, pure) mirrors `deriveCell`'s judge semantics into the acceptance path: a **CURRENT-RUBRIC** judge FAIL down-grades a checker-`pass` to `fail` (which the map renders as `attention`), carrying the judge's verdict + findings excerpt as the `reason`. Only verdicts at `rubricVersion >= RUBRIC_VERSION` (`@/lib/judge/rubrics`) count — an older verdict is provisional/superseded and IGNORED; a wrong-judge-class verdict never speaks for the step (only the audited `StepFact.judge` class, or a `human` verdict, is relevant). It is **READ-ONLY** — it consults existing verdicts, never re-grades the judge, and never elevates (a judge PASS does not manufacture a checker pass; elevation stays a /status concern where the produced tier is known). Wired in `headless.ts` at the seams that produce/consume a step's `AcceptanceResult`: `gradeArtifact`, `submitStepArtifact` (the persisted artifact keeps the checker's own verdict — storage separation is deliberate — but the RETURNED acceptance is bridged), and `buildStepRecipe`'s `currentStatus`.

**ONE acceptance truth (2026-07-29).** `src/lib/catalog/acceptance/resolveStepAcceptance.ts` is now the **only** place the three verdict sources are merged, in the only correct order: the step's **Checker** → `serverVerdictOverlay` (a real L3/L4 drain outcome supersedes a local `deferred`) → `bridgeJudgeVerdict` (a current-rubric, matching-class judge FAIL condemns a shape-pass). `serverVerdictOverlay` + `PersistedVerdict` moved here from `labCheckerContext.ts` (re-exported there) so the server-importable path can use them too.

Before it, TWO derivations each claimed to be the one truth: the step banner (`useStepAcceptance`) applied all three layers, while the rail, the matrix, both coaches and the entity rollup (`deriveEntityArtifacts`) stopped after the server overlay — so a judge-failed step showed a **green rail dot next to its own red banner**, and `/status` (which bridges, via `headless.ts`) sided with the banner against the rail. Every consumer now funnels through the one function: `useStepAcceptance` (banner), `deriveEntityArtifacts` (rail + `summarizeEntity` rollup), `buildMatrixRows` (matrix), `buildGlobalCoach` + `NextStepCoach` (both coaches) and `headless.ts` `bridgeAcceptance` (`/status`, MCP, gate-drain). Guarded by `src/__tests__/catalog/oneAcceptanceTruth.test.ts`.

Two consequences worth knowing:
- **Verdict plumbing.** `deriveEntityArtifacts` / `buildMatrixRows` / `buildGlobalCoach` take the catalog's `JudgeVerdict[]` as a trailing argument (absent → no judge overlay, never a fabricated verdict); the React wrappers read them from `useCatalogJudgeVerdicts` / `useAllJudgeVerdicts` — ONE cached `/api/judge-verdicts` read per catalog (or one unscoped read for the cross-catalog coach). That cache was permanently module-scoped with a test-only clear, so a verdict written mid-session could never reach the screen; it is now a keyed external store read through `useSyncExternalStore` with **stale-while-revalidate** semantics (2026-10-01, lab-hooks/A). An entry older than `JUDGE_VERDICT_CACHE_TTL_MS` (seen by a reader's post-render check) or marked by `invalidateJudgeVerdicts(catalogId?)` turns STALE: it keeps SERVING its rows, marked `stale` (`useCatalogJudgeVerdictState` / `useAllJudgeVerdictState`), while ONE deduped revalidation runs, and every mounted reader re-renders when it lands. Expiry used to DELETE the entry, so the first render past the TTL served `[]` and nothing refetched; since the judge bridge only down-grades, a vanished FAIL painted the step greener than the truth. An invalidation retires the in-flight read (its pre-write answer is never stored) and notifies, so a judge write reaches a mounted matrix/rail/coach at once. A failed read keeps the last rows and records its error beside them (never cached as `[]`), backing off one TTL or until the next invalidation, so a dead endpoint cannot loop. `clearJudgeVerdictCache` is the hard-reset test seam.
- **Drift now compares the SHOWN status.** `deriveEntityArtifacts.driftByStep` used to compare the PRE-judge checker status to the server row, which hid the most important divergence: write paths persist the **raw checker** verdict by design, so a judge-condemned step reads `fail` on screen while the server row still says `pass`. Drift is derived post-bridge, so `DriftBanner` / `nextActionableStep` can surface it. A local `deferred` resolved by the server stays reconciliation, not drift.

**Verdicts bind to content (2026-07-29).** A judge verdict used to condemn a step **forever**: `judge_verdicts` recorded no reference to the artifact content it judged, so `bridgeJudgeVerdict` filtered on rubric version alone — fix a step, re-produce it, and the obsolete verdict still downgraded it, with no way to tell a current condemnation from one about content that no longer exists. Measured against the live DB when this landed: of the **305 rubric-3 FAILs**, only **36 (12%)** still judged content the step actually holds — **92 (30%)** had no artifact row at all and **177 (58%)** had been re-produced since the judgment.

- **The binding.** `src/lib/judge/contentHash.ts` — `stepContentHash(data)` is a pure, isomorphic fingerprint (canonical key-sorted JSON → `<scheme>-<len>-<fnv1a>`); the gallery's `genHistory` re-roll log is excluded (browsing candidates is not a content change; the SELECTED candidate is already projected top-level, and hashing the log would silently clear real condemnations). `judge_verdicts` gains an **additive, nullable** `content_hash` column (migration-latch, as in `ability-spec-db.ts`) surfaced as `JudgeVerdict.contentHash`.
- **ONE hashing rule, three consumers (scheme `v2`, 2026-07-29).** The write path (`POST /api/judge-verdicts`), the verdict bridge (`judgeBridge`) and the lab's drift comparator (`labContentDrift`) all hash through `stepContentHash` — and `_provenance` is now excluded there, not locally. It had to be: `stampPromptVersion` writes `_provenance` onto **every** row the `/api/pipeline-artifacts` POST persists, the verdict's hash is derived from that persisted row, and the lab hashes the **local** artifact the browser produced, which never carried the stamp. The two could therefore never agree for a browser-produced step — a *current* judge FAIL classified `stale`, stopped condemning, and the strip claimed "re-produced since" about byte-identical content while `/status` still showed the fail. `labContentDrift` kept its own `_provenance` strip, so drift saw no divergence either and `adoptServer` was unreachable: the bug self-healed in neither direction. The **headless** seam has the opposite polarity — `submitStepArtifact` (MCP `pof_submit_artifact`) and the L3/L4 gate re-persists (`staticVerify` / `packagingVerify`, which re-write `existing.data` verbatim) store **no** stamp, so those rows agreed by accident. Excluding the stamp at the one seam makes both paths hash the produced content, which is all a judge ever read. **Fourth consumer — craft gauges (2026-09-29).** Craft gauges used to bind only the artifact row's `updated_at`, which every drain / static-verify / packaging-verify re-upsert of identical data bumps, so a gauge read stale (`~`, full ceiling distance in the rollup, personal-loop `unmeasured`) without any content change. Both verdict write seams (`POST /api/judge-verdicts`, `POST /api/craft-verdicts`) now stamp through ONE door, `currentStepBinding` (`src/lib/judge/stepBinding.ts`, a primary-key `getArtifact` read → `{ contentHash, updatedAt }`), and `craftOf` compares fingerprints whenever both sides carry a current-scheme hash (`isComparableHash`); a legacy hash-less row, a superseded-scheme hash, or a reader that cannot prove the artifact's hash keeps the timestamp rule, so unprovable never elevates.
- **The scheme migration is explicit, never silent.** `CONTENT_HASH_SCHEME` prefixes every hash; changing the exclusion set bumps it (`v1` → `v2`). A stored hash from an older scheme is **not comparable** (`isComparableHash`), so `verdictProvenance` degrades it to `unknown` — explicitly unverified and **still condemning** — never to `stale`, which would retire every standing condemnation at once. The reason/note names the superseded scheme (`unverifiedReason`). Measured against the live DB at the bump: **0 verdicts changed classification** (all 420 rows predate the `content_hash` column and are NULL); of the 354 current-rubric verdicts, **208** would have been mis-classified `stale` on the next judging run under the old rule (their artifact row carries `_provenance`), **48** bound correctly by accident (headless rows, no stamp) and 98 have no artifact.
- **Written at the single write seam.** `POST /api/judge-verdicts` derives `contentHash` from the artifact on record for the same (catalog, entity, step) unless the producer supplies one — so the gap-loop scripts and anything future bind without opting in. A writer that takes minutes must supply it: `scripts/judge-run.ts` sends the hash of the content it READ, and `POST /api/craft-verdicts` takes the same optional field, so a re-produce during the judgment leaves the verdict stale, not current. No artifact yet → NULL, never a fabricated binding. `GET` works out each row's `provenance` from the stored hash and reads no produced body (seeded DB, 1,679 rows and 120 verdicts: 83.7 ms -> 11.9 ms, median of 9).
- **Four provenances, none silent.** `judgeBridge.verdictProvenance(v, content)`: `current` (hash matches → fully binding, condemns) · `stale` (hash disagrees, OR — for legacy hash-less rows — `judgedAt` predates the artifact's `updatedAt`; **does not condemn**) · `unknown` (no hash and no way to date it — it **still condemns**, because a recorded fail is evidence and dropping it would be the optimistic lie this layer exists to prevent, but the reason carries `[unverified provenance: …]` naming *why* — no binding recorded, or a binding from a superseded hash scheme) · `superseded` (older rubric — provisional, never condemns). Whenever a failing verdict exists the result carries `AcceptanceResult.judge` (`JudgeAttribution`: provenance, verdict, score, judge/model, judgedAt, plain-language `note`) **even when it was NOT applied** — that is the point: "unjudged since the re-produce" must never read as "judged and passed".
- **ONE rubric filter.** `@/lib/judge/rubrics` now owns it: `newestRubricVerdicts(verdicts)` — *only the verdicts at the newest rubric present speak* — applied by BOTH `judgeBridge` and `statusModel.deriveCell`, with strictness asked separately via `isCurrentRubric(v)`. The two previously spelled the rule differently (`>= RUBRIC_VERSION` vs `=== newestRubric`), which agrees today and diverges the moment `RUBRIC_VERSION` is bumped.
- **ONE admission door, and a future rubric can condemn but never elevate (2026-09-29).** `POST /api/judge-verdicts` stores only what `admitJudgeVerdict` (`src/lib/judge/admission.ts`, pure) admits, under the honest-floor rule *a tightening only ever removes a PASS's power, never a FAIL's*: a PASS stamped `rubricVersion > RUBRIC_VERSION` is a 400 (`rubric vN is not in force (current vM)`), and a current-rubric non-human PASS below `BANDS.shippable` is a 400 (the rubric itself says `pass only if overall >= 90`; `judge-run.ts` derives the verdict from the median band). A FAIL is admitted at any score and any rubric — refusing a stricter condemnation would only let the previous, possibly passing, verdict stand; human and unstamped (v1, vlm-gate) verdicts are exempt from the band rule. On read, selection is unchanged (`newestRubricVerdicts` keeps the newest rubric PRESENT), `isCurrentRubric` is `=== RUBRIC_VERSION`, and `verdictProvenance` reads a future-rubric row (`isFutureRubric`, e.g. a branch that bumped the rubric writing into the shared `~/.pof/pof.db`, or a direct `upsertVerdict` writer) as `unknown` — it still condemns, it never elevates; `unverifiedReason` / `rubricStanding` name it (`rubric vN is not in force here (vM)`). Guarded by `src/__tests__/lib/judge/admission.test.ts` and `src/__tests__/api/verdict-admission-routes.test.ts`.
- **NOT a re-judge.** Nothing here re-runs or re-grades a judge; it is provenance binding only. Guarded by `src/__tests__/catalog/verdictContentBinding.test.ts` (unit) and `src/__tests__/api/judge-verdict-content-binding.test.ts` — the latter runs the **real** write path (both routes, real SQLite) against the **real** lab read path (`resolveStepAcceptance` on the local, unstamped artifact), which is the exact seam every unit test on either side missed.
- **On screen, not only in the data (2026-07-29).** `ProvenanceStrip` now renders `AcceptanceResult.judge` as a colorblind-safe chip: `VERDICT: CURRENT` (ok) vs `VERDICT: STALE` / `VERDICT: UNVERIFIED` / `VERDICT: SUPERSEDED` (warn). So "this step is condemned by a verdict nobody can bind to the content on record" is legible where the verdict is acted on. `StepFrame` passes it through from the banner's `Acceptance`; display only.

**A fix that cannot work is not offered (2026-09-04).** `StepSpec.produce(entity, direction)` takes the operator's direction, and **no registered body reads it**: measured over the 33 pipeline files, **344 `produce:` literals, 0 declaring a second parameter, 0 containing `Math.random`/`Date.now`**. So on an ALREADY-PRODUCED static step, "⚡ Produce fix" re-wrote byte-identical data — the verdict could not move, forever — while the banner previewed the derived corrective direction verbatim, as if it were about to be acted on. ~303 steps were offered that button.

- **`readsDirection(spec)`** (`@/lib/catalog/stepSpec`) answers "does this body consume the direction?" by an **arity probe of the body itself** (`produce.length >= 2`), with an explicit `StepSpec.readsDirection` override for the one case arity gets wrong (rest params, a defaulted parameter, `arguments`). The probe is the default deliberately: a flag on 344 specs is a claim ABOUT the body that rots out of step with it, while the probe reads the code.
- **`fixEffectOf`** (pure, in `ArchetypeStep`) classifies each step's fix: `reroll` (gallery — a corrective batch is real new content), `first-produce` (never produced — producing from nothing is a change whatever the body reads), `live-produce` (live CLI mode on a CLI-eligible archetype — a model authors the payload from the direction), or `no-op`. Only `no-op` loses the button, and it keeps `deferred`'s existing behaviour untouched.
- **The banner states the remedy**, never a bare absence: `noopFixSuggestion` says the body ignores the direction and is deterministic, names what WOULD change it (turn on live produce for `brief`/`graph`/`rules`; otherwise the produce body must be authored to read its `direction`), and still carries the derived direction — as an input to use elsewhere, not as an imminent dispatch.
- **Ratchet.** Spec-linter rule **(p)** (`pipeline-spec-linter.test.ts`) records the direction-blind count per archetype — brief 34 · rules 126 · gallery 47 · checklist 61 · manifest 35 · balance 16 · schema 14 · graph 6 · custom 5 = **344**, the whole fleet — shrink-only with a no-slack check, exactly like the `StepSpec.engine` ratchet. That is the honest starting line, not an exemption: wiring direction into the produce bodies is the follow-on work, and these numbers can only go down.

**Every artifact records its producer (2026-09-04).** `data._provenance` was designed, typed, documented and READ by the Evidence modal — and never written: measured read-only on the live DB, **805 of 817 rows carried `engine:'unknown'` and the other 12 carried no stamp at all (100% not recorded)**, because `stampPromptVersion` was the only writer and it defaults the engine to `unknown`. The two produce write paths now stamp what they can prove.

- **`POST /api/one-shot/step`** stamps `Claude` in `cli` mode with the model/effort it already resolved for the dispatch (`resolveDispatchModelChoice` → `claudeProvenance({model, effort})`, which now accepts an already-resolved choice so the stamp cannot name a different model than the one that ran; an UNPINNED dispatch omits the fields rather than inventing a pin), and `Code` in deterministic mode — a step body is an author, and the `Code` stamp is what makes a stored-but-never-sent prompt legible instead of implying a session.
- **`POST /api/pipeline-artifacts`** takes an optional `engine` from a CLIENT allow-list (`CLIENT_DECLARABLE_ENGINES = ['Code']`; anything else is a 400 naming the field). A client may only assert about itself: `Claude`/`Leonardo`/`Tripo`/`ElevenLabs` claim that a remote engine RAN, and accepting that from a browser would be a fabricated-provenance hole of the same shape as a fabricated `pass`. An unverifiable engine smuggled inside `data._provenance` is downgraded to `unknown` — **except** when the server already recorded that exact engine for that row, so the lab's write-through re-POST of a live one-shot output keeps its true `Claude` stamp. `postArtifact` declares `Code` only when the payload does not already name a producer.
- **Provably verdict-inert.** `_provenance` is in `NON_CONTENT_KEYS`, so `stepContentHash` ignores it: stamping or changing an engine leaves the hash byte-identical and can neither mark a verdict stale nor trip the drift banner (pinned by `src/__tests__/catalog/provenanceStamp.test.ts`).
- **Absence reads as absence.** The Evidence modal renders an unstamped or `unknown` row through `describeProducer` as 'producer: not recorded', never as a producer named unknown. Existing rows are **not** backfilled — they genuinely are unknown.

**Explain this verdict (2026-07-29).** `src/lib/catalog/acceptance/explainAcceptance.ts` (pure) reconstructs the whole chain for ONE step — for each layer (`checker` → `server-overlay` → `judge-bridge`) its **input**, its **output**, whether it **WON** (changed the verdict), and a plain-language note — plus `decidedBy`, the direct answer to "why is this step this colour?". For an `allOf` step it also names the **member that spoke**: `allOf` reports the first `fail`/`pending`, else the first `deferred` (`spokeIndex`, shared by both), so the tier and reason on screen belong to one composed check and nothing said which; `combinators.ts` records its members on the composed function under a symbol (`allOfMembers`, metadata only — grading untouched, exactly like the content-invariant mark) and the explanation re-runs them to mark it.

It applies the SAME functions in the SAME order as `resolveStepAcceptance`, so `explanation.final` is that function's output by construction — asserted for a checker pass, a server-overlaid deferred and a judge-bridged fail in `src/__tests__/catalog/explainAcceptance.test.ts`. **Display only, and on demand:** `useStepAcceptance` hands the banner an `explain()` **thunk**, and `ProvenanceStrip` invokes it only while its existing "Why this grade?" disclosure is open — it re-runs the step's checker, which must be a reader's cost, never a per-render one across ~342 steps. No new panel and no new visual language: the chain renders inside that disclosure in the strip's own `MicroLabel`/`StatusTag` vocabulary.

**Headless-operability gate (/status).** A `verified` grade claims professional-grade, machine-reproducible proof — so a cell cannot grade `verified` unless its step is proven **headless-operable via pof-mcp** (drivable/verifiable without a human at the editor). A coverage walker, `scripts/headless-coverage.mjs` (regen: `node scripts/headless-coverage.mjs` with the dev server running), enumerates every registered step and records `{catalogId, step, operable}` into `src/lib/status/headless-coverage.json`. `statusModel.gateHeadless(cell, catalogId, step, lookup=getHeadlessFact)` (pure, lookup injectable) demotes a would-be-`verified` cell to `trusted` — the honest ceiling for a claim the machine can't reproduce — when the step has no coverage entry OR is `operable:false`, prefixing the reason `not headless-operable via pof-mcp`; all other grades pass through unchanged. `getHeadlessFact(catalogId, step)` exposes a single fact. `buildSwimlane` applies the gate to every cell after `deriveCell` (via an injectable `headless` parameter defaulting to the json-backed lookup), so `readyPct` reflects the gated grades. `deriveCell` itself is untouched — the gate is a `/status`-only overlay, like the judge bridge.

**Readiness ladder — ONE scale on the map (2026-07-29).** /status used to paint **two** competing colour languages on every cell: the background encoded `CellGrade` (credibility) and a 3px left stripe encoded the acceptance tier `L0–L4` (which KIND of check was reached). They fought each other — `TIER_VAR.L4` and `GRADE_VAR.verified` were the same green token, so green meant "*declares* a visual gate" on the stripe and "a gate actually *passed*" in the fill; the stripe read `bestPassTier ?? tier`, whose fallback takes the max tier of ANY artifact **regardless of status**, so a merely-DECLARED, deferred L4 painted a green stripe on an amber cell (rewarding ambition over achievement); and `--lab-ink` === `--lab-accent` on the Blueprint floor, so `L1`/`L2` were literally indistinguishable. 8 grades × 5 tiers = 40 combinations the reader had to compose mentally.

`src/lib/status/readiness.ts` (pure) collapses both into ONE ordered ladder of production readiness, `R0`–`R5`: **R0 NOT WIRED** (no artifact) · **R1 HOLLOW** (`unpowered`/`pending` — a pass on placeholder data, or nothing real behind it) · **R2 DRAFTED** (`ungated`) · **R3 REVIEWED** (`trusted`) · **R4 PROVEN** (`verified` — a real L3/L4 gate passed headless-operable, or a strict judge at the shippable bar) · **R5 SHIPPED** (R4 **and** `realization.ue === 'proven'`). Two states are deliberately **not rungs**: `waiting` (a `deferred` cell — the gate is declared but was never run) renders **hatched with a dashed border at the rung it is aiming for**, so a declared gate can never read as progress; `blocked` (`attention`) renders terminal red with a `✕`, carrying a would-be level only so it sorts and filters coherently. The cell takes the worst of its entities: a binding judge fail, or a checker fail beside a pass, blocks it even when another entity passed an L3/L4 gate.

The ramp is monotone and **green stays reserved for R4+** (a `readiness.test.ts` invariant asserts exactly that, plus that `RAMP` covers the ladder in order — the guard that keeps the scale honest under future edits). Colour never carries a rung alone: every cell renders its `R…` code (`data-testid="readiness-code"`, replacing the old `tier-code`) plus the state glyph. **The acceptance tier is not lost** — it survives as *evidence-class* metadata in the cell tooltip/aria-label and in the Evidence modal; it is simply no longer a second rating. Lane percentages were **renamed, not silently redefined** (`verifiedPct`→`readyPct` R4+, `credibleGePct`→`crediblePct` R3+, `wiredPct`→`startedPct` R1+, plus `blockedCount`), so no caller can keep reading the old meaning. **No grading logic moved**: `deriveCell`/`CellGrade` still own headless gating, rubric filtering and unpowered detection, and `readinessOf` is a pure projection over the already-derived cell — consolidating the display provably cannot move a verdict. The one deliberate exception is R5, which promotes `realization-facts.json` from decoration to a readiness **display** input (acceptance, `gradeArtifact` and the checkers never see it; `preview/realization.ts` says so).

**Craft axis — the PARALLEL A-scale (2026-07-30).** The R-ladder measures *automation honesty*; it says nothing about whether the output would survive review at a AAA studio. `src/lib/status/craft.ts` (pure, mirrors `readiness.ts`) adds the orthogonal **A-axis**: **A1 HOBBY** · **A2 INDIE** · **A3 AA** · **A4 AAA-PARITY**, with **A0 UNGAUGED** as projected absence (never stored). Two states: `^` **at-ceiling** — the step reached the recorded maximum its *medium* permits (`src/lib/craft/craft-ceilings.json`, per deliverable class with reason + class: `3d-mesh`/`animation` **A2 permanent** — the market bet that generative 3D/anim never reaches top tier — `2d-art` A3 arguable, text/code/audio/vfx A4 uncapped) and renders as **achievement**, never amber shame; `~` **stale** — the artifact changed after it was gauged (anchor: the content binding `content_hash` = `stepContentHash`, stamped with `artifact_updated_at` through the shared `currentStepBinding` door — a same-content re-upsert is NOT stale, a re-produce is, even inside the same second; hash-less legacy rows keep the timestamp rule; `craftForCell` takes `Map<entityId, JudgedContent>` built with `statusModel.judgedContentOfRow`), so the level grades content the step no longer holds. A verdict under an older **lens version** projects as A0 — lenses (`src/lib/craft/lenses/*.md`, ten research-grounded rubrics with named benchmark anchors and cited criteria; versions pinned in `lens-versions.ts`, mapping in `lens-map.ts`, format enforced by `lens-files.test.ts`) only change via a version bump that *visibly* invalidates dependent gauges. Storage is a **separate table** `craft_verdicts` (`src/lib/craft/craft-verdicts-db.ts`, route `/api/craft-verdicts` — findings are criterion-named and routing-classed `content`/`capability`/`ux`; the per-catalog `production-process` scorecard lives under the `__catalog__`/`__process__` sentinel row), deliberately apart from `judge_verdicts` so a craft gauge can never enter `statusModel`'s judge-elevation. **Provably display-only**: `craftDisplayOnly.test.ts` fails if any grading module (`acceptance/`, `statusModel`, `readiness`) imports a craft module. On the map, each cell carries an A-chip beside its R-code (`StatusCell`, `data-testid="craft-code"`; attached post-hoc by `PipelinesView` via `craftCell.ts`'s `craftForCell` — a cell shows its WORST entity gauge, and a failed craft fetch hides the chips entirely rather than painting A0 over a load error) and the chip rows gain a **distance-to-roof rollup** (Σ ceiling − level per lens; ungauged/stale count their full ceiling distance, so the number only shrinks through real gauges). The loop that populates it is the **craft-loop** skill (`.claude/skills/craft-loop/SKILL.md`): KNOW (lens library) → AUDIT (read-and-score fleet + spot-check) → ROUTE (`content` findings → green-loop worklists, `ux` → the ideas backlog, `capability` → the ceilings file) → WRAP. Perfect tier for a step = **R5 × A-at-its-ceiling**; design spec at `docs/superpowers/specs/2026-07-30-craft-loop-design.md`.

**Operator-paired walk — personal-loop (2026-09-15).** The autonomous loops above pick their own batches; the **personal-loop** skill (`.claude/skills/personal-loop/SKILL.md`) walks the same map *with* the operator, one cell at a time, in a **frozen column-major order** (every pipeline's step 1 in `sortLanes` order, then every step 2, …). The order is snapshotted because `sortLanes` re-sorts by readiness and would otherwise reshuffle the walk as cells lift. Per item: baseline → pilot-entity best output through the product's own produce path → a mandatory operator stop (feedback on UI / prompt / functionality) → fan-out to the catalog's entities → recertify on both axes. `src/lib/status/personalLoop.ts` (pure) owns the order and the movement rules: a newly waiting/blocked cell is never progress, and a stale or absent A reading after work reads `unmeasured`, never a pass. `scripts/personal-loop/{order,recertify}.ts` build lanes with the map's own `buildSwimlane`/`readinessOf`/`craftForCell` and the DB modules' row mappers. Memory (walk status, settled topics, baselines) lives in the Obsidian vault's `Personal/` folder, not in the repo. Design spec: `docs/superpowers/specs/2026-09-15-personal-loop-design.md`.

**Gauge history + metering (2026-08-18).** A re-gauge used to DESTROY the evidence that a cell moved:
`craft_verdicts` holds exactly one row per `(catalog, entity, step)`, so raising a cell A1→A3 left no
trace, which is the same gap `judge_verdict_history` was built to close on the R-axis.
`craft-verdicts-db.ts` now also appends an **additive second table** `craft_verdict_history` (created
via the migration-latch pattern; `craft_verdicts` still holds ONE row per cell, so the chip is
provably unchanged), both writes in a single transaction against one `judged_at`, bounded to
`CRAFT_HISTORY_LIMIT` (20) per cell and pruned inside that transaction. Verdicts already on record are
seeded as each trend's first point — leaving them alone would make the first re-gauge read as the
trend's origin, losing exactly the evidence the log exists for. `GET /api/craft-verdicts` attaches each
cell's `movement` from ONE extra query so `craftForCell` can state "moved A1 → A3" without a per-cell
round-trip; `?history=1&catalogId&entityId&step` returns a single cell's full trend. Projection lives
in the pure `craftCell.ts` (`buildCraftTrend` / `craftMovementOf` / `craftMovementLabel`); a
once-gauged cell carries no `movement` key rather than a fabricated "unchanged".
Craft writes are also **metered** into `cli_spend` under module `craft` and task types
`craft-gauge` / `craft-process`, so the A-axis stops being the only quality axis whose spend appears
in no ledger. Cost is **optional** on the POST — the craft-loop skill is the only thing writing
verdicts today and must keep working — and an unreported cost records `costKnown:false` with a
labelled marker, never a `$0.00` that reads as free. Metering runs OUTSIDE the verdict transaction so
a ledger failure can never lose a committed gauge. All of this is additive and read by nothing in the
grading path: `craftDisplayOnly.test.ts` still fails if any grading module imports a craft module, and
new assertions pin that neither the history table nor the trend helpers are referenced from
`acceptance/`, `statusModel.ts` or `readiness.ts`.

**Craft admission — the server derives the lens (2026-09-29).** `POST /api/craft-verdicts` stores only what `admitCraftGauge` (`src/lib/craft/admission.ts`, pure) admits. The lens is DERIVED from the audited step fact (`craftStepOf` in `craftCell.ts` → `lensForStep`) and the version from `LENS_VERSIONS`; `lens` / `lensVersion` are now optional body fields, and a writer that names a different lens (a dialog-trees text gauge under `game-systems-code` — 61 of 358 audited steps are lens-redirected) or a version not in force gets a 400 naming the expected one. A level above the medium's roof (`craft-ceilings.json`) is a 400 — raising a roof is a product decision, not a gauge. A step absent from the fleet audit keeps the writer's lens (nothing to derive; it projects no chip) but its version is still checked; the `__process__` row keeps the production-process rule. Rows already stored are defended on read: `craftOf` projects a lens version ABOVE current and a level ABOVE the roof as **A0** with a stated reason (never `^` at-ceiling achievement, which is now exactly-at-roof), and `craftForCell` projects a gauge stored under a lens other than the step's as A0. Every change refuses or demotes; nothing reads better. Still display-only: no grading module imports `src/lib/craft/admission.ts`.

**Capability layer (/status, Phase 1).** The /status map has two layers. The four project-instance tabs (Pipelines / Category / Item Focus / Models) grade a *specific* project's realization, cell by cell. The **Capability** tab (the default landing) is a READ-ONLY lens *above* them: it grades our generation TECHNIQUE per **capability class** (text-config, 2d-art, ui-glyph, 3d-mesh, animation, audio, ue-runtime, graph-data, vfx-particles — one per step-facts `deliverable`, reusing the judge's `deliverableClassOf` ui-glyph split), answering "which parts of any game project can our stack generate at pro quality, where are the gaps." `src/lib/status/capabilityModel.ts` (pure — json + args only, mirrors `statusModel`) pools the latest `rubricVersion>=3` `llm-panel` verdict per `(catalog|entity|step)` cell (synthetic entities skipped), maps each to its class, and per class computes a **median + n + excluded count** and a grade: `proven` (median ≥90, n≥3) / `strong` (85-89) / `capped` (a documented technique wall, or median <85 with evidence) / `unproven` (no verdicts, or the class's steps are predominantly `generatorWired:false` / `trueEngine None` — e.g. `ue-runtime`/`animation`, which are graded by the L3/L4 gates, not the panel). Each row surfaces its technique stack (dominant `trueEngine`s), judge class, and a gap statement derived from the known walls. **`src/lib/status/ceiling-facts.json`** encodes the green-loop campaign's recorded ceilings, each classed `technique` (adversarial-escalation / craft-depth / judge-arithmetic — stays IN and caps the class) vs `project-data` (locked seeds, canon collisions, unseeded upstream, IP) vs `checker-structural` (a checker forces the number the judge then flags) — the latter two are EXCLUDED from the median so it measures TECHNIQUE, not this project's data; ambiguous causes are classed `technique` (conservative). `provenance` is the constant `'derived-from-project-instances'` for Phase 1; the type reserves `'neutral-benchmark'` for a future Phase 2 that would grade against a fixed benchmark set instead of the live project. Clicking a capability row drops into the Pipelines map filtered to that class's steps. This layer NEVER touches `statusModel` grading, the checkers, or any gate.

**Capability layer — neutral-brief benchmark (Phase 2).** Phase 1/1.5 graded a class from its *project-instance* verdicts, which entangles two things: how good our **technique** is, and how locked/unseeded *this* project's data happens to be. Phase 2 disentangles them with a **neutral benchmark** that makes a capability grade project-portable. It runs the whole **technique stack** — the quality prompt pack (`src/lib/prompts/quality`) + the generation engine + the model-policy model/effort — on **canon-FREE neutral briefs** (a generic grim-fantasy ARPG, world *"Emberfall"*, with **no** PoF canon, **no** siblings, **no** locked numbers), judged by the **same strict rubric with `canonContext`/`siblingContext` OMITTED** (canon-free), **median-of-3**, **sequential**. The score answers "can this stack ship an X for *any* game project," not "did it fit PoF canon." The brief bank is `scripts/capability-bench/briefs.json` (each: `id`, `class`, `title`, `brief`); the harness is `scripts/capability-benchmark.ts` (tsx — `--class <c>` filter, `--dry` plan, `--force` re-run; **resumable**: skips briefs already scored). Text/graph produce via `qualityPack(cls)` + the `claude` CLI at `getModelPolicy('produce-text')` (graph-data has no dedicated rubric, so it is produced and judged under the `text-config` contract). 2D/ui-glyph produce via `POST /api/leonardo` (mode `image`) with **`applyStyleDna:false` deliberately** — neutral ≠ project style, noted `styleDna:false` in the row — authoring the image prompt through the quality pack, then judging the served image by `Read`. Results append to **`src/lib/status/capability-benchmarks.json`** (`{generatedAt, rubricVersion, rows:[{class, briefId, score, draws, model, effort, engine, styleDna?, deferred?, note?}]}`, deterministic order). **Spend guard:** ≤6 Leonardo generations, **no** Tripo / ElevenLabs; a credit error records `benchmark-unavailable: credits` and stops that class — **never** a fabricated score. Classes with no neutral judge this phase carry an honest **deferred** row (no score): `3d-mesh` (Tripo spend not authorized), `audio` (human review only), `vfx-particles` (no engine wired), `ue-runtime` + `animation` (gate-proven — graded by live L3/L4 gates). `capabilityModel.buildCapabilityRows(verdicts, artifacts, benchmarks = CAPABILITY_BENCHMARKS)` overlays the benchmark: when a class has **scored** benchmark briefs the neutral median **drives** the grade on the same ladder (provenance flips to `'neutral-benchmark'`), the project-instance median is kept visible as the secondary `projectMedian` (the view reads "benchmark 84 · project 82"), and the documented project **technique cap is NOT re-applied** (the canon-free score IS the direct technique measurement; the `cappedByTechnique` flag stays visible for context). A deferred/unavailable **notes-only** row leaves the grade untouched and just surfaces the note in the gap statement — no faking. These verdicts are **not** posted to `/api/judge-verdicts` (they are not project cells); they live only in the benchmark JSON. Regenerate: `npx tsx scripts/capability-benchmark.ts` (dev server running for Leonardo).

**Capability layer — evidence streams per judge class (Phase 1.5).** Phase 1 graded *only* from `llm-panel` verdicts, so every non-text class read UNPROVEN despite real evidence. `buildCapabilityRows(verdicts, artifacts)` now routes each class to the evidence stream its steps' **audited `judge` class** (step-facts) demands, aggregating each cell by *its own* step's judge: (a) **score-judged** (`llm-panel` **and** `vlm`) keep the median ladder — a `vlm`-judged class (2d-art / 3d-mesh / ui-glyph) uses the latest `vlm` verdict per cell (NOT rubric-gated — vlm verdicts predate rubrics; legacy 0-10 vlm scores are normalized ×10 onto the 0-100 axis), and a class with both stream kinds aggregates each cell by its own judge and labels the row `mixed`; (b) **gate-judged** (`ue-test` → `ue-runtime`, `animation`) draw from declared **L3/L4** `pipeline_artifacts` (skip synthetic) — `passRate = gatesPassed / gatesDeclared` (declared = pass + deferred + fail; deferred = declared-not-run) on a conservative ladder: `proven` = rate ≥0.9 AND passed ≥10, `strong` = ≥0.7 AND ≥5, `capped` = declared below that (gap names the deferred/failing count), `unproven` = none declared — shown as "N/M gates pass" not a median; (c) **human / none** (audio VO, vfx `none`) stay `unproven` unless a `judge='human'` verdict exists for their human-judged cells. The row's `stream` field (`llm-panel` / `vlm` / `gates` / `human` / `mixed` / `none`) drives the provenance sub-label; `provenance` itself stays `'derived-from-project-instances'`. Data plumbing reuses the dashboard's existing fetches — all-judge `/api/judge-verdicts` plus per-catalog `fetchArtifacts` (same source as the Pipelines map) — no new aggregate endpoint. Still no new judging: existing verdicts and gate results only.

**What L2/L3 should actually assert** (salvaged from the Legacy 3-pass evaluator + wiring contract — see [`LEGACY-SALVAGE.md`](LEGACY-SALVAGE.md) §B): the legacy eval ran *Structure → Quality → Performance* + a per-domain *trace*. Map it onto the ladder: **L2** = structure + UE-convention quality (the symbol/row exists *and* follows conventions); **L3** = the *trace* (one observable end-to-end behavior, e.g. combat's one-hit path). Also enforce the **wiring contract**: an artifact that compiles but isn't *granted/activated* is **not** config-complete — a step's L2 must check it's registered + triggered (the "no gray-box" rule), and the step's Verification line becomes its acceptance `detail`/`reason`.

**The wiring contract is now GRADED and READABLE (2026-07-27).** The fleet authored **137** `wiringContract` blocks across 30 pipelines (`{ grantedBy, activatedBy, verification, dependencies }`, usually nested under the step's own view field) — and until this landed *nothing read them*: no view, no checker, so `grantedBy: 'TBD'` still graded `pass`.

- **Checker** — `src/lib/catalog/acceptance/wiringCheckers.ts` → `wiringContractSound(field?, label?)`, composed onto every one of those 137 steps with `allOf(...)` (existing checks untouched, exactly like `linksResolve()`). `field` is the dot-path of the container (`'triggerProgress'`, `'layers.bed'`); omit it for a root-level contract. It asserts **shape and content**: `grantedBy` / `activatedBy` / `verification` are non-blank prose ≥ `MIN_PROSE` chars and not placeholders (`TBD`/`TODO`/`n/a`/`none`), `verification` must NAME a ladder tier (`L0`–`L4`) — an unfalsifiable "it works" line is not a verification contract — and `dependencies` must be an array of non-blank strings (empty is legal). **Where present only**: a step that declares no contract passes (mirroring the empty-link-set pass), so it can never turn a clean Produce into a failure. Context-free and deterministic.
- **Linter rule (j)** — `src/__tests__/catalog/pipeline-spec-linter.test.ts` proves the composition *behaviourally*: for every step whose `produce()` writes a contract and whose clean accept passes (136 of the 137), it hollows the contract out to `TBD` and asserts the step no longer passes. A future step that authors a contract without grading it fails `validate`.
- **Reader** — `steps/shared/RawArtifactDisclosure.tsx` renders a collapsed `<details>` "Raw artifact" panel on **every generic step** (`ArchetypeStep` appends it to the panel grid): the stored `data`, `ueAssets` and the persisted server verdict, verbatim, invented nothing. Produce bodies write 10–60× what any View renders; this is the honest window onto the rest. Serialization happens **only when expanded**, so the ~342 generic steps pay nothing while collapsed.

**The bespoke Items steps rejoined the fleet rails (2026-07-29).** The 13 hand-built Items step UIs — the *reference* pipeline — had drifted into the least honest corner of the lab: three different grading contexts and none of the honesty affordances every generic step gained. `StaticStepFrame` hand-rolled a `CheckerContext` with `has: () => false` (the anti-pattern `labCheckerContext.ts` documents — it asserts "no entity anywhere exists"), and `ItemArt`'s three generative steps called `accept(data)` with **no** context at all; neither saw the server-drain overlay or the judge bridge, so a drained gate or a matching-class judge FAIL changed /status while the bespoke banner still read a bare checker pass.

- **One derivation** — `steps/shared/useStepAcceptance.ts` is the ONE on-screen acceptance path for *every* step UI: `buildLabCheckerContext` (real siblings + a live `has`) → `resolveStepAcceptance` (the shared merge, above). `ArchetypeStep`, `StaticStepFrame` and the new `GenerativeStepFrame` all consume it (the generic renderer still layers `withGenericFixCopy` on top).
- **One set of affordances** — `GenerativeStepFrame` (the generative counterpart to `StaticStepFrame`) wraps `useGenerativeStep` + `CandidateGallery` + `CliProduce` and supplies the SELECTION provenance chip; both frames append `RawArtifactDisclosure`. All 13 bespoke steps now render a provenance strip and a raw-artifact panel, asserted by `src/__tests__/components/layout-lab/bespokeStepHonesty.test.tsx`.
- **Un-audited is now loud** — the 2026-07-07 gap audit covers a subset of the fleet's steps, and a step with no `StepFact` used to render *no* strip, which read identically to "audited and fine". `StepFrame` now renders the strip whenever a step names itself (`catalogId` + `step`), and `ProvenanceStrip` shows a `PROVENANCE: UNAUDITED` warning tag when no fact resolves. (An anonymous `StepFrame` with no catalog/step still renders no strip.) Display only — grading is untouched. This is why the Items 11-fact vs 13-bespoke-step name duality no longer silently hides five steps.

### Step facts derive from the code (2026-07-29)

`step-facts.json` powers the strip's central claim — `CHECKER: MEANINGFUL` vs `SHAPE-ONLY` — and
it was hand-maintained JSON with **no guard**. Measured against the live registry it had already
drifted in **58 places**, 5 of them in the dangerous direction (the fact said shape-only while the
checker was a real content invariant, so the strip *under-claimed* verification the code performs),
plus 1 claim no code backed at all and 2 live steps (`character-pipeline::Apparel`, `::Skins`) with
no fact — each rendering `PROVENANCE: UNAUDITED` with nothing to notice.

`src/__tests__/catalog/step-facts-derived.test.ts` makes the code the evidence. Every claim is
probed against the step's real `produce()` output and `accept()` closure:

| Probe | What it proves |
|---|---|
| `content-invariant` | the `isContentInvariant` marker, **and** independently: perturbing ONE numeric leaf flips the verdict |
| `link-integrity` | the checker READS `links` (it resolves cross-catalog references) |
| `wiring-contract` | hollowing the declared `wiringContract` to `TBD` flips the verdict |
| `bridge-result` | `produce()` dispatches a python module — a runner supplies the truth |
| `value-content` | replacing every string leaf with a **same-length** nonsense token flips the verdict (a graph/reference law such as `graphValid` — it grades what the strings SAY, not how many there are) |

Two rules, both code-derived, pinning both edges:

1. **No under-claim** — a checker that is a content invariant may not be advertised as shape-only.
   This hides real verification, and it is what the 5 drifted rows did.
2. **No unjustified claim** — `checkerMeaningful: true` must be backed by ≥1 probe. A pure
   `minCount` / `fieldsPopulated` / `minLength` checker cannot claim it. (`character-pipeline::UE
   Import` — `minCount('created', 3)` — was corrected to `false`.)

Deliberately **not** enforced: 1:1 equality with `isContentInvariant`. 53 of the 58 disagreements
are a different *vocabulary* — a packaging manifest, a link resolution or a graph law is meaningful
without grading a number — and forcing them to the invariant definition would mislabel them. Rules
(1)+(2) get the guarantee without the mislabelling: a `true` is always backed by code, a `false` can
never hide a content invariant, and weakening a checker turns its `true` red on the next `validate`.

**Coverage runs both ways** — every live step has a fact, every fact has a live step, no duplicates.
A new step can no longer ship rendering `PROVENANCE: UNAUDITED`, and a deleted step can no longer
leave a fact asserting something about nothing. (`items` counts both specs' labels — see below.)

**`auditedAt` is gone.** It was a hand-written date with **zero readers** in `src/`, three weeks
stale on a file rewritten the same day, while `ProvenanceStrip` told readers the strip showed "the
2026-07-07 gap audit". A freshness claim nothing can keep true is worse than none. The derivation
rules above are the audit now: they re-run on every `validate`.

### Items is ONE pipeline — the duality is declared, not implied (2026-07-29)

`items` is the only catalog with **two** step specs, and they disagree: the registered
`src/lib/catalog/pipelines/items.ts` declares **11** labels, while `steps/itemsSteps.ts`
(`ITEM_STEP_SPECS`) declares the **13** the lab actually renders and grades — only 6 names overlap.
Every fleet guard enumerates `allCatalogPipelines()`, so the guards covered the 11 nobody sees and
none of the 13 everybody grades. Concretely: 7 on-screen steps had no `StepFact` (→ a loud
`PROVENANCE: UNAUDITED`), no linter rule touched a bespoke `accept`, and `items::Test Gate` graded a
non-terminal `pending` after a clean Produce — a **Rule 5 violation in the reference pipeline**.

- **Declared in one place** — `ITEMS_SPEC_DUALITY` (+ `ITEMS_ON_SCREEN_STEPS`,
  `itemsRegistrySteps()`, `itemsSharedSteps()`, `itemsAllStepLabels()`) in
  `src/components/layout-lab/catalogManifest.ts`, next to the `BESPOKE_CATALOGS` routing that
  creates the fork. **On-screen (13)** = what a human walks and grades; **registry (11)** = what
  `/status`, the headless pof-mcp drains, the L3/L4 runner and the judge fleet enumerate.
- **Not merged, on purpose** — registry labels key persisted `pipeline_artifacts` rows, recorded
  `judge_verdicts`, `step-facts.json` and the headless drains; bespoke labels key the per-step UI
  registry (`getStepComponent`) and the reference e2e walk. Renaming either side orphans recorded
  data. A `StepFact` row is keyed by `(catalogId, step)`, so a **shared** label carries one fact
  describing that step identity in both specs; the 7 bespoke-only labels now carry their own.
- **Guarded** — `src/__tests__/catalog/items-spec-duality.test.ts` asserts the declaration against
  both real sources, that **every** items label in either spec has a `StepFact` (18 rows, 0
  unaudited), and applies the fleet linter's rules to the bespoke specs: every field an `accept`
  reads is written by its `produce()`, and a clean Produce reaches a **terminal** status
  (`pass`, or `deferred` **with a reason**).
- **Rule 5 restored** — the bespoke `Test Gate` no longer returns `pending` when it has nothing to
  derive from. It ran, so it is terminal: **`deferred` at tier `L3`** with the reason
  "VSItemsDefinitionsTest has not reported and no sibling artifacts are in scope", mirroring the
  registry Items gate's `entityRuntimeDeferred`. With real siblings it still derives green from
  upstream acceptance, and an upstream failure still **fails** the gate — the derivation was
  restored, not weakened.

**One owner per items label (2026-09-29).** Declared was still not *one grader*. For the 6 shared
labels (Concept Brief, Economy, Icon 2D Art, Tooltip / Compare, Test Gate, UE Packaging) the lab
rendered, graded and produced through the **bespoke** spec, while `serverCheckerFor`, `/status`,
the headless drains and the judges resolve a label **registered-first**. Measured read-only on the
live DB: 15 of 36 shared-label rows graded differently in the lab (6 Tooltip rows the server passes
read `pending`; 9 Test Gate rows the server holds `deferred L3` read `pending`), and on
bespoke-shaped data the lab read HIGHER than the server (the unguarded bespoke Economy checker
passed the exemplar stub `{power:102,…}` the server holds `pending`). The bespoke Produce also
replaced a registry-shaped row wholesale with an unstamped Pillars stub, and the bespoke frame had
no `StepHistoryPanel` to restore from.

- **The owner** — `itemsLabelOwner(label)` (`src/components/layout-lab/itemsLabelOwner.ts`) in the
  server's order: `registry` when the registered items pipeline declares the label, else `bespoke`
  when `ITEM_STEP_SPECS` does, else `null`. Labels are untouched (Rule 4b); only the owner of the
  six shared ones moves.
- **Render** — `getStepComponent('items', label)` returns `null` for a registry-owned label, so
  `Baseline` renders it through `ArchetypeStep` with the registered `StepSpec` (live produce,
  `fixEffectOf` no-op withholding, `stampTemplate`, `StepHistoryPanel`, `PackageLedgerPanel` for UE
  Packaging). The 7 bespoke-only labels keep their bespoke UIs; the six bespoke components stay in
  the tree, unrouted (deleting them is a follow-up).
- **One produce door for the 7 bespoke-only labels (2026-09-30)** — they share the generic door
  (`steps/shared/useStepProduceDoor.ts`, lifted out of `ArchetypeStep`; `useStaticStep` calls it).
  `itemsBespokeSpecs.ts` presents each as a `StepSpec`: `Animations` / `VFX` / `SFX` /
  `Inventory UI Integration` are `rules` (a CLI session can author them: live mode, the shared
  `buildStepProducePrompt` preview, the server's verdict), `Attributes` is `schema`, the two
  generative steps `gallery` (stub/generator only). `accept` is the server's
  `ITEMS_BESPOKE_CHECKERS` entry, now wrapped in `templateGuard`, and the four text steps declare
  world-neutral `criteria` naming their graded keys (`clips`, `variants`/`cost`/`cap`, `cues`,
  `slot`/`wired`) — the bespoke checkers are untagged, so a live prompt otherwise named none. The
  one-shot route resolves an items label through `itemsStepSpec` (registered, else the adapter), so
  these labels no longer 404 there. The adapter's `produce` is server-safe (the `ITEM_STEP_SPECS`
  bodies read the browser catalog store) and pinned equal to it for every seeded item. A stub on a
  non-exemplar item is stamped and held `pending` (TEMPLATE); the bespoke banner then shows the
  reason-bearing copy and withholds "Produce fix" (a stub re-produce cannot move it).
- **Grade** — `resolveAccept` is registered-first for items, with **no bespoke fallback** for a
  registry-owned label: the lab may only come down to the server's reading, never up. Parity over
  all 18 rendered labels (lab status === `serverCheckerFor` status) is pinned in
  `src/__tests__/components/layout-lab/itemsUnionSteps.test.tsx`.
- **Produce** — `populateItemDemo` writes each label through its owner (`produceItemStep`): a
  registry-owned label gets the registered stub through `stampTemplate`, so on a non-exemplar item
  it grades `pending` (TEMPLATE) instead of `pass` on exemplar content.
- **Rail** — `catalogManifest('items').stepEntries` tags a shared label `registry` (11 registry,
  7 bespoke); the 18 labels and their order are unchanged.
- **Capability loss, stated** — the bespoke Test Gate "Checks" panel (the per-check breakdown
  derived from sibling verdicts via `deriveGateChecks`, and its `Result={…}` log) is no longer on
  screen: `Test Gate` now grades through the registered `entityRuntimeDeferred` L3 gate, as the
  server always did. `deriveGateChecks` stays (pure, tested) for a future registered gate that
  derives from siblings. The bespoke Icon 2D Art "Produce via Leonardo" frame is replaced by the
  registered gallery (same Leonardo engine).

**Tables tell the truth (2026-07-29).** 99 of the fleet's 451 declared table columns could never resolve against their own `produce()` output — **28 tables rendered nothing but `— missing`** to every user (factions, cutscenes, dialog-trees, state-graph, screen-flow…). The cause was structural, not typos: the generic `table` view assumed the column keys lived at the TOP level of `data[field]`, while most produce bodies write a **LIST** of row records (`tiers: [{tier, minPoints, …}]`) or a **KEYED GROUP** of them (`layers: { bed: {name, gainDb, …} }`).

- **One resolver** — `src/lib/catalog/tableView.ts` (`resolveTableView`, pure) understands all three shapes (`kv` / `rows` / `absent`+`mismatch`) and reports which declared columns no row carries. A metadata sibling (`wiringContract`, a scalar note) is never turned into a blank row: a nested record becomes a row only if it carries at least one declared column.
- **One renderer** — `DataTable` gains a `rows` mode (columns become the header; the group key becomes a row label; list/record cells format instead of printing `[object Object]`). `ViewPanel`'s `table` branch drives it through the resolver, and a genuinely wrong shape now renders the loud `ShapeMismatch`, never a grid of "— missing".
- **`rowsKey`** — the optional table-descriptor key for a row list nested one level down (`hazards` + `rowsKey: 'hazardList'`, `telemetry` + `'events'`). `field` stays the top-level key, so linter rules (f) and (g) are untouched.
- **Linter rule (f2)** — `pipeline-spec-linter.test.ts` now descends into `view.columns`: every declared column must resolve against the step's own stub produce, through the same resolver the UI uses. Nine steps whose columns genuinely named the wrong keys were reconciled to the real produce data (never the reverse — no catalog content was invented to fill a column). Fleet-wide result: **129 table steps / 462 columns / 0 unresolved / 0 blank tables**.

## 3. How far the UE "live check" goes (live run + codebase analysis)

Per the research, the split is concrete:

- **Static / codebase analysis (L2) covers a lot, cheaply and in parallel:** symbol existence (class/struct/`UPROPERTY`/enum), source logic (cost/cooldown, damage formula, archetype const defaults), asset *reference path strings*, and data-integrity of the app-authored inputs (`manifest.json` schema, `seed_*` CATALOG format, app-spec vs DataTable-row diff). For a *config gate*, L2 is often enough to call a step "config-complete".
- **Live (L3) is required for** anything dynamic: a class/asset actually *loads*, a DataTable *has the row with the right values* (Python CDO read), an actor *spawns*, a `GameplayEffect` *applies and moves an attribute*, loot *drops*, cooldown tags *block re-activation*. Use the existing functional tests; judge by `-abslog` markers (`[gate] RESULT=PASS`).
- **Visual (L4)** — render correctness — needs RHI + Gemini (`visual_verifications`); this is the known "missing render gate" the catalog program keeps hitting.

So a single UE "live check" job can **combine** L2 (always, free) with L3 (when it can get the editor): the runner first does static analysis, then — if it holds the live-UE lease — runs the Python/functional-test pass and upgrades the verdict. The gate result records the **highest tier reached** and what was deferred.

**Two L2 drains re-grade persisted artifacts from disk truth** (operator-triggered, filesystem-only, no bridge):

- **`/api/pipeline-artifacts/verify-static`** — runs a step's declared `staticChecks` (`cppSymbolExists` / `seedRowPresent`) against the real UE tree (`src/lib/catalog/acceptance/staticVerify.ts`). **One writer per status:** it skips (`summary.delegated`) every packaging step — `verify-packaging` owns those and folds their `staticChecks` into its own verdict — and it never lifts a row its content checker holds back at a DATA tier — `pending`/`fail`, or `deferred` at L0-L2 such as an unresolved link (`holdsBackAtDataTier`; the checker is re-run raw, no judge overlay; worst-of via `acceptance/combineVerdicts.ts`). A content deferral at L3/L4 belongs to a runtime gate (`foldRuntimeGate`, both sweeps): a gate that ran keeps its stored pass or fail, and one that has not keeps the step deferred at its own tier with its test name last in the reason, so the drain can still find it. Files on disk can condemn such a step but never settle it. Until 2026-12-23 they did: `items/Test Gate` stored pass at L2 with its Unreal test unrun. Before 2026-09-24 each sweep wrote alone and the last writer won: static would pass a package with unrealized `/Game` declarations, and would erase a declared-gap `pending`. **The content fold has its own order** (`foldContentHold`, 2026-09-28): fail > pending > deferred > pass, the winner's reason first — `pending` is blocked on an author, `deferred` on an environment, so a declared gap or a SOURCED/TEMPLATE hold plus a static deferral stays `pending` (R1) with its marker leading the stored reason, never `deferred@L2` (R4-waiting; `worstOf`'s pass/deferred/fail order still combines two sweep halves). Before it, a no-UE-root dry run on a local DB copy moved 181 author-owed rows pending→deferred. `verify-packaging` folds the same content hold (`getContentVerdict` → `contentVerdictFor`) over package+static, so a staged file can no longer store `pass` over a TEMPLATE stub or a failing checker — including the hand-typed list's own shape checks (intended: one writer); its `summary.failed` therefore also counts a content fail.
- **`/api/pipeline-artifacts/verify-packaging`** — the **packaging truth engine** (`src/lib/catalog/acceptance/packagingVerify.ts` + `src/lib/catalog/packaging/`): for every step matched by `isPackagingStep` (the `packaging: true` StepSpec flag, or the canonical `"UE Packaging"` label — so all pipelines are covered without per-pipeline edits), it **rebuilds the row's package from its SIBLING artifacts** — referenced files (incl. `/api/visual-gen/asset/…` URLs mapped to their `generated/triposr/` disk homes) hashed in place, embedded data-URL art materialized as real files — into `generated/packages/<catalogId>/<entityId>/` with a `manifest.json` (`files[]` bytes+sha1, honest `missing[]`, `ueDeclarations[]`). The verdict derives from the manifest: all staged files **and** all `/Game/...` declarations disk-realized (`Content/<path>.uasset|.umap` under the resolved UE root — Tier 2) → **L2 pass**; anything missing → **deferred** with the paths/declarations as reason; declarations unchecked (no UE root) → files-only verdict, saying so. The package half defers, never fails; a clean Produce can still store `fail` through a folded-in half — a static check that errored, or the step's own content checker (`foldContentHold`) — both counted in `summary.failed`. **Read surface (2026-09-29):** `GET /api/pipeline-artifacts/package?catalogId=&entityId=` returns the stored row, `verdict` = the one writer's would-be status (`verifyPackagingAll(scope, deps, {apply:false}).results[0].to` — package + static + content fold, never the disk half alone), the rebuilt manifest, and `packaging/packageLedger.ts`'s ledger: blockers grouped by the owing sibling in pipeline order (missing file · unrealized `/Game` declaration, named by its declaring step) plus staged files from a sibling whose resolved verdict (checker → stored-row overlay → judge) is not `pass`, naming the deciding layer — the package stages files whatever their verdict, so a TEMPLATE-held sibling no longer ships unseen. It writes no artifact row but, like the `GET` below, rebuilds `generated/packages/…` on disk (not read-only); an exempt pipeline is a 404 naming its reason. The lab's **Package on disk** panel (`steps/PackageLedgerPanel.tsx`, on every `isPackagingStep` in `ArchetypeStep`, loaded on demand) renders it; its Rebuild package POSTs the scoped verify-packaging (the one writer) then re-reads. Both sweeps import `registry.generated` themselves — without it a cold server grades nothing and reports success. `GET` = dry-run preview, `POST` = apply. An L3 rung exists for the declarations too: `scripts/ue/verify_package_declarations.py` (headless pythonscript commandlet, `does_asset_exist` markers, manifest via `POF_PKG_MANIFEST`) — live-validated to agree with the disk check. Spec/history: `docs/research/packaging-truth-engine-spec.md`. **Coverage is a two-state rule:** a pipeline either owns a packaging step or declares `packagingExempt: '<reason>'` on its `registerCatalogPipeline` call (`character-pipeline`, `player-movement`) — the drain returns those as `summary.exempt` so a catalog it cannot touch reads as an explicit exemption, not as nothing; `src/__tests__/catalog/packaging-coverage.test.ts` rejects a pipeline with neither.

**A third disk-truth pass re-binds generated 2D art** — `/api/pipeline-artifacts/bind-icons` (`src/lib/catalog/acceptance/bindGeneratedIcons.ts` + `bindIconsAll.ts`). `generated/icons/` holds gated images named for the exact `(catalogId, step)` they were generated for, and the lab already renders them (`ArchetypeStep` → `/api/visual-gen/icons` → `imageGalleryCandidates`) — but the PERSISTED artifact never learned about it: a produce stub seeds only deterministic swatch candidates (`gallerySeed`), so `gradeGallerySelection` reports `deferred` ("not a generated asset") for a step whose art demonstrably exists on disk, and **every re-produce re-opened that hole** (which is what kept sending the map's media cells back to R4-waiting after each pipeline campaign). This pass binds the library image onto the artifact's SELECTED candidate and re-grades through the normal `gradeArtifact`. It cannot manufacture a pass: the file must exist and match the artifact's own identity by the generator's own filename rule (a step can never borrow a sibling's art), a candidate that already carries a real asset is left alone, an artifact with **no** generation history is skipped (binding art onto a batch that never ran would invent one), and the bind is disclosed in the artifact data under `iconBinding`. `GET` = dry-run preview, `POST` = apply; idempotent.

**It has a lab affordance — stop re-running it by hand.** `MatrixSettle` sits beside the batch-drain control in the catalog matrix header (mounted from `MatrixBatchDrain`, its sibling disk-truth pass, and rendered even when there is nothing left to drain — which is exactly when a campaign needs it) and runs bind-icons as the first of its scoped passes (see `L3-L4-RUNNER.md`); the older `MatrixBindIcons` button, whose `POST '{}'` bound every catalog, was unmounted by it and is removed. **Preview** issues the dry run, **Apply** the confirmed write; the bind line renders the route's OWN counters — bound / verdict deltas (`deferred → pass`) / skipped with the checker's own reasons / how many artifacts the library holds no art for at all — and which SCOPE served each bind (`entity` art vs the per-step icon standing in). What the pass needs (files in `generated/icons/`) is disclosed *before* the click, and **`0 bound` is a first-class line naming its top reason** (an empty library says so) rather than a silent no-op or a bare "done". The wording is derived by the pure `describeBindOutcome`, so it is testable without a fetch. Deliberately NOT an automatic post-campaign hook — that is a behaviour change with spend implications.

**The icon library is keyed on the ARTIFACT identity `(catalog, entity, step)`, never a display slug** (`src/lib/visual-gen/generated-icons.ts`). A filename carries an optional entity dimension and both shapes are first-class: `catalog__entity__step.*` parses to `{catalogId, entityId, step}` (`scope: 'entity'`, the literal `__` separators read from the RAW basename *before* normalization collapses them), anything else is a per-step file identified by its flat slug alone and resolves byte-identically to how it always has — a legacy name is never split on a guess. Build names with `iconFileBase(catalogId, step[, entityId])`, match with `iconSlug(catalogId, step[, entityId])`, and resolve with `iconsFor` / `resolveIconFor`, which apply **one precedence at every read site** (the icons listing route, `bind-icons`/`bindIconsAll`, `imageGalleryCandidates`): an entity-specific icon wins for that entity, the per-step icon is the fallback, and the result DECLARES the `scope` that served it — a step icon standing in for an entity is a stated substitution, and a bind row records which scope bound it. `iconsForStep` deliberately returns step-scoped art only, so one entity's art can never answer for the whole catalog. This is why art generated for a single entity used to be *structurally unaddressable* (`power-icon.mjs` invented `catalog__entity__hero` names no consumer could match); the orphans that survive it are preserved, declared, under `generated/icons/_unaddressable/` — an unaddressable asset is a declared state, never a silently skipped file. **The 3D mesh manifest shares this identity** (`meshSlug`/`meshMatches` in `src/lib/visual-gen/generated-assets.ts`, the `_aN` retry suffix dropped): `/api/visual-gen/assets` lists every `.glb` on disk, so a 3D gallery (`meshGalleryCandidates`, scoped per `(catalogId, step)`) slots only a mesh whose filename re-encodes its own step — an unrelated or entity-scoped mesh can no longer be auto-selected, graded `pass` or cited as step evidence (it used to be: "the download that graduated"). No mesh writer names its output by `iconFileBase` yet, so character-pipeline 3D Generation defers honestly until one does.

**The icon library has ONE door, and its provenance is bound to the bytes** (`src/lib/visual-gen/icon-library.ts`). `commitLibraryIcon(dir, name, write, origin)` is how an in-app writer files an icon: it runs `write(path)` on a temporary file beside the icon, moves it into place only when it is whole and not empty (a failed cut keeps the old icon), stats the bytes, and only then writes `<name>.prov.json` — the FULL name, extension included, so `x.png` and `x.jpg` never share a claim — carrying the `origin` (`contact-sheet` {sheetUrl, cellIndex, model} · `mesh-render` {renderedFrom, yawDeg}) plus that `sizeBytes` + `mtimeMs`, then drops the `icons` listing cache (a script's in-place overwrite leaves the directory mtime alone, so the dir stamp is not proof). `readIconLibrary(dir)` is the ONE lister: `GET /api/visual-gen/icons` and `bindIconsDeps.listIconLibrary` (bind-icons, settle) both call it, so the gallery and the bind pass read the same manifest. A record is accepted only while its size + mtime still equal the file's own stat; a legacy `<base>.render.json` is read for a `.png` only and only while its `at` post-dates the bytes; everything else — the out-of-process script writers (`power-icon.mjs`, `batch-generate.mjs`, `scripts/diablo/media.ts`), an out-of-band overwrite, a sidecar whose write failed — reads `origin: { kind: 'unrecorded' }` with no `renderedFrom`. The contact-sheet cut and icon-from-mesh commit through the door; a script writer is reported honestly rather than inheriting someone else's claim. Origin never feeds a grade (bind uses url + scope only). Sidecars are additive: the door never renames or deletes another file.

**And an L3 drain against the LIVE editor** — `/api/pipeline-artifacts/drain-python` (`src/lib/catalog/acceptance/pythonDrain.ts`), the missing production consumer for `pythonStepCheckers.ts`. The `player-movement` steps each persist a dispatch descriptor (`data.python = {module, function}`) and their checkers read the module's structured return (`{created,skipped,failed}` / `{ok,issues}`) back out of the artifact — both halves existed (modules on disk in `Content/Python/player_movement/`, checkers unit-tested) but nothing ever called the bridge and wrote the result back, so all ten steps sat permanently `deferred` ("awaiting /pof/python/run on the editor") = R4-WAITING on the map. This runner calls `runPython` per step and re-grades with the step's own checker. Honesty rules: a step with no descriptor is skipped (never invents a dispatch); the verdict is the module's, re-graded by the normal checker, never the drain's own; a **transport failure writes NOTHING** — "we could not ask" is not "the step failed", so the artifact stays `deferred` and the error is reported in the summary; and steps run in the pipeline's declared ORDER with a chain stopping after a condemned step or a module the bridge could not run (`continueOnFail` opts out), since `retarget` failing merely because `import_clips` never ran is a consequence, not an independent finding. **Prerequisite is the opposite of `/drain`'s:** this needs the editor RUNNING (bridge on `:30040`, from the `PillarsOfFortuneBridge` editor plugin), where `/drain` spawns its own headless editor and needs it CLOSED. `GET` previews the dispatch list without touching the bridge. **A POST holds the drain lease** of its scope (`drain-lease.ts`, shared with `/drain`; 409 when held; the dry run too, since it still runs the modules), and a result is merged into what the step holds when its module RETURNS, never the data listed before the run: a produce saved meanwhile is kept and graded, and a step deleted or re-dispatched meanwhile is reported `superseded` with nothing written.

**All four re-grade passes write through ONE door** (2026-09-30, `src/lib/catalog/acceptance/regrade.ts`). verify-static, verify-packaging, bind-icons and drain-python re-persist EXISTING rows (bind-icons and drain-python with rewritten `data`), which `commitArtifact` leaves out of its scope; they used to carry four copies of the writer, four `parseFilter`s and two meanings of a row's `changed`. Now `persistRegrade(io, key, verdict, data?)` is the one writer (stored `data`/`ueAssets` kept unless `data` is given; `reason` = the verdict's reason, else its detail), and `ArtifactIO` is where it writes: `realArtifactIO` (the artifacts db) or `stagedIO(stage)` (the settle preview's `createArtifactStage` — reads overlay the staged writes, so a later pass grades an earlier pass's bound data, and it has no lifecycle sync). `sweepIODeps(io)` gives both L2 sweeps their list / writer / content fold (`contentVerdictVia(io)`) / lifecycle deps over that one io, and `isPackagingLabel` (`packagingStep.ts`) is their one packaging resolver. `sweepRow` is the one row: `changed` = `from !== to`, in a dry run too (verify-packaging's dry-run rows used to read `changed: false` for every would-be move); the summaries' `changed` COUNT stays "writes made". `parseSweepFilter` is the one `{ catalogId?, entityId? }` parser for the four routes and settle. **An applied sweep re-derives the lifecycle cache** of each entity it wrote, once, after the run (`createTouched` → `io.syncLifecycle` = `artifactCommitDeps.syncLifecycle` → `syncEntityLifecycle`, the one lifecycle writer; best-effort, as in `commitArtifact`; a dry run and the staged io sync nothing). Before this a sweep could move a verdict and leave the stored lifecycle stale: measured read-only, 11 of 378 lifecycle rows read `failed` while their artifacts derived `scaffolded`. The catalog re-settle (`/api/pipeline-artifacts/settle`) passes one io to all three passes and takes an optional `entityId` (`GET ?catalogId=&entityId=`, POST body), and scopes its plan rows and `remaining` the same way. No verdict rule moved: a before/after run of the four sweeps + settle over one fixture DB (934 verdict rows) was identical apart from those dry-run `changed` flags and the new lifecycle rows. `src/__tests__/lib/catalog/acceptance/regrade.test.ts` ratchets 0 `upsertArtifact(` in the four sweep sources. **The four routes' POSTs are operator-guarded and read their body through one parser** (2026-11-08, `src/app/api/pipeline-artifacts/_lib/sweepBody.ts`): `requireOperator` runs first, like settle's; an EMPTY body is the explicit every-catalog sweep, and an unparseable or non-object body is a 400 with nothing run — it used to read as `{}`, so a truncated single-entity body re-graded every catalog (the drain route's fix, carried to its siblings). `src/__tests__/api/catalog-pipeline-operator-guard.test.ts` enumerates every write handler under `catalog*`/`pipeline*` from the filesystem and fails on an unguarded one; its four exemptions (step-submit, lifecycle, pipeline, settle-test) are the header-less agent callers whose client sends no token yet.

## 4. Parallel-CLI model — maximal solo work, live-UE as an accepted gap

**Constraint:** the UE project is **one shared tree with one editor/PIE/`.umap`**; concurrent live runs clobber `PoF.log` + the shared map. So with **5–9 parallel CLIs, they cannot all drive the live app.** Design so none of them *needs* to.

**Every CLI can reach config-complete entirely on its own (no shared-resource contention):**
1. Author the spec → `pipeline_artifacts` (L0).
2. Human-gated selections (L1) where applicable.
3. Edit UE **source as text** (generated `GA_/GE_` C++, `manifest.json`, DataTable CSV, seed script) and **commit narrowly** — text edits don't need the editor.
4. Run **L2 static analysis** (read-only on the UE tree) — parallel-safe.

**The live-UE step (L3/L4) is a single-resource gate behind a lease:**
- A CLI attempts to acquire the **live-UE lease** (reuse/extend the `headless_builds` queue, or a lock row). If free → run `UnrealEditor-Cmd -abslog=<unique-per-CLI-run>` (unique log avoids the shared-`PoF.log` clobber), write the verdict back via the `@@CALLBACK` → `/api/catalog`/`pipeline_artifacts` path, release the lease.
- If busy → mark the step **`deferred`** with reason `"live-UE busy"` and **move on** (the accepted gap). The CLI's work is complete-to-config; it does not block.
- A **serialized UE runner** (operator-triggered, or one dedicated always-on worker — *open decision*) drains `deferred` runtime/visual checks one at a time and posts verdicts. The existing build-queue + callback infra already does most of this.

**Net:** 5–9 CLIs all make real progress in parallel (data + config + human-selection + source edits); only L3/L4 verification serializes through one runner, and it never blocks a CLI. `deferred` is a first-class, expected state — Rule 4's "reports the reason" applies to skips too.

## 5. Resolved decisions (operator, 2026-05-26)

1. **Per-step artifact store → new `pipeline_artifacts` SQLite table.** Promote `labPipelineStore` to a server table keyed `(catalog_id, entity_id, step)` with `data / ue_assets / status / tier / reason / updated_at` (shape in §1), written via the `@@CALLBACK` → API path like `catalog_lifecycle`. Server-authoritative, shared across CLIs/sessions/machines. `catalog_lifecycle.ue_assets` remains the rolled-up manifest.
2. **Schema-down / content-up — ACCEPTED.** The app **validates against** the UE schema (`UARPGAttributeSet`, the `F*Row` structs, `ARPGDamageExecution`) and never re-authors it; content/spec flows app→UE via seed scripts / generated C++. The typed `data` stays in seed files as *import-only* (not migrated wholesale into SQLite). A drift diff (app-spec vs UE DataTable row) is part of the L2 check.
3. **"Done for parallel dev" bar → config-complete (L0–L2).** A step is done when it reaches **data (L0) + human selection (L1, where applicable) + config/static (L2) + source committed**; **runtime (L3) and visual (L4) are deferred** to the serialized runner and do not block the CLI. `deferred` is a first-class status. (Per-archetype *which* tiers apply is specified per row in the plan, but the parallel-dev completion bar is uniformly L0–L2.)
4. **Live-UE runner → configurable (both).** Build the L3/L4 lease/queue (reuse `headless_builds`) so it works **either** operator-triggered (manual drain) **or** with an optional always-on serialized worker; operating mode chosen later. Per-run unique `-abslog`; one editor on the shared tree at a time.
5. **Reuse, add one table.** Keep `headless_builds` (lease/queue), `visual_verifications` (L4), `ability_specs` (GAS) as-is; the only new persistence is `pipeline_artifacts`.

Next: fold this data-contract + acceptance spec into the per-row archetype plan (the L0–L2 completion bar, the `pipeline_artifacts` write path, the live-UE lease, human-gated presentation steps), then finalize for multi-pipeline parallel development.

## 6. Contracts reach the PROMPT, not only the checker (2026-07-29)

The 137 authored `wiringContract` blocks (§2) were read by exactly one consumer —
`acceptance/wiringCheckers.ts`. Every Produce prompt therefore asked a CLI to author an
artifact **without telling it the contract the artifact would be graded against**.

`src/lib/catalog/contractPrompt.ts` is the pure extraction that closes that loop. It runs a
step's own produce stub, walks it (depth-bounded) for `wiringContract` / `criteria`, and
renders a size-capped `# ACCEPTANCE CONTRACT FOR THIS STEP` block ending in the rule the L2
checker actually enforces (no placeholder, ≥ `MIN_PROSE` chars, `verification` must name an
L0–L4 tier). Three seams consume it, so the prompt is identical wherever a step is driven:

- `ArchetypeStep.buildPrompt` — the ~330 generic lab steps (the high-leverage seam),
- `headless.ts` `buildStepRecipe` — the pof-mcp / API step recipe,
- `recipe.ts` `recipeBuilder` — the four-phase generation recipes. A `GenerationRecipe`
  phase (`scaffold-cpp | author-python | wire | verify`) has no defined mapping onto a named
  pipeline step, so the **whole catalog's** contract-bearing steps are injected (contracts
  only) as a `## Wiring Requirements` table, capped at `MAX_CATALOG_CONTRACT_ROWS`.

Canon scope follows the same module: `canonCategoriesForStep` widens a **content-invariant**
step (`isContentInvariant` — a wrong NUMBER fails it) to the FULL in-scope canon, so the
threshold the step will be graded by (tier power ≈100 ±10%, resists capped 75%, faucet/sink
±15%) is present in the prompt that authors the number. Shape-only steps keep the narrower
`ARCHETYPE_CANON` slice.

**This is injection only.** Nothing here re-derives, re-validates or grades a contract; no
acceptance verdict moves. Measured on the live registry: **137 contract-bearing steps across
30 catalogs** (140 steps receive a block once criteria-only steps are counted), largest block
1 920 chars against a 2 400 cap — guarded by `src/__tests__/lib/catalog/contractPrompt.test.ts`.

## 7. The LIVE produce path reports the server's verdict (2026-09-05)

`/layout` → Produce in **live** mode (`labProduceMode`, opt-in, off by default) is the one
produce path that spends real money: it POSTs `/api/one-shot/step` with `mode:'cli'`, which
spawns a Claude session and awaits its `@@CALLBACK`. Two honesty defects lived on that path.

**The client discarded the verdict.** `ArchetypeStep` read only `artifactData`/`ueAssets`
from the response and called `produce(...)`, so `CliProduce` rendered `✓ Recorded` — even
when the server had graded the row `fail`, and even for `deferred`, which the client's
`OneShotStepResult` type could not name at all although the route has returned it since
2026-08-19. That is "absence must never read as exemption": a step nobody accepted looked
accepted, at the moment the operator had just paid for a session.

- `OneShotStepResult` now carries `outcome: 'pass' | 'fail' | 'deferred'` plus `status`/`tier`.
- `describeProduceOutcome(res)` (pure, in `labProduceMode.ts`) is the ONE projection from the
  server response to what the panel says. Non-pass ⇒ `{ ok:false, msg }` naming the outcome,
  the status/tier and the server's own `reason` (never a blank tail — silence would read as
  "no problem found").
- `CliProduce.onComplete` may now return a `ProduceOutcome`; `{ok:false}` renders the reason
  in `cli-produce-result` instead of the success note. Returning nothing still means
  "recorded", so every stub/zero-arg handler in the lab is byte-identically unchanged.
- The artifact the server persisted is still adopted on a non-pass — the row exists, and
  hiding it would be a second lie.
- **Retry is a transport affordance.** "Retry with same prompt" now appears only when the
  dispatch itself threw. A verdict is not a failed dispatch: the session already ran and was
  billed, and the identical prompt would be graded identically.

**A callback timeout orphaned a billed session.** `awaitCallback` rejected on timeout and did
nothing else — the spawned process kept running, editing files and billing, while the panel
offered a retry that would spawn a second one. It now calls `abortExecution` (killing the
process tree, stamping the spend row `aborted`) **before** rejecting, and says so in the
error. Tests: `src/__tests__/lib/claude-terminal/callback-timeout-abort.test.ts`,
`src/__tests__/components/layout-lab/liveProduceOutcome.test.tsx`.

## 8. ONE produce prompt — `buildStepProducePrompt` (2026-09-05)

§6 gave three seams one contract block. Three seams still built three different **prompts**:

| Builder | Carried |
|---|---|
| `ArchetypeStep.buildPrompt` (what the operator READS under "view prompt", and what the 📎 attachment list describes) | quality pack · canon · contract · cited evidence · library licenses |
| `headless.ts buildStepRecipe` | canon · contract — while claiming the headless step "receives the IDENTICAL prompt" |
| `POST /api/one-shot/step` (`mode:'cli'`) — **the one that spends money** | entity JSON · direction |

So the live dispatch sent none of what the panel had just listed as attached.

`src/lib/catalog/stepPrompt.ts` is now the single source all three read:

```
buildStepProducePrompt(spec, entity, direction, { catalogId, rules, evidence, library, callback })
→ quality pack · canon · acceptance contract · what is on screen · referenced assets
  · "Produce <label> for <entity>. <direction>" · output contract
```

- **The client never POSTs a prompt string.** A prompt is not client input; accepting one
  would let the preview and the persisted row disagree forever. The panel posts the two
  inputs only it holds — the on-screen `evidence` and the `library` picks — and the server
  rebuilds the identical string. A `prompt` field in the request body is ignored.
- **The callback id is deterministic** (`stepCallbackId`, `step-<catalog>-<entity>-<step>`).
  The route minted `step-${Date.now()}`, which alone made preview and dispatch impossible to
  compare; `awaitCallback` keys on the execution id, so nothing needed the timestamp.
  `callback` is off for a stub-mode preview — no envelope is shown that nobody reads.
- **The direction falls back** to `spec.defaultDirection` (what the panel seeds the textarea
  with) — an empty steer produces the step's own default, never a dangling "Produce X for Y. ".
- Headless still cannot carry asset-library picks (live operator selections with no headless
  equivalent); it cites the PERSISTED artifact's evidence instead of the on-screen selection.
  That gap is now named in the code rather than papered over with "IDENTICAL".
- Test: `src/__tests__/api/one-shot/step-prompt.test.ts` pins the DISPATCHED string —
  contract, canon, evidence, license — and asserts it is byte-identical to what the shared
  builder produces from the same inputs.

## 9. A stub written for another entity is a TEMPLATE, not a pass (2026-09-28)

Most step `produce` bodies never read `entity.data` (31 of 33 pipeline files): they are the catalog
exemplar's authored content with `e.name` swapped in — Captain Vael's stats, abilities and dialog
binding for every character, Fireball's numbers for every spell. Written for the exemplar that IS its
content; persisted for any other entity it graded `pass` while holding someone else's design, and then
steered every later live produce through the sibling section ("stay consistent with them").

- **Stamp (observed, not declared)** — `stampTemplate(catalogId, spec, entity, out, direction)`
  (`src/lib/catalog/produceTemplate.ts`) adds `data.template = { exemplar, entity }` when the entity is
  not its catalog's exemplar AND the body is data-blind: re-run with `data` blanked it returns a
  byte-identical output (a throw counts as reading the entity). The exemplar is the first
  `CATALOG_SECTIONS` seed (`exemplarIdFor`) — the entity the lab opens and the Rule 5 walker produces —
  so the walker's stub pass is unchanged. No catalog id, or a catalog with no seed → never stamped.
- **Write sites** — the one-shot deterministic branch (`POST /api/one-shot/step`, stamp is part of the
  GRADED data) and the lab's stub Produce (`ArchetypeStep.dispatchProduce`). Live/CLI produce and
  galleries are never stamped; a later live produce replaces the row's data and clears the stamp.
  The lab's stub write site is the shared door `useStepProduceDoor` (`ArchetypeStep` and the bespoke
  Items `useStaticStep`), and `populateItemDemo` stamps every label through `produceItemStep`
  (2026-09-30; the bespoke checkers are guarded in `ITEMS_BESPOKE_CHECKERS`).
- **Guard** — `templateGuard` (`acceptance/template.ts`) is composed with `sourcedGuard` at
  `registerCatalogPipeline`, so every grading path reads it: a stamped would-be `pass` is held at
  `pending` with a greppable `TEMPLATE: <exemplar> template, not produced for this entity (<id>)`
  reason; a `fail` stays `fail` (the SOURCED pattern). One-shot reports that `pending` as outcome `fail`.
- **Prompt** — `siblingStepsBlock` strips `template` (a `BOOKKEEPING_KEYS` entry) and labels such a
  sibling `(<exemplar> template, not this entity's content — do not copy it)`.
- **Hash** — `template` is deliberately NOT in `NON_CONTENT_KEYS` (`src/lib/judge/payload.ts`): changing
  that set changes `VOLATILE_KEYS` and forces a `CONTENT_HASH_SCHEME` bump that would switch off stale
  detection for every standing verdict. The stamp therefore counts as content for hashing, which only
  makes a stub→live re-produce read as changed content (true).
- The spec linter's content-read probe exempts `TEMPLATE_FIELD` exactly as it exempts `SOURCED_FIELD`.
- Tests: `src/__tests__/catalog/acceptance/template-guard.test.ts`,
  `src/__tests__/catalog/produce-template.test.ts`, `src/__tests__/api/one-shot/step-template.test.ts`.

## 10. The coach names the act that settles each step — one ladder with the MCP loop (2026-09-30)

A non-pass verdict is settled by exactly one act (`src/lib/catalog/stepSettlement.ts` `settlementOf`:
resubmit / fill-gap / produce / produce-live / settle route / drain / none). The lab coaches used to
rank the raw display status and call every held row "produced — its acceptance is still resolving"
(measured 2026-09-30: 378/378 pending picks, of which 182 were declared gaps, 160 SOURCED seeds and 36
UNGRADED rows), while the MCP loop's `entityNextStep` skipped UNGRADED rows — so the two named a
different next step on 36 entities.

- **One rank** — `src/lib/catalog/coachSettlement.ts` `ladderStatusOf(display, verdict, spec?)`
  (and `settledLadder(statusByStep, reasonOf)`): a row whose settlement is `actionable: false` ranks as
  settled. Used by `entityNextStep`, `pickNextActionableStep` (optional `verdictOf`/`specOf`),
  `buildMatrixRows` and the global coach's `assembleCandidate`, so all four pick the same step. It is
  **display-only**: the cell/rail/rollup status never moves. A checker that THREW in the lab
  (`ungradedResult`) is the one UNGRADED row still coached — a lab-local defect, never a persisted row.
- **One hint channel** — `coachActionFor(settlement, reason)` → `{ actionWord, plainHint, cta }`, built
  from the verdict's own reason ("Fill gap: … The reference does not state moveSpeed", "Produce" for a
  SOURCED seed, "Produce for this entity" naming a TEMPLATE's exemplar, "Settle" naming bind-icons →
  verify-static → verify-packaging for an L0–L2/packaging deferral with `cta: 'jump'`, `cta: 'drain'`
  only for a live L3/L4 gate). Route any new coach wording through it. No verdict known → the rung's
  pre-settlement copy (verdict-free callers keep today's picks).
- **Drain count** — `drainableCount(verdicts, specOf?)` counts only what the L3/L4 drain settles;
  `NextStepCoach` labels "Run N deferred gates" from it (falls back to `rollup.deferred` without
  verdicts). `unsettleable(steps, verdictOf)` is listed in the coach's "more" region
  (`NextStepCoachMore.tsx`), and a coach with only such rows left says "Nothing left the coach can
  settle." instead of "All done.". `Baseline` passes `verdictOf` (the derived artifact) + `stepSpecs`.
- **Words** — `STATUS_GLOSSARY.pending` is "held" (a row exists, its acceptance is held), no longer
  "not started"; `EntityRollup` gains an additive `unproduced` (the never-produced part of `pending`),
  and `plainEntitySummary` says "N held for authoring · M not started".
- Tests: `src/__tests__/components/layout-lab/coachSettlement.test.ts`,
  `src/__tests__/components/layout-lab/NextStepCoach.test.tsx`, `src/__tests__/lib/catalog/stepSettlement.test.ts`.

## 11. Story-graph checkers — the structural pass as acceptance (2026-11-01)

A `pof.storygraph/1` document (`docs/architecture/storygraph-standard.md`) is graded by the
structural pass of §8 of that standard, `validateStoryGraph(graph)` in `src/lib/story/validate.ts`
(pure; split across `reachability.ts`, `structure.ts`, `variables.ts`, `choices.ts`, `budgets.ts`).
Every finding is `altitude: 'structural'` and carries no `lead`; the state-altitude codes belong to
the walker and are never emitted here. **A pass is not a playability claim** — structural proof is
necessary and never sufficient.

`src/lib/catalog/acceptance/storyCheckers.ts` exposes it as six L0 (data-derived) checkers, each
reading one artifact field (default `storyGraph`; object or JSON text), each owning a fixed slice of
codes so every structural code is graded by exactly one checker:

| Checker | Codes |
|---|---|
| `storyGraphParses` | the importer (`parseStoryGraph`): schema + the loud `variables` block |
| `storyStructurallySound` | `DANGLING_EDGE`, `DUPLICATE_ID`, `CONTAINMENT_CYCLE`, `ORPHAN_NODE` |
| `storyEndingsAttainable` | `ENDING_UNREACHABLE`, `NO_ENDING_REACHABLE`, `UNDECLARED_TERMINAL` |
| `storyVariablesDeclared` | `VAR_UNDECLARED`, `VAR_NO_REACHING_WRITE`, `VAR_DOMAIN_VIOLATION`, `VAR_WRITER_NOT_OWNER`, `VAR_SINGLETON`, `UNTYPED_CONDITION` |
| `storyChoicesReal` | `FALSE_CHOICE` |
| `storyBudgetsHeld` | `TEXT_BUDGET_EXCEEDED` |

`storyGraphAcceptance(field)` composes all six with `allOf` (parse first). An `error` or `warn`
finding fails its checker and the reason names the first five; `info` passes and is counted in the
detail. Absent field → `pending`; unparseable → `fail` with the importer's reason. One parse + one
pass per artifact value (a `WeakMap`), however many checkers read it. The slices are marked content
invariants. **Not yet registered in any pipeline** — the `story-arcs` row adopts them in a later
package.

The same pass is served read-only at `GET /api/story/findings?graphId=&project=` →
`{ graphId, project, hash, findings, counts: { byCode, bySeverity }, durationMs }` over the STORED
graph (same 404/409 resolution as `/api/story/graphs/[graphId]`) — a separate reader of the stored
artifact, so its verdict is not the producer's self-report.

Semantics a reader needs (the walk, not the code, decides what a finding means):

- **Traversal** is `then` / `option` / `gate` only; `contains`, `influences` and any unknown edge
  kind are never walked. `template` nodes and their descendants are excluded from every walk.
- **Containers** (any node with a child): an edge into X enters X's entry children (those no
  sibling inside X points at); being anywhere inside X opens X's own outgoing edges (an edge from X
  to its own descendant is an entry, not an exit). Over-approximate on purpose, like guards.
- **One code per dead node:** a reachable node with no way on is `UNDECLARED_TERMINAL`; the dead
  nodes that still have a way on are grouped into regions under `NO_ENDING_REACHABLE`. A declared
  ending that is unreachable is `ENDING_UNREACHABLE`, not also `ORPHAN_NODE`. A declared name used
  once is `VAR_SINGLETON`; an undeclared one is `VAR_UNDECLARED` only.
- **Writer ownership** attributes an edge's writes to its SOURCE node (or an enclosing container).
- `VAR_NO_REACHING_WRITE` carries a witness `path` (entry first) — the additive
  `StoryFinding.path` field.

Tests: `src/__tests__/lib/story/storygraph-validate.test.ts` (committed: clean generator at 100 /
1,000 / 10,000 → zero findings; `seedStructuralDefects` in `src/lib/story/defect-fixtures.ts` plants
one defect per code, found exactly), `storygraph-validate-staged.test.ts` (the gitignored
`synthetic-scale` answer key, 27/27 + the asserted extras, timing; skips loudly when absent),
`story-checkers.test.ts`, `src/__tests__/api/story/story-findings-route.test.ts`.
