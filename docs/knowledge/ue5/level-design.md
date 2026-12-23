# Level design: pacing lint, gates and keys, streaming, procgen

Harvested from the legacy level-design module (`src/components/modules/content/level-design/**`) and from
`src/lib/level-design/**`. Sources are cited at commit `4c2bf1b4f`. `CL/` = `src/components/modules/content/level-design/`,
`LD/` = `src/lib/level-design/`.

**Liveness.** Parts of `LD/` stay live through the CLI task path. `prompts/level-design.ts` imports `procgen-spec`,
`streaming-plan` and `streaming-preflight` (which pull in `algo-params`, `frandom-stream` and `run-params`). API routes import
`run-ledger` and `sync-report`. `scripts/ue/procgen_replay.py` reads the `procgen-grid-export` format. Treat entries from those
files as a snapshot and read the live file. Only legacy code imports `pacing-linter`, `gate-authoring`, `layout-remedies`,
`layout-gallery`, `procgen-algorithms`, `procgen-preview`, `procgen-connect`, `level-edit` and `reconcile`, so those entries are
the only written record.

Tags: **[UE]** UE5-specific, **[N]** engine-neutral.

## Pacing lint (`LD/pacing-linter.ts`, legacy-only)

1. **[N] Combat streak.** Three or more combat or boss rooms in a row with no relief is a warning. Relief means a room of type safe,
   cutscene, puzzle, exploration, hub or transition, or a room whose pacing is `rest`. A room of unknown type continues the streak.
   (`:95-103,382-414`)
2. **[N] Difficulty cliff.** Between adjacent rooms on the arc, a rise of 3 or more is critical; the fix is to insert a room at
   prev + 1. A drop of 3 or more is a warning. (`:418-447`)
3. **[N] Monotonic ramp.** An arc of 4 or more rooms that only rises (or only falls), with a total change of at least 3, is info.
   The fix is a dip of 1-2 at the midpoint. (`:451-478`)
4. **[N] Boss approach.** Every boss room needs an adjacent room that is `safe` or rest-paced, and rooms leading into it count. A
   boss without one is critical. (`:361-378,482-503`)
5. **[N] Arc order.** Use the explicit `difficultyArc` when one exists. Otherwise do a BFS from the rooms with no incoming edge and
   append any rooms it did not reach. (`:118-158`)

## Gates, keys and solvability (`LD/pacing-linter.ts`, `LD/gate-authoring.ts`, legacy-only)

6. **[N] Only declared keys are gates.** A gate is the `requires[]` list on a connection, and the player must hold every key in it.
   Rooms hand out keys through `grants[]`. A `condition` written in prose with no `requires` is an *undeclared gate* (warning), and
   the solvability proof is then marked not proven. (`pacing-linter.ts:167-193,661-672,698`)
7. **[N] Reachability is a fixpoint.** Walk with the keys you hold, collect the grants in every room you reach, and repeat until
   nothing new appears. This is what catches key cycles. (`:271-314`)
8. **[N] Room verdicts.** A room that is reachable only when gates are ignored is *gated-unreachable* (critical). A room with no path
   at all is *unreachable* (critical). (`:513-553`)
9. **[N] Unwinnable gate (critical).** Either no room grants the key, or every room that grants it becomes unreachable once that
   connection is removed. (`:562-613`)
10. **[N] Deadlock.** Force the unwinnable gates open; whatever is still locked is one finding, not one per gate. It is critical if
    a boss is stranded or no boss is declared, and a warning if only optional content is stranded. (`:618-659`)
11. **[N] An empty document is not a pass.** Zero rooms gives `measured: false`. (`:682`)
12. **[N] Key ids** are lowercase, with any run of non-alphanumeric characters collapsed to `-`. (`gate-authoring.ts:53`)
13. **[N] Key placement.** A key may only go in a room that the closure still reaches while its own gate is held shut by a probe
    key. Placing a key behind its own gate is refused. (`gate-authoring.ts:110-140`)
14. **[N] Key ledger.** A key that is required but never granted is an *orphan*. A key that is granted but never required is
    *unused*. (`gate-authoring.ts:207-218`)

## Streaming zones (`LD/streaming-preflight.ts`, `LD/streaming-plan.ts`, live through the CLI prompt)

15. **[UE] Only C++ identifier errors block Generate.** A zone's enum id is its name with non-alphanumerics stripped. The id is
    invalid when it is empty, starts with a digit or is a C++ keyword. Duplicate ids also block. The auto-fix renames to "Zone X"
    or "X 2". (`streaming-preflight.ts:5-10,52-73,82-121`)
16. **[N] Residency.** Distance is Chebyshev. From zone `at`, a zone is resident when it is `at` itself, is always-loaded, or lies
    within `preloadRadius`. Peak residency is the highest resident count over all zones. (`:75-80,185-194`)
17. **[N] Reachability.** BFS over undirected transitions, starting from the always-loaded zones. An unreachable zone is an error
    but does not block. With no always-loaded zone the result is *not-evaluated*, not a pass. (`:123-146`)
18. **[N] Seamless transitions.** A seamless transition across a distance above 1 is a *non-adjacent* warning; the fix is to use a
    portal. Each side must be resident from the other, or it is a *seamless-hitch* warning; the fix is to set the preload radius to
    the distance. (`:148-178`)
19. **[N] Zone model.** (`CL/StreamingZonePlanner/ZoneEditor.tsx:69-98`, `streaming-plan.ts:77,119,160-163,241-244`)
    - Priority: low, normal, high or always. "always" is the same as alwaysLoaded.
    - Preload radius: 0-4 cells; a new zone gets 1.
    - Transition style: seamless, loading screen, fade or portal.
    - Grid default: 7. Undo history: 100 steps.
20. **[N] Preflight report order.** List the "will not compile" blockers first, then design errors, then hitch-risk warnings, then
    rules that could not be evaluated. (`CL/StreamingZonePlanner/PreflightPanel.tsx:16-27`)

## Procedural generation

21. **[N] Which algorithm for what.** BSP for rooms and corridors in a roguelike layout. Wave Function Collapse for tile or town
    layouts driven by adjacency rules. Cellular automata for organic caves. Perlin noise for terrain, elevation and biome placement.
    (`CL/ProceduralLevelWizard/constants.ts:20-53`)
22. **[N] Size presets.** Dungeon 64×64 with 8-15 rooms and corridor width 3. Open world 256×256 with 20-40 rooms and corridor
    width 5. Arena 32×32 with 1-3 rooms and corridor width 4. (`constants.ts:105-109`)
23. **[UE] The RNG is UE's `FRandomStream`.** Step: `Seed = Seed·196314165 + 907633515` (int32). Fraction: `(seed >>> 9) / 2^23`.
    Seed text is parsed as decimal or `0x` hex, and anything else is hashed with FNV-1a (basis `0x811c9dc5`, prime `0x01000193`).
    (`LD/frandom-stream.ts:13-38,68-81`)
24. **[N] BSP.** Minimum room size `max(3, min(w,h)/12)`, maximum `max(min + 2, min(w,h)/4)`. Draw one
    room count from the band, both ends included, and split the largest leaf until there is one leaf per room, or until no leaf
    holds two rooms. A fixed split depth makes about 8 or 16 rooms whatever the band says. When width equals height, the split
    axis is a coin flip. (`LD/procgen-algorithms.ts:61-98,146-151`)
25. **[N] Cellular caves.** 45 % initial fill, and the border is always wall. Run 5 steps; a cell becomes wall with 5 or more wall
    neighbours (Moore neighbourhood). (`:174,187-190`)
26. **[N] WFC.** Tile size `max(5, min(w,h)/8)`. Draw one room count from the band and fill that many tiles one at a time,
    each picked with weight `count / tiles` plus 0.18 for each filled orthogonal neighbour. Doors are widened to the corridor
    width. (`:201-234`)
27. **[N] Perlin.** 4 octaves, persistence 0.5, frequency `2^(o+2)`. Values below 0.4 are empty, below 0.68 floor, and the rest wall.
    (`:262,292`)
28. **[N] Be honest about ignored parameters.** Cellular and Perlin ignore room count and corridor width, so disable those sliders
    and show why. The ensure-connected repair is for cellular only. An inverted band is read swapped, with each end at least 1.
    (`LD/algo-params.ts:26-34,49-54,82-86`)
29. **[N] Connect pass.** Cull regions under 4 cells (4-connectivity), then carve up to 64 BFS tunnels to the largest region.
    (`LD/procgen-connect.ts:42-48,158-176`)
30. **[N] Remedy search when a run misses its room band.** (`LD/layout-remedies.ts:29-47,91-107,163-178`)
    - Budget: at most 96 preview calls, verified at 256 cells.
    - Seeds: scan up to 64 next seeds, keep the best 3, ranked by closeness to the band midpoint and then by seed distance.
    - Room band steps: ×2, ×0.5, ×3, ×4, ×6.
    - Grid steps: ×2, ×0.5, ×1.5, ×0.75, snapped to 16 within 16-512.
    - Corridor: nearest value first, within 1-10.
31. **[N] Spawn anchors.** (`CL/ProceduralLevelWizard/spawnPlacement.ts:4-11,26-33,52-57,79-148`)
    - Player at (1, 1), boss at (w−2, h−2), loot at the centre.
    - Each snaps to the nearest walkable cell by an expanding Chebyshev-ring search with a fixed tie-break, and no two markers share
      a cell.
    - Fixed corner anchors almost always land in rock, because generators carve rooms out of solid.
    - Report "moved off a wall" separately from "moved to avoid a marker", and report an unplaced marker rather than dropping it.
32. **[N] Export at full size, not preview size.** (`CL/ProceduralLevelWizard/exportPlan.ts:4-39,63-68,151-158`)
    - Regenerate at the requested size, up to 256 per side. A 256² grid takes 8-25 ms for every algorithm.
    - Never export the 96-capped preview grid. That was a silent 37 % downscale.
    - When the sizes differ, say so and report the export grid's own room and region counts.
    - Blender export: 2 units per cell, walls 3 high, one `bpy.ops.*_add` per cell. Flag anything above 20 000 objects as heavy,
      because `bpy.ops` slows as the scene grows.
33. **[UE] Handing off to UE.** (`LD/run-params.ts:10-26`, `LD/procgen-spec.ts:184-211,267-286`, `CL/ProcgenGridReplayExport.tsx:21-31`)
    - UE rooms run 2-20, so the room band collapses to its rounded midpoint, clamped to that range.
    - The seed is sent as uint32 (max 4294967295). Seed rolls go up to 100000. Every lossy step is written into the notes.
    - UE's `ARPGLevelGenerator` places room-template actors from a pool and has no algorithm parameter, so a browser preview never
      matches it.
    - Only grid replay (`scripts/ue/procgen_replay.py`) matches by construction. Even then, "agree" means the layout data is
      identical, not that runtime placement in UE was verified.
34. **[N] Biome scatter.** Density 0.1-3 (default 1), default seed 1337. Validate inline instead of clamping silently.
    (`CL/BiomeScatterPanel.tsx:21-41`)
35. **[N] Build order.** Blockout (procgen), then level streaming, then the spawn system (spawn points, waves, difficulty scaling).
    The spawn system depends on both. Room difficulty is an integer from 1 to 5. Spawn counts and wave numbers are positive integers.
    (`CL/LevelDesignSpatialDiagram/constants.ts:11-45`, `LD/reconcile.ts:65`)
