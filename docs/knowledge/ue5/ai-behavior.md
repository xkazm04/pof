# AI behaviour: EQS, squad tactics, AI tests

Harvested from the legacy game-systems views (`src/components/modules/game-systems/**`) and their default tables in
`src/lib/ai-director/` (only the legacy views and `src/types/squad-tactics.ts` import that folder). Sources are cited at commit
`4c2bf1b4f`. `GS/` = `src/components/modules/game-systems/`.

For the AI-behaviour checklist prompts and knowledge tips, see the live `src/lib/module-registry.ts` (module `ai-behavior`).
For the review check set, see `src/lib/evaluator/module-eval-prompts.ts`.

Tags: **[UE]** UE5-specific, **[N]** engine-neutral.

## Custom EQS parts and their defaults

All four generators and tests below were designed for the ARPG project. Their defaults are in
`src/lib/ai-director/eqs-defaults.ts`, and the component catalogue is in `GS/EQSComponentInventory/eqsComponents.ts`.

| Part | Defaults and clamps | Source |
|---|---|---|
| `UEnvQueryGenerator_AttackPositions` [UE] | AttackDistance 200 uu (min 50, no max), NumberOfPoints 12 (4-36), bGenerateInnerRing false, center `UEnvQueryContext_TargetActor`. Outputs `FNavLocation` and nav-projects with ProjectDown 500, ProjectUp 100. | `eqs-defaults.ts:39-48`, `eqsComponents.ts:28-59` |
| `UEnvQueryGenerator_PatrolPoints` [UE] | NumberOfPoints 15 (1-50), MinRadius 500 (≥0), MaxRadius 1500 (≥100), placed in an annulus around the querier. | `eqs-defaults.ts:63-69`, `eqsComponents.ts:61-87` |
| `UEnvQueryGenerator_CoverPositions` [UE] | SampleCount 36 per ring (8-72), MinRadius 300 (≥100), MaxRadius 1200 (≥200), NumberOfRings 3 (1-5), CoverCheckDistance 150 (≥50), trace `ECC_WorldStatic`, threat = TargetActor. Points with no geometry nearby are dropped. | `eqs-defaults.ts:90-100`, `eqsComponents.ts:88-141` |
| `UEnvQueryTest_FlankAngle` [UE] | Cost Low. Score = acos(clamp(dot(TargetForward, normalize(Point − Target)), −1, 1)) in degrees: 0° is in front, 180° is behind (best). `SetWorkOnFloatValues(true)` normalises 0-180° to 0-1, and higher is preferred. Item type `UEnvQueryItemType_VectorBase`. | `eqsComponents.ts:143-166`, `GS/FlankAngleHeatmap/SidePanel.tsx:44-51` |
| `UEnvQueryTest_LineOfSight` [UE] | Cost High. NumberOfTraceHeights 3 (1-5), MinTraceHeight 40 (crouch), MaxTraceHeight 170 (standing), channel `ECC_Visibility`. Scores 0 when fully exposed, 1 when fully hidden. | `eqs-defaults.ts:117-123`, `eqsComponents.ts:193-232` |
| `UEnvQueryTest_ElevationAdvantage` [UE] | Cost Low. A 300 uu height advantage (MaxElevationBonus, min 50) maps to 1.0, and anything higher is clamped. bPenalizeLowGround false; when true, lower ground scores negative. | `eqs-defaults.ts:136-141`, `eqsComponents.ts:233-258` |
| `UEnvQueryTest_PathExists` [UE] | Binary 1/0 filter. It calls `UNavigationSystemV1::TestPathSync()` from the querier, which is synchronous, so the cost is `EEnvTestCost::High`. | `eqsComponents.ts:168-192`, `GS/EQSPipelineDiagram/constants.ts:44-48` |

## Rules

1. **[UE] EQS runs cheap tests first.** UE5 sorts tests by declared cost, so the expensive ones (PathExists, LineOfSight) only see
   items that survived the cheap ones. The order you author tests in is not the order they run, so declare costs honestly.
   (`GS/EQSPipelineDiagram/index.tsx:58-61`, `GS/SquadChoreographyEditor/PipelineView.tsx:16-17`)
2. **[UE] Set the blackboard key before the query runs.** `UEnvQueryContext_TargetActor` reads the "TargetActor" key with
   `GetValueAsObject()`, so the behaviour tree must set it first. (`eqsComponents.ts:16-26`)
3. **[UE] Reference pipelines.** (`GS/EQSPipelineDiagram/constants.ts:51-125`)
   - FindAttackPosition: TargetActor → AttackPositions → FlankAngle (best at 180°) → PathExists.
   - FindCoverPosition: TargetActor (as threat) → CoverPositions → LineOfSight → ElevationAdvantage → PathExists.
   - FindPatrolPoint: `UEnvQueryContext_Querier` → PatrolPoints → PathExists, which runs last because it costs most.
4. **[N] Inner ring.** The optional inner attack ring sits at 50 % of AttackDistance as fallback positions and doubles the
   candidates (2 × NumberOfPoints). (`GS/AttackRingVisualizer/AttackRingControls.tsx:86`, `index.tsx:31,40`)
5. **[N] Patrol radius sampling is not area-uniform.** Angle = FRandRange(0, 2π) and Radius = FRandRange(Min, Max) make points
   cluster toward the inner edge. Use `sqrt` sampling if you want them spread evenly by area. Guard with Max ≥ Min + 1. Drop
   every point that misses the NavMesh (`ProjectAndFilterNavPoints`).
   (`GS/PatrolPointsDistribution/helpers.ts:19-31`, `GS/PatrolPointsDistribution/index.tsx:251-270`)
6. **[N] Cover comes from traces against level geometry, not from placed markers.** For each ring from min to max radius:
   generate points, trace away from the threat to find a wall and snap to the hit, trace toward the threat when there is no hit
   (pillars), then nav-project. Ring spacing is linear (alpha = i / (rings − 1)), and a single ring sits at the midpoint.
   (`GS/TacticalCoverAnalysis/CoverSidePanel.tsx:79-87`, `GS/TacticalCoverAnalysis/helpers.ts:81-84`)
7. **[N] Cover scoring heuristic used by the preview** (`GS/TacticalCoverAnalysis/helpers.ts:31-61,95-97`):
   - An obstacle blocks a point when it lies between the threat and the point, within blockRadius + 30 uu of the line.
     blockRadius is w/2 for a pillar and max(w, h)/2 for anything else.
   - Covered points score 0.7-1.0 and exposed points 0-0.15.
   - Elevation bonus = min(elev / 300, 1), counted within 1.2 × the obstacle footprint.
   - Combined score = 0.6 × cover + 0.4 × elevation. A point counts as covered above 0.5 and as elevated above 0.2.
8. **[N] Flank heatmap bands:** 0° exposed, 90° side, 180° behind and safe. (`GS/FlankAngleHeatmap/helpers.ts:6-11`)

## Squad director (a design that was proposed but not built in UE)

9. **[UE] Shape.** `UARPGSquadDirector : UWorldSubsystem`, with roles Aggressor, Flanker, Support, Tank and Ambusher and the
   API RegisterSquad, AllocateSquadPositions, GetAllocatedPosition and GetMemberRole. Proposed EQS parts:
   `UEnvQueryContext_SquadAllies` and `UEnvQueryTest_AllySeparation` (cost Low).
   (`GS/SquadChoreographyEditor/CodeGenView.tsx:17-130`, `src/lib/ai-director/eqs-catalog.ts:95-97`)
10. **[N] Allocate positions one member at a time, in role-priority order.** Tank and Aggressor go first, then Flanker, then
    Support and Ambusher. Each member's query includes an AllySeparation test against positions already claimed. This is what
    makes it a squad rather than N independent EQS queries. (`CodeGenView.tsx:96`, `PipelineView.tsx:176-181`)
11. **[N] Tuning ranges.** FlankWeight, SeparationWeight and RangeWeight run 0-1 in steps of 0.05. Squad AttackDistance runs
    100-600 uu in steps of 25. (`GS/SquadChoreographyEditor/index.tsx:189-217`)
12. **[N] Formation quality bands.** Score is good above 70 % and fair above 40 %. Angular coverage is good above 200° and fair
    above 120°. Average separation must be at least MinSeparation, and any collision fails the formation.
    (`GS/SquadChoreographyEditor/index.tsx:233-237`)
13. **[N] Limits of the in-app simulation.** It has no level geometry and no navmesh, so trace and nav steps are "UE5 only" and
    the preview cannot judge them. (`PipelineView.tsx:124`)

## AI test scenarios

14. **[UE] Shape.** Stimulus types: perception (sight, hearing, damage), damage event, gameplay tag, custom. Each expected action
    has a timeout of 1-60 s. Tests are generated as UE5 Automation Framework C++ against a target AIController class.
    (`GS/AITestingSandbox/constants.ts:15-22`, `ScenarioEditors.tsx:155-162`)
15. **[N] A result older than the scenario's last edit is stale, not green.** Allow 60 s for clock skew. Track Regressed
    (passed, now fails) and Fixed (failed, now passes) per scenario, and note whether the definition changed between the runs.
    (`GS/AITestingSandbox/runFreshness.ts:5-22,78-86`)

## Squad and genre add-ons that survive elsewhere

The tactical-ARPG companion and tactical-pause recipes (10 % time dilation, up to 3 queued actions per companion) are in
`src/lib/genre-evolution-engine.ts:79-80`, which stays live.
