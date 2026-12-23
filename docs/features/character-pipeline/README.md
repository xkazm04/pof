# Character Pipeline

> Catalog ID `character-pipeline` · Category Game Assets · `arpg-character` module · 12 steps · Tracks: art-2d, art-3d, animation, test

**Purpose.** The route from an idea to a playable character: a 2D concept with the face first, an image-to-3D mesh, a rig with preset clips, the Unreal import, a playable wire and a game-size export. Each generated stage is looked at up close before the next credits are spent. The recipe was worked out on the separate `jinx` Unreal 5.8 project, and the steps record what happened there.

## Target / starter entity
- **Jinx** (`char-pipeline-jinx`): the row carries the real task ids, verdicts and failed model versions of that project.

## Pipeline steps
| # | Step | Archetype | Produces (UE assets) | Acceptance |
|---|------|-----------|----------------------|------------|
| 1 | Concept 2D | gallery (3) | — | L1, or L4 deferred on a placeholder · `selected(selected)` |
| 2 | Face Gate 2D | schema | — | L0 · `fieldsPopulated(gate: verdict/method/criteria/evidence)`, `gateVerdictPassed(gate)` |
| 3 | 3D Generation | gallery (3) | — | L1, or L4 deferred on a placeholder · `selected(selected)` |
| 4 | Face Gate 3D | schema | — | L0 · `fieldsPopulated(gate: verdict/method/criteria/evidence)`, `gateVerdictPassed(gate)` |
| 5 | Rig & Clips | manifest | — | L0 · `minCount(created ≥ 4)` |
| 6 | UE Import | manifest | — | L0 · `minCount(created ≥ 3)` |
| 7 | Apparel | custom | — | L3 · `entityRuntimeDeferred(VSCharacterApparelTest)` |
| 8 | Playable Wire | custom | — | L3 · `entityRuntimeDeferred(VSCharacterPipelineTest)` |
| 9 | Game-Tier Convert | balance | — | L0 · `fieldsPopulated(gameTier: faceLimit/textureSize/sizeMB/rigPreserved)`, `budgetWithinCap(gameTier)` |
| 10 | Skins | custom | — | L0 · `fieldsPopulated(skinSet: geometryTaskId/variants/swap)` |
| 11 | Icon 2D Art | gallery (3) | — | L1, or L4 deferred on a placeholder · `selected(selected)` |
| 12 | Visual Gate | custom | — | L4 · `visualDeferred` |

`gateVerdictPassed` is this pipeline's own check. A face gate passes only when its recorded `verdict` is `pass`; a recorded `fail`, or no decision, fails the step.

## Engines
| Steps | Engine |
|-------|--------|
| 1, 11 | Leonardo |
| 3, 5, 9, 10 | Tripo |
| 4 | Blender |
| 6, 7 | Unreal Python |
| 8 | Unreal C++ |
| 12 | a vision model |

Step 2 names no engine: it records a review and runs nothing. Skins are made by `src/lib/visual-gen/tripo-skins.ts`.

## UE wiring
- No step declares `ueAssets`, `links` or static checks for the PoF project. The Unreal paths in steps 6 and 7 are text: `/Game/<Name>HD/…`, as in the `jinx` project.
- **Runtime tests** (deferred): `VSCharacterApparelTest` (the cloth binds and simulates) and `VSCharacterPipelineTest` (run and roll in play).
- **No packaging step.** The pipeline declares `packagingExempt`: it is a recipe and ships nothing into PoF's content.

## Acceptance profile
**L0** on the two face gates, the rig, the import, the size budget and the skins. **L1** on the three galleries once the picked candidate is a real file; with a placeholder they defer at **L4**. **L3** on Apparel and Playable Wire. **L4** on the Visual Gate. There is no L2 step.

## Status & notes
- **Not built for PoF:** the pipeline has not been pointed at the PoF Unreal project. Playable Wire was proven only in `jinx`, and its step defers for that reason.
- **Apparel has no code to run.** The step's own note names a `chaos-cloth.ts` module that was deleted on 2026-12-22. What was learned is in [`chaos-cloth-headless-spec.md`](../../research/chaos-cloth-headless-spec.md).
- Produce re-writes the recorded Jinx results. For another character the names change, but the verdicts, task ids, sizes and evidence paths stay Jinx's until real ones are submitted. So an L0 pass on a face gate, Rig & Clips or UE Import says the record is complete. It does not say that this character was made.
- The size check holds the game-size mesh to its declared 8 MB cap (`budgetWithinCap`).

---
*See [`../pipeline-architecture.md`](../pipeline-architecture.md) for the View/Produce/Acceptance model and the L0–L4 acceptance ladder.*
