# Combat Map Pipeline

> Catalog ID `combat-map` · Category Core / Existing · 12 steps

**Purpose.** Represents a tactical encounter arena entity — the **Ravaged Courtyard** Arena Slice, a 20 m scorched Sith-temple courtyard. Obeys ARPG-LAWS §6/§11 + canon `arpg-area-level`: `areaLevel` is the only master scalar (`monsterLevel = areaLevel`, loot ilvl derives from it); wave composition uses real seeded bestiary archetypes; a hazard is a GE (`AARPGEnvironmentalHazard` applies `GE_Hazard_FireFloor` via SetByCaller). The entire runtime arena stack (`AARPGEncounterArena` + `ASpawnVolume` + `AARPGCoverPoint` + `AARPGEnvironmentalHazard`) already exists.

## Target / starter entity
- **Ravaged Courtyard** (`arena-ravaged-courtyard`, Combat Map / Arenas — seeded from `ARENA_SLICES`) — two kill-gated waves (Kath Hounds → Mandalorian Warriors) over a fire-floor centre, four corner pillars for cover.

## Pipeline steps
| # | Step | Archetype | Produces (UE assets) | Acceptance |
|---|------|-----------|----------------------|------------|
| 1 | Concept Brief | brief | — | L0 · `minLength(brief ≥ 300)` |
| 2 | Encounter Layout | rules | — | L0 · `fieldsPopulated(layout: extentCm/elevatedThresholdCm/highGroundThresholdCm/tacticalPoints/coverPoints)`, `wiringContractSound(layout)` · L2 `cppSymbolExists(AARPGEncounterArena)` |
| 3 | Waves & Spawns | rules | — | L0 · `fieldsPopulated(waves: areaLevel/waveCount/waveDetails)`, `linksResolve`, `wiringContractSound(waves)` |
| 4 | Win/Loss Rules | rules | — | L0 · `fieldsPopulated(winLoss: winCondition/lossCondition/failSafe)`, `wiringContractSound(winLoss)` |
| 5 | Hazards | rules | — | L0 · `fieldsPopulated(hazards: hazardList/wiringContract)`, `wiringContractSound(hazards)` |
| 6 | Balance | balance | — | L0 · `powerWithinTierTarget(derivedThreatScore)`, `arithmeticReconciles(balance)` |
| 7 | 3D / Terrain | gallery (3) | `SM_<slug>_Floor`, `SM_<slug>_Wall`, `SM_<slug>_Pillar` | L1, or L4 deferred on a placeholder · `selected(mesh)` |
| 8 | Material | rules | `MI_WeatheredStone_Floor`, `MI_WeatheredStone_Wall`, `MI_WeatheredStone_Pillar` | L0 · `fieldsPopulated(materials: surfaceFamily/mapping/physicalSurface)`, `minCount(links ≥ 1)`, `linksResolve` |
| 9 | Ambient / Audio | brief | — | L0 · `minLength(audio ≥ 100)` |
| 10 | Icon 2D Art | gallery (4) | `T_<slug>_Icon_A`, `T_<slug>_Icon_B`, `T_<slug>_Icon_C`, `T_<slug>_Icon_D` | L1, or L4 deferred on a placeholder · `linksResolve`, `selected(selected)` |
| 11 | Test Gate | checklist | — | L3 · `entityRuntimeDeferred(VSArenaSetupTest)` |
| 12 | UE Packaging | manifest | `ASpawnVolume`, `GE_Hazard_FireFloor`, `GE_Mod_ExtraFast`, `MI_WeatheredStone_Floor`, `MI_WeatheredStone_Pillar`, `T_<slug>_Icon_A`, `DT_AttributeDefaults`, `VSArenaSetupTest` | L0 · `minCount(assets ≥ 3)`, `linksResolve`, `wiringContractSound` · L2 `cppSymbolExists(AARPGEncounterArena)` |

## UE wiring
- **C++ symbols** (`cppSymbolExists`): `AARPGEncounterArena` (arena actor, `LevelDesign.h` — `FArenaTacticalPoint`, `EArenaTier`, `ScanArena`). Wiring contracts also reference `AARPGCoverPoint`, `ASpawnVolume` (`FSpawnWaveConfig`, `bWaitForKillsBeforeNextWave`), `AARPGEncounterVolume` (`EEncounterPosition`), `AARPGEnvironmentalHazard` (`EHazardType`, `DamageEffect`, `bAIAvoidance`).
- **Assets / GEs:** `GE_Hazard_FireFloor` (SetByCaller Fire damage, 15/tick at 1 s), `GE_Mod_ExtraFast` (Magic-tier modifier), `MI_WeatheredStone_*` instances, `build_arena.py` (20 m floor + walls + 4 pillars).
- **Runtime test:** the Test Gate runs `VSArenaSetupTest` (geometry, lighting, collision). The wiring contracts name `VSArenaSliceRulesTest` (waves fire in order, `OnAllWavesComplete` after wave 2, hazard ticks, win/loss delegates), which is planned and does not exist yet.
- **Cross-catalog links:** `bestiary::bestiary-kath-hound` + `bestiary::bestiary-mandalorian-warrior` (spawns, from `KOTOR_ARCHETYPES`), `loot-tables::lt-Brute` (encounter loot), `materials::mat-weathered-stone` (surface family), `icon-sets::iconset-abilities` (icon family).

## Acceptance profile
**L0 (data)** for brief/layout/waves/win-loss/hazards/balance/material/audio, **L1 (human selection)** for the terrain and icon galleries, **L2 (static UE source)** on Encounter Layout and UE Packaging (`cppSymbolExists(AARPGEncounterArena)`), plus one **L3 runtime-deferred** gate (`VSArenaSetupTest`). Config-complete = all L0/L1/L2 steps pass and the arena-rules test sits `deferred` until a live-UE runner executes it.

## Status & notes
Threat budget carries a fully worked derivation scaling wave-1 (4 Normal hounds) + wave-2 (2 Normal + 1 Magic warrior) + hazard pressure to a `derivedThreatScore` of 100 (±10% target), with an explicit §8 EHP one-shot check. Two documented gaps surfaced in the produce code: (a) no first-class WinCondition evaluator actor yet exists — Win/Loss encodes intent, runtime eval is a blocker (plan.md §15); (b) the hazard/ambient audio slots on the UE actor are unbound pending the audio catalog (plan.md §12). `areaLevel` drives the whole chain; hand-tuning per-wave numbers is explicitly forbidden.

---
*See [`../pipeline-architecture.md`](../pipeline-architecture.md) for the View/Produce/Acceptance model and the L0–L4 acceptance ladder.*
