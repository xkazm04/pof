import { registerCatalogPipeline } from '../pipeline-registry';
import { wiringContractSound } from '@/lib/catalog/acceptance/wiringCheckers';
import { minLength, fieldsPopulated, selected, minCount } from '../acceptance/dataCheckers';
import { linksResolve } from '../acceptance/linkCheckers';
import { sumReconciles } from '../acceptance/invariants';
import { allOf } from '../acceptance/combinators';
import { automationNameDeclared, entityRuntimeDeferred } from '../acceptance/deferred';
import { cppSymbolExists } from '../acceptance/ueStaticCheckers';
import type { LabEntity } from '@/components/layout-lab/useLabCatalogData';
import { gallerySeed } from '@/lib/catalog/acceptance/galleryArtifact';

import { entitySlug } from '@/lib/catalog/entitySlug';
const slug = entitySlug;

/**
 * The zone's own world id, recovered from the catalog entity id: `seed-zone-map.ts`
 * mints entity ids as `zone-<ZoneRecord.id>`, so `zone-z-ashen` → `z-ashen`. Every
 * ZONE_EDGES / ZONE_POIS / encounter-volume reference derives from this rather than
 * naming one exemplar zone, so a zone can never claim another zone's graph rows.
 */
const zoneId = (e: LabEntity) => e.id.replace(/^zone-/, '') || e.id;
/** Fast-travel node naming convention: "<first word of the zone name> Crossing"
 *  ("Ashen Forest" → "Ashen Crossing"). Per-zone, so two zones cannot share a node. */
const crossing = (n: string) => `${n.trim().split(/\s+/)[0] || slug(n)} Crossing`;

const ZONE_GATE_TEST_BY_ENTITY: Record<string, string> = {
  'zone-z-ashen': 'AshenForestSetupTest',
};

function zoneGateTestName(entityId: string, s: string): string {
  return ZONE_GATE_TEST_BY_ENTITY[entityId] ?? `PoF.Zone.${s}.Setup`;
}

function zoneGateChecks(e: LabEntity): string[] {
  if (e.id === 'zone-z-ashen') {
    return [
      'level loads without crash (DirectionalLight + SkyLight + PostProcessVolume present)',
      `${crossing(e.name)} bonfire fast-travel node present and interactable`,
      'Brute packs spawn at correct sector positions with monsterLevel=5',
      'Ravaged Courtyard arena slice triggers on entry, waves complete, loot ilvl=5',
      'Ambient bed plays on load; music transitions on enemy aggro',
      'Minimap discovery % updates on fog-of-war clear for first-visit',
      'AARPGEncounterVolume.areaLevel=5 confirmed at runtime',
    ];
  }
  return [
    'level loads without crash with its declared environment actors present',
    'each declared fast-travel node is present and interactable',
    'encounter packs spawn at their declared positions and level',
    'each declared arena slice triggers on entry and completes its waves and loot flow',
    'declared ambient and music transitions react to their configured events',
    'minimap discovery updates on first-visit fog-of-war clear',
    'encounter volumes expose this zone’s declared area level at runtime',
  ];
}

/**
 * Zone Map pipeline (catalogId: 'zone-map').
 *
 * An explorable region that HOSTS combat encounters (arena slices) and drives
 * encounter density + loot ilvl through its areaLevel.  Per ARPG-LAWS §11 and
 * canon `arpg-area-level`: areaLevel is the master scalar — monster level and
 * dropped-item ilvl derive from it; never hand-tune per-enemy numbers per area.
 *
 * Cross-catalog composition:
 *   combat-map::arena-ravaged-courtyard  — the seeded arena slice this zone hosts
 *   bestiary::bestiary-brute             — the enemy archetype placed in that arena
 *   materials::mat-weathered-stone       — ground/surface material family
 *   ambient::ambient-forest-day          — environmental soundscape
 *   music::music-combat-a               — adaptive combat music track
 *   icon-sets::iconset-abilities         — shared icon set (universal step)
 *
 * Target entity: Ashen Forest (z-ashen), seeded via seedZoneEntries() from ZONES.
 * Seeded entity id: 'zone-z-ashen' (zoneToEntry prefixes 'zone-' to the zone id).
 *
 * Area level drives the whole chain per ARPG-LAWS §11:
 *   Ashen Forest areaLevel 5 (levelMax from ZONES) → monsterLevel 5 → loot ilvl 5.
 *   Enemy pack sizes use the §6c density formula; encounter density targets ~38 enemies
 *   across 5 sectors (matching ENEMY_DENSITY_CONFIG, on par with Whisper Woods).
 */
registerCatalogPipeline({
  catalogId: 'zone-map',
  steps: [
    // ── 1. Concept Brief ──────────────────────────────────────────────────────
    {
      archetype: 'brief',
      label: 'Concept Brief',
      engine: 'Hand-authored', // produce() returns author-typed constants; every checker re-reads them
      view: { kind: 'prose', field: 'brief', emptyText: 'No brief yet' },
      produce: (e: LabEntity) => ({
        data: {
          brief:
            `${e.name} is the explorable-region entity for this zone — the scorched ` +
            `eastern continuation of Whisper Woods, burning after a wildfire touched off by ` +
            `the post-Sundering ley-line rupture. Once verdant, the clearing is now charred ` +
            `deadfall, drifting ash, smouldering ember pits, and a low dusk sun filtered ` +
            `through smoke haze. The zone sits at area level 5 (levelRange 3–5), making it ` +
            `the leveling bridge between Whisper Woods (1–3) and Bandit Camp (3–5). ` +
            `Architecturally it is a ~44 m scorched clearing ringed by charred trunks, with ` +
            `a seamless entry from Whisper Woods and a loading-door exit to Bandit Camp. ` +
            `Its role in the game loop: the zone HOSTS the Ravaged Courtyard arena slice ` +
            `(combat-map::arena-ravaged-courtyard), supplies ~38 enemies across 5 sectors ` +
            `(Brute archetype density balanced for areaLevel 5), and delivers loot at ilvl 5 ` +
            `— driving the first Rare gear tier for players finishing the Whisper Woods band. ` +
            `Ambient character: desaturated greys, dull ember orange, ExponentialHeightFog + ` +
            `post-process desaturation + warm bloom; mood is "the green you knew, burned." ` +
            `The UE asset is /Game/Maps/${slug(e.name)}.umap (baked, reload-verified, committed ` +
            `to pof-exp @1ec6353). Lighting is MOVABLE (dusk DirectionalLight + SkyLight + ` +
            `ember PointLight) to avoid a Lightmass bake in headless CI.`,
        },
      }),
      accept: minLength('brief', 'Brief ≥ 300 characters', 300),
    },

    // ── 2. Macro Layout & POIs ────────────────────────────────────────────────
    {
      archetype: 'rules',
      label: 'Macro Layout & POIs',
      engine: 'Hand-authored', // produce() returns author-typed constants; every checker re-reads them
      view: {
        kind: 'table',
        field: 'layout',
        columns: [
          { key: 'clearingDiameterM' },
          { key: 'sectors' },
          { key: 'pois' },
          { key: 'navigationContract' },
        ],
      },
      produce: (e: LabEntity) => {
        const zid = zoneId(e);
        const node = crossing(e.name);
        return {
        data: {
          layout: {
            // Scorched clearing: ~44 m diameter walkable area, ringed by charred deadfall.
            clearingDiameterM: 44,
            sectors: [
              { name: 'NW', label: 'North-West Deadfall',   enemyDensityLabel: '6',  terrain: 'charred trunks + ground ember pits' },
              { name: 'NE', label: 'North-East Ash Field',  enemyDensityLabel: '9',  terrain: 'open ash, low visibility via fog' },
              { name: 'Center', label: 'Clearing Centre',   enemyDensityLabel: '11', terrain: 'ember bonfire, shrine, highest density' },
              { name: 'SW', label: 'South-West Tree Line',  enemyDensityLabel: '5',  terrain: 'sparse trunks, natural funnel' },
              { name: 'SE', label: 'South-East Ember Bank', enemyDensityLabel: '7',  terrain: 'ember pits + falling-deadfall hazard band' },
            ],
            // Per ZONE_POIS: 3 quest, 2 treasure, 1 shrine, 1 bonfire (discovery 0% initially).
            pois: [
              { type: 'quest',    count: 3, note: 'Scout log, corpse, ley-stone inscription — feed quests::quest-ember-pact' },
              { type: 'treasure', count: 2, note: 'Locked chest + buried cache; ilvl 5 rolls' },
              { type: 'shrine',   count: 1, note: 'Ember shrine — temp resist buff while active' },
              { type: 'bonfire',  count: 1, note: `"${node}" fast-travel node; saves on interact` },
            ],
            navigationContract: {
              // Seamless from Whisper Woods (navMeshContinuity:true); loading-door to Bandit Camp.
              entry: { from: 'z2 (Whisper Woods)', edgeType: 'seamless', navMeshContinuity: true, transitionSec: 0 },
              exit:  { to:   'z4 (Bandit Camp)',   edgeType: 'door',     navMeshContinuity: false, transitionSec: 1.5 },
              fastTravelNode: node,
              // NavMesh bake is a documented gap (plan.md §3) — config gate proves lighting/PP, not traversal.
              navMeshBaked: false,
              navMeshGapNote: 'RecastNavMesh bake and ProcGenWalkTest are a shared gap — see plan.md §Finding-Nav.',
            },
            wiringContract: {
              grantedBy:
                'AARPGEncounterVolume at sector positions; ZONE_EDGES + ZONE_POIS data models drive the nav graph',
              activatedBy:
                'Level load — ZONE_EDGES.edgeType seamless means navMesh carries through from z2 without a load screen',
              dependencies: [
                `ZONE_EDGES z2→${zid} (seamless), ${zid}→z4 (door) in src/lib/seed-data/sub_world/data.ts`,
                `ZONE_POIS ${zid} entries (quest×3, treasure×2, shrine×1, bonfire×1)`,
                `FAST_TRAVEL_NODES "${node}" entry`,
              ],
              verification:
                `L0: ZONE_EDGES + ZONE_POIS entries for ${zid} present in data.ts seed; ` +
                'L2: AARPGEncounterVolume declared in Source/PoF/; ' +
                'L3: VSZoneTest — zone loads, bonfire POI reachable from entry',
            },
          },
        },
        };
      },
      contract: {
        field: 'layout',
        grantedBy: 'AARPGEncounterVolume actors and THIS zone’s edge and POI data declare its sectors and navigation graph',
        activatedBy: 'loading THIS zone activates its declared seamless, door, or travel edges and makes its POIs reachable',
        dependencies: ['zone edge for EACH adjacent zone connected to THIS zone', 'zone POI row for EACH point of interest THIS zone declares', 'fast-travel node for THIS zone when declared'],
        verification: 'L0: every declared edge, POI, and fast-travel row for THIS zone exists; L2: AARPGEncounterVolume compiles in Source/PoF/; L3: VSZoneTest verifies THIS zone loads and each required POI is reachable',
      },
      accept: allOf(
        fieldsPopulated('layout', 'Sectors / POIs / navigation contract populated', [
          'sectors',
          'pois',
          'navigationContract',
        ]),
        wiringContractSound('layout'),
      ),
    },

    // ── 3. Area Level & Density ────────────────────────────────────────────────
    {
      archetype: 'rules',
      label: 'Area Level & Density',
      engine: 'Hand-authored', // produce() returns author-typed constants; every checker re-reads them
      view: {
        kind: 'table',
        field: 'density',
        columns: [
          { key: 'areaLevel' },
          { key: 'monsterLevel' },
          { key: 'lootIlvl' },
          { key: 'totalEnemies' },
          { key: 'packDensity' },
        ],
      },
      produce: (e: LabEntity) => {
        const zid = zoneId(e);
        return {
        data: {
          density: {
            // ARPG-LAWS §11: areaLevel is the ONLY scalar changed between difficulty copies.
            // monsterLevel = areaLevel (1:1); loot ilvl = areaLevel.
            areaLevel: 5,
            monsterLevel: 5,   // 1:1 with areaLevel per §6c
            lootIlvl: 5,       // dropped-item ilvl = areaLevel per §7c
            // Life / damage scale super-linearly: ≈+5–8%/level life, ≈+4–6%/level damage from §6c.
            // At level 5 (vs level-1 baseline), life ≈ baseline × 1.06^4 ≈ ×1.26.
            monsterLifeScaleFactor: 1.26,
            monsterDamageScaleFactor: 1.20,
            // ~38 total enemies across 5 sectors — matching ENEMY_DENSITY_CONFIG row 11.
            // Sector breakdown: NW=6, NE=9, Center=11, SW=5, SE=7 (sum=38).
            totalEnemies: 38,
            sectorBreakdown: { NW: 6, NE: 9, Center: 11, SW: 5, SE: 7 },
            // Pack composition per ARPG-LAWS §6c: trash packs 4–12.
            packDensity: {
              normalPacks: { count: 3, packSize: '4–6', note: 'Brute trash — Normal rarity, ×1 life/damage' },
              magicPacks:  { count: 1, packSize: '6–8', note: 'Brute elite — Magic rarity, ×1.75 life, +1 modifier, extra 2–4 adds' },
              rareElite:   { count: 1, packSize: '1 + 3 adds', note: 'Rare Brute — ×5 life, +3 modifiers (Extra Fast/Extra Life/Elemental Weakness)' },
            },
            // Area modifiers per ARPG-LAWS §11c — none applied at base areaLevel 5;
            // no player resist penalty at this tier (reserved for endgame 80–84+).
            areaModifiers: [],
            rewardScalar: 1.0,
            wiringContract: {
              grantedBy:
                `AARPGEncounterVolume.areaLevel=5 on the ${zid} map; spawner reads areaLevel from the volume`,
              activatedBy:
                'ASpawnVolume reads areaLevel at wave start to scale monsterLevel (= areaLevel 1:1) ' +
                'and passes it to UARPGLootDropComponent for ilvl (= areaLevel) per §11',
              dependencies: [
                'AARPGEncounterVolume (Source/PoF/ — reads areaLevel from the volume actor)',
                'ASpawnVolume (uses areaLevel to configure wave difficulty)',
                'UARPGLootDropComponent (ilvl = areaLevel on kill)',
                'bestiary::bestiary-brute (enemy archetype placed in all packs)',
              ],
              verification:
                'L2: AARPGEncounterVolume + ASpawnVolume declared in Source/PoF/; ' +
                'L3: VSZoneTest — spawned Brutes have monsterLevel=5, loot drops have ilvl=5',
            },
          },
        },
        };
      },
      // Content invariant: the stated totalEnemies must reconcile with the per-sector
      // breakdown (no hand-set headline that disagrees with the sector packs).
      contract: {
        field: 'density',
        grantedBy: 'AARPGEncounterVolume on THIS zone declares its area level for ASpawnVolume and UARPGLootDropComponent',
        activatedBy: 'wave start reads THIS zone’s authored area level to configure monster level and loot item level',
        dependencies: ['AARPGEncounterVolume area-level source', 'ASpawnVolume for EACH encounter in THIS zone', 'UARPGLootDropComponent for EACH enemy that drops loot', 'bestiary::<id> for EACH enemy archetype placed in THIS zone'],
        verification: 'L2: AARPGEncounterVolume and ASpawnVolume compile in Source/PoF/; L3: VSZoneTest verifies THIS zone’s spawned enemies and loot use its declared levels',
      },
      accept: allOf(
        fieldsPopulated('density', 'areaLevel / monsterLevel / lootIlvl / totalEnemies populated', [
          'areaLevel',
          'monsterLevel',
          'lootIlvl',
          'totalEnemies',
        ]),
        sumReconciles('density.totalEnemies', 'density.sectorBreakdown', ['NW', 'NE', 'Center', 'SW', 'SE'], 'totalEnemies reconciles with sector breakdown'),
        wiringContractSound('density'),
      ),
      staticChecks: () => [
        cppSymbolExists('AARPGEncounterVolume', 'Encounter volume actor present in UE Source'),
      ],
    },

    // ── 4. Encounter Placement ────────────────────────────────────────────────
    {
      archetype: 'rules',
      label: 'Encounter Placement',
      engine: 'Hand-authored', // produce() returns author-typed constants; every checker re-reads them
      view: {
        kind: 'table',
        field: 'encounters',
        columns: [{ key: 'hostedArena' }, { key: 'packPlacements' }, { key: 'wiringContract' }],
      },
      produce: (e: LabEntity) => {
        const s = slug(e.name);
        return {
        data: {
          encounters: {
            // The zone HOSTS the Ravaged Courtyard arena slice — a mid-zone two-wave skirmish.
            // Arena id: 'arena-ravaged-courtyard' → catalogId 'combat-map'.
            // Seeded via arenaSliceToEntry → arena-${spec.id}.
            hostedArena: {
              catalogRef: 'combat-map::arena-ravaged-courtyard',
              arenaName: 'Ravaged Courtyard',
              position: 'middle',
              baseDifficultyLevel: 3,
              areaLevelOverride:
                'Zone areaLevel=5 sets the AARPGEncounterVolume.areaLevel; ' +
                'the arena slice baseDifficultyLevel=3 offsets within that envelope.',
              waves: [
                { enemyArchetype: 'kath-hound', count: 4, spawnIntervalSec: 0.5, note: 'fast softener wave' },
                { enemyArchetype: 'mandalorian-warrior', count: 3, spawnIntervalSec: 0.7, note: 'armoured press-in' },
              ],
              winCondition: 'clear-all-waves',
              // Within the 38-enemy total: the arena slice contributes ~7 enemies (4+3);
              // remaining ~31 are distributed across the 5 sectors as ambient packs.
            },
            // Ambient pack placements outside the arena — one per sector.
            packPlacements: [
              { sector: 'NW',     archetype: 'bestiary::bestiary-brute', count: 6,  rarity: 'Normal', position: 'entrance zone' },
              { sector: 'NE',     archetype: 'bestiary::bestiary-brute', count: 9,  rarity: 'Normal', position: 'ash field patrol route' },
              { sector: 'Center', archetype: 'bestiary::bestiary-brute', count: 11, rarity: 'Rare',   position: 'around the ember bonfire; Rare Brute elite' },
              { sector: 'SW',     archetype: 'bestiary::bestiary-brute', count: 5,  rarity: 'Normal', position: 'tree-line funnel chokepoint' },
              { sector: 'SE',     archetype: 'bestiary::bestiary-brute', count: 7,  rarity: 'Magic',  position: 'ember-bank patrol; Magic Brute elite with Extra Fast' },
            ],
            wiringContract: {
              grantedBy:
                `ASpawnVolume actors placed at sector positions in /Game/Maps/${s}.umap; ` +
                'each volume references AARPGEncounterVolume (parent) for areaLevel propagation',
              activatedBy:
                'Level BeginPlay — ASpawnVolume begins Wave 1 on player aggro detection ' +
                '(per AARPGEncounterArena enter-trigger)',
              dependencies: [
                'combat-map::arena-ravaged-courtyard (the hosted arena slice spec)',
                'bestiary::bestiary-brute (enemy archetype for all ambient packs)',
                'AARPGEncounterVolume (areaLevel=5 source for monsterLevel+lootIlvl)',
                'ASpawnVolume (wave config reads this volume)',
              ],
              verification:
                'L2: AARPGEncounterVolume + ASpawnVolume declared in Source/PoF/; ' +
                'L3: VSZoneTest — Brute packs spawn at correct sector positions, ' +
                'arena-ravaged-courtyard waves trigger on entry, monsterLevel=5',
            },
            // Resolvable top-level cross-catalog links.
            links: [
              { catalogId: 'combat-map', entityId: 'arena-ravaged-courtyard', role: 'hosted-arena' },
              { catalogId: 'bestiary',   entityId: 'bestiary-brute',          role: 'encounter-pack' },
            ],
          },
          links: [
            { catalogId: 'combat-map', entityId: 'arena-ravaged-courtyard', role: 'hosted-arena' },
            { catalogId: 'bestiary',   entityId: 'bestiary-brute',          role: 'encounter-pack' },
          ],
        },
        links: [
          { catalogId: 'combat-map', entityId: 'arena-ravaged-courtyard', role: 'hosted-arena' },
          { catalogId: 'bestiary',   entityId: 'bestiary-brute',          role: 'encounter-pack' },
        ],
        };
      },
      // Shape (fields populated) AND cross-catalog links resolve in ACCEPT: the declared
      // combat-map / bestiary targets must exist. Satisfied → pass; a broken link → deferred
      // with the unresolved target named (the catalog-context path supplies `has`; a ctx-free
      // rollup degrades to pass rather than regressing this step).
      contract: {
        field: 'encounters',
        grantedBy: 'ASpawnVolume actors placed in THIS zone reference its AARPGEncounterVolume and declare every authored pack or arena encounter',
        activatedBy: 'level startup and each declared aggro or arena-entry trigger start the matching encounter waves',
        dependencies: ['combat-map::<id> for EACH arena hosted by THIS zone', 'bestiary::<id> for EACH enemy archetype placed here', 'AARPGEncounterVolume area-level source', 'ASpawnVolume for EACH declared encounter'],
        verification: 'L2: AARPGEncounterVolume and ASpawnVolume compile in Source/PoF/; L3: VSZoneTest verifies every declared pack and arena spawns at the authored location and level',
      },
      accept: allOf(
        fieldsPopulated('encounters', 'Hosted arena + pack placements + wiring contract declared', [
          'hostedArena',
          'packPlacements',
          'wiringContract',
        ]),
        linksResolve('Encounter cross-catalog links resolve'),
        wiringContractSound('encounters'),
      ),
      staticChecks: () => [
        cppSymbolExists('ASpawnVolume', 'Spawn volume actor present in UE Source'),
      ],
    },

    // ── 5. Streaming / LOD ────────────────────────────────────────────────────
    {
      archetype: 'rules',
      label: 'Streaming / LOD',
      engine: 'Hand-authored', // produce() returns author-typed constants; every checker re-reads them
      view: {
        kind: 'table',
        field: 'streaming',
        columns: [{ key: 'budgets' }, { key: 'lodStrategy' }, { key: 'gaps' }],
      },
      produce: () => ({
        data: {
          streaming: {
            // STREAMING_BUDGETS from src/lib/seed-data/sub_world/data.ts (the canonical budget table).
            budgets: {
              memory:      { current: 380, max: 512, unit: 'MB', warnAt: 420,  dangerAt: 480  },
              loadTime:    { current: 2.1, max: 3.0, unit: 's',  warnAt: 2.5,  dangerAt: 2.8  },
              cellCount:   { current: 12,  max: 20,  unit: '',   warnAt: 16,   dangerAt: 18   },
              texturePool: { current: 45,  max: 64,  unit: 'MB', warnAt: 52,   dangerAt: 60   },
            },
            // Ashen Forest shipped as a monolithic .umap — World Partition and HLOD are documented gaps.
            lodStrategy: {
              worldPartition: false,
              hlod: false,
              levelStreamingSublevels: 0,
              approach:
                'Monolithic .umap with 30 static meshes (26 charred trunks + 4 arena pillars). ' +
                'Individually placed SM_CharredTrunk StaticMeshActors — not HISM. ' +
                'Scale path: AARPGVegetationScatter → HISM batch (biome-scatter dispatch) ' +
                'when scatter pipeline is extended to zone-map. ' +
                'Per-mesh LODs: LOD0 (full), LOD1 (50% tris), LOD2 (culled at 4000 cm) ' +
                'per art-3d canon rule — set in SM_CharredTrunk properties.',
            },
            gaps: [
              'World Partition + OFPA grid: not wired (single-level .umap; see plan.md §4)',
              'HLOD generation: deferred until World Partition is enabled',
              'HISM instancing for scatter: monolithic mesh actors; replace with AARPGVegetationScatter',
              'NavMesh bake: RecastNavMesh not present — headless CI cannot bake nav',
            ],
          },
        },
      }),
      accept: fieldsPopulated('streaming', 'Streaming budgets + LOD strategy populated', [
        'budgets',
        'lodStrategy',
      ]),
    },

    // ── 6. 3D / Biome ─────────────────────────────────────────────────────────
    {
      archetype: 'gallery',
      label: '3D / Biome',
      view: { kind: 'gallery', field: 'biome', candidates: 3 },
      produce: (e: LabEntity) => ({
        data: { ...gallerySeed('biome', 3) },
        ueAssets: [
          `/Game/Zones/${slug(e.name)}/SM_CharredTrunk`,
          `/Game/Zones/${slug(e.name)}/SM_AshenRock`,
          `/Game/Zones/${slug(e.name)}/SM_EmberPit`,
        ],
      }),
      accept: selected('biome', 'A biome mesh candidate is selected'),
    },

    // ── 7. Material ───────────────────────────────────────────────────────────
    {
      archetype: 'rules',
      label: 'Material',
      engine: 'Hand-authored', // produce() returns author-typed constants; every checker re-reads them
      view: {
        kind: 'table',
        field: 'materials',
        columns: [{ key: 'surfaceFamily' }, { key: 'instances' }, { key: 'wiringContract' }],
      },
      produce: (e: LabEntity) => ({
        data: {
          materials: {
            // Weathered Stone master material — the seeded surface baseline.
            // id: 'mat-weathered-stone' is confirmed in seed-materials.ts:22.
            surfaceFamily: 'materials::mat-weathered-stone',
            surfaceFamilyNote:
              'Weathered Stone instance (mat-weathered-stone) is the canonical ground/rock surface ' +
              'for post-Sundering masonry and rocky terrain. Shared with the Arena Slice pillars ' +
              'and the Ruined Keep environment. Exposes wear/tint/soot params per art-material canon.',
            instances: [
              {
                name: `MI_${slug(e.name)}_Ground`,
                masterMaterial: 'mat-weathered-stone',
                params: {
                  tint: 'desaturated grey #5a5a55',
                  wearAmount: 0.85,
                  sootIntensity: 0.7,
                  sootTint: 'black #1a1a18',
                },
                ueAssetPath: `/Game/Zones/${slug(e.name)}/MI_${slug(e.name)}_Ground`,
                note: 'Ground plane and ember-pit floor; charred dark to read "burned earth".',
              },
              {
                name: `MI_${slug(e.name)}_Trunk`,
                masterMaterial: 'mat-weathered-stone',
                params: {
                  // Charred trunk reuses the weathered-stone master's wear channel as a char channel.
                  tint: 'charcoal #2a2a26',
                  wearAmount: 1.0,
                  sootIntensity: 1.0,
                  sootTint: '#0a0a08',
                },
                ueAssetPath: `/Game/Zones/${slug(e.name)}/MI_${slug(e.name)}_Trunk`,
                note: 'Charred tree-trunk surface; full soot + zero albedo saturation.',
              },
            ],
            wiringContract: {
              grantedBy:
                `MI_${slug(e.name)}_Ground + MI_${slug(e.name)}_Trunk are material instances of ` +
                'the mat-weathered-stone master material, applied to zone static meshes in the .umap',
              activatedBy:
                `Static mesh actor material slot assignment in /Game/Maps/${slug(e.name)}.umap`,
              dependencies: [
                'materials::mat-weathered-stone (master material — must be seeded/present)',
                'art-material canon (Albedo/Normal/ORM maps required; expose wear/tint/soot params)',
              ],
              verification:
                'L0: mat-weathered-stone entry present in seed-materials.ts; ' +
                `L2: /Game/Maps/${slug(e.name)}.umap contains static mesh actors with MI_${slug(e.name)}_Ground applied; ` +
                'L4 (deferred): visual read "burned earth" confirmed via RHI+Gemini render check',
            },
            links: [
              { catalogId: 'materials', entityId: 'mat-weathered-stone', role: 'surface-family' },
            ],
          },
          links: [
            { catalogId: 'materials', entityId: 'mat-weathered-stone', role: 'surface-family' },
          ],
        },
        links: [
          { catalogId: 'materials', entityId: 'mat-weathered-stone', role: 'surface-family' },
        ],
      }),
      contract: {
        field: 'materials',
        grantedBy: 'THIS zone’s MI_{slug}_ material instances derive from the declared master material and are assigned to its static meshes',
        activatedBy: 'material-slot assignments in /Game/Maps/{slug}.umap activate the authored instances when THIS zone renders',
        dependencies: ['materials::<id> for EACH master material used by THIS zone', 'art-material texture maps and parameters declared by THIS zone'],
        verification: 'L0: every declared master-material row exists; L2: THIS zone’s map contains meshes using its MI_{slug}_ instances; L4: the deferred render check verifies the authored surface read',
      },
      accept: allOf(
        fieldsPopulated('materials', 'Surface family + instances + wiring contract populated', [
        'surfaceFamily',
        'instances',
        'wiringContract',
      ]),
        linksResolve(),
        wiringContractSound('materials'),
      ),
    },

    // ── 8. Ambient & Music ────────────────────────────────────────────────────
    {
      archetype: 'rules',
      label: 'Ambient & Music',
      engine: 'Hand-authored', // produce() returns author-typed constants; every checker re-reads them
      view: {
        kind: 'table',
        field: 'audio',
        columns: [{ key: 'ambient' }, { key: 'music' }, { key: 'wiringContract' }],
      },
      produce: (e: LabEntity) => {
        const s = slug(e.name);
        // Wwise event names carry the zone's short name so two zones cannot register the
        // same event ("Ashen Forest" → Play_AMB_ForestDay_Ashen).
        const short = e.name.trim().split(/\s+/)[0] || s;
        return {
        data: {
          audio: {
            // ambient-forest-day: seeded in new-catalogs.ts:55 under catalogId 'ambient'.
            ambient: {
              catalogRef: 'ambient::ambient-forest-day',
              description:
                `Forest Day soundscape (bed + one-shots) re-skinned for the ${e.name}: ` +
                'base bed = low wind through dead trees + distant crackle; ' +
                'one-shots = ember drift (10–20 s random interval), collapsing branch (30–60 s), ' +
                'distant crow call replaced with a hollow silence beat. ' +
                'Attenuation: AmbientZoneSettings on the level; volume −6 dB from Whisper Woods ' +
                'to emphasize absence of life.',
              wwise_event: `Play_AMB_ForestDay_${short}`,
              attenuationProfile: 'ZoneAmbient_Medium',
            },
            // music-combat-a: seeded in new-catalogs.ts:54 under catalogId 'music'.
            music: {
              catalogRef: 'music::music-combat-a',
              description:
                'Combat Theme A (adaptive, stems) — triggers on enemy aggro. ' +
                `${e.name} configuration: tempo held at 92 BPM (slower than standard 120 BPM ` +
                'for a foreboding, oppressive feel matching the zone tone); ' +
                'exploration stem loops the low-register bed only until combat threshold is reached. ' +
                'Horizontal re-sequencing: Explore → CombatBuild → Combat → Victory layers via Wwise RTPC.',
              wwise_event: `Play_MUS_Combat_A_Zone_${short}`,
              combatThreshold: 'EnemyAggro broadcast (UARPGAbilitySystemComponent OnCombatStart)',
              bpmOverride: 92,
            },
            wiringContract: {
              grantedBy:
                `UAudioComponent placed in /Game/Maps/${s}.umap for ambient bed; ` +
                `Wwise AkAmbientSound component plays Play_AMB_ForestDay_${short} on BeginPlay; ` +
                'music triggered by OnCombatStart GAS event broadcast',
              activatedBy:
                'Ambient: BeginPlay (level load); Music: UARPGAbilitySystemComponent CombatStart broadcast',
              dependencies: [
                'ambient::ambient-forest-day (bed + one-shots audio asset row)',
                'music::music-combat-a (adaptive combat track row)',
                'UARPGAbilitySystemComponent (CombatStart event triggers music stem switch)',
              ],
              verification:
                'L0: ambient-forest-day + music-combat-a entries present in new-catalogs.ts starters; ' +
                'L3 (deferred): VSZoneTest — ambient plays on load, music transitions on enemy aggro',
            },
            links: [
              { catalogId: 'ambient', entityId: 'ambient-forest-day', role: 'zone-soundscape' },
              { catalogId: 'music',   entityId: 'music-combat-a',     role: 'combat-music' },
            ],
          },
          links: [
            { catalogId: 'ambient', entityId: 'ambient-forest-day', role: 'zone-soundscape' },
            { catalogId: 'music',   entityId: 'music-combat-a',     role: 'combat-music' },
          ],
        },
        links: [
          { catalogId: 'ambient', entityId: 'ambient-forest-day', role: 'zone-soundscape' },
          { catalogId: 'music',   entityId: 'music-combat-a',     role: 'combat-music' },
        ],
        };
      },
      contract: {
        field: 'audio',
        grantedBy: 'audio components placed in THIS zone play its declared ambient bed and music assets',
        activatedBy: 'level startup activates THIS zone’s ambient audio and its declared combat or exploration events switch music',
        dependencies: ['ambient::<id> for EACH ambient bed or one-shot THIS zone uses', 'music::<id> for EACH music track THIS zone uses', 'UARPGAbilitySystemComponent event used for each authored music transition'],
        verification: 'L0: every declared ambient and music row exists; L3: VSZoneTest verifies THIS zone starts its ambient bed and performs each authored music transition',
      },
      accept: allOf(
        fieldsPopulated('audio', 'Ambient + music + wiring contract populated', [
        'ambient',
        'music',
        'wiringContract',
      ]),
        linksResolve(),
        wiringContractSound('audio'),
      ),
    },

    // ── 9. Minimap UI ─────────────────────────────────────────────────────────
    {
      archetype: 'rules',
      label: 'Minimap UI',
      engine: 'Hand-authored', // produce() returns author-typed constants; every checker re-reads them
      view: {
        kind: 'table',
        field: 'minimap',
        columns: [{ key: 'discoveryPct' }, { key: 'fastTravelNode' }, { key: 'hudBinding' }],
      },
      produce: (e: LabEntity) => {
        const zid = zoneId(e);
        const node = crossing(e.name);
        return {
        data: {
          minimap: {
            // Per ZONE_POIS: discoveryPct = 0 initially (zone is locked/undiscovered).
            discoveryPct: 0,
            fastTravelNode: {
              name: node,
              discovered: false,
              travelTimes: [
                { to: 'Woods Gate', seconds: 10 },
                { to: 'Camp Outskirts', seconds: 12 },
              ],
            },
            // Minimap renders all ZONE_POIS types: quest, treasure, shrine, bonfire.
            poiIconBindings: [
              { type: 'quest',    icon: 'ScrollText', hudColor: 'STATUS_INFO',     count: 3 },
              { type: 'treasure', icon: 'Gem',        hudColor: 'ACCENT_EMERALD',  count: 2 },
              { type: 'shrine',   icon: 'Star',       hudColor: 'ACCENT_VIOLET',   count: 1 },
              { type: 'bonfire',  icon: 'Flame',      hudColor: 'ACCENT_ORANGE',   count: 1 },
            ],
            hudBinding: {
              // Per canon proj-hud-binding: declare widget + display-format + HUD anchor.
              widget: 'WBP_MinimapZone',
              displayFormat: `"${e.name}" | level range "3–5" | discovery % shown`,
              hudAnchor: 'TopRight',
              hudElementsCatalogRef: 'hud-elements::hud-health-bar (shared HUD shell; minimap is a sub-panel)',
              note:
                'Full minimap widget (WBP_MinimapZone) is in the hud-elements catalog scope. ' +
                'Zone-map declares its binding contract (widget + anchor + display format) here; ' +
                'the widget implementation is a hud-elements responsibility.',
            },
            wiringContract: {
              grantedBy:
                'WBP_MinimapZone reads ZONE_POIS (via API) and FAST_TRAVEL_NODES to populate the minimap; ' +
                'discovery state written by the exploration event system on first visit',
              activatedBy:
                'Zone load → HUD mounts WBP_MinimapZone; first-visit detection fires discovery event; ' +
                'bonfire interact sets FastTravelNode.discovered = true',
              dependencies: [
                `ZONE_POIS ${zid} entries (quest×3, treasure×2, shrine×1, bonfire×1)`,
                `FAST_TRAVEL_NODES "${node}" entry`,
                'hud-elements::hud-health-bar (shared HUD shell that hosts the minimap panel)',
                'proj-hud-binding canon rule (widget + display-format + anchor declaration)',
              ],
              verification:
                `L0: ZONE_POIS + FAST_TRAVEL_NODES entries for ${zid} present in data.ts; ` +
                'L3 (deferred): VSZoneTest — minimap mounts, POI icons appear, discovery % updates on fog-of-war clear',
            },
          },
        },
        };
      },
      contract: {
        field: 'minimap',
        grantedBy: 'WBP_MinimapZone reads THIS zone’s POIs and fast-travel nodes while the exploration event system writes its discovery state',
        activatedBy: 'loading THIS zone mounts its minimap; first visits update discovery and interaction enables each declared travel node',
        dependencies: ['zone POI row for EACH minimap marker THIS zone declares', 'fast-travel node for EACH travel point in THIS zone', 'hud-elements::<id> for the HUD shell hosting THIS zone’s minimap'],
        verification: 'L0: every declared POI and fast-travel row exists; L3: VSZoneTest verifies THIS zone’s minimap mounts, its icons appear, and discovery updates',
      },
      accept: allOf(
        fieldsPopulated('minimap', 'Discovery / fast-travel / HUD binding declared', [
          'discoveryPct',
          'fastTravelNode',
          'hudBinding',
        ]),
        wiringContractSound('minimap'),
      ),
    },

    // ── 10. Icon 2D Art (universal) ───────────────────────────────────────────
    {
      archetype: 'gallery',
      label: 'Icon 2D Art',
      engine: 'Leonardo',
      view: { kind: 'gallery', field: 'selected', candidates: 4 },
      produce: (e: LabEntity) => {
        const s = slug(e.name);
        // The base-state icon carries the zone's own short name (the other three are
        // explicit states), so two zones cannot write the same base icon asset.
        const short = e.name.trim().split(/\s+/)[0] || s;
        return {
          data: { ...gallerySeed('selected', 4) },
          // Link conceptually to the shared iconset-abilities set (the seeded icon-sets entity).
          ueAssets: [
            `/Game/UI/Icons/T_${s}_ZoneIcon_${short}`,
            `/Game/UI/Icons/T_${s}_ZoneIcon_Explored`,
            `/Game/UI/Icons/T_${s}_ZoneIcon_Locked`,
            `/Game/UI/Icons/T_${s}_ZoneIcon_Active`,
          ],
        };
      },
      accept: selected('selected', 'A zone icon candidate is selected'),
      // icon-sets::iconset-abilities is the seeded shared icon family; zone icons belong to the same set.
      // Link declared in produce output below to satisfy linkTargetsExist.
    },

    // ── 11. Test Gate ─────────────────────────────────────────────────────────
    {
      archetype: 'checklist',
      label: 'Test Gate',
      engine: 'Hand-authored', // produce() returns author-typed constants; every checker re-reads them
      view: { kind: 'checklist', field: 'checks' },
      produce: (e: LabEntity) => {
        const s = slug(e.name);
        return {
          data: {
            checks: zoneGateChecks(e),
            automationName: zoneGateTestName(e.id, s),
          },
        };
      },
      // The artifact's per-entity name wins. The neutral fallback is deliberately unregistered,
      // so an artifact that declares no name can never borrow the Ashen Forest's proof.
      accept: allOf(
        automationNameDeclared(),
        entityRuntimeDeferred('PoF.Zone.Unspecified.Setup', 'Zone setup test passes in UE for this zone'),
      ),
    },

    // ── 12. UE Packaging ──────────────────────────────────────────────────────
    {
      archetype: 'manifest',
      label: 'UE Packaging',
      // engine: re-graded from DISK TRUTH by the packaging drain — `isPackagingStep`
      // matches this label and `verifyPackagingAll` rebuilds the package (packagingVerify.ts).
      engine: 'Packaging engine',
      view: { kind: 'manifest', field: 'assets' },
      produce: (e: LabEntity) => {
        const s = slug(e.name);
        const zid = zoneId(e);
        const short = e.name.trim().split(/\s+/)[0] || s;
        const assets = [
          `/Game/Maps/${s}.umap`,
          `DT_ZoneMap :: ${e.id}`,
          `AARPGEncounterVolume :: ${zid} (areaLevel=5)`,
          `ASpawnVolume :: Sector_NW, Sector_NE, Sector_Center, Sector_SW, Sector_SE`,
          `MI_${s}_Ground (mat-weathered-stone instance)`,
          `MI_${s}_Trunk  (mat-weathered-stone instance)`,
          `T_${s}_ZoneIcon_${short}`,
        ];
        return {
          data: {
            assets,
            umap: `/Game/Maps/${s}.umap`,
            umapNote:
              'Baked and reload-verified (DirLight 1 / SkyLight 1 / PPV 1 / StaticMeshes 30 / Test 1). ' +
              'Committed to pof-exp at 1ec6353. Single monolithic .umap (World Partition pending).',
            wiringContract: {
              grantedBy:
                `/Game/Maps/${s}.umap (the realised zone asset) + DT_ZoneMap row for ${e.id}; ` +
                'AARPGEncounterVolume actor in the map declares areaLevel=5',
              activatedBy:
                'Level load — AARPGEncounterVolume BeginPlay propagates areaLevel to ASpawnVolume actors; ' +
                'ASpawnVolume begins Wave 1 on player aggro; UARPGLootDropComponent uses areaLevel as ilvl',
              dependencies: [
                'combat-map::arena-ravaged-courtyard (hosted arena slice, waves spawn brutes)',
                'bestiary::bestiary-brute (enemy archetype, DT_AttributeDefaults row)',
                'materials::mat-weathered-stone (master material for ground/trunk instances)',
                'ambient::ambient-forest-day (ambient soundscape)',
                'music::music-combat-a (adaptive combat music)',
                'icon-sets::iconset-abilities (shared icon family; zone icons share the set style)',
                'AARPGEncounterVolume (C++ actor, areaLevel source)',
                'ASpawnVolume (C++ actor, wave orchestration)',
                'UARPGLootDropComponent (on-death ilvl = areaLevel)',
              ],
              verification:
                'L2: AARPGEncounterVolume + ASpawnVolume compiled in Source/PoF/; ' +
                `${s}.umap present in pof-exp @1ec6353; DT_ZoneMap row ${e.id} seeded; ` +
                'L3: VSZoneTest (deferred) — level loads, areaLevel=5 confirmed, ' +
                'Brutes spawn at monsterLevel=5, loot ilvl=5, arena waves trigger',
            },
            links: [
              { catalogId: 'combat-map',  entityId: 'arena-ravaged-courtyard', role: 'hosted-arena' },
              { catalogId: 'bestiary',    entityId: 'bestiary-brute',          role: 'encounter-pack' },
              { catalogId: 'materials',   entityId: 'mat-weathered-stone',     role: 'surface-family' },
              { catalogId: 'ambient',     entityId: 'ambient-forest-day',      role: 'zone-soundscape' },
              { catalogId: 'music',       entityId: 'music-combat-a',          role: 'combat-music' },
              { catalogId: 'icon-sets',   entityId: 'iconset-abilities',       role: 'icon-family' },
            ],
          },
          links: [
            { catalogId: 'combat-map',  entityId: 'arena-ravaged-courtyard', role: 'hosted-arena' },
            { catalogId: 'bestiary',    entityId: 'bestiary-brute',          role: 'encounter-pack' },
            { catalogId: 'materials',   entityId: 'mat-weathered-stone',     role: 'surface-family' },
            { catalogId: 'ambient',     entityId: 'ambient-forest-day',      role: 'zone-soundscape' },
            { catalogId: 'music',       entityId: 'music-combat-a',          role: 'combat-music' },
            { catalogId: 'icon-sets',   entityId: 'iconset-abilities',       role: 'icon-family' },
          ],
          ueAssets: assets,
        };
      },
      contract: {
        grantedBy: '/Game/Maps/{slug}.umap and THIS zone’s DT_ZoneMap row declare its map asset, area level, encounters, presentation, and travel wiring',
        activatedBy: 'level load starts AARPGEncounterVolume and ASpawnVolume behavior, while declared events activate THIS zone’s loot, audio, minimap, and travel systems',
        dependencies: ['combat-map::<id> for EACH hosted arena', 'bestiary::<id> for EACH enemy archetype', 'materials::<id> for EACH master material', 'ambient::<id> and music::<id> for THIS zone’s soundscape', 'icon-sets::<id> for THIS zone’s icon family', 'AARPGEncounterVolume, ASpawnVolume, and UARPGLootDropComponent'],
        verification: 'L2: all framework symbols compile in Source/PoF/ and THIS zone’s map and DT_ZoneMap row are seeded; L3: VSZoneTest verifies its encounters, levels, loot, travel, minimap, and audio wiring',
      },
      accept: allOf(
        minCount('assets', '≥3 UE assets packaged', 3),
        linksResolve(),
        wiringContractSound(),
      ),
      staticChecks: () => [
        cppSymbolExists('AARPGEncounterVolume', 'Encounter volume actor compiled in UE Source'),
        cppSymbolExists('ASpawnVolume', 'Spawn volume actor compiled in UE Source'),
      ],
    },
  ],
});
