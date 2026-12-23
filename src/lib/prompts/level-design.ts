import type { RoomNode, LevelDesignDocument, SyncDivergence } from '@/types/level-design';
import { buildProjectContextHeader, getModuleName, type ProjectContext } from '@/lib/prompt-context';
import { GENERATE_ALL_DIRECTLY, GENERATE_THE_DIRECTLY } from '@/lib/prompts/_shared';
import type { StreamingZonePlannerConfig } from '@/lib/level-design/streaming-plan';
import { ZONE_TYPE_LABELS } from '@/lib/level-design/streaming-plan';
import { zoneEnumIdentifier } from '@/lib/level-design/streaming-preflight';
import { GAMEPLAY_CONSTRAINT_KEYS, type ProcgenSpec } from '@/lib/level-design/procgen-spec';
import { moduleKnowledge } from '@/lib/prompts/module-knowledge';

export function buildRoomCodegenPrompt(room: RoomNode, doc: LevelDesignDocument, ctx: ProjectContext): string {
  const moduleName = getModuleName(ctx.projectName);
  const spawnLines = room.spawnEntries.map((s) =>
    `  - ${s.enemyClass} x${s.count}, wave ${s.wave}, delay ${s.spawnDelay}s`
  ).join('\n');

  const header = buildProjectContextHeader(ctx, {
    ...moduleKnowledge('level-design'),
    extraRules: [
      GENERATE_THE_DIRECTLY,
    ],
  });

  return `${header}

## Task: Room Spawn Code Generation

LEVEL: ${doc.name}
ROOM: ${room.name}
TYPE: ${room.type}
DIFFICULTY: ${room.difficulty}/5
PACING: ${room.pacing}

DESCRIPTION:
${room.description}

ENCOUNTER DESIGN:
${room.encounterDesign}

SPAWN ENTRIES:
${spawnLines || '(none defined)'}

INSTRUCTIONS:
1. Create a spawn manager class for this room (e.g., A${room.name.replace(/\s+/g, '')}SpawnManager)
2. Use UE5 best practices: UPROPERTY(EditAnywhere), UFUNCTION(BlueprintCallable)
3. Implement wave-based spawning if multiple waves are defined
4. Add difficulty scaling parameters
5. Include spawn point references (TArray<AActor*> SpawnPoints)
6. Create both .h and .cpp files
7. Files should go in Source/${moduleName}/LevelDesign/`;
}

export function buildSyncCheckPrompt(doc: LevelDesignDocument, ctx: ProjectContext): string {
  // Every value the check asks about, and the id the report must name the room by.
  const roomSummary = doc.rooms.map((r) => [
    `  - \`${r.id}\` ${r.name} (${r.type}, difficulty ${r.difficulty}, pacing ${r.pacing}): ${r.linkedFiles.join(', ') || 'no linked files'}`,
    ...(r.spawnEntries.length
      ? r.spawnEntries.map((s) => `      - ${s.enemyClass} x${s.count}, wave ${s.wave}, delay ${s.spawnDelay}s`)
      : ['      - no spawns']),
  ].join('\n')).join('\n');

  const header = buildProjectContextHeader(ctx, {
    ...moduleKnowledge('level-design'),
    includeBuildCommand: false,
    extraRules: [
      'Do NOT modify any project files — this is a read-only sync check.',
      'Focus only on comparing doc vs code.',
    ],
  });

  return `${header}

## Task: Level Design Sync Check

LEVEL DESIGN DOC: ${doc.name}
ROOMS:
${roomSummary}

INSTRUCTIONS:
1. For each room with linked files, read the C++ files and compare against the design doc
2. Check: spawn counts match, enemy classes match, wave configuration matches, difficulty parameters match
3. Decide ONE verdict for the whole document:
   - \`synced\` — the code matches the design doc on every field you compared
   - \`doc-ahead\` — the doc describes design the code does not implement yet
   - \`code-ahead\` — the code has behaviour the doc never described
   - \`diverged\` — both sides changed independently (doc and code each hold something the other lacks)
4. Report each field-level difference as a divergence object:
   - \`roomId\` / \`roomName\` — the room it belongs to (roomId must be one of the ids above)
   - \`field\` — the differing field, named as the DESIGN DOC names it where possible
     (\`difficulty\`, \`pacing\`, \`type\`, \`name\`, \`description\`, \`encounterDesign\`,
     \`linkedFiles\`, \`tags\`) so the doc can adopt the code value in one click
   - \`docValue\` / \`codeValue\` — the two differing values (they must NOT be equal)
   - \`severity\` — \`info\`, \`warning\` or \`critical\`
   - \`suggestion\` — the one-line fix
5. \`codeHash\` is required: a short fingerprint of the code you compared (the git
   commit SHA of HEAD if the project is a git repo, else a short digest of the
   file paths + sizes you read). It is the evidence a comparison actually ran.
6. Rules the submission is CHECKED against — a violation is rejected with a reason:
   - \`synced\` must ship an empty \`divergences\` array;
   - \`diverged\` must name at least one divergence;
   - a divergence whose \`docValue\` equals its \`codeValue\` is refused.
7. Do NOT write a report file anywhere — submit through the callback below; that
   is the only path the app reads.`;
}

export function buildReconcilePrompt(divergence: SyncDivergence, doc: LevelDesignDocument, ctx: ProjectContext): string {
  const header = buildProjectContextHeader(ctx, {
    ...moduleKnowledge('level-design'),
    extraRules: [
      'Make the minimal change needed to reconcile this divergence.',
    ],
  });

  return `${header}

## Task: Reconcile Level Design Divergence

DIVERGENCE:
- Room: ${divergence.roomName}
- Field: ${divergence.field}
- Design Doc Value: ${divergence.docValue}
- Code Value: ${divergence.codeValue}
- Severity: ${divergence.severity}
- Suggested Fix: ${divergence.suggestion}

INSTRUCTIONS:
1. Update the C++ code to match the design document value
2. Preserve the existing code structure and style
3. Only change the specific divergent field
4. Verify the fix compiles`;
}

/**
 * Machine-readable gate data (`RoomConnection.requires` / `RoomNode.grants`) for
 * the codegen prompt — '' when absent or empty, so an ungated document's prompt
 * is byte-identical to the one it always produced.
 */
function gateLine(prefix: string, keys: string[] | undefined, suffix = ''): string {
  const ids = (keys ?? []).map((k) => k.trim()).filter(Boolean);
  return ids.length > 0 ? `${prefix}${ids.join(', ')}${suffix}` : '';
}

export function buildNarrativeCodegenPrompt(doc: LevelDesignDocument, ctx: ProjectContext): string {
  const moduleName = getModuleName(ctx.projectName);

  const header = buildProjectContextHeader(ctx, {
    ...moduleKnowledge('level-design'),
    extraRules: [
      GENERATE_ALL_DIRECTLY,
      'Include a data-driven approach for easy iteration.',
    ],
  });

  return `${header}

## Task: Full Level Spawn System Generation

LEVEL: ${doc.name}
DESCRIPTION: ${doc.description}

DESIGN NARRATIVE:
${doc.designNarrative}

ROOMS (${doc.rooms.length}):
${doc.rooms.map((r) => `  - ${r.name}: ${r.type}, difficulty ${r.difficulty}, pacing ${r.pacing}
    Description: ${r.description}
    Encounters: ${r.encounterDesign}
    Spawns: ${r.spawnEntries.map((s) => `${s.enemyClass}x${s.count} W${s.wave}`).join(', ') || 'none'}${gateLine('\n    Grants: ', r.grants)}`
  ).join('\n')}

CONNECTIONS:
${doc.connections.map((c) => {
    const from = doc.rooms.find((r) => r.id === c.fromId)?.name ?? c.fromId;
    const to = doc.rooms.find((r) => r.id === c.toId)?.name ?? c.toId;
    return `  - ${from} ${c.bidirectional ? '<->' : '->'} ${to}${gateLine(' [requires: ', c.requires, ']')}${c.condition ? ` (${c.condition})` : ''}`;
  }).join('\n')}

PACING NOTES: ${doc.pacingNotes}

INSTRUCTIONS:
1. Create a LevelManager class that orchestrates all rooms
2. Create individual SpawnManager subclasses per room
3. Implement room transitions based on connections
4. Add difficulty arc progression
5. All files go in Source/${moduleName}/LevelDesign/
6. Use UE5 best practices, UPROPERTY/UFUNCTION macros`;
}

// ── Streaming Zone Planner ──

const TRANSITION_LABELS: Record<string, string> = {
  'seamless': 'Seamless (no loading screen)',
  'loading-screen': 'Loading Screen',
  'fade': 'Fade to Black',
  'portal': 'Portal / Teleport',
};

export function buildStreamingZonePrompt(config: StreamingZonePlannerConfig, ctx: ProjectContext): string {
  const moduleName = getModuleName(ctx.projectName);
  const header = buildProjectContextHeader(ctx, {
    ...moduleKnowledge('level-design'),
    extraRules: [
      GENERATE_ALL_DIRECTLY,
      'Each zone must be a separate UE5 streaming level.',
      'Use ULevelStreamingDynamic for runtime loading when possible.',
    ],
  });

  const zoneLines = config.zones
    .map((z) => {
      const typeLabel = ZONE_TYPE_LABELS[z.type] ?? z.type;
      return `  - **${z.name}** (${typeLabel}) at grid (${z.gridX}, ${z.gridY})\n` +
        `    Load priority: ${z.loadPriority} | Always loaded: ${z.alwaysLoaded ? 'yes' : 'no'} | Preload radius: ${z.preloadRadius} cells`;
    })
    .join('\n');

  const transitionLines = config.transitions
    .map((t) => {
      const from = config.zones.find((z) => z.id === t.fromId);
      const to = config.zones.find((z) => z.id === t.toId);
      if (!from || !to) return null;
      const styleLabel = TRANSITION_LABELS[t.style] ?? t.style;
      const condLine = t.condition ? ` | Condition: "${t.condition}"` : '';
      return `  - ${from.name} → ${to.name}: ${styleLabel} (${t.triggerType})${condLine}`;
    })
    .filter(Boolean)
    .join('\n');

  const alwaysLoadedZones = config.zones.filter((z) => z.alwaysLoaded);
  const streamedZones = config.zones.filter((z) => !z.alwaysLoaded);

  return `${header}

## Task: Complete Level Streaming System with Zone Layout

Build a full level streaming system for UE5 based on the zone layout below. Each zone is a separate streaming level with configurable loading behavior.

### Zone Layout (${config.zones.length} zones on ${config.gridSize}×${config.gridSize} grid)

${zoneLines}

### Zone Transitions (${config.transitions.length})

${transitionLines}

### Persistent Zones (always loaded)
${alwaysLoadedZones.length > 0
  ? alwaysLoadedZones.map((z) => `  - ${z.name} (${ZONE_TYPE_LABELS[z.type] ?? z.type})`).join('\n')
  : '  (none)'}

### Streamed Zones (loaded/unloaded dynamically)
${streamedZones.length > 0
  ? streamedZones.map((z) => `  - ${z.name} — priority: ${z.loadPriority}, preload radius: ${z.preloadRadius}`).join('\n')
  : '  (none)'}

### Required Files (all under Source/${moduleName}/World/Streaming/)

1. **EWorldZone** enum
   - Values: ${config.zones.map((z) => zoneEnumIdentifier(z.name)).join(', ')}
   - Used to identify zones throughout the streaming system

2. **FStreamingZoneDefinition** (USTRUCT)
   - ZoneName (FName), ZoneType (enum), LevelAsset (TSoftObjectPtr<UWorld>)
   - GridPosition (FIntPoint), LoadPriority (enum), bAlwaysLoaded (bool)
   - PreloadRadius (int32), bIsLoaded (bool, runtime state)

3. **UStreamingZoneDataAsset** (UDataAsset)
   - TArray<FStreamingZoneDefinition> Zones — the zone table
   - TArray<FZoneTransition> Transitions — defines all zone boundaries
   - Lookup: GetZoneAt(FIntPoint), GetAdjacentZones(EWorldZone), GetTransition(EWorldZone From, EWorldZone To)

4. **UWorldStreamingManager** (UGameInstanceSubsystem)
   - Central manager that handles all streaming operations:
     a. **Zone Loading**: LoadZone(), UnloadZone(), IsZoneLoaded()
     b. **Proximity Preloading**: Reads player grid position, preloads zones within each zone's preload radius
     c. **Priority Queue**: Loads high-priority zones first, low-priority zones are deferred
     d. **Always-Loaded Management**: Persistent zones loaded on startup, never unloaded
     e. **Transition Handling**: Manages screen transitions (fade, loading screen, seamless) per zone boundary
   - Public API (all UFUNCTION(BlueprintCallable)):
     - RequestZoneLoad(EWorldZone Zone)
     - RequestZoneUnload(EWorldZone Zone, float Delay = 0.f)
     - TravelToZone(EWorldZone Target) — handles transition style automatically
     - GetCurrentZone() → EWorldZone
     - IsZoneLoaded(EWorldZone) → bool
     - GetLoadProgress(EWorldZone) → float (0-1)
   - Delegates: OnZoneLoaded, OnZoneUnloaded, OnZoneTransitionStart, OnZoneTransitionComplete

5. **AStreamingVolumeTrigger** (AActor with UBoxComponent)
   - Placed at zone boundaries
   - Configurable: FromZone, ToZone, TransitionStyle, TriggerType
   - Proximity triggers: BeginOverlap starts preload, EndOverlap with timer starts unload
   - Interaction triggers: Player presses interact to transition
   - Automatic triggers: Immediate load on overlap

6. **UZoneTransitionWidget** (UUserWidget)
   - Loading screen widget shown during loading-screen transitions
   - Fade widget for fade transitions
   - Progress bar driven by GetLoadProgress()
   - Zone name / artwork display area
   - Automatically hidden when load completes

7. **AZonePortal** (AActor)
   - Visual portal actor for portal-style transitions
   - Particle effect + sound cue references
   - Calls WorldStreamingManager->TravelToZone() on interaction

### Streaming Architecture
\`\`\`
Player moves through world
  → AStreamingVolumeTrigger overlap detected
    → UWorldStreamingManager.RequestZoneLoad(adjacent zone)
      → Priority queue orders the load
        → ULevelStreamingDynamic loads the streaming level
          → OnZoneLoaded fires, reveals the zone
            → Player crosses boundary
              → Transition style applied (fade/load/seamless)
                → Previous zone unloaded after delay
\`\`\`

### UE5 Best Practices
- Use ULevelStreamingDynamic for all non-persistent levels
- ALevelStreamingVolume for proximity-based streaming triggers
- Async loading via FStreamableManager for zone assets
- GC-friendly: unload zones after a configurable delay (not immediately)
- Network: replicate zone load state for multiplayer readiness
- All public methods UFUNCTION(BlueprintCallable)
- Use TSoftObjectPtr<UWorld> for level references (avoid hard loading all maps)
- Profile with stat streaming to verify load/unload timing`;
}

// ── Procedural Level Generation Wizard ──

const ALGORITHM_DETAILS: Record<string, { name: string; description: string; keyParams: string }> = {
  bsp: {
    name: 'Binary Space Partitioning (BSP)',
    description: 'Recursively partition the grid into sub-regions, place rooms in leaf nodes, then connect with corridors along partition boundaries.',
    keyParams: 'MinRoomSize, MaxRoomSize, SplitRatio, CorridorPadding',
  },
  wfc: {
    name: 'Wave Function Collapse (WFC)',
    description: 'Define tile adjacency rules, start from a single collapsed tile, and propagate constraints until the entire grid is resolved. Backtrack on contradictions.',
    keyParams: 'TileSet, AdjacencyRules, CollapseStrategy (lowest-entropy-first), MaxBacktrackAttempts',
  },
  cellular: {
    name: 'Cellular Automata',
    description: 'Initialize grid with random fill (e.g., 45% walls). Apply birth/death rules for N iterations: cell becomes wall if neighbors >= BirthThreshold, stays wall if neighbors >= SurvivalThreshold.',
    keyParams: 'InitialFillPercent, BirthThreshold (5), SurvivalThreshold (4), Iterations (4-6), SmoothingPasses',
  },
  perlin: {
    name: 'Perlin Noise',
    description: 'Sample multi-octave Perlin noise at each grid cell. Threshold to classify terrain: below WaterLevel = water, below GroundLevel = ground, above MountainLevel = mountains.',
    keyParams: 'Octaves (4-6), Persistence (0.5), Lacunarity (2.0), Scale, WaterLevel, MountainLevel',
  },
};

const LEVEL_TYPE_DETAILS: Record<string, { name: string; structures: string }> = {
  dungeon: {
    name: 'Dungeon (Rooms + Corridors)',
    structures: 'Rectangular rooms with doors, L-shaped and straight corridors, locked gates requiring keys, dead ends with treasure, loops for multiple paths.',
  },
  openworld: {
    name: 'Open World Terrain',
    structures: 'Biome regions (forest, desert, snow), roads connecting POIs, villages/camps, resource nodes, elevation changes, water bodies.',
  },
  arena: {
    name: 'Arena / Combat Space',
    structures: 'Central arena area, cover objects (pillars, walls, crates), elevated positions, choke points, spawn alcoves around perimeter, phase-transition barriers.',
  },
};

/** One bullet per gameplay constraint. `ensureConnected` is absent: `llm-codegen` does not read it. */
const CONSTRAINT_BULLETS: Record<(typeof GAMEPLAY_CONSTRAINT_KEYS)[number], string> = {
  spawnPoints: '- **Spawn Points**: Player start position + enemy spawn locations distributed by room difficulty',
  lootPlacement: '- **Loot Placement**: Treasure chests in dead-ends, item drops scaled by room difficulty, loot room at 60-70% progression',
  bossRoom: '- **Boss Room**: Largest room, placed farthest from start, single entry corridor, arena-sized with cover',
  secretRooms: '- **Secret Rooms**: 1-2 hidden rooms with destructible walls or hidden switches, bonus loot inside',
  safeZones: '- **Safe Zones**: Rest areas near start and at ~50% progression, no enemy spawns, shop/save functionality',
};

/**
 * The seed line sends the RESOLVED int32 the browser preview ran on; the label
 * is provenance, never the value. A blank seed is DEFAULT_PREVIEW_SEED, not
 * "random", and a label like "dark-keep" is not an int32 literal.
 */
function seedLine(spec: ProcgenSpec): string {
  const label = spec.seedLabel.trim();
  const source = label === ''
    ? 'no seed was typed; this is the default seed the browser preview used'
    : label === String(spec.seedValue)
      ? 'as typed'
      : `resolved from the seed label "${label}" exactly as the browser preview resolved it`;
  return `- Seed: **${spec.seedValue}** (int32, ${source})`;
}

/**
 * The C++ codegen prompt, built from the spec. It renders exactly the fields
 * `PROCGEN_ENGINES['llm-codegen'].reads` declares: a mutation-walk test
 * (procgen-codegen-prompt.test.ts) fails if a read field stops moving the text
 * or an ignored one (`ensureConnected`) starts to.
 */
export function buildProceduralLevelPrompt(spec: ProcgenSpec, ctx: ProjectContext): string {
  const moduleName = getModuleName(ctx.projectName);
  const header = buildProjectContextHeader(ctx, {
    ...moduleKnowledge('level-design'),
    extraRules: [
      GENERATE_ALL_DIRECTLY,
      'Use UE5 C++ best practices for procedural generation.',
      'The system must be deterministic with a seed parameter.',
      'All generation parameters must be UPROPERTY(EditAnywhere) for designer iteration.',
    ],
  });

  const algInfo = ALGORITHM_DETAILS[spec.algorithm];
  const ltInfo = LEVEL_TYPE_DETAILS[spec.levelType];

  const enabledConstraints = GAMEPLAY_CONSTRAINT_KEYS.filter((k) => spec.constraints[k]);
  const constraintLines = enabledConstraints.length > 0
    ? enabledConstraints.map((k) => CONSTRAINT_BULLETS[k]).join('\n')
    : '- No specific gameplay constraints selected.';

  return `${header}

## Task: Procedural Level Generation System

Generate a complete C++ procedural level generation system using **${algInfo.name}** for a **${ltInfo.name}** layout.

### Algorithm: ${algInfo.name}
${algInfo.description}

Key parameters: ${algInfo.keyParams}

### Level Type: ${ltInfo.name}
${ltInfo.structures}

### Size Parameters
- Grid dimensions: **${spec.gridWidth} x ${spec.gridHeight}** cells
- Room count: **${spec.roomCountMin}** to **${spec.roomCountMax}** rooms
- Corridor width: **${spec.corridorWidth}** cells
${seedLine(spec)}

### Gameplay Constraints
${constraintLines}

### Required Files (all under Source/${moduleName}/ProceduralGen/)

1. **F${capitalize(spec.levelType)}Cell** (USTRUCT)
   - ECellType enum: Empty, Floor, Wall, Door, Corridor, Spawn, Loot, BossEntrance
   - Position (FIntPoint), RoomId (int32, -1 if corridor), Metadata (TMap<FName, FString>)

2. **F${capitalize(spec.levelType)}Room** (USTRUCT)
   - RoomId (int32), Bounds (FIntRect), RoomType (enum: Normal, Start, Boss, Treasure, Secret, Safe)
   - Connections (TArray<int32> — connected room IDs), Difficulty (float 0-1)

3. **U${capitalize(spec.algorithm)}Generator** (UObject)
   - Core generation algorithm implementation
   - \`bool Generate(int32 Seed, FGenerationParams Params, TArray<F${capitalize(spec.levelType)}Cell>& OutGrid, TArray<F${capitalize(spec.levelType)}Room>& OutRooms)\`
   - Deterministic: same seed + params = same output
   - UPROPERTY parameters matching: ${algInfo.keyParams}

4. **FGenerationParams** (USTRUCT)
   - GridWidth (${spec.gridWidth}), GridHeight (${spec.gridHeight})
   - RoomCountMin (${spec.roomCountMin}), RoomCountMax (${spec.roomCountMax})
   - CorridorWidth (${spec.corridorWidth}), Seed (int32, default ${spec.seedValue})
   - All UPROPERTY(EditAnywhere) with sensible ClampMin/ClampMax

5. **ULevelGeneratorSubsystem** (UWorldSubsystem)
   - High-level API that orchestrates generation + placement:
     a. \`FGenerationResult GenerateLevel(FGenerationParams Params)\`
     b. \`void SpawnLevelGeometry(const FGenerationResult& Result)\` — creates ISMCs for walls/floors
     c. \`void PlaceGameplayActors(const FGenerationResult& Result)\` — spawns doors, loot, enemies
     d. \`void ClearLevel()\` — destroys all generated actors
   - Uses Instanced Static Mesh Components for walls/floors (performance)
   - Spawns gameplay actors (doors, chests, spawn points) as individual actors

6. **A${capitalize(spec.levelType)}Visualizer** (AActor) — Editor/debug tool
   - Generates and renders the level in-editor for preview
   - UPROPERTY FGenerationParams with "Generate" button (CallInEditor)
   - Debug draw: room IDs, difficulty heat map, connection graph
   - Minimap texture generation from grid data

${enabledConstraints.includes('spawnPoints') ? `7. **USpawnPointDistributor** (UObject)
   - Places player start in the start room
   - Distributes enemy spawns by room difficulty (more spawns in harder rooms)
   - Ensures minimum distance between spawn points
   - Boss room gets dedicated boss spawn point
` : ''}
### UE5 Best Practices
- Use FRandomStream with seed for all random operations, seeded from Params.Seed (never an unseeded global RNG)
- ISMC (Instanced Static Mesh Component) for repeated geometry (walls, floors)
- Async generation: run algorithm on background thread, spawn actors on game thread
- Data-driven: all generation parameters in a UDataAsset for easy iteration
- Editor integration: CallInEditor UFUNCTION for one-click regeneration
- Debug visualization: DrawDebugBox/Line in editor for room bounds and connections`;
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
