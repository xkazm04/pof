# Poof 3D Trial, Phase 2: Three Static Renderers on the Cooked World Implementation Plan

> **Retired 2026-12-22.** Poof's own 3D engine was removed in favour of Godot; this document is history. See "No 3D engine" in `docs/architecture/standard.md`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make all three executors draw the cooked 1 km world from one TypeScript runtime that streams it, and prove against an independent reference that nothing required is missing in twelve fixed views, across 100 cell transitions and while resources arrive late, fail or become obsolete.

**Architecture:** The spine decides everything in this phase (locked execution): a browser-safe runtime (`engine-stream`) selects levels by one versioned policy, fetches blobs through the host page, decodes them once in a worker (zstd, UASTC to one GPU target, meshopt), accounts every byte in a memory ledger and hands each executor GPU-ready resources, world changes and a culled draw list through boundary version 2. The CPU executor renders the same list in Node as the reference; a separate coverage verifier, which shares no code with the planner, checks the list itself against the catalog.

**Tech Stack:** TypeScript run by Node 24 and bundled by vite 8 for the harness, vitest, Playwright 1.65 (Chrome, Firefox, SwiftShader Chromium), PlayCanvas 2.25.0, Rust 1.97 with wgpu 31.0.1 and wasm-bindgen 0.2.130, three 0.187's bundled Basis transcoder (`transcodeUASTCImage`) and `zstddec`, `meshoptimizer` 1.1.1.

**Spec:** `docs/superpowers/specs/2026-12-18-poof-3d-engine-trial-design.md` (sections 4, 6.2, 6.5, 6.6, 7, 8 and the phase 2 row and rules of 10.1). Carried gaps: `standard/trials/evidence/phase1a-findings.md` ("Known gaps carried into phase 2") and `standard/trials/evidence/phase1b-world.md` ("Carried into later phases"). The design was reviewed with GPT 6.3 Astra (round 6: `Spark/ideas/poof-3d-engine-dialogue/12` and `13` in the owner's Obsidian vault); decisions marked **(Astra)** came from that round, and the two places where this plan does not follow it say so.

## Global Constraints

- Packages live under `standard/packages/<name>/` with `package.json` (`"name": "@pof-std/<name>"`, `"version": "0.1.0"`, `"private": true`, `"type": "module"`, `"main": "src/index.ts"`, `"exports": {".": "./src/index.ts"}`, `"pofStd": {"browser": true|false}`), `src/index.ts` as the only entry, tests in `test/`. Third-party dependencies use the root `package.json` range.
- ESM, erasable TypeScript only (no `enum`, `namespace`, parameter properties). Relative imports carry `.ts`; other packages are imported as `@pof-std/<name>`. Optional keys are omitted, never `null`.
- A browser-safe package imports no `node:*` module in `src/`. `engine-stream`, `engine-world`, `engine-render3d` and every `engine-exec-*` are browser-safe.
- Import directions: no spine package (`engine-world`, `engine-render3d`, `engine-stream`) imports an executor; an executor imports only `engine-render3d` (and its own library); only `engine-trial` imports executors. No PlayCanvas, wgpu or WebGL type appears in a spine package's exported types.
- Binary layouts: little-endian, 4-byte aligned, a four-byte ASCII magic, reserved bytes zero, unknown values refused with a named reason, every length checked before allocating.
- Conventions: right-handed, Y up, metres; a capture's row 0 is the top row; a texture's v = 0 is its top row; colour textures are sRGB, data textures linear; front faces are counter-clockwise and back faces are culled.
- A missing measurement is recorded as unmeasured, never as a pass and never as zero. Nothing in this phase states or implies phone performance.
- No `python` in any form, no Blender. Scratch work uses `node -e` or a script in the scratchpad.
- The cooked world is never committed. It is read from `POOF_TRIAL_WORLD_DIR` (default `C:/Users/kazda/kiro/poof-trial-world`), folder `trial-1km`, catalog sha256 `9a1665ef7353b61262b16a495127e3b9dd878f4f83b3c53e6b64db059c2bc543`. Reference captures are written under that folder's `.refs/`, not into the repo.
- The gate is `npm run check:standard` and must stay fast (it ran in 25 s when this plan was written): nothing in it reads `POOF_TRIAL_WORLD_DIR`, builds the kernel or needs a GPU. It may open headless SwiftShader Chromium on the committed miniature world, as phase 1a's harness tests do. Tests that need a real GPU and a visible window run only with `POF_TRIAL_GPU=1`; tests that read the cooked world only with `POF_TRIAL_WORLD=1`; both are reported as skipped otherwise.
- New root dependencies and system tools are installed by the directing session only (Task 1). A builder lane that needs one stops and reports.
- Executor rule from the spec: executors 1 (PlayCanvas) and 2 (Poof) must pass on WebGL2 and WebGPU. Executor 3 (kernel) must pass on WebGPU; on WebGL2 it is attempted and a failure is a recorded finding. After one fix round a failing executor proceeds with the failure recorded. Executor 3 never blocks a task or the phase.
- PlayCanvas internals are reached only through `engine-exec-playcanvas/src/pcShim.ts`, each listed with why it is needed and what breaks if it changes; PlayCanvas's source is never patched.
- Git: commit on `master`, never push, stage per path, commit with a pathspec, confirm `git show --stat HEAD`. Never `git stash`, `git add -A`, `git add .`, `commit -a`, `reset --hard`, `--amend` or `--no-verify`. Other sessions' uncommitted files are in the tree; never stage or revert them.
- Docs move with the code: `docs/architecture/standard.md` and `standard/README.md` change in the task that changes what they describe.

## Review Focus

Inputs the spec implies and that are most likely to bite. Each has a test in the task named.

1. **A resource that arrives late, out of order, fails, or is no longer wanted when it arrives.** Expected: every frame in between still covers every cell exactly once with a ready level, a placement is drawn whole or not at all, and no reservation survives a cancelled or failed request. (Tasks 8, 9)
2. **A texture that changes level while several materials use it, and a replacement that fails.** Expected: materials see the new texture only after the whole batch commits; after a failed replacement the old texture is still drawn. (Tasks 4, 12 to 14)
3. **A browser or API that lacks the compressed format, or refuses a base level whose side is not a multiple of 4** (1,296-texel maps halve to 162). Expected: the run names one target per browser and API, and a partial mip chain only ever starts at a legal level. (Tasks 2, 7, 10)
4. **A camera at the edge of the grid, on a shard corner, or teleported.** Expected: the level rule never names a cell outside the grid; a teleport shows the root until its replacement is ready. (Tasks 3, 9)
5. **Geometry that crosses the near plane, and a terrain edge beside a coarser neighbour** (up to 2.46 m apart in this world, measured by Astra at cells (19,9) and (20,9)). Expected: the reference clips instead of dropping the triangle, and no background pixel shows through a level boundary. (Tasks 2, 5, 11)

---

## Design decisions

Stated once here; tasks refer to them by number.

- **D1. Locked execution only.** The spine chooses residency, levels, LODs and the draw list. Open execution is phase 4.
- **D2. The spine decodes; executors receive GPU-ready bytes (Astra agrees).** One decode path for all three, in a worker of the game frame. Three boundaries are timed separately and a readiness timestamp is kept per resource, so phase 4 can swap in a Rust-owned path: (a) fetch, verify, inflate and transcode; (b) delivery to the executor (serialising, WebAssembly copies, staging); (c) GPU creation and upload. PlayCanvas's own Basis worker is not used and the kernel carries no decoder.
- **D3. One texture target per browser and API (Astra).** Executors report the targets they accept. The run uses the first of `bc7`, `astc4x4`, `etc2`, `rgba8` that executors 1 and 2 both accept. Executor 3 uses the same target when it can; when it cannot, it runs on its best target and the report marks that cell as a separate comparison. Executor 3 never pushes the others to `rgba8`.
- **D4. The cooked vertex layout and LODs cross the boundary as they are (Astra).** A mesh is one vertex buffer in PMS1's canonical 24-byte quantised layout with its decode constants, its LODs as index buffers at the cooked index width, and per LOD one index range ("part") per material slot. Flattening to unquantised vertices per LOD and slot was measured at 32.73 MiB against 15.68 MiB. A placement is one world instance per material slot and its LOD is chosen per frame through the locked list's `lods`, so changing LOD creates and destroys nothing.
- **D5. Parts are a world column, not a resource.** Astra proposed a `createDrawable` resource naming (geometry, slot). This plan adds a `parts` column to world rows instead: no third resource lifetime to track, at the cost of a new world-change layout (`PWC2`). Cost if wrong: one codec revision in TypeScript and Rust.
- **D6. Terrain has its own layout.** 20 bytes: position as three f32 in the instance's local frame (y in absolute metres) and uv as two f32. Lattice positions and cell origins are exact in f32, so two terrain meshes that share an edge produce bit-identical world positions. Every executor computes `world = model * local` first and `clip = projection * view * world` second, in the vertex stage, with the position marked invariant.
- **D7. Cracks are closed with skirts, in this phase.** Cell-detail and cell-coarse terrain meshes get an outward-facing wall 4 m deep along all four edges (the largest measured mismatch is 2.457 m). Astra asked for cracks to be fixed now and preferred sixteen stitched index templates; skirts were chosen because templates need either per-neighbour mesh variants re-created on every move or index buffers shared between meshes, a second new boundary concept. Cost if wrong: walls are visible where levels meet at a height step, and terrain carries about 6 % more triangles; phase 3 may replace them when it judges the picture.
- **D8. One versioned level policy, `levels-v1`,** a pure function of the camera's cell (Task 3). Per shard: refined to cells within 1 shard, the shard's coarse terrain within 3 shards, a piece of the root beyond. Per cell of a refined shard: detail within 2 cells, else cell coarse. Placements: LOD 0 in the detail ring, last LOD out to 3 shards, none beyond. The root is cut into 64 per-shard parts, so exactly one terrain representation covers every cell.
- **D9. Refinement is atomic per shard (Astra).** A shard switches from its parent to cells only when all sixteen cell-coarse terrains are ready; inside a refined shard a cell refines to detail on its own. A parent stays resident and drawn until its replacement is usable, and the same holds when coarsening. A cell's placements appear in one world batch or not at all.
- **D10. Shared frustum culling in the planner (Astra).** Placements alone reach 5.66 million triangles before culling. The planner culls by bounding sphere and reports resident and submitted counts separately.
- **D11. Textures stream by level.** Residency of a texture is "levels k to last", fetched as one contiguous byte range (true for all 7,806 cooked textures) and created as a smaller texture. On a block target k must be a level whose sides are multiples of 4. Coarse placements cap asset textures at 256 texels. The bootstrap takes the root at 260 texels and asset textures at 256 (Astra measured 1.68 MiB of content against 11.18 MiB as whole blobs). Raising a level re-creates the texture; the ledger reserves old plus new.
- **D12. The forecast comes from the runtime's policy (Astra).** `forecastRoute` uses the same `levels-v1` selection and level rule as the runtime. Phase 1b's figures (298 MiB peak, 7.67 turnovers) stay as historical evidence. If the forecast for `rural-fast` under `levels-v1` falls below 5.0 turnovers at 838,860,800 bytes, Task 3 stops and reports: a level policy must not quietly remove phase 4's workload.
- **D13. A memory ledger separate from the sequencing ledger (Astra).** `engine-render3d`'s `ResourceLedger` keeps batch order and atomicity. `engine-stream`'s `MemoryLedger` owns bytes: reserve before fetch, one owner per allocation, release on every cancel, refusal, failure and loss.
- **D14. Shading is unlit base colour, plus a role inspector (Astra).** `rgb = encode(linear(base colour texel, or white) * linear(factor) * tint)`. All five texture roles are uploaded and counted. A frame may ask for a debug role, which shows that role's stored texel bytes, so a wrong binding, channel order or orientation is caught before phase 3 lights anything.
- **D15. Chunk hand-off goes through the host page.** The frame asks the host; the host fetches from the trial server, verifies sha256 (whole blob, or each level of a range) and transfers the buffer. The messages are trial-local types in `engine-stream`; promotion to a host format version waits for phase 4's cache.
- **D16. Three checks make the exit check answerable (Astra).** (a) Twelve fixed outdoor views agree with the CPU reference. (b) 100 settled transitions of `rural-fast`, run twice, pass coverage, agreement and residency checks. (c) A deterministic late-arrival sequence passes coverage and lifecycle checks on every tick. A timed traversal is recorded and is not a pass condition.
- **D17. An independent coverage verifier (Astra).** A reference that draws the planner's list cannot see what the planner left out. `engine-trial/src/coverage.ts` derives what must be drawn from the catalog, the camera and the readiness trace, without importing `levels.ts` or the planner.
- **D18. Agreement thresholds are calibrated once, then frozen** in `standard/trials/phase2/thresholds.json` before the three executors are compared (Task 16). Starting values are in Task 11.
- **D19. One envelope policy.** The run reports resident and submitted triangles, draw calls and ledger bytes against both the desktop and the phone-floor ceilings. No second, phone-tuned policy is built (Astra: do not tune for a phone that does not exist yet).
- **D20. PlayCanvas memory in two configurations.** Stock is the pass configuration. `releaseSources: true` releases texture sources through the shim and is recorded on the settled route. Vertex and index retention is reported as its own figure. Proof that the shim configuration survives a device loss is phase 4.

## File structure

```
standard/packages/engine-world/src/          (browser-safe, extended)
  pms1Layout.ts  terrainMesh.ts  ground.ts  textureLevels.ts  levels.ts  forecast.ts
standard/packages/engine-render3d/src/       (browser-safe, boundary version 2)
  resources.ts  changes.ts  frame.ts  executor.ts  drawPlan.ts  resourceLedger.ts
  mat4.ts  frustum.ts  shading.ts  probeScene.ts  conformanceScene.ts
standard/packages/engine-stream/             (browser-safe, new)
  src/index.ts  targets.ts  codec.ts  decodeService.ts  decodeWorker.ts
  src/chunks.ts  memoryLedger.ts  residency.ts  binder.ts  planner.ts  runtime.ts
  src/trace.ts  testing.ts
  test/fixtures/textures/                    six small KTX2 files and fixtures.json
standard/packages/engine-exec-cpu/src/       index.ts  raster.ts  clip.ts
standard/packages/engine-exec-poof/src/      gl/  gpu/  textures.ts
standard/packages/engine-exec-playcanvas/src/  pcExecutor.ts  pcShim.ts  shaders.ts
standard/packages/engine-exec-wgpu/src/index.ts
standard/kernels/poof-kernel/src/            codec.rs  world.rs  render.rs  textures.rs
standard/packages/engine-trial/
  harness/  host.ts  chunkHost.ts  world.html  world.ts  conformance.ts  registry.ts
  src/  cli.ts  server.ts  coverage.ts  compare.ts  views.ts  references.ts
        phase2Run.ts  phase2Report.ts  sizes.ts
standard/trials/phase2/                      outdoor-views.json  thresholds.json
standard/trials/evidence/                    phase2-static.{json,md}  phase2-findings.md
```

---

### Task 1: Scaffolding and fixtures (directing session only)

**Files:**
- Create: `standard/packages/engine-stream/package.json`, `src/index.ts` (no exports yet), `test/fixtures/textures/{base,normal,orm,emissive,light,quad16}.ktx2`, `test/fixtures/textures/fixtures.json`
- Modify: `package.json` (script `"trial:phase2": "node standard/packages/engine-trial/src/cli.ts phase2"`), `docs/architecture/standard.md` and `standard/README.md` (the `engine-stream` row)

**Interfaces:**
- Produces: `fixtures.json` = `{ "<name>": { "descriptor": <TextureResource>, "rgb": [r, g, b] | { "tl": [..], "tr": [..], "bl": [..], "br": [..] } } }`. Flat 8 by 8 textures, stored bytes: `base` (sRGB) 200, 60, 40; `normal` (linear) 128, 128, 255; `orm` (linear) 240, 120, 20; `emissive` (sRGB) 30, 200, 220; `light` (linear) 180, 180, 180. `quad16` (sRGB, 16 by 16, 8-texel quadrants): tl 220, 40, 40; tr 40, 200, 60; bl 40, 80, 220; br 230, 230, 60.

- [ ] **Step 1:** Confirm the world: `C:/Users/kazda/kiro/poof-trial-world/trial-1km/catalog.json` hashes to the value in Global Constraints. If not, stop.
- [ ] **Step 2:** Confirm the toolchain: `rustup target list --installed` lists `wasm32-unknown-unknown`, `wasm-bindgen --version` prints `0.2.130`, `npm run trial:kernel` builds.
- [ ] **Step 3:** Encode the six fixtures with `createTextureCooker` of `@pof-std/engine-cook` (the pinned ktx 4.4.2, the cook's own arguments, zstd, full mips) from a scratchpad script, and write `fixtures.json` from the descriptors it returns.
- [ ] **Step 4:** In the same script, transcode level 0 of each fixture to `rgba8` with `loadTranscoder` and assert every texel is within 2 of the stated bytes. Record the largest difference in the commit message.
- [ ] **Step 5:** `npm run check:standard` passes. Commit.

---

### Task 2: Shared reading helpers in `engine-world`

Carried from phase 1b: one place for the PMS1 layout, the terrain frame, the ground query, decode limits and the level rule for textures.

**Files:**
- Create: `standard/packages/engine-world/src/pms1Layout.ts`, `terrainMesh.ts`, `ground.ts`, `textureLevels.ts`; tests `test/pms1Layout.test.ts`, `terrainMesh.test.ts`, `ground.test.ts`, `textureLevels.test.ts`
- Modify: `standard/packages/engine-world/src/index.ts`, `blob.ts` (`limitsFor`); `standard/packages/engine-cook/src/verify/sceneFromCatalog.ts` and `views.ts` (use `PMS1_OFFSETS`, `layerFrame`; the verifier keeps its own bilinear `groundHeight`)

**Interfaces:**
- Consumes: `DecodedMesh`, `Heightfield`, `heightAt`, `heightfieldTriangles`, `Grid`, `DecodeLimits`, `TextureResource`, `ResourceDescriptor`.
- Produces:

```ts
// pms1Layout.ts
export const PMS1_CANONICAL_STRIDE = 24;
/** Byte offsets in the canonical layout: position u16 x4, normal i8 x4, tangent i8 x4, uv0 u16 x2, color0 u8 x4. */
export const PMS1_OFFSETS = { position: 0, normal: 8, tangent: 12, uv0: 16, color0: 20 } as const;
/** Offsets of the attributes a mesh with these flags actually stores (-1 when absent). */
export function pms1OffsetsOf(flags: number): { normal: number; tangent: number; uv0: number; color0: number };
/** 24 bytes per vertex. Absent normal = (0,127,0,0), tangent = (127,0,0,127), uv0 = 0, color0 = 255 x4. A full-stride mesh returns its own bytes. */
export function canonicalVertices(m: DecodedMesh): Uint8Array;

// terrainMesh.ts
export const TERRAIN_STRIDE = 20; // f32 x, y, z, u, v
export interface TerrainMesh {
  vertices: Float32Array;
  indices: Uint16Array | Uint32Array;   // u16 when the vertex count allows
  parts: Uint32Array;                   // first, count pairs
  surfaceTriangles: number;
  skirtTriangles: number;
  /** Radius of a sphere about the local origin that holds every vertex. */
  radius: number;
}
export function buildTerrainMesh(h: Heightfield, o: { stride: number; skirtMetres: number; partCells?: number }): TerrainMesh;

// ground.ts
export interface TerrainFrame { minX: number; minZ: number; sizeX: number; sizeZ: number }
export function layerFrame(g: Grid, level: 'root' | 'shard' | 'cell', x: number, z: number): TerrainFrame;
/** Height at (x, z) metres from the first sample, on the canonical triangles (a,c,b) and (b,c,d) at stride 1; clamped to the field. */
export function groundHeightAt(h: Heightfield, x: number, z: number): number;

// textureLevels.ts
export function levelSize(width: number, height: number, level: number): { width: number; height: number };
/** The finest level whose larger side is <= capTexels (level 0 when there is no cap) and, when blockAligned, whose sides are multiples of 4; if none qualifies, the coarsest level that is legal. */
export function baseLevelFor(d: TextureResource, capTexels: number | undefined, blockAligned: boolean): number;
/** Bytes of levels base..last in the blob, or undefined when they are not one contiguous range. */
export function suffixRange(d: TextureResource, base: number): { offset: number; bytes: number } | undefined;
/** Bytes resident for levels base..last: 16 per 4x4 block on a block target, 4 per texel on rgba8. */
export function residentTextureBytes(d: TextureResource, base: number, blockTarget: boolean): number;

// blob.ts
export function limitsFor(d: ResourceDescriptor): DecodeLimits;
```

Terrain mesh rules: local position `(ix * spacing, heightAt(ix, iz), iz * spacing)`, uv `(ix / (samples - 1), iz / (samples - 1))`, surface triangles in `heightfieldTriangles(samples, stride)` order restricted to strided vertices. `partCells` splits the surface into square pieces of that many strided cells, row-major, and requires `skirtMetres: 0`; omitted means one part. A skirt adds, per strided border vertex, a copy lowered by `skirtMetres` with the same uv, and two triangles per border segment wound so the wall faces away from the cell.

- [ ] **Step 1: Write the failing tests**

```ts
// pms1Layout.test.ts (mini-world fixture meshes)
it('expands a stride-16 mesh to 24 bytes with default tangent and colour', ...) // tangent bytes 127,0,0,127; colour 255 x4; position and uv bytes unchanged
it('returns the same bytes for a full-stride mesh', ...)                         // expect(out).toBe(mesh.vertices)

// terrainMesh.test.ts
it('matches heightfieldTriangles with no skirt and one part', ...)    // 65 samples, stride 1: 4225 vertices, indices equal, parts [0, 24576]
it('adds an outward 4 m skirt', ...)                                  // 65 samples, stride 4: surfaceTriangles 512, skirtTriangles 128;
                                                                      // every skirt vertex is exactly 4 below its edge vertex;
                                                                      // every wall triangle's normal has a positive dot product with (its centre - cell centre) in x,z
it('detail skirt counts', ...)                                        // stride 1: 8192 + 512
it('cuts the root into 64 parts', ...)                                // 513 samples, stride 1, partCells 64: 64 parts of 24576 indices (8192 triangles);
                                                                      // part k's vertices lie in shard (k % 8, floor(k / 8))
it('uses u16 indices up to 65535 vertices and u32 above', ...)
it('gives two meshes bit-identical world positions on a shared edge', ...) // two neighbouring mini-world cells: Math.fround(minX + localX) equal along the edge, y equal

// ground.test.ts
it('interpolates on the canonical triangles, not bilinearly', ...)    // 2x2 samples a=0,b=0,c=0,d=4 m: centre is 0, not 1
it('layerFrame', ...)                                                 // root = whole grid; shard (1,2) of the 1 km grid = minX -384, minZ -256, size 128

// textureLevels.test.ts
it('baseLevelFor', ...) // 1296 cap 256 aligned -> 5 (40); unaligned -> 3 (162); 1024 cap 256 -> 2; 1040 cap 260 aligned -> 2;
                        // 1040 cap 256 aligned -> 5 (32); 36 cap 32 aligned -> 3 (4); no cap -> 0
it('suffixRange covers levels base..last as one range', ...)          // quad16 fixture descriptor, base 1: offset = min offset, bytes = sum
it('residentTextureBytes', ...)                                       // 1296 base 0 block = sum of ceil(w/4)*ceil(h/4)*16 over 11 levels
it('limitsFor a mesh descriptor', ...)                                // maxVertices = vertexCount, maxIndices = sum of lods' indexCount, maxBytes = bytes
```

- [ ] **Step 2:** Run `npx vitest run --config standard/vitest.config.ts packages/engine-world`; the new files fail (missing exports).
- [ ] **Step 3:** Implement the five modules; move the verifier to the shared `PMS1_OFFSETS` and `layerFrame`.
- [ ] **Step 4:** `npm run check:standard` passes; the verifier's own tests are unchanged and green.
- [ ] **Step 5:** Update the `engine-world` row of `docs/architecture/standard.md`. Commit.

---

### Task 3: The level policy and the forecast

**Files:**
- Create: `standard/packages/engine-world/src/levels.ts`, `forecast.ts`; tests `test/levels.test.ts`, `test/forecast.test.ts`
- Modify: `standard/packages/engine-world/src/index.ts`. `demand.ts` is not changed (phase 1b's evidence was made with it).

**Interfaces:**
- Consumes: `Grid`, `cellAt`, `shardOf`, `baseLevelFor`, `residentTextureBytes`, `residentBytes`, contracts types.
- Produces:

```ts
export interface LevelPolicy {
  id: string;
  detailRadiusCells: number;
  cellRadiusShards: number;
  coarseRadiusShards: number;
  coarseAssetTexels: number;
  skirtMetres: number;
}
export const LEVELS_V1: LevelPolicy = { id: 'levels-v1', detailRadiusCells: 2, cellRadiusShards: 1, coarseRadiusShards: 3, coarseAssetTexels: 256, skirtMetres: 4 };

export type ShardState = 'root' | 'shard' | 'cells';
export type PlacementState = 'none' | 'coarse' | 'detail';
/** Row-major arrays over the grid's shards and cells. */
export interface Levels { shards: ShardState[]; detail: boolean[]; placements: PlacementState[] }
export function wantedLevels(g: Grid, camera: { x: number; z: number }, p: LevelPolicy): Levels;

export interface Readiness {
  shardCoarse(sx: number, sz: number): boolean;
  cellCoarseTerrain(x: number, z: number): boolean;
  cellDetail(x: number, z: number): boolean;
  /** 'detail' when the cell's placements are ready at LOD 0 with full textures, 'coarse' at the last LOD. */
  cellPlacements(x: number, z: number): PlacementState;
}
/** What is drawn now. `previous` is the last result (undefined at the start); the root is always ready. */
export function activeLevels(g: Grid, wanted: Levels, ready: Readiness, previous: Levels | undefined): Levels;

export interface WantedResource { descriptor: ResourceDescriptor; baseLevel: number }
export interface ShardSource { get(sx: number, sz: number): CatalogShard | undefined }
/** Keyed by sha256. Only shards the source holds contribute; `missingShards` lists wanted shards it does not hold. */
export function wantedResources(world: World, catalog: Catalog, shards: ShardSource, camera: { x: number; z: number }, p: LevelPolicy, blockAligned: boolean):
  { resources: Map<string, WantedResource>; missingShards: { x: number; z: number }[] };

export interface Forecast { routeMetres: number; initialBytes: number; admittedBytes: number; peakBytes: number; turnovers: number; transitions: number }
export function forecastRoute(world: World, catalog: Catalog, shards: CatalogShard[], routeId: string, p: LevelPolicy, ceilingBytes: number, blockTarget: boolean): Forecast;
```

Rules. Shard distance and cell distance are Chebyshev, from the camera's shard and cell. `wantedLevels`: a shard is `cells` within `cellRadiusShards`, `shard` within `coarseRadiusShards`, else `root`; `detail[c]` when the cell is within `detailRadiusCells` (the detail ring always lies inside refined shards because 2 cells is less than one shard); `placements[c]` is `detail` in the detail ring, `coarse` when the cell's shard is within `coarseRadiusShards`, else `none`. `activeLevels`: a shard takes its wanted state when that is ready; otherwise its previous state when that is finer than the wanted one and still ready (a coarsening shard holds its cells until the coarser level is usable); otherwise the finest ready state coarser than the wanted one (`shard` before `root`). `cells` is ready only when all its cells' coarse terrain is ready and `shard` when its coarse layer is ready; a cell is detail only inside an active `cells` shard, when wanted and ready; a cell's placements are the wanted state if ready at it, else `coarse` if ready at it, else `none`. Readiness states are ordered `none` < `coarse` < `detail`: a cell is reported `detail` only when its last-LOD placements are ready too.

Wanted set: the root layer; the coarse layer of every shard within `coarseRadiusShards`; the coarse-layer terrain resources (heightfield and the terrain material's textures) of every cell in a shard within `cellRadiusShards`; the resources of the coarse-layer placements of every cell in a shard within `coarseRadiusShards`, textures at `baseLevelFor(d, coarseAssetTexels, blockAligned)`; the whole detail layer, room layers and sim heightfield of every cell in the detail ring, textures at level 0. A texture wanted at several levels is wanted at the finest.

- [ ] **Step 1: Write the failing tests**

```ts
// levels.test.ts, on the 1 km grid (32x32 cells, shards of 4)
it('camera in the middle', ...)        // camera (16,16): 25 detail cells; 9 shards 'cells', 40 'shard', 15 'root'; 784 cells with placements, 25 of them 'detail'
it('camera in a corner', ...)          // camera (0,0): 9 detail cells; 4 'cells', 12 'shard', 48 'root'
it('never names a cell outside the grid', ...)   // every camera cell of the grid: array lengths 64 and 1024, no throw
it('a shard refines only when all sixteen cells are ready', ...)   // 15 of 16 ready -> 'shard'; shard coarse not ready either -> 'root'
it('holds the previous level until the wanted one is ready', ...)  // previous 'cells', wanted 'shard', shard coarse not ready -> 'cells'
it('a cell refines to detail alone inside a refined shard', ...)
it('placements fall back to coarse, then to none', ...)
it('a texture wanted by a coarse and a detail placement is wanted at level 0', ...)   // mini-world shard
it('caps coarse asset textures', ...)  // a 1024 asset texture wanted only by coarse placements: baseLevel 2

// forecast.test.ts
it('forecasts the mini world', ...)    // deterministic numbers, snapshot in the test
it.skipIf(process.env.POF_TRIAL_WORLD !== '1')('rural-fast keeps at least five turnovers under levels-v1', ...)
  // forecastRoute(..., 'rural-fast', LEVELS_V1, 838_860_800, true).turnovers >= 5.0; logs initial, peak, admitted, turnovers, transitions
```

- [ ] **Step 2:** Run the two test files; they fail.
- [ ] **Step 3:** Implement `levels.ts` and `forecast.ts` (the forecast walks the route in 1 m steps like `routeDemand` and recomputes the wanted set at each cell change).
- [ ] **Step 4:** Run with `POF_TRIAL_WORLD=1`. **If turnovers are below 5.0, stop and report (D12).** Put the four logged figures in the commit message.
- [ ] **Step 5:** `npm run check:standard` passes. Update `docs/architecture/standard.md`. Commit.

---

### Task 4: Boundary version 2

The seam every later task builds against. After this task the Poof and PlayCanvas executors still pass the phase 1a probe through thin adaptations; the kernel is refused at init as a stale build until Task 14.

**Files:**
- Modify: `standard/packages/engine-render3d/src/resources.ts`, `changes.ts`, `world.ts`, `frame.ts`, `executor.ts`, `drawPlan.ts`, `resourceLedger.ts`, `mat4.ts`, `probeScene.ts`, `conformanceScene.ts`, `index.ts` and their tests
- Create: `standard/packages/engine-render3d/src/frustum.ts`, `shading.ts`; tests `test/frustum.test.ts`, `test/shading.test.ts`
- Modify (compile and keep the probe green only): `standard/packages/engine-exec-poof/src/**`, `engine-exec-playcanvas/src/pcExecutor.ts`, `engine-exec-wgpu/src/index.ts`, `engine-exec-cpu/src/index.ts`, `engine-trial/harness/conformance.ts`

**Interfaces:**
- Produces (all exported from `@pof-std/engine-render3d`):

```ts
export const BOUNDARY_VERSION = 2;

export type TextureTarget = 'bc7' | 'astc4x4' | 'etc2' | 'rgba8';
export const TEXTURE_ROLES = ['baseColor', 'normal', 'orm', 'emissive', 'light'] as const;
export type TextureRole = (typeof TEXTURE_ROLES)[number];
export type MeshLayout = 'pms1' | 'terrain';
export const LAYOUT_STRIDE: Record<MeshLayout, number> = { pms1: 24, terrain: 20 };

export interface MeshDecode { positionOffset: [number, number, number]; positionScale: [number, number, number]; uvOffset: [number, number]; uvScale: [number, number] }
export interface MeshLod { indices: Uint16Array | Uint32Array; /** first, count pairs; the same number of parts in every LOD. */ parts: Uint32Array }

export type ResourceCommand =
  | { op: 'createMesh'; id: number; layout: MeshLayout; vertices: Uint8Array; decode: MeshDecode; lods: MeshLod[] }
  | { op: 'createTexture'; id: number; target: TextureTarget; srgb: boolean; width: number; height: number; /** Level 0 of this texture first. */ levels: Uint8Array[] }
  | { op: 'createMaterial'; id: number; baseColor: [number, number, number, number]; /** Texture ids in TEXTURE_ROLES order, 0 for none. */ textures: [number, number, number, number, number];
      uv: [number, number, number, number] /* scale x, y, offset x, y */; wrap: 'repeat' | 'clamp'; vertexColor: 'none' | 'tint'; normalSpace: 'tangent' | 'world' | 'none' }
  | { op: 'release'; kind: 'mesh' | 'texture' | 'material'; id: number };

export function levelBytes(target: TextureTarget, width: number, height: number, level: number): number;
export function positionsOf(c: Extract<ResourceCommand, { op: 'createMesh' }>): Float32Array; // decoded xyz, for the reference and for tests

// changes.ts: WorldChangeBatch.create gains `parts: Uint32Array` (one per entry). Magic 'PWC2'.
// world.ts: RenderWorldView gains `parts`. boundsRadii is the radius of a sphere about the transform's translation.
// frame.ts: FrameRequest gains `debugRole?: TextureRole`. Magic 'PFR2'; flag bits 2..4 hold 0 (none) or 1 + the role's index.

export interface ExecutorInfo { executor: ExecutorId; api: GraphicsApi; adapter: string; features: string[]; textureTargets: TextureTarget[]; maxTextureSize: number }
export interface ResourceBytes { /* as before, plus: */ textureGpu?: number; textureCpu?: number }
export interface ExecutorStats { /* as before, plus: */ ignoredHandles: number; lastRenderError?: { frame: number; message: string } }
export type ResourceResult = { ok: true; seq: number } | { ok: false; reason: 'seq-gap' | 'unknown-id' | 'failed' | 'busy'; detail: string };
export interface Executor { /* as before, plus: */ forceLoss(): void }

// drawPlan.ts
export interface DrawGroup<M, T> { mesh: M; lod: number; part: number; material: T; materialId: number; first: number; rows: number[] }
export interface DrawPlan<M, T> { groups: DrawGroup<M, T>[]; instances: number; skipped: number; ignored: number }
export function planDraw<M, T>(view: RenderWorldView, f: FrameRequest, meshOf: (id: number) => { mesh: M; lods: number; parts: number } | undefined,
  materialOf: (id: number) => { material: T; ready: boolean } | undefined): DrawPlan<M, T>;

// mat4.ts
export function perspective(fovY: number, aspect: number, near: number, far: number): Float32Array; // depth 0 at near, 1 at far
export function lookTo(eye: readonly number[], forward: readonly number[], up: readonly number[]): Float32Array;
export function multiply(a: Float32Array, b: Float32Array): Float32Array;
// frustum.ts
export function sphereInFrustum(viewProjection: Float32Array, x: number, y: number, z: number, radius: number): boolean; // conservative: never false for a visible sphere
// shading.ts: the reference equations as plain functions over 0..255 values
export function srgbToLinear(v: number): number; export function linearToSrgb(v: number): number;
export function shade(texel: readonly number[] | undefined, factor: readonly number[], tint: readonly number[] | undefined): [number, number, number];
```

Contract text to add to `executor.ts` (every executor obeys it the same way):

- **Mesh.** `pms1`: position = `positionOffset + (q / 65535) * positionScale`, uv = `uvOffset + (q / 65535) * uvScale`, normal and tangent are signed normalised bytes, tangent w is the bitangent's sign (`bitangent = cross(normal, tangent.xyz) * w`), color0 is a linear multiplier. `terrain`: position and uv as stored; `decode` is ignored. A world row draws `parts[row]` of its mesh at the frame's LOD for its handle; a LOD past the mesh's last draws the last; a part the mesh does not have skips the row and counts it.
- **Rules of `commandViolation`.** `vertices.length` a non-zero multiple of the layout's stride; at least one LOD and one part; every LOD the same index width and part count; every part inside its index buffer with a count that is a multiple of 3; every index below the vertex count. Texture: sides at least 1; at least one level and no more than a full chain; every level exactly `levelBytes` long; on a block target both sides multiples of 4; sides at most `maxTextureSize`. Material: factor bytes 0..255, finite uv numbers.
- **Presence.** A row is drawn only when its mesh, its material and every texture the material names are held; otherwise it is skipped and counted. A locked handle that is not live is ignored and counted in `ignoredHandles`.
- **Replacement.** Creating a mesh, texture or material under a held id replaces it when the batch commits; until then, and after a refused batch, the old one is drawn. Releasing a texture a material still names is allowed and makes that material's rows skip.
- **One batch at a time.** `applyResources` while another call on the same executor has not settled answers `busy` and changes nothing.
- **Vertex stage.** `world = model * local`, then `clip = projection * view * world`, position invariant (D6).
- **Shading.** `shade()` of `shading.ts`, sampled with trilinear filtering, no anisotropy, the material's wrap, uv = `mesh uv * scale + offset`. With `debugRole`, the output is that role's stored texel bytes, or 255, 0, 255 where the material has no texture in that role.
- **Viewport.** A side of 0 or above `maxTextureSize`: `render` answers `drawn: false` with a `lastRenderError` containing `viewport`, `capture` rejects with a message containing `viewport`. Nothing is clamped.
- **Errors.** `lastRenderError` names the frame number it belongs to; an executor ties an asynchronous GPU error to the frame it submitted.
- **Loss.** `forceLoss()` loses the context or device (`WEBGL_lose_context`, `device.destroy()`); the Loss rules already in the contract then hold.

Scenes. `buildProbeScene` keeps its samples and is rebuilt on `pms1` meshes with one LOD and one part. `buildConformanceScene(textures)` takes `{ target, levelsOf(name: 'base' | 'normal' | 'orm' | 'emissive' | 'light' | 'quad16'): Uint8Array[] }` and `CONFORMANCE_STEPS` gains, after the existing eleven: `busy` (two overlapping `applyResources`: the second answers `busy`, the first succeeds), `refusal-order` (a batch with an invalid command before a release of an unknown id answers `failed`; with the order swapped, `unknown-id`), `lods-and-parts` (a two-LOD, two-part mesh: each LOD and part shows at its sample), `cull` (a back-facing quad leaves the background), `textured` (`quad16` on a quad: four samples within 6 of `shade()`), `roles` (one material with all five fixtures: each `debugRole` shows its bytes within 6, and a material without that role shows 255, 0, 255), `replace-texture` (two materials share a texture; it is replaced: both samples change), `failed-replace` (a replacement with a level one byte short answers `failed`; both samples are unchanged), `viewport-differs` (canvas 64, viewport 48 by 32: capture has that size and `render` presents it), `viewport-limit`, `forced-loss` (after `forceLoss`: `isLost`, `render` false, `capture` rejects with `lost`, `applyResources` `failed` with `lost`; then destroy, init, replay and the first sample matches again).

- [ ] **Step 1:** Write failing tests for the new codecs and rules: round trips of `PRS2`, `PWC2` and `PFR2` including a u16 and a u32 mesh, a five-level texture and a debug role; each `commandViolation` rule above by name; `planDraw` grouping by mesh, LOD, part and material, skipping a row whose texture is absent, counting an ignored handle; `sphereInFrustum` for a sphere inside, straddling each plane and outside; the little-endian host test of `changes.test.ts` replaced by one that can fail (the encoders take the host flag as a parameter in the test and throw when it is false); `shade` of (200, 60, 40) with factor white and no tint returns (200, 60, 40), and with tint (0.5, 0.5, 0.5) returns `linearToSrgb(srgbToLinear(v) * 0.5)` per channel.
- [ ] **Step 2:** Run `npx vitest run --config standard/vitest.config.ts packages/engine-render3d`; they fail.
- [ ] **Step 3:** Implement the types, codecs, `ResourceLedger` and `stageResources` for three resource kinds, `planDraw`, the matrix and frustum helpers, the scenes and the contract text.
- [ ] **Step 4:** Adapt the executors so the workspace compiles: read positions with `positionsOf`, honour `parts` and `lods` as 0, answer `failed` with detail `textures are not supported yet` for `createTexture`, add `forceLoss`, report `textureTargets: ['rgba8']` and a real `maxTextureSize`. Do not implement textures here. Mark the new conformance steps as not yet run for an executor that reports the feature `boundary-v1-drawing` (each executor reports it until its own task removes it).
- [ ] **Step 5:** `npm run check:standard` passes. With `POF_TRIAL_GPU=1`, the phase 1a probe tests of Poof and PlayCanvas pass; the kernel reports the stale build at init. Update the trial section of `docs/architecture/standard.md` (boundary version 2). Commit.

---

### Task 5: The CPU reference, version 2

**Files:**
- Create: `standard/packages/engine-exec-cpu/src/clip.ts`; test `test/clip.test.ts`
- Modify: `standard/packages/engine-exec-cpu/src/index.ts`, `raster.ts`, `test/conformance.test.ts`, `test/cpu.test.ts`, `test/contract.test.ts`

**Interfaces:**
- Consumes: boundary version 2, `planDraw`, `positionsOf`, `shade`.
- Produces: `createCpuExecutor()` unchanged in name. Features become `['opaque-triangles', 'flat-color', 'near-clip', 'back-face-cull', 'no-textures']`. `textureTargets` lists all four targets (it holds textures by id for the presence rule and never reads their bytes). Colour is the material's factor only; ids and depth are the reference.
- `clip.ts`: `export function clipTriangle(clip: Float32Array /* 3 x (x,y,z,w) */, out: Float32Array): number` clips against the near plane (`z >= 0` in clip space) before the perspective divide and returns 0, 1 or 2 triangles.

Rules: vertices are transformed in float64 from float32 inputs (`Math.fround` on the world position, as a GPU would hold it); triangles whose three vertices are outside one frustum plane are dropped; the near plane is clipped; back faces (clockwise on screen after projection) are dropped; depth and the top-left fill rule are unchanged.

- [ ] **Step 1: Write the failing tests**

```ts
// clip.test.ts
it('keeps a triangle in front of the near plane unchanged', ...)
it('drops a triangle behind it', ...)
it('one vertex behind gives two triangles; two behind give one', ...)   // new vertices lie on z = 0, attributes interpolated linearly in clip space
// cpu.test.ts
it('a ground quad passing under the camera fills the bottom rows', ...) // perspective, eye 1.7 m above a 100 m quad: bottom row all its id
it('culls a back-facing triangle', ...)
it('draws the LOD and part the frame names', ...)
it('skips a row whose material names an absent texture', ...)
// conformance.test.ts: every step of CONFORMANCE_STEPS passes in Node except viewport-differs presentation and the steps that need colour sampling of textures, which answer 'not-applicable: the reference holds no texels'
```

- [ ] **Step 2:** Run the package's tests; they fail.
- [ ] **Step 3:** Implement. Remove the feature `boundary-v1-drawing`.
- [ ] **Step 4:** Add a timing test (not an assertion on time): draw 2,000,000 small triangles at 320 by 180 and log the milliseconds; put the figure in the commit message so Task 11 can size the reference run.
- [ ] **Step 5:** `npm run check:standard` passes. Commit.

---

### Task 6: The coverage verifier

Written before the runtime, from the catalog's meaning alone.

**Files:**
- Create: `standard/packages/engine-stream/src/trace.ts` (types only), `standard/packages/engine-trial/src/coverage.ts`, `standard/packages/engine-trial/test/coverage.test.ts`
- Modify: `standard/packages/engine-stream/src/index.ts`

**Interfaces:**
- Produces:

```ts
// engine-stream/src/trace.ts
export type TerrainLevel = 'root' | 'shard' | 'cell-coarse' | 'cell-detail';
export type InstanceRecord =
  | { handle: number; entity: number; kind: 'terrain'; level: TerrainLevel; /** Shard for root and shard, cell for the cell levels. */ x: number; z: number; mesh: number; part: number; material: number }
  | { handle: number; entity: number; kind: 'placement'; cellX: number; cellZ: number; slot: number; slots: number; lods: number; meshSha: string; mesh: number; part: number; material: number };
export interface ResourceRecord { id: number; kind: 'mesh' | 'texture' | 'material'; sha256?: string; baseLevel?: number; textures?: number[] }
/** Everything live in the executor's world and resource maps after a tick, as the runtime believes it. */
export interface RuntimeTrace { revision: number; cameraCell: { x: number; z: number }; settled: boolean; instances: InstanceRecord[]; resources: ResourceRecord[] }

// engine-trial/src/coverage.ts
export interface CoverageProblem { rule: 'terrain-hole' | 'terrain-overlap' | 'placement-partial' | 'placement-duplicate' | 'placement-missing' | 'wrong-entity' | 'wrong-lod' | 'dependency' | 'draw-account'; detail: string }
export interface CoverageInput {
  world: World; catalog: Catalog; shards: CatalogShard[];
  radii: { detailCells: number; cellShards: number; coarseShards: number };
  trace: RuntimeTrace; frame: FrameRequest;
  /** What the executor counted for this frame. */
  stats: { instances: number; skippedInstances: number; ignoredHandles: number };
  culled: boolean;
}
export function verifyCoverage(i: CoverageInput): CoverageProblem[];
```

Rules it checks, without importing `engine-world/src/levels.ts` or anything of the runtime but `trace.ts`:

1. Every cell of the grid is covered by exactly one terrain instance that is in the frame's list or was culled: a `root` instance covers its shard's sixteen cells, as does a `shard` instance; a cell instance covers its cell. None: `terrain-hole`. Two: `terrain-overlap`. With `culled: false` every covering instance must be in the list.
2. Every placement of the catalog that has any live instance has exactly one instance per material slot (`placement-partial`, `placement-duplicate`), and its entity id equals the catalog's (`wrong-entity`).
3. When `trace.settled`: the terrain level of every cell and the LOD of every placement equal what the radii require, computed here from distances (`wrong-lod`, `placement-missing`); every catalog placement of a cell in a shard within `coarseShards` has its instances.
4. Every instance's mesh and material, and every texture its material names, is in `trace.resources` (`dependency`).
5. `stats.skippedInstances` and `stats.ignoredHandles` are 0 and `stats.instances` equals the list's length (`draw-account`).

- [ ] **Step 1:** Write failing tests on a hand-built 8 by 8 cell world of 2 by 2-cell shards with radii (1, 1, 2): a correct trace passes; removing one cell-detail instance gives `terrain-hole`; adding the shard instance beside its cells gives `terrain-overlap`; dropping one slot of a three-slot placement gives `placement-partial`; a settled trace with a coarse LOD in the detail ring gives `wrong-lod`; a material naming a texture not in `resources` gives `dependency`; `ignoredHandles: 1` gives `draw-account`.
- [ ] **Step 2:** Run `npx vitest run --config standard/vitest.config.ts packages/engine-trial/test/coverage.test.ts`; it fails.
- [ ] **Step 3:** Implement. Add a test that reads `coverage.ts` and fails if it imports `levels` or any `engine-stream` module other than `trace.ts`.
- [ ] **Step 4:** `npm run check:standard` passes. Commit.

---

### Task 7: The decode path

**Files:**
- Create: `standard/packages/engine-stream/src/targets.ts`, `codec.ts`, `decodeService.ts`, `decodeWorker.ts`, `chunks.ts`, `testing.ts`; tests `test/codec.test.ts`, `test/decodeService.test.ts`, `test/chunks.test.ts`
- Modify: `standard/packages/engine-stream/src/index.ts`, `package.json` (dependencies `three`, `meshoptimizer`, `@pof-std/engine-world`, `@pof-std/engine-render3d`, `@pof-std/contracts`)

**Interfaces:**
- Consumes: `baseLevelFor`, `suffixRange`, `levelSize`, `canonicalVertices`, `buildTerrainMesh`, `decodePms1`, `decodePhf1`, `limitsFor`, the boundary's `ResourceCommand`.
- Produces:

```ts
// targets.ts
export const TARGET_ORDER: readonly TextureTarget[] = ['bc7', 'astc4x4', 'etc2', 'rgba8'];
export const BASIS_FORMAT: Record<TextureTarget, number> = { etc2: 1, bc7: 6, astc4x4: 10, rgba8: 13 };
export function commonTarget(mandatory: readonly (readonly TextureTarget[])[]): TextureTarget;          // first of TARGET_ORDER every list holds; rgba8 is always held

// codec.ts
export interface TextureCodec {
  inflate(level: Uint8Array, supercompression: 'none' | 'zstd', uncompressedBytes: number): Uint8Array;
  transcode(uastc: Uint8Array, width: number, height: number, target: TextureTarget): Uint8Array;
}
export interface CodecBinaries { basisScript: string; basisWasm: Uint8Array }
export function createTextureCodec(b: CodecBinaries): Promise<TextureCodec>;

// decodeService.ts
export interface DecodedTexture { levels: Uint8Array[]; width: number; height: number; ms: { inflate: number; transcode: number } }
export interface DecodedMeshes { command: Omit<Extract<ResourceCommand, { op: 'createMesh' }>, 'id'>; radius: number; ms: number }
export interface DecodeService {
  /** `range` holds the bytes of levels base..last (suffixRange) or the whole blob. */
  texture(range: Uint8Array, whole: boolean, d: TextureResource, base: number, target: TextureTarget): Promise<DecodedTexture>;
  mesh(blob: Uint8Array, d: MeshResource): Promise<DecodedMeshes>;
  terrain(blob: Uint8Array, d: HeightfieldResource, o: { stride: number; skirtMetres: number; partCells?: number }): Promise<DecodedMeshes>;
  close(): void;
}
export function createDecodeService(codec: TextureCodec): DecodeService;       // in process (Node tests, the reference run)
export function connectDecodeWorker(worker: Worker): DecodeService;            // same answers; buffers are transferred both ways
// decodeWorker.ts: the worker's entry; receives the two codec binaries in its first message.

// chunks.ts: the hand-off (D15)
export interface ChunkRequest { kind: 'pof.chunk-request'; id: number; sha256: string; range?: { offset: number; bytes: number; levels: { offset: number; bytes: number; sha256: string }[] } }
export type ChunkReply = { kind: 'pof.chunk-reply'; id: number; ok: true; bytes: ArrayBuffer } | { kind: 'pof.chunk-reply'; id: number; ok: false; reason: 'missing' | 'hash' | 'range'; detail: string };
export interface ChunkSource { get(sha256: string, range?: ChunkRequest['range']): Promise<Uint8Array> }  // rejects with the reply's reason
export function isChunkRequest(v: unknown): v is ChunkRequest;
export function isChunkReply(v: unknown): v is ChunkReply;
```

The Basis call is `basis.transcodeUASTCImage(format, out, outBlocksOrPixels, uastc, blocksX, blocksY, width, height, 0, 0, uastc.length, 0, false, false, 0, 0, -1, -1)`, with `outBlocksOrPixels` the block count on a block target and the pixel count on `rgba8` (verified when this plan was written: byte-identical to the `KTX2File` path for all four targets; Astra repeated it over 944 level and target pairs). zstd is three's `ZSTDDecoder` (`init()`, `decode(bytes, uncompressedSize)`). `testing.ts` exports `fakeCodec()` (returns zero bytes of the right length) and `memoryChunks(blobs: Map<string, Uint8Array>)`.

- [ ] **Step 1: Write the failing tests**

```ts
// codec.test.ts (Node; loads three's two files from node_modules)
it('a level transcoded alone equals the container path', ...) // every level of quad16 and base, all four targets, against engine-cook's loadTranscoder for bc7 and rgba8
it('inflate refuses a level whose inflated size is wrong', ...)
// decodeService.test.ts
it('decodes a suffix into a smaller texture', ...)            // quad16 base 1: width 8, 4 levels, each levelBytes long
it('refuses a base level that is not block aligned', ...)     // a descriptor of 1296 at base 3 on bc7: rejects naming the level
it('builds a pms1 mesh command with every LOD and one part per slot', ...)   // mini-world building: lods and parts equal the header's ranges, u16 indices stay u16
it('builds a terrain command with a skirt', ...)              // mini-world cell heightfield, stride 4, 4 m
it('reports inflate and transcode time separately', ...)
// chunks.test.ts
it('guards the two message shapes', ...)                      // extra keys, wrong kind, negative offset refused
it('memoryChunks serves a range and refuses a wrong hash', ...)
```

- [ ] **Step 2:** Run `npx vitest run --config standard/vitest.config.ts packages/engine-stream`; they fail.
- [ ] **Step 3:** Implement. The worker entry must import nothing that touches `document` or `window`.
- [ ] **Step 4:** `npm run check:standard` passes (the worker itself is exercised in a browser in Task 10). Commit.

---

### Task 8: The memory ledger and residency

**Files:**
- Create: `standard/packages/engine-stream/src/memoryLedger.ts`, `residency.ts`; tests `test/memoryLedger.test.ts`, `test/residency.test.ts`
- Modify: `standard/packages/engine-stream/src/index.ts`

**Interfaces:**
- Produces:

```ts
// memoryLedger.ts
export type ByteClass = 'compressed' | 'scratch' | 'decoded' | 'gpu' | 'cpuRetained';
export type Bytes = Partial<Record<ByteClass, number>>;
export interface LedgerCounters { firstAdmissions: number; repeatedAdmissions: number; wastedBytes: number; recoveryBytes: number; refusedAtCeiling: number }
export interface MemoryLedger {
  /** Reserves the peak of one resource generation. undefined when it would pass ceilingBytes - headroomBytes (a replacement may use the headroom). */
  reserve(key: string, peak: Bytes, o?: { replaces?: string }): Reservation | undefined;
  total(): number; byClass(): Record<ByteClass, number>; peak(): number;
  live(): { key: string; bytes: Bytes; state: string }[];
  counters(): LedgerCounters;
}
export interface Reservation {
  readonly key: string;
  /** Moves bytes between classes as work proceeds, never above the reserved peak (throws RangeError if it would). */
  hold(now: Bytes): void;
  /** Ends this generation: everything it holds is released. Safe to call twice. */
  release(why: 'retired' | 'cancelled' | 'failed' | 'lost'): void;
}
export function createMemoryLedger(o: { ceilingBytes: number; headroomBytes: number }): MemoryLedger;

// residency.ts
export type ResidencyState = 'requested' | 'reserved' | 'fetching' | 'decoding' | 'staged' | 'uploaded' | 'usable' | 'retiring' | 'released';
export interface Generation { key: string; sha256: string; baseLevel: number; state: ResidencyState; generation: number; worldRevision: number; deviceGeneration: number; readyAtTick?: number }
export interface Residency {
  /** Sets what is wanted now. Starts nothing by itself; returns the keys newly wanted and those no longer wanted. */
  want(wanted: ReadonlyMap<string, { baseLevel: number }>): { added: string[]; dropped: string[] };
  /** A resource or level in use by something drawn may not retire. */
  pin(keys: Iterable<string>): void;
  generationOf(key: string): Generation | undefined;
  /** Moves a generation along; refuses a transition the state machine does not have (throws) and ignores one whose generation number is stale (returns false). */
  advance(key: string, generation: number, to: ResidencyState): boolean;
  usable(key: string): boolean;
  /** Generations that may start now, in priority order, at most `limit`. */
  next(limit: number): Generation[];
  /** Unwanted, unpinned, usable generations, oldest first. */
  retirable(): Generation[];
}
export function createResidency(o: { deviceGeneration(): number }): Residency;
```

Rules (Astra's list, each with a test): reserve before fetching; one owner per allocation, so bytes moved from the decode worker to the executor are counted once; a resource is keyed by sha256 and by representation (base level and target), and competing level demands resolve to the finest; a replacement reserves old plus new and the old stays `usable` until the new is; work that finishes for a stale generation, world revision or device generation is dropped and its reservation released as `cancelled` or `lost`, its bytes added to `wastedBytes`; every refusal and failure releases; `headroomBytes` is kept free so a replacement can always make progress; a `retiring` GPU allocation still counts until the executor has confirmed the release. Priority in `next`: root, then shard coarse, then cell coarse terrain, then placements, then detail, nearer the camera first within a class.

- [ ] **Step 1:** Write failing tests, one per rule above by name, plus: `reserve` returns undefined at the ceiling and counts `refusedAtCeiling`; `hold` above the peak throws; releasing twice changes nothing; after any sequence of advance and release calls generated from a seeded script of 2,000 steps, `total()` equals the sum of `live()` and is never negative; an admission of a sha256 seen before counts as `repeatedAdmissions`, a first one as `firstAdmissions`.
- [ ] **Step 2:** Run the two test files; they fail.
- [ ] **Step 3:** Implement both modules. No timers and no promises inside: callers drive them.
- [ ] **Step 4:** `npm run check:standard` passes. Commit.

---

### Task 9: The runtime

**Files:**
- Create: `standard/packages/engine-stream/src/binder.ts`, `planner.ts`, `runtime.ts`; tests `test/binder.test.ts`, `test/planner.test.ts`, `test/runtime.test.ts`, `test/lateArrival.test.ts`
- Modify: `standard/packages/engine-stream/src/index.ts`, `testing.ts` (`syntheticWorld`, `scriptedChunks`, `failingExecutor`, `LATE_ARRIVAL_SCRIPT`)

**Interfaces:**
- Consumes: Tasks 2 to 8, the `Executor` interface, `createHandlePool`, `sphereInFrustum`, `perspective`, `lookTo`.
- Produces:

```ts
export interface CameraPose { x: number; y: number; z: number; yaw: number; pitch: number; fovY: number; near: number; far: number }
export interface RuntimeOptions {
  world: World; catalog: Catalog;
  shards: { load(sx: number, sz: number): Promise<CatalogShard> };
  chunks: ChunkSource; decode: DecodeService; executor: Executor;
  target: TextureTarget; policy: LevelPolicy; ledger: MemoryLedger;
  /** Upload budget per tick in bytes; default 33_554_432. */
  uploadBytesPerTick?: number;
  /** Requests in flight at once; default 8. */
  concurrency?: number;
}
export interface TickReport { tick: number; settled: boolean; pending: number; batches: number; uploadedBytes: number; revision: number;
  ms: { fetchDecode: number; delivery: number; upload: number } }
export interface RuntimeStats { resident: { triangles: number; instances: number }; submitted: { triangles: number; instances: number; drawGroups: number }; ledger: ReturnType<MemoryLedger['byClass']>; counters: LedgerCounters; fallbackCells: number }
export interface WorldRuntime {
  setCamera(c: CameraPose): void;
  /** One step: take finished work, send at most one resource batch within the upload budget and one world batch, retire what may retire. Never throws for a failed request; the failure is retried on a later tick and counted. */
  tick(): Promise<TickReport>;
  /** Ticks until settled; rejects after maxTicks (default 2000) naming what is still pending. */
  settle(maxTicks?: number): Promise<TickReport>;
  /** The locked frame for the current camera: frustum-culled, LODs chosen. */
  frame(viewport: { width: number; height: number }, o?: { cull?: boolean; debugRole?: TextureRole }): FrameRequest;
  trace(): RuntimeTrace;
  stats(): RuntimeStats;
  /** Drops the camera, retires everything, and resolves when the ledger holds nothing. */
  releaseAll(): Promise<void>;
  /** After a loss: forgets what the executor held, so a caller can destroy, init and tick again. */
  deviceLost(): void;
}
export function createWorldRuntime(o: RuntimeOptions): WorldRuntime;
export function bootstrapResources(world: World, catalog: Catalog, spawnShard: CatalogShard, blockAligned: boolean): { resources: Map<string, WantedResource>; bytes: number };
```

Behaviour. `settled` means every wanted resource is `usable`, the active levels equal the wanted levels, and nothing is in flight. The binder allocates boundary ids and handles deterministically (sorted by sha256, then by layer, entity and slot), creates one terrain mesh per terrain layer (root with `partCells: 64` and no skirt, shard coarse without skirt, cell coarse at stride 4 and cell detail at stride 1 with `policy.skirtMetres`), one `pms1` mesh per mesh blob, one material per distinct material entry, and one world instance per terrain piece and per placement slot. A terrain instance's transform is a translation to its frame's minimum corner; a placement's is its `t`, `r`, `s`. A placement whose coarse and detail entries disagree on transform or slot count is not bound and is reported in `tick()`'s result as a problem. World changes follow `activeLevels`: an instance exists exactly while its representation is active (D9), a cell's placements are created in one batch. The planner sets a placement's LOD to its detail entry's `lod` when the cell's placements are active at `detail`, else to its coarse entry's. `bootstrapResources` is the root layer with terrain textures capped at 260 texels plus the spawn cell's sim heightfield, coarse terrain and coarse placements with asset textures capped at 256.

`syntheticWorld({ cells, shardCells })` builds an in-memory world, catalog, shards and blobs (flat heightfields with one step, one two-slot two-LOD mesh, fake textures) that the fake codec can serve. `scriptedChunks(inner, script)` delays, reorders and fails replies by tick. `LATE_ARRIVAL_SCRIPT` is the sequence of D16(c), as data: (1) settle at the start cell; (2) move one cell and hold the new detail textures for 3 ticks; (3) cross a shard border with the sixteen cell-coarse replies in reverse order and one held 10 ticks; (4) move forward and straight back before the replies arrive; (5) refuse one resource batch at the executor (`failingExecutor`); (6) teleport to the far corner. After each step: settle.

- [ ] **Step 1: Write the failing tests** (Node, CPU executor, fake codec unless stated)

```ts
// binder.test.ts
it('allocates the same ids and handles for the same world twice', ...)
it('one instance per placement slot, sharing the entity id', ...)
it('refuses to bind a placement whose two entries disagree', ...)
// planner.test.ts
it('culls instances outside the frustum and keeps the rest in a stable order', ...)
it('chooses LOD 0 in the detail ring and the last LOD outside', ...)
// runtime.test.ts
it('settles the mini world and the coverage verifier finds nothing', ...)       // real mini-world blobs, real codec, policy radii (0, 0, 0) and (1, 1, 1)
it('the capture of the settled mini world has no background pixel below the horizon', ...)
it('walks the synthetic world edge to edge: every settled frame passes verifyCoverage', ...)
it('ledger gpu bytes equal the executor\'s meshGpu + textureGpu after every settle', ...)
it('never exceeds the ceiling and counts a refusal when it would', ...)          // a ceiling just above the peak wanted set
it('releaseAll leaves no live reservation and the executor holds no resource', ...)
it('a second traversal does not raise the ledger peak', ...)
it('bootstrapResources of the mini world lists the root and the spawn cell only', ...)
it('after deviceLost, destroy, init and settle, the same capture comes back', ...)
// lateArrival.test.ts
it('LATE_ARRIVAL_SCRIPT: every tick passes verifyCoverage with culled: false', ...)  // on syntheticWorld({ cells: 16, shardCells: 4 }) with radii (1, 1, 2)
it('a shard shows its parent until all sixteen children are ready', ...)
it('a cancelled request releases its reservation and counts wasted bytes', ...)
it('a refused batch is retried and nothing is left half applied', ...)
it('a teleport shows the root everywhere it has nothing better, at once', ...)
```

- [ ] **Step 2:** Run `npx vitest run --config standard/vitest.config.ts packages/engine-stream`; the four files fail.
- [ ] **Step 3:** Implement the binder, planner and runtime. The runtime contains no timer; `tick()` awaits only work that has already been started.
- [ ] **Step 4:** `npm run check:standard` passes. Update `docs/architecture/standard.md` (the `engine-stream` row and a "How a cooked world is drawn" paragraph: policy, hand-off, decode, ledger, boundary). Commit.

---

### Task 10: The harness: hand-off, world page, decode worker, capability probe

Proved with the CPU executor in a real browser, before any GPU executor is touched.

**Files:**
- Create: `standard/packages/engine-trial/harness/chunkHost.ts`, `world.html`, `world.ts`; `standard/packages/engine-trial/test/worldHarness.test.ts`
- Modify: `standard/packages/engine-trial/harness/host.ts`, `conformance.ts`, `env.ts`, `frame.ts`; `src/server.ts` (routes `/world/` and `/codec/`), `src/report.ts` (`EnvProbe.textureTargets`)

**Interfaces:**
- Consumes: `createWorldRuntime`, `connectDecodeWorker`, `ChunkRequest`, `ChunkReply`, `commonTarget`, the conformance scene.
- Produces:
  - Server: `startTrialServer({ worldDir?: string })`. `/world/<path>` serves `world.json`, `catalog.json`, `shards/*.json`, `blobs/**` and `.refs/**` of `worldDir` to the host page only, with `Range` support; `/codec/basis_transcoder.js`, `/codec/basis_transcoder.wasm` serve three's two files.
  - `chunkHost.ts`: `export function serveChunks(frame: Window, baseUrl: string): { requests: number; bytes: number; refused: number }` answers `ChunkRequest`s from the frame with one HTTP request each (a `Range` header for a range), verifies sha256 with `crypto.subtle` (the whole blob, or each level of a range) and transfers the buffer.
  - `world.ts` (the frame): query `executor`, `api`, `mode=views|route|late|timed|conformance`, `world=mini|trial`, `target=<TextureTarget>|auto`. It exposes one function the later tasks call: `export async function openWorld(q: URLSearchParams): Promise<{ runtime: WorldRuntime; executor: Executor; info: ExecutorInfo; target: TextureTarget; chunks: ChunkSource; close(): void }>`. The decode worker is a Blob worker created from the bundled `decodeWorker.ts`.
  - `env.ts`: a probe of raw WebGL2 extensions (`EXT_texture_compression_bptc`, `WEBGL_compressed_texture_astc`, `WEBGL_compressed_texture_etc`) and WebGPU adapter features (`texture-compression-bc`, `-astc`, `-etc2`), independent of any executor, reported as `textureTargets: { webgl2: TextureTarget[]; webgpu: TextureTarget[] | 'no-adapter' }` per browser.
  - `conformance.ts`: runs the steps added in Task 4, getting fixture bytes from the decode worker.

- [ ] **Step 1:** Write `worldHarness.test.ts` (headless Playwright Chromium on SwiftShader, as `harness.test.ts` does): the host answers a chunk request for a mini-world blob and the frame receives the right bytes; a tampered blob is refused with `hash`; a ranged request returns exactly the range; a message from any window but the frame is ignored; `mode=views&world=mini&executor=cpu` settles and posts a capture whose ids equal the Node reference's for the same pose; `mode=late&world=mini&executor=cpu` posts zero coverage problems; the decode worker's answers equal the in-process service's for `quad16` on all four targets; the frame's origin is `null`.
- [ ] **Step 2:** Run it; it fails.
- [ ] **Step 3:** Implement the server routes, the chunk host, the world page and the probe.
- [ ] **Step 4:** The test file passes on headless SwiftShader Chromium, inside the gate. `npm run check:standard` passes and has not grown by more than 15 s; if it has, move the slowest case behind `POF_TRIAL_GPU=1` and say so.
- [ ] **Step 5:** Update `docs/architecture/standard.md` (the harness paragraph). Commit.

---

### Task 11: Views, references and comparison

**Files:**
- Create: `standard/packages/engine-trial/src/views.ts`, `references.ts`, `compare.ts`; `standard/trials/phase2/outdoor-views.json`, `standard/trials/phase2/thresholds.json`; tests `test/compare.test.ts`, `test/views.test.ts`, `test/references.test.ts`
- Modify: `standard/packages/engine-trial/src/cli.ts` (`phase2 views`, `phase2 refs`)

**Interfaces:**
- Produces:

```ts
// views.ts
export const REFERENCE_SIZE = { width: 320, height: 180 } as const;
export const CAMERA = { fovY: (70 * Math.PI) / 180, near: 0.5, far: 2048, eyeHeight: 1.7, obliqueUp: 25, obliqueBack: 25, obliquePitch: -Math.PI / 6 } as const;
export interface NamedView { id: string; pose: CameraPose }
export function outdoorViews(world: World, ground: (x: number, z: number) => number): NamedView[];
export function routePoses(world: World, routeId: string, ground: (x: number, z: number) => number): { transition: number; cell: { x: number; z: number }; pose: CameraPose }[];

// compare.ts
export interface Thresholds { idDiffMax: number; interiorDiffMax: number; largestRegionMax: number; missingEntityMinPixels: number; depthAbsMetres: number; depthRel: number; depthQuantile: number; frozen: boolean }
export interface Comparison { pixels: number; idDiff: number; interiorDiff: number; largestRegion: number; missingEntities: number[]; extraEntities: number[]; depthOver: number; pass: boolean; why: string[] }
export function linearDepth(z: number, near: number, far: number): number;   // metres along the view axis: near * far / (far - z * (far - near))
export function compareCapture(reference: Capture, got: Capture, camera: { near: number; far: number }, t: Thresholds): Comparison;

// references.ts (Node)
export interface ReferenceIndex { catalogSha256: string; policy: string; size: { width: number; height: number }; entries: { id: string; file: string; sha256: string; pose: CameraPose; submitted: { instances: number; triangles: number }; drawHash: string }[] }
export function writeReferences(o: { worldDir: string; policy: LevelPolicy; target: TextureTarget; what: 'views' | 'route'; transitions?: number }): Promise<ReferenceIndex>;
```

The twelve views: `spawn-eye`; an eye view and an oblique view at each of the teleports `town-centre`, `bridge-west`, `cliff-top`, `far-corner`; and eye views at 25 %, 50 % and 75 % of `rural-fast`'s length looking along it. Eye: `eyeHeight` above `groundHeightAt`, the teleport's yaw, pitch 0. Oblique: `obliqueUp` above and `obliqueBack` behind the eye, pitch `obliquePitch`. `routePoses` yields one pose per cell change of the route walked in 1 m steps, at the first step inside the new cell, looking along the route.

Starting thresholds (`thresholds.json`, `"frozen": false` until Task 16): `idDiffMax` 0.005; `interiorDiffMax` 0.0005 (pixels at least 2 pixels from any id boundary of the reference); `largestRegionMax` 12 (8-connected pixels that differ); `missingEntityMinPixels` 16; depth on pixels whose ids match and are not background: at least `depthQuantile` 0.999 of them within `max(depthAbsMetres 0.02, depthRel 0.002 * d)` of the reference's linear depth `d`.

A reference is the CPU executor's capture of the frame the runtime plans after `settle()`, run in Node with the disk as `ChunkSource`. Files: `<worldDir>/.refs/<policy>/<id>.bin` (ids as u32 then depth as f32, row 0 first) and `index.json`. `drawHash` is the sha256 of the frame's entity ids and LODs in list order (handles are not compared).

- [ ] **Step 1:** Write failing tests: `compareCapture` of a capture with itself passes with all zeros; a 5 by 5 block of wrong ids in the interior fails on `largestRegion` and `interiorDiff` although `idDiff` is under 0.5 %; a one-pixel shift along a silhouette passes; an entity with 20 reference pixels and none in the capture is listed missing; a depth 1 % off on 1 % of matching pixels fails; background pixels are not compared for depth. `outdoorViews` of the mini world returns the ids in the stated order with poses above the ground. `writeReferences` on the mini world writes files whose hashes match the index, twice with identical bytes.
- [ ] **Step 2:** Run the three test files; they fail.
- [ ] **Step 3:** Implement. `phase2 views` writes `outdoor-views.json` from the cooked world (committed); `phase2 refs` writes the twelve view references and the first 100 `rural-fast` transitions and prints the index path and the time taken.
- [ ] **Step 4:** With `POF_TRIAL_WORLD=1`, run both commands on `trial-1km`. Run `verifyCoverage` on all 112 planned frames; expected: no problem. Commit `outdoor-views.json`, `thresholds.json` and the code, with the reference run's time and the largest submitted triangle count in the commit message.

---

### Task 12: The Poof executor, version 2 (WebGL2 and WebGPU)

**Files:**
- Create: `standard/packages/engine-exec-poof/src/textures.ts`; `standard/packages/engine-trial/test/poofWorld.test.ts`
- Modify: `standard/packages/engine-exec-poof/src/gl/glExecutor.ts`, `gl/shaders.ts`, `gpu/gpuExecutor.ts`, `gpu/shaders.ts`, `gpu/targets.ts`, `drawGroups.ts`, `index.ts`, `test/*.ts`

**Interfaces:**
- Consumes: boundary version 2, `planDraw`, `stageResources`. It may not import `engine-stream`.
- Produces: `createPoofExecutor()` unchanged in name. `textures.ts` holds the backend's own format table: WebGL2 `bc7` 0x8E8C and sRGB 0x8E8D (`EXT_texture_compression_bptc`), `astc4x4` 0x93B0 and 0x93D0 (`WEBGL_compressed_texture_astc`), `etc2` 0x9278 and 0x9279 (`WEBGL_compressed_texture_etc`), `rgba8` 0x8058 and 0x8C43; WebGPU `bc7-rgba-unorm` (`texture-compression-bc`), `astc-4x4-unorm` (`texture-compression-astc`), `etc2-rgba8unorm` (`texture-compression-etc2`), `rgba8unorm`, each with its `-srgb` form. It reports a target only when the extension or feature is present.

Requirements: both layouts with one pipeline each per pass; LODs and parts; back-face culling; the vertex stage of D6 with an invariant position; compressed and `rgba8` textures with every level uploaded and the sRGB format when `srgb`; a sampler per wrap; the shading rule and `debugRole`; `textureGpu` equal to the sum of the level bytes it holds and `meshGpu` equal to vertex plus index bytes; `busy`; the viewport rule; `forceLoss`; the WebGPU device requests each compressed feature the adapter offers. Carried gaps closed here: a rejected `popErrorScope` that is not a loss is reported in `lastRenderError`; a throw between push and pop leaves no scope pushed; a failed WebGL2 init deletes what it created.

- [ ] **Step 1:** Write `poofWorld.test.ts` (`POF_TRIAL_GPU=1`, Chrome): for `webgl2` and `webgpu`, `mode=conformance` passes every step; `mode=views&world=mini` passes `compareCapture` against the Node reference with the starting thresholds; `mode=late&world=mini` posts zero coverage problems; the phase 1a probe still passes. Add unit tests for the texture table and the draw groups.
- [ ] **Step 2:** Run it; it fails at the first new conformance step.
- [ ] **Step 3:** Implement. Remove the feature `boundary-v1-drawing`.
- [ ] **Step 4:** The test file passes on both APIs; `npm run check:standard` passes. Commit.

---

### Task 13: The PlayCanvas executor, version 2

**Files:**
- Create: `standard/packages/engine-trial/test/playcanvasWorld.test.ts`
- Modify: `standard/packages/engine-exec-playcanvas/src/pcExecutor.ts`, `pcShim.ts`, `shaders.ts`, `targets.ts`, `index.ts`, `test/shim.test.ts`, `test/init.test.ts`

**Interfaces:**
- Produces: `createPlayCanvasExecutor(o?: { releaseSources?: boolean })`. Features gain `release-sources` when on.

Requirements: the same list as Task 12, through PlayCanvas's public API wherever one exists: textures as `Texture` with `levels` and the compressed pixel formats (`PIXELFORMAT_BC7` 67, `_BC7_SRGBA` 68, `_ASTC_4x4` 28, `_ASTC_4x4_SRGB` 63, `_ETC2_RGBA` 23, `_ETC2_SRGBA` 62, `_RGBA8`, `_SRGBA8` 20); meshes in PMS1's canonical layout through `VertexFormat` with normalised integer elements, without expanding vertices (if PlayCanvas forces an expansion, do it, report `meshCpu` honestly and say so in the report). `textureCpu` and `meshCpu` report what the library still holds. With `releaseSources`, texture sources are released after upload through the shim (`setReleaseSourceAfterUpload` or `releaseSources`, both internal in 2.25.0); each new internal is listed in `pcShim.ts` with its reason and risk, and `shim.test.ts` still proves no internal is touched outside the shim. Carried gap: `libraryGpu` is re-read after a loss and documented as including the uniform-buffer pool.

- [ ] **Step 1:** Write `playcanvasWorld.test.ts` with the same four cases as Task 12 for both APIs, plus: with `releaseSources: true`, after the mini world settles `textureCpu` is 0 and the views still pass; without it `textureCpu` equals `textureGpu`.
- [ ] **Step 2:** Run it; it fails.
- [ ] **Step 3:** Implement. Remove the feature `boundary-v1-drawing`.
- [ ] **Step 4:** The test file passes on both APIs; `npm run check:standard` passes. Commit.

---

### Task 14: The kernel, version 2

**Files:**
- Create: `standard/kernels/poof-kernel/src/textures.rs`; `standard/packages/engine-trial/test/wgpuWorld.test.ts`
- Modify: `standard/kernels/poof-kernel/src/codec.rs`, `world.rs`, `render.rs`, `lib.rs`, `tests/codec.rs`, `build.mjs`; `standard/packages/engine-exec-wgpu/src/index.ts`, `test/adapter.test.ts`

Requirements: decode `PRS2`, `PWC2` and `PFR2` with the same refusals as TypeScript, in the same order (carried gap: an unknown id is answered before `failed`, and an encoding exception names its real reason); the same list as Task 12; request `TEXTURE_COMPRESSION_BC`, `_ASTC` and `_ETC2` when the adapter offers them and report only what the device granted; the viewport rule instead of clamping; `forceLoss`; `wasmMemory`, and a new stat feature string `copy-bytes:<n>` giving the bytes copied into WebAssembly memory by the last resource batch. `npm run trial:kernel` rebuilds and rewrites `pkg/size.json`.

- [ ] **Step 1:** Write `cargo test` cases for the three decoders (round trips produced by the TypeScript encoders, committed as hex fixtures under `tests/`, and one refusal per reason) and `wgpuWorld.test.ts` with the four cases of Task 12 for `webgpu` (must pass) and `webgl2` (attempted; a failure is written to the test's output as a finding and does not fail the task).
- [ ] **Step 2:** Run `cargo test` in the kernel folder and the browser test; they fail.
- [ ] **Step 3:** Implement and rebuild.
- [ ] **Step 4:** `cargo test` passes; the WebGPU cases pass; `npm run check:standard` passes. Record `size.json` (both builds) in the commit message. Commit.

---

### Task 15: The phase 2 run and its report

**Files:**
- Create: `standard/packages/engine-trial/src/phase2Run.ts`, `phase2Report.ts`, `sizes.ts`; tests `test/phase2Report.test.ts`, `test/sizes.test.ts`
- Modify: `standard/packages/engine-trial/src/cli.ts`, `harness/world.ts`

**Interfaces:**
- Produces: `npm run trial:phase2 -- run [--headed] [--only executor=<id>] [--browsers a,b] [--passes n]`, `-- sizes`, `-- views`, `-- refs`. A full run writes `standard/trials/evidence/phase2-static.json` and `.md`; a filtered run writes `.partial` files and no verdict. The report type `Phase2Report` (format string `pof.trial-phase2/1`, typed in `phase2Report.ts`) holds the OS, and per browser its version and the adapter it reports, as phase 1a recorded them; and per cell (browser, API, executor, configuration): the texture target and whether it is the common one; the twelve view comparisons; per settled pass the per-transition comparison, coverage problems, ledger peak by class, executor bytes, `drawHash` equality with the reference, and the three timed boundaries of D2; the late-arrival result per tick; the timed traversal (frame time p50, p95, p99, frames over 100 ms with the tick's upload and batch counts, cells shown from a parent and for how many frames); resident and submitted triangles and draw groups at their maximum, beside both envelopes' ceilings; and whether releasing everything left zero live reservations and zero executor resources.

`phaseCheck(report)` passes when, for every required cell (executors 1 and 2 on WebGL2 and WebGPU in Chrome and Firefox; executor 3 on WebGPU in Chrome and Firefox): all twelve views pass; both settled passes have no coverage problem, no failed comparison, no ledger total above 838,860,800 bytes and an executor content high-water mark in pass 2 no more than 2 % above pass 1; the late-arrival sequence has no coverage problem and ends with zero live reservations; release leaves nothing. SwiftShader cells and executor 3 on WebGL2 are findings. PlayCanvas with `releaseSources` runs the settled route in Chrome on both APIs and is reported, not required.

`sizes` builds one vite production bundle per executor (entry: the executor plus `engine-stream`'s runtime), and reports raw and Brotli bytes of each bundle, of the decode worker, of the two Basis files and of the kernel (both builds), beside the bootstrap content bytes from `bootstrapResources` on `trial-1km`. Code and content are listed separately and summed per executor against 4,194,304.

- [ ] **Step 1:** Write failing tests: `phaseCheck` on hand-built reports (a pass; one view failing in a required cell blocks; the same in a SwiftShader cell does not; a ledger total over the ceiling blocks; a missing required cell blocks and is named); the Markdown shows `unmeasured` for an absent figure and never a zero; `sizes` on a two-line fixture bundle reports its Brotli size.
- [ ] **Step 2:** Run them; they fail.
- [ ] **Step 3:** Implement the run (one page per cell, the modes of `world.ts` in the order views, route twice, late, timed), the report and `sizes`.
- [ ] **Step 4:** With `POF_TRIAL_GPU=1 POF_TRIAL_WORLD=1`: `npm run trial:phase2 -- run --only executor=poof --browsers chrome-gpu --passes 1` completes and writes the partial files. `npm run check:standard` passes. Update `docs/architecture/standard.md` and `standard/README.md`. Commit.

---

### Task 16: Calibrate, run, write the evidence (directing session only)

**Files:**
- Modify: `standard/trials/phase2/thresholds.json`, `docs/architecture/standard.md`, `standard/README.md`, `.claude/fleet-memory.md`
- Create: `standard/trials/evidence/phase2-static.json`, `phase2-static.md`, `phase2-findings.md`

- [ ] **Step 1: Calibrate.** Run the views for the Poof executor on Chrome, WebGL2 and WebGPU. Look at the three largest disagreements as images (ids as colours, beside the reference). If they are silhouette pixels only, keep the starting thresholds; otherwise find the cause first. A threshold changes only with a written reason. Set `"frozen": true` and commit before any other executor is compared.
- [ ] **Step 2: Run.** `npm run trial:phase2 -- run --headed` (expect about an hour and a half), then `npm run trial:phase2 -- sizes`.
- [ ] **Step 3: One fix round.** For each required cell that fails, dispatch one fix to the owning executor's lane, re-run that cell, and record the outcome. A cell still failing is recorded as failing; executor 3 never blocks.
- [ ] **Step 4: Look.** Open the presented canvas of each executor at `town-centre-eye`, `cliff-top-oblique` and one route view at 1920 by 1080 and save a screenshot each to `standard/trials/evidence/phase2-views/`. Compare the three by eye for a missing piece, a wrong texture or a visible seam, and write what is seen.
- [ ] **Step 5: Write `phase2-findings.md`:** the phase check and its numbers; what this does not say (nothing about phones, nothing ranking speed: the timed run is one machine and unrepeated); the texture target each browser and API used; the ledger's measured peak against the forecast of Task 3; PlayCanvas's retained copies in both configurations; the kernel's copy bytes and both artifact sizes; the three boundary timings; the bootstrap against 4 MiB with code included; frames over 100 ms and what happened in them; resident and submitted counts against the phone-floor ceilings; every carried gap of phases 1a and 1b with its state (closed here, or carried with its phase); new gaps.
- [ ] **Step 6:** Update the docs, append at most two fleet-memory lines, commit each with a pathspec.

---

## What this plan leaves to later phases

- Lighting, the two looks, normal and ORM use, the owner's twenty colour reference views, far scatter, stair-stepped light maps: phase 3.
- Open execution, executor-owned LOD and batching, a Rust-owned decode and upload, the persistent chunk cache and the host format version for it, device recovery under load, five turnovers under pressure: phase 4.
- A phone-tuned level policy and any statement about phones: when devices exist.
- The bake cache key, the late recipe refusal, one texture blob in two roles, collision for the bridge approaches: the phases named in `phase1b-world.md`.
