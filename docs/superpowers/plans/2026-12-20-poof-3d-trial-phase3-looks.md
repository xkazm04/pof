# Poof 3D Trial, Phase 3: Two Looks, Locked Replay, Causal Diagnostics: Implementation Plan

> **Retired 2026-12-22.** Poof's own 3D engine was removed in favour of Godot; this document is history. See "No 3D engine" in `docs/architecture/standard.md`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the trial world a deliberate appearance in two looks (grounded-realistic and stylised), drawn the same way by all three executors, with a recorded replay any executor can reproduce and diagnostics that trace every pixel to its source content; and reach a first honest verdict on the state of the graphics.

**Architecture:** The spine keeps deciding everything: the look, the light, the shadow projection and its caster list travel in the locked frame (boundary version 3), so no executor chooses a default. The two looks are versioned data plus shared arithmetic in a new package `engine-materials`; executors hand-write shaders that conformance fixtures pin term by term. Half of the visible gain is content: the world generator gets a street town, grounded rock clusters, painted ground relief, a river surface and a softer two-channel light bake (world revision `trial-1km-r2`). A small pilot region is lit on one renderer and judged before the 43-minute cook and before the work is multiplied across executors.

**Tech Stack:** TypeScript (erasable, Node 24), vitest, Playwright; WebGL2 and WebGPU; PlayCanvas 2.25.0 behind its pinned shim; Rust with wgpu 31.0.1 to WebAssembly; KTX2/Basis UASTC, zstd, meshopt; the phase 2 runtime (`engine-stream`), harness (`engine-trial`) and world cook (`trial-world`, `engine-cook`).

**Spec:** `docs/superpowers/specs/2026-12-18-poof-3d-engine-trial-design.md`. Phase 3's row: build "Both looks, locked replay, causal diagnostics"; exit check "All three pass identical material, depth and entity-visibility checks. Every submission traces to its source content." Sections that bind: 3 (anti-goals), 6.2, 6.6 (materials and looks), 6.8, 6.9, 10.1 with its rules (reference views: the owner approves twenty fixed views per look at the end of phase 3, rendered by executor 1).

**Design dialogue:** rounds 7 and 8 with Astra, in the Obsidian vault folder `Spark/ideas/poof-3d-engine-dialogue/` (files 14 to 17). The owner delegated the graphics-design judgement to that dialogue on 2026-12-20 and asked that Astra evaluate the state of the graphics. Phase 2's evidence and carried gaps: `standard/trials/evidence/phase2-findings.md`.

**How tasks are briefed:** as in phase 2, each task's text here states the decisions and the interfaces. Before dispatching a task the directing session writes a notes file from the code as it then is (exact line references, what earlier tasks produced, rulings). A task marked "directing session" is not dispatched.

## Global Constraints

- ESM, erasable TypeScript only; relative imports carry `.ts`; optional keys are omitted, never `null`; browser-safe code has no `node:*` import. No PlayCanvas, wgpu or WebGL type is visible to a spine package or to game code.
- Conventions: right-handed, Y up; yaw 0 faces +z; a capture's row 0 is the top row; a texture's v = 0 is its top row; colour textures are sRGB, data textures linear; front faces are counter-clockwise on screen, back faces culled; depth 0 at near, 1 at far. All lighting arithmetic is in linear space; the display transform is the last step.
- Lighting in the trial (spec 6.6): baked direct light and vertex ambient occlusion for static geometry, light probes for moving actors (reserved, not built), one dominant dynamic light with one 1024 px shadow map.
- Pipeline budget per look: three layouts (static, instanced, skinned), two coverages (opaque, masked), three passes (colour, shadow, entity id), plus a few effect and presentation pipelines: about 24 to 30 compiled combinations. Compiled pipelines are counted, not shader sources.
- Not in the trial: temporal antialiasing, dynamic global illumination, Gaussian splats, meshlets. Not in this phase (round 8's cuts): impostors, outlines, mirrored placements, a second stylised texture set, screen-depth-dependent water, production skinning or locomotion, a general probe lattice, CPU-readable light textures, permanent per-pixel diagnostic attachments, a graphical debugger, a full CPU copy of production shading, more than one shadow planner.
- Executors 1 and 2 must pass on WebGL2 and WebGPU. Executor 3 must pass on WebGPU; on WebGL2 it is attempted and a failure is a recorded finding. After one fix round a failing executor proceeds with the failure recorded. PlayCanvas internals only through `pcShim.ts`, each listed and priced; its source is never patched.
- The game frame's sandbox is `allow-scripts` only; only the host page reads the world's files; every chunk is verified by sha256. Cooked output is never committed (`POOF_TRIAL_WORLD_DIR`, default `C:/Users/kazda/kiro/poof-trial-world`).
- An absent figure is `'unmeasured'`, never zero. A figure's label says what it contains. No statement about phone performance is drawn from this PC.
- The phase 2 exit check keeps passing on the new world: twelve views, the settled route twice, the late-arrival script, on every required cell.
- The gate `npm run check:standard` stays green and near its time. GPU tests are gated by `POF_TRIAL_GPU=1`, cooked worlds by `POF_TRIAL_WORLD=1`.

## Review Focus

The inputs the spec implies and no happy-path test exercises; each line's test is in the task named.

1. **Degenerate lighting inputs:** a surface facing away from the sun, roughness 0 and 1, metallic 1, a view grazing the surface, a sun below the horizon: the shared arithmetic and every shader return finite colours, never NaN or a black hole. (Tasks 7, 9)
2. **A frame the executor cannot honour:** an unknown look id or a look hash that differs from the executor's compiled definition answers `drawn: false` naming both hashes; it never draws with a default. (Tasks 8, 9)
3. **Coverage that disagrees with its texture:** a masked material whose base-colour texture has no alpha, and an opaque material whose texture has one; and a thin masked feature across mip levels: colour, shadow and id passes agree on what is covered. (Tasks 8, 9, 12, 13)
4. **The shadow map's edge while moving:** a camera that travels so a receiver crosses the map's fade band, and a caster outside the receiver region toward the sun: no pop, no shadow cast by nothing, no missing shadow. (Tasks 10, 11)
5. **Water at a streaming border and before its cell is resident:** the river never shows a gap or a second surface. (Tasks 5, 10)
6. **A replay on a different device:** a stream recorded with one texture target and replayed where that target is absent is refused with the reason, not replayed wrongly. (Task 14)

## Design decisions

- **P1. Two verdicts, recorded separately.** The engineering check is the spec's row. The picture review is Astra's rubric (P21) on the twenty views per look and three moving sequences; the owner approves the views as the spec says. All three executors can pass the first while the world fails the second.
- **P2. A lit pilot before the full cook (Astra, round 8).** Order: freeze the content contracts and the review cameras (Tasks 1, 2); generate the new layouts, water and a pilot bake and look at them unlit (3 to 5), with the streaming experiment running against the old world (6); shared arithmetic, boundary version 3, the runtime's lighting state and a lit owned renderer with the mannequin (7 to 11); the four-picture checkpoint with Astra (Task 12); only then the full cook, the other two executors, replay, diagnostics and the run. The owned renderer is used for early iteration; executor 1 stays the colour reference for the final views.
- **P3. World revisions.** `trial-1km` (r1) stays cooked as the performance control. The new world is `trial-1km-r2`. The pilot is `pilot-r2`: the same world function restricted by the recipe's `cells` list to a few cells that hold a street corner, a doorway, a rock cluster, a steep bank, water and a terrain-level transition, so its blobs are byte-identical to the full cook's and the cook cache reuses them.
- **P4. Catalog semantics, revision 2 (`contracts`).** A material gains `kind` (`standard` | `water`) and an optional `family` (`ground`, `stone`, `timber`, `plaster`, `fabric`, `metal`, `vegetation`, `painted`): kind selects drawing behaviour, family only feeds look parameters and never a pipeline. The existing `alpha: 'mask'` gains a cutoff. A placement gains `tint` (RGBA8, default white) and `light` (`sun` and `sky`, 0 to 255: a coarse lighting sample computed at cook time above the ground at a representative height, EXCLUDING the placement's own occluder). Rotation is a full quaternion; scale stays uniform and positive (no mirrored placements). A terrain mesh has two parts: the surface and the skirt. Water is a placed mesh with stable entity ids.
- **P5. Town (Astra, round 7).** Inside the same footprint: a 28 m square, four streets leaving it, one ring lane; paving only on streets and square; lots share frontage (side by side, facing the street, set back at most 1.5 m); 40 to 60 buildings from the ten assets, varied by rotation, tint and neighbouring props; the Stone_mill as the landmark on the square at 1.5 times scale; props at doors and corners for human scale. The `town-orbit` route becomes a pedestrian route through the streets and around the square. Testable properties: frontage (a building's front faces a street within 1.5 m), enclosure (the square's edge is at least 60 % built), one clear sightline from the approach road to the landmark.
- **P6. Rocks.** Cluster centres by Poisson at 18 m in stony ground (about 420 centres, about 2,500 rocks; measured by Astra on r1), thinned by a second low-frequency density field so clearings exist; 3 to 9 rocks a cluster with one dominant (scale up to 3) and a size falloff; each rock placed on a support plane fitted to its footprint, tilt capped at 25 degrees, sunk by 10 to 25 % of its height, then its lowest vertices checked against the canonical terrain triangles. Collision and bake boxes use the full rotation. Coarse layers keep cluster dominants only, and the far baked occluder channel contains exactly the occluders that stay drawn at distance (no shadow cast by nothing).
- **P7. Painted relief.** Only pebbles and fragments under about 12 cm are painted, from ONE height profile that yields base-colour variation, roughness, modest occlusion and a world-space normal contribution, in stony ground at every level. No directional light is baked into reflectance. Where small geometry disappears at distance, compatible colour and roughness remain in the terrain.
- **P8. The light bake.** The light map's r = sun visibility from terrain only; g = from terrain and the static occluders that stay drawn at distance; both softened by several rays jittered deterministically in world coordinates (continuous across cell borders). Sky occlusion stays in ORM r. The sun is fixed at the bake's direction, normalize(0.45, 0.70, 0.55).
- **P9. Water.** A river surface mesh along the centreline at the waterline, cut per cell and continuous across cell borders, plus one simplified whole-river mesh in the root layer that is always resident (the fallback). Kind `water`: static, opaque, depth-tested and depth-writing, no shadow casting, receives fog and shadows, shares the opaque id pass. Shoreline colour comes from water depth carried in the vertex colour's alpha (depth against the cooked terrain at each vertex; the mesh is tessellated across the river so the transition sits right), not from scene depth. Two scrolling normal samples and an analytic sky reflection.
- **P10. A look is versioned data with a hash.** `engine-materials` exports `LOOKS` (`realistic-v1`, `stylised-v1`), each a frozen parameter object, and `lookHash(def)` (32-bit, over a canonical encoding). The frame names the look by id and hash.
- **P11. Realistic ("grounded realism", not photorealism).** Lambert diffuse and a GGX specular lobe (roughness floor 0.08) from the sun; an analytic sky-and-ground environment specular attenuated by roughness and Fresnel; hemisphere ambient from sky zenith, horizon and ground colours with occlusion on the indirect term only; baked or shadow-mapped sun visibility; emissive added; distance fog toward the sky's horizon colour with a height falloff; one exposure and a filmic display curve fixed together with the sun and sky intensities against six reference materials (plaster, timber, grass, sandstone, granite, metal).
- **P12. Stylised.** The same inputs, interpreted differently (Astra's six axes): two or three softened diffuse bands decided from a SMOOTHED normal (a blend of the geometric and the mapped normal on meshes; a coarser normal sample on terrain); a shade colour that shifts hue instead of darkening to grey; specular as a selective accent per family; distance as deliberately grouped colour planes; an art-directed palette response per family. Three look controls: normal detail strength, an extra normal mip bias, colour detail suppression per family. No outline. It must not read as the realistic picture with a filter.
- **P13. Vertex colour** stays an albedo tint: the source kits multiply their ambient occlusion into it and the two cannot be separated. No second vertex-occlusion multiplier is applied. Future assets get separate channels (a forward rule, no migration).
- **P14. One shadow planner, in the spine.** A 1024 by 1024 map, orthographic, 64 m wide (6.25 cm a texel), centred near the camera, snapped to texel increments with a stable extent. The planner chooses casters from resident instances inside the shadow volume extended toward the sun, regardless of the camera frustum, and puts them in the frame as a separate locked list; terrain is a caster through its surface part only. Visibility fades to the baked value over the outer 25 % of the map in shadow-map coordinates. A fixed 3 by 3 PCF. Receivers: terrain inside the map `min(baked terrain-only, shadow map)`, outside the baked terrain-and-occluders channel; a placed object inside the map the shadow map, outside its cooked `light` sample; water like terrain.
- **P15. Boundary version 3** (`PFR3`, `PRS3`, `PWC3`). The frame gains: look id and hash; sun direction and radiance; sky zenith, horizon and ground colours; fog density and height falloff; exposure; the shadow view-projection with texel size, bias and fade; the shadow caster list; a debug output (a stored texture role, or decoded world normal, direct visibility, ambient, roughness, or linear radiance in a declared encoded range). Material time is derived from the frame's tick and interpolation factor with a fixed periodic reduction; there is no second clock. A material gains kind, family, coverage and cutoff. A world row gains a tint and a light sample, and a new `setAttributes` command updates them without recreating the row. Stats become per pass (colour, shadow, id) and report the number of compiled pipelines, so the budget of 24 to 30 per look is counted, not estimated; resource bytes include the shadow map. Version 2 drawing stays available behind the feature string `boundary-v2-drawing` until an executor's task lands, as in phase 2.
- **P16. Agreement in three levels (Astra).** (a) Analytic fixtures: `engine-materials` is the normative arithmetic; the CPU and every GPU executor agree with it numerically, term by term, on small scenes (colour tolerance 6 of 255 as today). (b) Geometry: the CPU reference still judges entity ids and linear depth on the world, now with masked coverage. (c) Production pictures: executor 1's approved views and the moving sequences, with separate tolerances for interiors, silhouettes and shadow boundaries, starting from the spec's (channel difference up to 6, at most 0.5 % of pixels beyond it). There is no CPU production shading.
- **P17. Executors are accepted in three shared stages:** light and material fixtures; shadow fixtures; water and the integrated scenes. A stage that fails is isolated before the next begins.
- **P18. Streaming responsiveness is measured and the small cure built now.** A factorial experiment against r1: decode workers 1, 2, 4 by current and revised scheduling; a central queue that dispatches when a worker is free; requests ordered per cell and by direction of travel; one cell of directional look-ahead without widening the drawn detail ring. Measured: useful decoded throughput, queue latency, the nearest terrain shown from a parent, an upper bound of its screen coverage, wasted work, memory peaks (each worker's WebAssembly high-water mark), render work time. The reduced bootstrap set of phase 2's plan is wired in, and the bytes transferred up to the first presented frame are measured from the network, speculative downloads apart. Adaptive scheduling and pressure tests stay in phase 4.
- **P19. The mannequin proves the paintable template.** A mill worker of rigid segments (no skinning in this phase), built by code, with a painted costume (apron, contrasting sleeves, belt, stitched panels, a shoulder emblem), one rigid attachment and two poses. A cook tool renders the paintable template (UV islands, part ids, seam guides, neutral front and back previews); the artwork is generated once against it by an image model, validated against the island masks, and kept as a versioned source asset with provenance and hash. A second palette and emblem prove that identity changes without touching geometry, shading or animation code.
- **P20. Replay is a control stream with content-addressed references:** the initial checkpoint, content revision, each resource generation with its mip range and format, the commit order, world revisions, the look hash, frame parameters, resolved draws and the availability schedule. Resource payloads are stored only where regeneration cannot reproduce them. Any executor replays a stream to the same captures within P16's tolerances.
- **P21. Diagnostics close phase 2's evidence gap.** Every submission carries a correlation id, and the executor returns pass, pipeline, geometry range, material bindings and instance range against it. `explainEntity` and `explainPixel` answer from that and from the catalog (entity, part or material slot, source material and catalog entry, uv and mip, lighting terms, the shadow decision), each value marked measured, reconstructed or unavailable. The verifier gains an INDEPENDENT catalog-to-draw check (placement transforms, material-slot assignments, resource hashes) that imports nothing from the binder. Three seeded defects (a wrong texture binding, a wrong shadow caster, a wrong transform on a large and on a small entity) must be located by a fresh agent from the evidence alone.
- **P22. The picture review.** The same twenty camera-and-tick views in both looks: 4 landscape and skyline, 4 town, 3 close material and ground contact, 3 river and banks, 2 shadowed architecture and a threshold, 2 terrain and representation transitions, 2 character-scale; at least half at player height, chosen in Task 1 before any art tuning; the three phase 2 pictures kept as before-and-after. Three moving sequences: a rural traversal, a walking-speed sweep around a storefront, a slow orbit across a shadow and a level boundary. Scored 0 to 5 per look on composition and scale (20 %), lighting and grounding (20 %), material quality (15 %), depth and atmosphere (15 %), artistic identity (15 %), motion stability (15 %). References: Alba (stylised outdoor colour and settlements), PUBG Mobile's 2020 Erangel (grounded materials and settlement scale), Slow Roads (landscape at speed). Product-direction gate: a weighted mean of at least 3.7 per look, no category below 3, artistic identity at least 4 for stylised, and none of Astra's five rejections (file 15, section 5).

## File structure

- `standard/packages/contracts/src/catalog.ts`: catalog semantics revision 2 (P4).
- `standard/packages/trial-world/src/`: `streets.ts`, `layout.ts`, `worldFn.ts` (town, P5); `layout.ts`, new `rockClusters.ts`, `grounding.ts` (rocks, P6); `bake.ts`, new `relief.ts` (P7, P8); new `water.ts` (P9); `recipes/trial-1km-r2.json`, `recipes/pilot-r2.json`; new `mannequin.ts`.
- `standard/packages/engine-materials/` (new): `looks.ts`, `shadeLit.ts`, `sky.ts`, `fog.ts`, `display.ts`, `referenceMaterials.ts`, `index.ts`, tests.
- `standard/packages/engine-render3d/src/`: version 3 of `frame.ts`, `resources.ts`, `changes.ts`, `world.ts`, `executor.ts`, `drawPlan.ts` (shadow list), `conformanceScene.ts` (lit steps).
- `standard/packages/engine-exec-cpu/src/`: masked coverage; analytic lit colour on fixtures.
- `standard/packages/engine-stream/src/`: `binder.ts` (new fields), new `shadowPlanner.ts`, `lighting.ts`; `decodeService.ts` (pool), `pipeline.ts` and `wanted.ts` (order, look-ahead, bootstrap); new `replay.ts`.
- `standard/packages/engine-exec-poof/src/`, `engine-exec-playcanvas/src/`, `standard/kernels/poof-kernel/src/` with `engine-exec-wgpu/src/`: lit drawing, shadow pass, sky, fog, water, masked coverage.
- `standard/packages/engine-cook/src/`: new `paintTemplate.ts` (the paintable template), masked-texture handling.
- `standard/packages/engine-trial/src/`: `coverage.ts` (the independent catalog-to-draw check), new `explain.ts`, `phase3Run.ts`, `phase3Report.ts`, `reviewSet.ts`; `harness/`: lit modes, the experiment page, replay page.
- `standard/trials/phase3/`: `review-views.json`, `looks/` (the frozen look definitions), `thresholds.json`, reference index; `standard/trials/evidence/phase3-*`.

---

### Task 1: Scaffolding, the review set and the recipes (directing session)

**Files:** Create `standard/packages/engine-materials/` (package skeleton), `standard/trials/phase3/review-views.json`, `standard/packages/trial-world/recipes/trial-1km-r2.json` and `pilot-r2.json`; modify root `package.json` (script `trial:phase3`), docs rows.

**Produces:** the twenty view specifications and three sequences of P22 as feature anchors with offsets (`{ id, group, anchor, offset, lookAt, height: 'player' | number }`, anchors such as `square-centre`, `mill-approach`, `street-corner-1`, `doorway-1`, `rock-cluster-1`, `river-bank-1`, `level-transition-1`, `cliff-top`), resolved to poses by the generator in Task 3; the three phase 2 views by their old ids.

- [ ] **Step 1:** Write the review set (at least ten views with `height: 'player'`), committed before any art tuning; a Node test asserts the group counts of P22 and the player-height share.
- [ ] **Step 2:** The two recipes: r2 copies r1's grid, seed and texel sizes and adds the town and rock parameters of P5 and P6; the pilot lists its cells (chosen after Task 3 resolves the anchors; a placeholder list is replaced then and the test of Step 1 checks every pilot anchor lies in a pilot cell).
- [ ] **Step 3:** The package skeleton, the script, the docs rows; the gate passes; commit.

### Task 2: Catalog semantics, revision 2

**Files:** Modify `standard/packages/contracts/src/catalog.ts` and its fixtures and tests; `standard/packages/engine-world/src` readers; `standard/packages/engine-stream/src/binder.ts` (reads and ignores the new fields until Task 9); `standard/packages/trial-world/src/cookShard.ts`, `cookAssets.ts`, `cookTerrain.ts` (write them).

**Produces (P4):** material `kind`, `family`, `alphaCutoff`; placement `tint`, `light: { sun: number; sky: number }`; terrain meshes with `parts: [surface, skirt]`; a catalog format revision the parser checks, refusing an r1 catalog with a message naming the re-cook. The phase 2 runtime, verifier and executors keep working on a revision 2 catalog (new fields ignored, the skirt part drawn as before).

- [ ] **Step 1:** Failing tests: parse and round-trip of each new field with its defaults; refusal of out-of-range values (a family outside the set, a non-positive scale, a cutoff with `alpha: 'opaque'`); the binder draws a revision 2 mini world to the same captures as before.
- [ ] **Step 2:** Implement; regenerate the mini world's committed fixtures; the gate passes.
- [ ] **Step 3:** With the world gate: the phase 2 route check still passes on a re-cooked mini and on r1 re-read through a compatibility note (r1 is read by its own parser revision for Task 6 and the control runs). Docs. Commit.

### Task 3: World r2, the town

**Files:** `standard/packages/trial-world/src/streets.ts`, `layout.ts`, `worldFn.ts`, `routes.ts`, `sweep.ts`, tests; `recipes/pilot-r2.json` (the cell list).

**Produces (P5):** `planTown(recipe, fn): TownPlan` (square, streets, ring lane, lots with frontage, the landmark, props), paving masks from it, the pedestrian route, and `resolveAnchors(world): Map<string, Pose>` for Task 1's view specifications.

- [ ] **Step 1:** Failing tests for the three testable properties of P5 on the r2 recipe (frontage, enclosure at least 60 %, the sightline), for 40 to 60 buildings with no overlap and none on a street, for tints within a declared palette, and for every town anchor resolving inside the town.
- [ ] **Step 2:** Implement. Render the plan as a top-down picture (the existing `cook verify --views` path or a small plan drawing) and look at it.
- [ ] **Step 3:** Fill the pilot's cell list from the resolved anchors; the gate passes; commit.

### Task 4: World r2, rocks and painted relief

**Files:** `standard/packages/trial-world/src/layout.ts`, new `rockClusters.ts`, `grounding.ts`, `relief.ts`, `bake.ts`, `cookShard.ts` (coarse layers keep dominants), tests.

**Produces (P6, P7):** `planRockClusters`, `groundRock(asset, at, fn): Placement` (support plane, capped tilt, burial, the bottom-vertex check), full-rotation boxes, the relief height profile and its four outputs, and the rule that the far occluder set equals the placements kept in coarse layers.

- [ ] **Step 1:** Failing tests: cluster count and total rocks within 20 % of P6's figures on r2; every rock's lowest vertices within tolerance of the terrain (no rock more than 5 cm above it, none buried past 40 % of its height); clearings exist (a declared share of stony ground has no rock within 30 m); boxes contain their rotated meshes; the relief's four outputs derive from one profile (changing the profile changes all four); the occluder set equals the coarse placements.
- [ ] **Step 2:** Implement; bake one pilot cell and look at the ground at 1.7 m in the unlit renderer and in the debug role views.
- [ ] **Step 3:** The gate passes; commit.

### Task 5: World r2, water and the light bake

**Files:** `standard/packages/trial-world/src/water.ts` (new), `bake.ts`, `cookTerrain.ts`, `cookShard.ts`, `layout.ts` (placement light samples), tests.

**Produces (P8, P9):** per-cell river meshes and the root fallback with stable entity ids and depth in vertex-colour alpha; the two-channel softened light map; each placement's `light` sample excluding its own occluder.

- [ ] **Step 1:** Failing tests: the river surface is watertight across cell borders (shared edge vertices equal); every water vertex's depth equals waterline minus terrain height there; the fallback covers the whole river; light r is at least g everywhere; a building's `light.sun` in open ground is high although its origin lies inside its own box; jitter is identical for a point reached from either side of a cell border.
- [ ] **Step 2:** Implement; bump the bake version; cook `pilot-r2`; run `cook verify`.
- [ ] **Step 3 (directing session, with Astra if in doubt):** look at the pilot unlit from the review views that fall in it; fix what composition and scale show before anything is lit. Commit.

### Task 6: Streaming responsiveness: the experiment and the small cure

**Files:** `standard/packages/engine-stream/src/decodeService.ts`, `pipeline.ts`, `wanted.ts`, `runtime.ts`, tests; `standard/packages/engine-trial/harness/` (an experiment mode and the timed report's two new figures), `src/` (the experiment's runner and table).

**Produces (P18):** `RuntimeOptions.decode` as a pool behind one central queue; revised ordering and one cell of look-ahead as options; the wired bootstrap stage (the runtime first wants the reduced set, then the full one); a `trial:phase3 -- streaming` command that runs the factorial on r1 and writes `standard/trials/evidence/phase3-streaming.{json,md}`; the bytes-to-first-presented-frame measurement from the network.

- [ ] **Step 1:** Failing tests: the central queue never hands a worker a request that has since become unwanted; ordering puts a nearer cell's detail before a farther cell's coarse work in the travel direction; look-ahead adds requests without changing what is drawn or what the verifier requires; the bootstrap stage settles to exactly the phase 2 wanted set; a worker that dies fails its request and is replaced.
- [ ] **Step 2:** Implement; run the factorial headed in Chrome on the owned renderer; choose the configuration by the table (the smallest that keeps parent-level terrain beyond 64 m at 32 m/s, or the best measured with the shortfall stated).
- [ ] **Step 3:** The phase 2 exit check still passes on r1 with the chosen configuration; first-frame bytes reported against 4,194,304. Docs. Commit.

### Task 7: `engine-materials`: the looks and the shared arithmetic

**Files:** `standard/packages/engine-materials/src/looks.ts`, `shadeLit.ts`, `sky.ts`, `fog.ts`, `display.ts`, `referenceMaterials.ts`, `index.ts`, tests.

**Produces (P10 to P13):**

```ts
export type LookId = 'realistic-v1' | 'stylised-v1';
export interface LookDefinition { readonly id: LookId; readonly params: Readonly<Record<string, number | readonly number[]>> }
export const LOOKS: Readonly<Record<LookId, LookDefinition>>;
export function lookHash(def: LookDefinition): number;                       // u32
export interface SurfaceInputs { baseColor: Vec3; normal: Vec3; geometricNormal: Vec3; roughness: number; metallic: number; occlusion: number; emissive: Vec3; family: MaterialFamily }
export interface LightInputs { sunDirection: Vec3; sunRadiance: Vec3; skyZenith: Vec3; skyHorizon: Vec3; ground: Vec3; sunVisibility: number; view: Vec3; distance: number; height: number; fogDensity: number; fogHeightFalloff: number; exposure: number }
export function shadeLit(look: LookDefinition, s: SurfaceInputs, l: LightInputs): { linear: Vec3; display: [number, number, number]; terms: { direct: Vec3; ambient: Vec3; specular: Vec3; fog: number } };
export function skyColor(look: LookDefinition, l: LightInputs, direction: Vec3): Vec3;
export function waterColor(look: LookDefinition, depth: number, normal: Vec3, l: LightInputs): Vec3;
export const REFERENCE_MATERIALS: readonly { id: string; surface: SurfaceInputs }[];
```

- [ ] **Step 1:** Failing tests: each term against hand-computed values; energy sanity (a white diffuse surface under the reference sun and sky stays below the display's white point at the chosen exposure); Review Focus 1 (every degenerate input gives finite output); the stylised look gives at most three distinct diffuse bands across a normal sweep and a hue-shifted shade; `lookHash` changes with any parameter and is stable across runs.
- [ ] **Step 2:** Implement; print the six reference materials in both looks, in sun and in shade, as a small swatch sheet and look at it.
- [ ] **Step 3:** The gate passes; commit. The look parameters stay tunable until Task 12 freezes them.

### Task 8: Boundary version 3, the CPU reference, conformance scenes

**Files:** `standard/packages/engine-render3d/src/frame.ts`, `resources.ts`, `changes.ts`, `world.ts`, `executor.ts`, `drawPlan.ts`, `resourceLedger.ts`, `conformanceScene.ts`, tests and fixtures; `standard/packages/engine-exec-cpu/src/`; `standard/packages/engine-trial/harness/conformance.ts`; the three executors compile against version 3 and report `boundary-v2-drawing`.

**Produces (P15, P16a):** `BOUNDARY_VERSION = 3`; `FrameRequest` with `lighting?`, `shadow?`, `debugOutput?`; `createMaterial` with `kind`, `family`, `coverage`, `alphaCutoff`; world rows with `tints` and `lights` and the `setAttributes` command; `ExecutorStats.passes` and `ExecutorStats.pipelines` (compiled pipelines so far in this life); `ResourceBytes.shadowMapGpu`; `planDraw` returning the colour plan and the shadow plan; about fourteen lit conformance steps (one term each from Task 7, masked coverage in colour, shadow and id, each debug output, a shadow step judged at points away from the edge, the unknown-look refusal, `setAttributes`), with expected colours computed by `engine-materials`.

- [ ] **Step 1:** Failing tests: codec round trips and every refusal for the three formats; Review Focus 2 and 3 as rule tests; the scene data's expected values equal `shadeLit`; the CPU executor passes the geometry steps with masked coverage and the analytic colour steps.
- [ ] **Step 2:** Implement. The Rust decoders are Task 13's; this task commits the fixtures they will read.
- [ ] **Step 3:** All executors still pass the phase 2 conformance steps in a browser at version 3. The gate passes. Docs. Commit.

### Task 9: The runtime's lighting state and the shadow planner

**Files:** `standard/packages/engine-stream/src/lighting.ts` (new), `shadowPlanner.ts` (new), `binder.ts`, `planner.ts`, `runtime.ts`, `trace.ts`, tests.

**Produces (P14):** `planShadow(camera, sun, residents): { viewProjection, texelWorld, fade, bias, draw }` (snapped, stable extent, casters extended toward the sun, terrain surface parts only), the frame's lighting block from a `LightingState` the caller sets (default: the bake's sun and the look's sky), the binder passing kind, family, coverage, tint and light, and the trace recording the shadow list.

- [ ] **Step 1:** Failing tests: the projection moves in whole texels as the camera moves; the extent is constant; a caster outside the receiver region toward the sun is listed and one behind is not; skirts are never listed; Review Focus 4's caster case; the plan is identical for identical inputs.
- [ ] **Step 2:** Implement; the phase 2 checks still pass (the colour list is unchanged).
- [ ] **Step 3:** The gate passes; commit.

### Task 10: The owned renderer, lit (three stages)

**Files:** `standard/packages/engine-exec-poof/src/` (both backends), `standard/packages/engine-trial/test/poofLit.test.ts`.

**Produces (P11, P12, P14, P9, P17):** the owned renderer at boundary 3 on WebGL2 and WebGPU. Stage 1: both looks' material and light terms, sky, fog, anisotropy 4 where offered, masked coverage, the debug outputs. Stage 2: the shadow pass and receiving with the fade. Stage 3: water, and the pilot world drawn in both looks. MSAA 4x is measured as an experiment (memory, time, picture) and left off unless the figures justify it.

- [ ] **Step 1:** The browser acceptance file first, failing at the first lit conformance step.
- [ ] **Step 2:** Stage 1, until every material and light step passes on both APIs. Stage 2. Stage 3. Review Focus 1, 3, 4 and 5 as browser cases.
- [ ] **Step 3:** Pictures of the pilot at the review views that fall in it, both looks, both APIs, saved for Task 12; the phase 2 exit check still passes on the pilot. Docs. Commit.

### Task 11: The mannequin and the paintable template

**Files:** `standard/packages/trial-world/src/mannequin.ts` (new), `standard/packages/engine-cook/src/paintTemplate.ts` (new), a source-asset folder `standard/trials/phase3/mannequin/`, tests.

**Produces (P19):** a mill worker of rigid segments with two poses and one attachment as ordinary placements (segments are world rows; no skinning); `cook template --asset <id>` writing the template images (UV islands, part ids, seam guides, front and back previews) and a mask validator; two costume textures (the second a palette and emblem variation) as versioned source assets with provenance and hashes. The artwork is generated by the directing session with an image model against the template.

- [ ] **Step 1:** Failing tests: the template's islands do not overlap and cover every part id; the validator refuses artwork that paints outside its islands or leaves a seam guide visible; the two poses differ only in segment transforms; swapping the costume changes only a texture id.
- [ ] **Step 2:** Implement the figure, the template tool and the validator; the directing session generates and validates the two costumes.
- [ ] **Step 3:** The figure stands in the pilot's square and doorway in both looks. Commit.

### Task 12: The four-picture checkpoint, the freeze and the full cook (directing session)

- [ ] **Step 1:** From the owned renderer on the pilot: one town view and one landscape view in each look, with the mannequin for scale, plus the six-material swatch sheet. Look at them; send them to Astra with the rubric of P22.
- [ ] **Step 2:** One round of corrections to palette, composition, surface hierarchy or lighting direction (content tasks 3 to 5 and the look parameters of Task 7), dispatched to the owning lanes. A second round only if Astra's verdict on the four pictures is below "competent prototype" in any category.
- [ ] **Step 3:** Freeze: commit the look definitions to `standard/trials/phase3/looks/` with their hashes; a test pins them. Cook `trial-1km-r2` (about 45 minutes), `cook verify`, write the references and the culling check for r2, commit the reference index.

### Task 13: PlayCanvas and the kernel, lit (three stages each)

**Files:** `standard/packages/engine-exec-playcanvas/src/`, `standard/kernels/poof-kernel/src/`, `standard/packages/engine-exec-wgpu/src/`, their browser tests. Two dispatches, one per executor, each with the three stages of P17 against the frozen fixtures; the kernel also ports the version 3 decoders with the fixture round trips of phase 2.

- [ ] **Step 1:** Each executor's acceptance file first, failing at the first lit step.
- [ ] **Step 2:** Stage by stage on both APIs (the kernel: WebGPU required, WebGL2 recorded and strict on this machine). Every new PlayCanvas internal goes through the shim with reason and risk.
- [ ] **Step 3:** Each draws r2 in both looks; captures compared with the owned renderer's within P16(c); the phase 2 exit check still passes. Docs. Commit.

### Task 14: Locked replay

**Files:** `standard/packages/engine-stream/src/replay.ts` (new), tests; `standard/packages/engine-trial/harness/` (a replay mode), `src/` (record and replay commands).

**Produces (P20):** `recordSession(runtime): Recorder`, the stream format `pof.trial-replay/1`, `replay(stream, executor, chunks): AsyncIterable<Capture>`; `trial:phase3 -- record` and `-- replay`.

- [ ] **Step 1:** Failing tests: a recorded mini-world session replays on the recording executor to byte-identical ids and depth and colour within tolerance; on the CPU executor to identical ids and depth; a stream names every resource by hash and stores no payload the world can regenerate; Review Focus 6.
- [ ] **Step 2:** Implement; record one rural traversal and one town walk on r2 and replay each on all three executors in a browser.
- [ ] **Step 3:** The gate passes; docs; commit.

### Task 15: Causal diagnostics and the independent check

**Files:** `standard/packages/engine-render3d/src/executor.ts` (submission records), the three executors (returning them), `standard/packages/engine-trial/src/explain.ts` (new), `coverage.ts`, tests; seeded-defect fixtures.

**Produces (P21):** correlation ids on submissions and `Executor.submissions(frame)`; `explainEntity`, `explainPixel`; the verifier's catalog-to-draw check; three seeded defects as switchable faults in a test build.

- [ ] **Step 1:** Failing tests: the independent check catches a transform, a material slot and a mesh hash that differ from the catalog while the binder and the reference agree with each other; it imports no binder code (an import test); `explainPixel` names the material slot of a three-slot building, not only its entity.
- [ ] **Step 2:** Implement in the contract and all three executors.
- [ ] **Step 3:** The agent test: for each seeded defect, a fresh agent given only the commands and the evidence names the responsible source operation. Record each attempt. Docs. Commit.

### Task 16: The review set's tools and the phase 3 run

**Files:** `standard/packages/engine-trial/src/reviewSet.ts`, `phase3Run.ts`, `phase3Report.ts`, harness modes, tests; `standard/trials/phase3/thresholds.json`.

**Produces:** `trial:phase3 -- review` (the twenty views in both looks at 1920 by 1080 and the three sequences as frame strips, from executor 1; the other two compared against them with P16(c)'s tolerances), `-- run` (the engineering check per cell: lit conformance, the phase 2 exit check on r2, replay agreement, the independent check, submissions traced), the report `pof.trial-phase3/1` with `phaseCheck`, built on phase 2's runner (in-progress file, code identity, references bound to the commit).

- [ ] **Step 1:** Failing tests for `phaseCheck` as in phase 2 (a pass; each condition blocking; findings cells not blocking; no verdict when filtered).
- [ ] **Step 2:** Implement; a partial run on the owned renderer in Chrome.
- [ ] **Step 3:** The gate passes; docs; commit.

### Task 17: Run, Astra's picture review, the evidence (directing session)

- [ ] **Step 1:** Calibrate the picture tolerances on the owned renderer against executor 1, look at the largest differences, freeze them with a written reason.
- [ ] **Step 2:** The full run and the review set. One fix round for each failing required cell.
- [ ] **Step 3:** Send the twenty views per look, the sequences and the three phase 2 pictures to Astra for the scored review of P22; record its scores, its rejections if any, and its reasons verbatim.
- [ ] **Step 4:** Write `standard/trials/evidence/phase3-looks.{json,md}`, `phase3-picture-review.md` and `phase3-findings.md`: both verdicts, separately; what the engineering verdict cannot see; the pipeline count per look per executor against the budget; memory with the shadow map; work time per frame by pass; the streaming experiment; first-frame bytes; every carried gap of phases 1 and 2 with its state; new gaps; what stays for phase 5 (impostors, the character construction system, skinning, probes).
- [ ] **Step 5:** The twenty views per look are presented to the owner for approval, as the spec requires. Docs, at most two fleet-memory lines, commit each with a pathspec.

---

## What this plan leaves to later phases

- Phase 4: open execution, the Rust isolation experiment, streaming pressure, adaptive scheduling, a shared life gate and the instance-limit rule for all executors, the index 65535 rule.
- Phase 5: vegetation with masked cards, directional impostors compared against mesh LODs, the character construction system (body templates, rig vocabulary, compatible clothing, retargeting), skinning, authored clips with procedural correction, a probe lattice for moving actors.
- After the trial: a creator-facing material vocabulary, outlines if the stylised look wants them, decals and layered material masks as engine concepts.
