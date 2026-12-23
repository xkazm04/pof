# Zone Map Pipeline

> Catalog ID `zone-map` · Category Core / Existing · 12 steps

**Purpose.** An explorable region that HOSTS combat encounters (arena slices) and drives encounter density + loot ilvl through its `areaLevel`. Per ARPG-LAWS §11 + canon `arpg-area-level`, `areaLevel` is the master scalar — monster level and dropped-item ilvl derive from it; per-enemy numbers are never hand-tuned per area. The reference entity is the **Ashen Forest**, realised as a baked monolithic `/Game/Maps/AshenForest.umap` (committed to pof-exp @1ec6353) with MOVABLE lighting to avoid a Lightmass bake in headless CI.

## Target / starter entity
- **Ashen Forest** (`zone-z-ashen` — seeded from `ZONES` via `zoneToEntry`) — a ~44 m scorched clearing at areaLevel 5 (levelRange 3–5), the leveling bridge between Whisper Woods and Bandit Camp. Hosts the Ravaged Courtyard arena, ~38 enemies across 5 sectors, loot at ilvl 5.

## Pipeline steps
| # | Step | Archetype | Produces (UE assets) | Acceptance |
|---|------|-----------|----------------------|------------|
| 1 | Concept Brief | brief | — | L0 · `minLength(brief ≥ 300)` |
| 2 | Macro Layout & POIs | rules | — | L0 · `fieldsPopulated(layout: sectors/pois/navigationContract)`, `wiringContractSound(layout)` |
| 3 | Area Level & Density | rules | — | L0 · `fieldsPopulated(density: areaLevel/monsterLevel/lootIlvl/totalEnemies)`, `sumReconciles(density.totalEnemies)`, `wiringContractSound(density)` · L2 `cppSymbolExists(AARPGEncounterVolume)` |
| 4 | Encounter Placement | rules | — | L0 · `fieldsPopulated(encounters: hostedArena/packPlacements/wiringContract)`, `linksResolve`, `wiringContractSound(encounters)` · L2 `cppSymbolExists(ASpawnVolume)` |
| 5 | Streaming / LOD | rules | — | L0 · `fieldsPopulated(streaming: budgets/lodStrategy)` |
| 6 | 3D / Biome | gallery (3) | `SM_CharredTrunk`, `SM_AshenRock`, `SM_EmberPit` | L1, or L4 deferred on a placeholder · `selected(biome)` |
| 7 | Material | rules | — | L0 · `fieldsPopulated(materials: surfaceFamily/instances/wiringContract)`, `linksResolve`, `wiringContractSound(materials)` |
| 8 | Ambient & Music | rules | — | L0 · `fieldsPopulated(audio: ambient/music/wiringContract)`, `linksResolve`, `wiringContractSound(audio)` |
| 9 | Minimap UI | rules | — | L0 · `fieldsPopulated(minimap: discoveryPct/fastTravelNode/hudBinding)`, `wiringContractSound(minimap)` |
| 10 | Icon 2D Art | gallery (4) | `T_<slug>_ZoneIcon_Sanctuary`, `T_<slug>_ZoneIcon_Explored`, `T_<slug>_ZoneIcon_Locked`, `T_<slug>_ZoneIcon_Active` | L1, or L4 deferred on a placeholder · `selected(selected)` |
| 11 | Test Gate | checklist | — | L3 · `automationNameDeclared`, `entityRuntimeDeferred(PoF.Zone.Unspecified.Setup)` |
| 12 | UE Packaging | manifest | `<slug>.umap`, `DT_ZoneMap`, `MI_<slug>_Ground`, `MI_<slug>_Trunk`, `T_<slug>_ZoneIcon_Sanctuary` | L0 · `minCount(assets ≥ 3)`, `linksResolve`, `wiringContractSound` · L2 `cppSymbolExists(AARPGEncounterVolume)`, `cppSymbolExists(ASpawnVolume)` |

## UE wiring
- **C++ symbols** (`cppSymbolExists`): `AARPGEncounterVolume` (areaLevel source, propagates monsterLevel + lootIlvl), `ASpawnVolume` (wave orchestration). Wiring contracts also reference `UARPGLootDropComponent` (ilvl = areaLevel on kill) and `AARPGVegetationScatter` (future HISM scatter path).
- **Assets:** `/Game/Maps/AshenForest.umap` (baked, reload-verified: DirLight 1 / SkyLight 1 / PPV 1 / StaticMeshes 30), `DT_ZoneMap` row, `MI_<slug>_Ground/Trunk` (weathered-stone instances), `WBP_MinimapZone`.
- **Runtime test:** the Test Gate runs `AshenForestSetupTest` for the Ashen Forest and `PoF.Zone.<Name>.Setup` for any other row. The wiring contracts name `VSZoneTest` (level loads without crash, bonfire reachable, Brutes spawn at monsterLevel 5, arena waves trigger, loot ilvl 5, ambient/music transitions, minimap discovery updates).
- **Cross-catalog links:** `combat-map::arena-ravaged-courtyard` (hosted arena), `bestiary::bestiary-brute` (encounter packs), `materials::mat-weathered-stone` (surface family), `ambient::ambient-forest-day` (zone soundscape), `music::music-combat-a` (combat music), `icon-sets::iconset-abilities` (icon family).

## Acceptance profile
**L0 (data)** for every authoring step (layout/density/placement/streaming/material/audio/minimap), **L1 (human selection)** for the biome and icon galleries, **L2 (static UE source)** on Area-Level-&-Density, Encounter Placement, and UE Packaging (`cppSymbolExists(AARPGEncounterVolume, ASpawnVolume)`), plus one **L3 runtime-deferred** gate (the zone setup test). Several wiring contracts also cite an **L0** check that `ZONE_EDGES`/`ZONE_POIS`/`FAST_TRAVEL_NODES` seed entries are present, and the Material step cites an **L4 visual-deferred** "burned earth" RHI+Gemini render read. Config-complete = all L0/L1/L2 steps pass with the runtime/visual gates `deferred`.

## Status & notes
`areaLevel 5` drives the entire chain (monsterLevel 5, loot ilvl 5, life ×1.26 / damage ×1.20 per §6c). Documented gaps surfaced in the produce code: NavMesh (RecastNavMesh) bake + `ProcGenWalkTest` are unbuilt — the config gate proves lighting/PP, not traversal (plan.md §Finding-Nav); World Partition / OFPA / HLOD are not wired (single monolithic .umap, plan.md §4); HISM instancing for scatter is still individually-placed StaticMeshActors. Streaming budgets come from `STREAMING_BUDGETS` in `src/lib/seed-data/sub_world/data.ts`.

## World analytics model
Playtime figures (per zone, and along the critical or full path) come from one pure module, `src/lib/world/world-model.ts`.
- **Input:** `WorldModel { zones, edges, enemiesByZoneId, bossPhasesByZoneId, explorationSecByZoneId? }`, keyed by zone id. The static world is `STATIC_WORLD` in `src/lib/seed-data/sub_world/data.ts`. `worldFromZones(zones)` adapts any zone list that carries `connections`.
- **Costs:** `DEFAULT_PLAYTIME_COSTS` is the only copy. `computeZonePlaytime` and `computeCumulativePath` take an optional override.
- **Not measured is not zero:** a zone with no enemy entry reports `enemyCount: null` and `combatMeasured: false`.
- **Path walk:** `computeCumulativePath(world, mode)` starts at every hub, or at zones with no way in when there is no hub. Loops are cut, so each zone counts once.
- **No screen shows these figures.** The playtime panels, the what-if levers and the per-zone budgets were deleted with the module screens on 2026-12-22.

---
*See [`../pipeline-architecture.md`](../pipeline-architecture.md) for the View/Produce/Acceptance model and the L0–L4 acceptance ladder.*
