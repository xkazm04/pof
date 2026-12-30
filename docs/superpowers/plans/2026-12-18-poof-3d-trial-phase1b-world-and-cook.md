# Poof 3D Trial, Phase 1b: the Trial World and the First Asset Compiler Implementation Plan

> **Retired 2026-12-22.** Poof's own 3D engine was removed in favour of Godot; this document is history. See "No 3D engine" in `docs/architecture/standard.md`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cook a deterministic 1024 m by 1024 m test world whose one playable profile holds more than 4 GiB of unique content after deduplication, and prove from the cooked files alone that it is real, decodable and able to demand five turnovers of the resident set.

**Architecture:** Three JSON formats (world manifest, catalog root, catalog shard) describe content-addressed blobs: one resource is one blob named by its sha256. A browser-safe package (`engine-world`) owns the grid, identities and blob decoders; a Node package (`engine-cook`) owns the gates, encoders, blob store and an independent verifier; a second Node package (`trial-world`) owns the generator. Work is pilot-first: sixteen representative cells are cooked and measured, the policy is frozen in a committed recipe, and only then is the kilometre cooked.

**Tech Stack:** TypeScript run directly by Node 24, zod 4, `meshoptimizer` 1.1.1 (vertex and index codecs, simplifier), `sharp` 0.35 (pixels), KTX-Software 4.4.2 (`ktx create`, UASTC), three's bundled Basis transcoder (verifier only), vitest.

**Spec:** `docs/superpowers/specs/2026-12-18-poof-3d-engine-trial-design.md` (sections 4, 6.2 to 6.5, 7, 9 and the phase 1 row of 10.1). Phase 1a's results: `standard/trials/evidence/phase1a-findings.md`. The design was reviewed with GPT 6.3 Astra (round 5 of the dialogue in the owner's Obsidian vault, `Spark/ideas/poof-3d-engine-dialogue/10` and `11`); the decisions below marked **(Astra)** came from that review.

## Global Constraints

- Packages live under `standard/packages/<name>/` with `package.json` (`"name": "@pof-std/<name>"`, `"version": "0.1.0"`, `"private": true`, `"type": "module"`, `"main": "src/index.ts"`, `"exports": {".": "./src/index.ts"}`, `"pofStd": {"browser": true|false}`), `src/index.ts` as the only entry, tests in `test/`. Third-party dependencies use the root `package.json` range.
- ESM, erasable TypeScript only (no `enum`, `namespace`, parameter properties). Relative imports carry `.ts`; other packages are imported as `@pof-std/<name>`. Optional keys are omitted, never `null`.
- A browser-safe package imports no `node:*` module and no bare Node builtin in `src/`.
- Every JSON wire format is a zod `strictObject` in `@pof-std/contracts` with a format id `pof.<name>/1`, a non-throwing `parseX`, a valid and an invalid fixture, and a row in `test/fixtures.test.ts`. A change to fields is a new format version.
- Binary layouts: little-endian, 4-byte aligned, a four-byte ASCII magic, every reserved byte zero, unknown values refused with a named reason. A decoder checks every length with checked arithmetic against explicit limits **before** it allocates.
- Sizes and offsets are JavaScript numbers that must pass `Number.isSafeInteger`; nothing may assume a total fits 32 bits. 4 GiB is 4,294,967,296 bytes; 1 MiB is 1,048,576 bytes.
- A check ends in one of four states: `refuse`, `repair`, `warn`, `unmeasured`. A missing measurement is recorded as unmeasured, never as a pass and never as zero.
- Conventions: right-handed, Y up, metres; a capture or image's row 0 is the top row; colour textures are sRGB, data textures linear.
- No `python` in any form, and no Blender. The generator and the cook are Node only.
- Memory: no stage holds more than one shard's products at once. The cook checks its resident set between cells and exits 1 above 6 GiB.
- Cooked output is never committed. It is written under the directory in `POOF_TRIAL_WORLD_DIR` (default `C:/Users/kazda/kiro/poof-trial-world`). The repo holds the generator, the recipes, the catalog hash and the evidence.
- New root dependencies and system tools are installed by the directing session only (Task 1). A builder lane that needs one stops and reports.
- Git: commit on `master`, never push, stage per path, commit with a pathspec, confirm `git show --stat HEAD`. Never `git stash`, `git add -A`, `git add .`, `commit -a`, `reset --hard`, `--amend` or `--no-verify`.
- The gate is `npm run check:standard`. It must stay fast: nothing in it runs `ktx`, cooks more than the committed fixture, or needs `POOF_TRIAL_WORLD_DIR`. Heavy tests run only with `POF_COOK_HEAVY=1` and are reported as skipped otherwise.
- Docs move with the code: `docs/architecture/standard.md` and `standard/README.md` gain each package in the task that adds it.

## Review Focus

Inputs the spec implies and that are most likely to bite. Each has a test in the task named.

1. **A source mesh that breaks an assumption**: no UVs, UVs outside 0..1, more than 65,535 vertices, non-grey vertex colour, a degenerate triangle. The kits contain all of these (607 primitives with UVs outside 0..1, 136 with none, 9 over 65,535 vertices). Expected: each gets a stated gate result and the cooked mesh preserves wrapping, tint and index width. (Task 6)
2. **A blob that is not what the catalog says**: a truncated file, flipped bytes, a size that lies. Expected: the verifier names the blob and the cell that needs it; a decoder refuses before allocating. (Tasks 4, 9)
3. **A cook that is interrupted and run again.** Expected: no half-written blob is ever visible under its hash, and the second run finishes without redoing finished work. (Task 5)
4. **A seam**: neighbouring cells that disagree on a shared edge height, a normal, or a border texel, and a coarse cell beside a detailed one. Expected: shared edges are bit-identical and gutters hold the neighbour's texels. (Tasks 10, 11)
5. **A missing or different encoder**: `ktx` absent, or a version other than the pinned one. Expected: the cook refuses with the command that installs it, and says nothing about textures it did not encode. (Task 7)

---

## Design decisions

Stated once here; tasks refer to them by number.

- **D1. Pilot before the full cook (Astra).** Tasks 1 to 13 end in a sixteen-cell pilot (town, cliff, road, open country). Task 14 measures it and freezes the policy in `recipes/trial-1km.json`. Task 15 cooks the kilometre. No ratio between textures and geometry is imposed.
- **D2. What counts toward 4 GiB.** The sum of stored byte lengths of the distinct sha256 blobs reachable from the world manifest's one profile: every layer of every cell, including LODs and mips that the runtime would use. Excluded: the manifest and catalog files themselves, anything unreachable, and any second encoding of the same content. The verifier also computes a **decoded-content fingerprint** per blob (a hash of the decoded pixels or vertices, without container metadata) and reports blobs that differ only in their container (Astra).
- **D3. Disk bytes are not turnovers (Astra).** The verifier runs an offline residency simulation over the catalog along the recorded route and reports how many times the route replaces the envelope ceiling. The phase check needs at least 5.0 against 800 MiB.
- **D4. Terrain is a baked megatexture.** Each 32 m cell gets unique maps composed from the kits' tiling sets by the world function. Reflectance, sky occlusion and sun visibility are kept in separate channels and maps and are never multiplied into each other (Astra). Terrain normals are in world space, so terrain needs no tangents and its normals do not change with LOD.
- **D5. Terrain geometry is a heightfield resource**, not a mesh: 16-bit heights on a lattice shared by all cells, so shared edges are identical by construction, LODs are strides of the same data, every executor builds the same triangles, and the same blob is the simulation layer's ground.
- **D6. Textures are KTX2 with UASTC LDR 4x4**, full mip chain, RDO off, `--threads 1`, parallel across textures. Zstd supercompression (level 3) is on or off by the pilot's measurement (Astra). Native BC7 or ASTC variants and ETC1S are not cooked in this plan.
- **D7. One resource is one blob; delivery is a seam (Astra).** The catalog speaks of resources. A `BlobResolver` turns a hash into bytes; the only implementation here reads loose files. Texture descriptors carry every mip level's offset, length and sha256, so partial delivery needs no new format.
- **D8. The catalog stores facts, not memory policy (Astra).** It carries what is needed to size every allocation (dimensions, counts, strides, level sizes) and nothing an executor decides (no "GPU bytes"). Phase 2 computes reservations from these facts.
- **D9. Stable identity.** An entity id is a 32-bit number fixed by the generator and survives unload and reload. Runtime handles stay disposable.
- **D10. Scope moved out (Astra).** The populated sixty-building town, more than one interior, building lightmaps and newly generated textures wait for phase 5. This plan places the town's layout with reserved identities, one walkable interior and the bridge crossing site.
- **D11. A committed miniature world** (four cells, one shared prop, one building, one room, two LODs) is cooked by the same code and lives in the repo, so every later lane develops against real cooked data without the 4 GiB world (Astra).

## File structure

```
standard/packages/contracts/src/world.ts            pof.world/1
standard/packages/contracts/src/catalog.ts          pof.catalog/1, pof.catalog-shard/1
standard/packages/engine-world/                     browser-safe
  src/index.ts  grid.ts  identity.ts  checked.ts  blob.ts
  src/ktx2.ts   phf1.ts  pms1.ts  demand.ts
  test/fixtures/mini-world/                         the committed miniature world (Task 13)
standard/packages/engine-cook/                      Node
  src/index.ts  cli.ts  main.ts  gates.ts  store.ts  cache.ts
  src/glb.ts  meshStages.ts  pms1Encode.ts  texture.ts  ktxTool.ts  catalogWriter.ts
  src/verify/   verify.ts  transcode.ts  views.ts  report.ts
standard/packages/trial-world/                      Node
  src/index.ts  cli.ts  main.ts  rng.ts  worldFn.ts  terrain.ts  bake.ts  bakeWorker.ts
  src/kits/     strategyTown.ts  vale.ts  fallout.ts  kitTypes.ts
  src/layout.ts  interior.ts  routes.ts  generate.ts
  recipes/      mini.json  pilot.json  trial-1km.json
standard/trials/evidence/phase1b-pilot.{json,md}  phase1b-world.{json,md}  phase1b-views/
```

---

### Task 1: Toolchain and scaffolding (directing session only)

**Files:**
- Modify: `package.json` (devDependency `"meshoptimizer": "1.1.1"`, scripts `"cook"`, `"trial:world"`), `package-lock.json`
- Create: `standard/packages/engine-cook/tools.json`

**Interfaces:**
- Produces: `ktx` 4.4.2 on disk; `tools.json` = `{ "ktx": { "version": "4.4.2", "path": "<absolute path of ktx.exe>", "sha256": "<hex>" } }`, read by Task 7. Root scripts `"cook": "node standard/packages/engine-cook/src/cli.ts"` and `"trial:world": "node standard/packages/trial-world/src/cli.ts"`.

- [ ] **Step 1:** Download `KTX-Software-4.4.2-Windows-x64.exe` and its `.sha1` from `https://github.com/KhronosGroup/KTX-Software/releases/tag/v4.4.2` into the scratchpad, verify the sha1, install silently (`/S`) to the default location.
- [ ] **Step 2:** Run `ktx --version`; expected output contains `4.4.2`. Run `ktx create --help` and save it to the scratchpad for Task 7's brief.
- [ ] **Step 3:** Write `tools.json` with the path and the sha256 of `ktx.exe`.
- [ ] **Step 4:** `npm install --save-dev --save-exact meshoptimizer@1.1.1`; confirm `git diff --stat` touches only `package.json` and `package-lock.json`; add the two scripts.
- [ ] **Step 5:** Create `C:/Users/kazda/kiro/poof-trial-world/` and confirm at least 40 GiB free.
- [ ] **Step 6:** `npm run check:standard`; expected: 102 files pass. Commit `package.json`, `package-lock.json`, `tools.json`.

### Task 2: `contracts`: the world manifest and the catalog

**Files:**
- Create: `standard/packages/contracts/src/world.ts`, `src/catalog.ts`; `fixtures/world.valid.json`, `world.invalid.json`, `catalog.valid.json`, `catalog.invalid.json`, `catalog-shard.valid.json`, `catalog-shard.invalid.json`
- Modify: `standard/packages/contracts/src/index.ts`, `test/fixtures.test.ts` (three rows; the count 14 becomes 17), `test/rules.test.ts`

**Interfaces:**
- Produces (all exported from `@pof-std/contracts`):

```ts
export const WORLD_FORMAT = 'pof.world/1' as const;
export const CATALOG_FORMAT = 'pof.catalog/1' as const;
export const CATALOG_SHARD_FORMAT = 'pof.catalog-shard/1' as const;
export type World; export type Catalog; export type CatalogShard;
export type ResourceDescriptor;   // TextureResource | MeshResource | HeightfieldResource, each exported too
export type MaterialEntry; export type Placement; export type CellEntry; export type LayerEntry;
export function parseWorld(input: unknown): ParseResult<World>;
export function parseCatalog(input: unknown): ParseResult<Catalog>;
export function parseCatalogShard(input: unknown): ParseResult<CatalogShard>;
```

`World` fields:

| Field | Type and rule |
|---|---|
| `format` | `'pof.world/1'` |
| `id` | `Slug` |
| `revision` | integer ≥ 1 |
| `seed` | integer 0..4294967295 |
| `grid` | `{ originX, originZ: finite number; cellSize: integer ≥ 1 (metres); cellsX, cellsZ: integer 1..1024; shardCells: integer ≥ 1 that divides both counts; heightMin, heightMax: finite, max > min }` |
| `profile` | `{ id: Slug; capabilities: non-empty unique array of 'webgl2-v1' \| 'webgpu-v1'; textureCodec: 'ktx2-uastc'; meshCodec: 'pms1'; heightCodec: 'phf1' }` |
| `catalog` | `{ path: RelPath; sha256: Sha256; bytes: safe integer ≥ 1 }` |
| `bootstrap` | array of `Sha256`, unique: the blobs a cold start needs before play |
| `spawn` | `{ x, y, z, yaw: finite }` |
| `routes` | non-empty array of `{ id: Slug; speed: number > 0 (m/s); points: array of [x, z], at least 2 }`, ids unique |
| `teleports` | array of `{ id: Slug; x, y, z, yaw }`, ids unique |
| `mutationSites` | array of `{ id: Slug; kind: 'bridge'; min, max: [x, y, z]; firstEntity: integer ≥ 1; entityCount: integer ≥ 1 }` |
| `toolchain` | `{ node, ktx, meshoptimizer, sharp: non-empty string }` |

`Catalog`: `{ format; world: Slug; revision; shards: array of { x, z: integer ≥ 0; path: RelPath; sha256; bytes }, unique by (x, z); root: LayerEntry; resources: ResourceDescriptor[]; materials: MaterialEntry[] }`. The root layer is the whole-world coarse visual; its indices refer to this file's `resources` and `materials`.

`CatalogShard`: `{ format; world: Slug; revision; x, z; resources: ResourceDescriptor[]; materials: MaterialEntry[]; coarse: LayerEntry; cells: CellEntry[] }`. Every index in a shard refers to that shard's own `resources` or `materials` (each shard is self-contained; a resource shared by many shards is described in each).

`CellEntry`: `{ x, z: integer ≥ 0 (cell coordinates); sim: { heightfield: index; boxes: array of { min, max: [x,y,z]; entity: integer ≥ 1 }; interactables: array of { id: Slug; kind: 'door' \| 'teleport'; at: [x,y,z]; target?: Slug } }; coarse: LayerEntry; detail: LayerEntry; rooms?: array of { id: Slug; detail: LayerEntry } }`.

`LayerEntry`: `{ resources: index[] (unique; everything that must be resident for the layer); terrain?: { heightfield: index; stride: integer ≥ 1; material: material index; entity: integer ≥ 1 }; placements: Placement[] }`.

`Placement`: `{ entity: integer ≥ 1; mesh: index; materials: material index[] (one per primitive slot of the mesh); t: [x,y,z]; r: [x,y,z,w]; s: number > 0 }`.

`MaterialEntry`: `{ baseColor?: index; normal?: index; orm?: index; emissive?: index; light?: index; normalSpace: 'tangent' \| 'world' \| 'none'; vertexColor: 'none' \| 'tint' \| 'ao'; alpha: 'opaque' \| 'mask'; wrap: 'repeat' \| 'clamp'; uvScale: [u,v]; uvOffset: [u,v] }`.

`ResourceDescriptor` is a discriminated union on `kind`, each with `sha256`, `bytes` (stored length, safe integer ≥ 1), `codec`, `codecVersion` (integer ≥ 1):

- `kind: 'texture'`, `codec: 'ktx2-uastc'`: `width, height` (integers 4..8192, multiples of 4), `supercompression: 'none' | 'zstd'`, `channels: 'rgb' | 'rgba'`, `transfer: 'srgb' | 'linear'`, `role: 'baseColor' | 'normal' | 'orm' | 'emissive' | 'light'`, `gutter: integer ≥ 0` (texels at level 0), `levels: array of { offset, bytes, sha256 }` from level 0 down, at least one.
- `kind: 'mesh'`, `codec: 'pms1'`: `vertexCount` (1..16,777,216), `vertexStride` (8..24, multiple of 4), `attributes: unique subset of ['normal','tangent','uv0','color0']`, `indexWidth: 16 | 32`, `slots: string[]` (primitive slot names, at least one), `lods: array of { indexCount (multiple of 3); errorMetres ≥ 0 }` at least one and with non-decreasing error, `min, max: [x,y,z]` (asset-local bounds).
- `kind: 'heightfield'`, `codec: 'phf1'`: `samples` (integer 2..1025, per side), `spacing` (number > 0, metres).

Cross-field rules (`superRefine`, each with the path of the offending element): every index is inside its table; a `Placement.materials` length equals its mesh's `slots` length; `levels` sizes are consistent (`offset + bytes ≤ bytes` of the resource and levels do not overlap); `sha256` values inside one `resources` table are unique; a `mutationSites` entity range does not exceed 4294967295.

- [ ] **Step 1: Write the failing tests.** In `test/fixtures.test.ts` add the three `FAMILIES` rows with their invalid rule and path (`world`: a route with one point, path `routes.0.points`; `catalog`: two shards at the same `(x, z)`, path `shards.1`; `catalog-shard`: a placement whose `materials` length differs from the mesh's `slots`, path `cells.0.detail.placements.0.materials`) and change `14` to `17`. In `test/rules.test.ts` add one test per cross-field rule above, each asserting `pathsOf(parse…(mutated))` contains the stated path, plus: a `bytes` of `2 ** 53` is refused; a texture `width` of 1022 is refused; an unknown key anywhere is refused; a heightfield resource used as a placement `mesh` is refused at the placement's path.
- [ ] **Step 2:** Run `npx vitest run --config standard/vitest.config.ts packages/contracts`; expected: the new tests fail (unknown exports), the old ones pass.
- [ ] **Step 3:** Implement `world.ts` and `catalog.ts` with the shared `Slug`, `Sha256`, `RelPath`, `runParse`, `addDuplicateIssues`; write the six fixtures (the valid shard fixture has one cell with a terrain, one placement, one material and one resource of each kind).
- [ ] **Step 4:** Run the same command; expected: all pass. Run `npm run check:standard`.
- [ ] **Step 5:** Add a "World and catalog" paragraph under "The formats" in `docs/architecture/standard.md`. Commit.

### Task 3: `engine-world`: grid, identity, checked sizes, the KTX2 reader

**Files:**
- Create: `standard/packages/engine-world/package.json` (`browser: true`, dependency `@pof-std/contracts`), `src/index.ts`, `src/grid.ts`, `src/identity.ts`, `src/checked.ts`, `src/blob.ts`, `src/ktx2.ts`, `test/grid.test.ts`, `test/identity.test.ts`, `test/checked.test.ts`, `test/ktx2.test.ts`

**Interfaces:**
- Consumes: `World['grid']` from Task 2.
- Produces:

```ts
export type Grid = World['grid'];
export function cellIndex(g: Grid, x: number, z: number): number;            // z * cellsX + x; RangeError outside the grid
export function cellAt(g: Grid, wx: number, wz: number): { x: number; z: number } | undefined;
export function cellBounds(g: Grid, x: number, z: number): { minX: number; minZ: number; maxX: number; maxZ: number };
export function shardOf(g: Grid, x: number, z: number): { x: number; z: number };
export const ENTITIES_PER_CELL = 2048;
export const TERRAIN_LOCAL = 0;                                              // a cell's terrain entity
export function cellEntityId(g: Grid, x: number, z: number, local: number): number;  // 1 + cellIndex * 2048 + local
export function reservedEntityBase(g: Grid): number;                         // 1 + cellsX * cellsZ * 2048
export function entityCell(g: Grid, id: number): { x: number; z: number; local: number } | undefined;
export function checkedMul(...n: number[]): number | undefined;              // undefined unless every operand and the result are safe non-negative integers
export function checkedAdd(...n: number[]): number | undefined;
export type BlobReason = 'bad-magic' | 'truncated' | 'bad-length' | 'bad-reserved' | 'bad-flags' | 'bad-codec' | 'too-large';
export type BlobResult<T> = { ok: true; value: T } | { ok: false; reason: BlobReason; detail: string };
export interface DecodeLimits { maxVertices: number; maxIndices: number; maxSamples: number; maxBytes: number }
export const DEFAULT_LIMITS: DecodeLimits;   // 16_777_216 vertices, 50_331_648 indices, 1025 samples, 268_435_456 bytes
export interface BlobResolver { get(sha256: string): Promise<Uint8Array> }
export interface Ktx2Info { vkFormat: number; width: number; height: number; levelCount: number;
  supercompression: 'none' | 'zstd' | 'other'; levels: { offset: number; bytes: number; uncompressedBytes: number }[] }
export function readKtx2Info(bytes: Uint8Array): BlobResult<Ktx2Info>;       // header and level index only, levels from 0 down
export function uastcLevelBytes(width: number, height: number, level: number): number;  // ceil(w/4) * ceil(h/4) * 16 at that level
```

- [ ] **Step 1: Write the failing tests.** Exact cases:

```ts
const g = { originX: -512, originZ: -512, cellSize: 32, cellsX: 32, cellsZ: 32, shardCells: 4, heightMin: -64, heightMax: 192 };
expect(cellIndex(g, 31, 31)).toBe(1023);
expect(() => cellIndex(g, 32, 0)).toThrow(RangeError);
expect(cellAt(g, -512, -512)).toEqual({ x: 0, z: 0 });
expect(cellAt(g, 511.999, 511.999)).toEqual({ x: 31, z: 31 });
expect(cellAt(g, 512, 0)).toBeUndefined();
expect(shardOf(g, 7, 12)).toEqual({ x: 1, z: 3 });
expect(cellEntityId(g, 0, 0, TERRAIN_LOCAL)).toBe(1);
expect(cellEntityId(g, 31, 31, 2047)).toBe(1 + 1023 * 2048 + 2047);
expect(reservedEntityBase(g)).toBe(1 + 1024 * 2048);
expect(entityCell(g, cellEntityId(g, 5, 9, 17))).toEqual({ x: 5, z: 9, local: 17 });
expect(entityCell(g, reservedEntityBase(g))).toBeUndefined();
expect(() => cellEntityId(g, 0, 0, 2048)).toThrow(RangeError);
expect(checkedMul(65536, 65536, 4)).toBe(17179869184);          // past 32 bits, still safe
expect(checkedMul(2 ** 27, 2 ** 27)).toBeUndefined();
expect(checkedAdd(Number.MAX_SAFE_INTEGER, 1)).toBeUndefined();
expect(checkedMul(3, -1)).toBeUndefined();
expect(uastcLevelBytes(1024, 1024, 0)).toBe(1048576);
expect(uastcLevelBytes(1024, 1024, 10)).toBe(16);                // 1x1 still one block
```

For `ktx2.test.ts`, build a KTX2 header by hand in the test (12-byte identifier, the 68-byte header fields, a three-entry level index) and assert the parsed `width`, `levelCount`, each level's `offset` and `bytes`, and `supercompression: 'zstd'` for scheme 2; then assert `bad-magic` for a changed identifier, `truncated` for a buffer cut inside the level index, and `bad-length` for a level whose `offset + bytes` passes the end of the buffer or passes `Number.MAX_SAFE_INTEGER` (the index stores 64-bit values).
- [ ] **Step 2:** Run `npx vitest run --config standard/vitest.config.ts packages/engine-world`; expected: fail, module not found.
- [ ] **Step 3:** Implement the five source files. The KTX2 layout is in the Khronos KTX 2.0 specification, section "File structure"; read 64-bit fields with `DataView.getBigUint64` and refuse values that are not safe integers.
- [ ] **Step 4:** Run the tests; expected: pass. Run `npm run check:standard` (the boundary test must accept the new package with no edit).
- [ ] **Step 5:** Add the `engine-world` row to both package tables in the docs. Commit.

### Task 4: `engine-world`: the heightfield and mesh blobs

**Files:**
- Create: `standard/packages/engine-world/src/phf1.ts`, `src/pms1.ts`, `test/phf1.test.ts`, `test/pms1.test.ts`
- Modify: `standard/packages/engine-world/package.json` (dependency `meshoptimizer` with the root range), `src/index.ts`

**Interfaces:**
- Consumes: `BlobResult`, `DecodeLimits`, `checkedMul` from Task 3.
- Produces:

```ts
export const PHF1_MAGIC = 0x31464850;   // 'PHF1'
export interface Heightfield { samples: number; spacing: number; heightMin: number; heightMax: number; heights: Uint16Array }
export function encodePhf1(h: Heightfield): Uint8Array;
export function decodePhf1(bytes: Uint8Array, limits?: DecodeLimits): BlobResult<Heightfield>;
export function heightAt(h: Heightfield, ix: number, iz: number): number;   // heightMin + (heightMax - heightMin) * u16 / 65535
export function heightfieldTriangles(samples: number, stride: number): Uint32Array;  // the one index order every executor uses

export const PMS1_MAGIC = 0x31534D50;   // 'PMS1'
export const PMS1_FLAGS = { normal: 1, tangent: 2, uv0: 4, color0: 8, index32: 16 } as const;
export interface Pms1Header { flags: number; vertexCount: number; vertexStride: number; lodCount: number; slotCount: number;
  positionOffset: [number, number, number]; positionScale: [number, number, number];
  uvOffset: [number, number]; uvScale: [number, number];
  lods: { indexCount: number; errorMetres: number; ranges: { first: number; count: number }[] }[] }
export interface DecodedMesh { header: Pms1Header; vertices: Uint8Array; indices: (Uint16Array | Uint32Array)[] }
export function readPms1Header(bytes: Uint8Array, limits?: DecodeLimits): BlobResult<Pms1Header>;
export function decodePms1(bytes: Uint8Array, limits?: DecodeLimits): Promise<BlobResult<DecodedMesh>>;
export function decodePms1Lod(bytes: Uint8Array, lod: number, limits?: DecodeLimits): Promise<BlobResult<DecodedMesh>>; // vertices plus that one LOD
export function pms1Stride(flags: number): number;
```

`PHF1` layout: `u32 magic`, `u32 samples`, `f32 spacing`, `f32 heightMin`, `f32 heightMax`, `u32 reserved = 0` (24 bytes), then `samples * samples` `u16` heights in rows of increasing z, each row in increasing x, padded with zero bytes to a multiple of 4.

`PMS1` layout: a 68-byte header, in this field order: `u32 magic`, `u32 flags`, `u32 vertexCount`, `u32 lodCount`, `u32 slotCount`, `u32 vertexBytes`, `f32[3] positionOffset`, `f32[3] positionScale`, `f32[2] uvOffset`, `f32[2] uvScale`, `u32 reserved = 0`; then per LOD `u32 indexCount`, `u32 indexBytes`, `f32 errorMetres`, `u32 reserved = 0` followed by `slotCount` pairs `u32 first`, `u32 count`; then the vertex stream (`vertexBytes`, meshopt vertex codec, padded to 4); then each LOD's index stream (`indexBytes`, meshopt index codec, padded to 4). Each LOD stream decodes on its own.

The decoded vertex layout is canonical and every executor uploads it as it is (from the review: every attribute is 4-byte aligned, because PlayCanvas refuses a 6-byte attribute on WebGPU): `position` `u16 x4` normalised (`xyz`, `w = 0`), world value `offset + scale * u16 / 65535`; then, when flagged and in this order, `normal` `i8 x4` normalised (`xyz`, `w = 0`); `tangent` `i8 x4` normalised (`xyz`, `w` = handedness, `127` or `-127`); `uv0` `u16 x2` normalised, value `uvOffset + uvScale * u16 / 65535`; `color0` `u8 x4` normalised RGBA. Index width is 32 bits only when the flag is set.

- [ ] **Step 1: Write the failing tests.** `phf1.test.ts`: round trip of a 5-sample field with heights `0, 1, 32767, 65535` is exact; the encoded length is `24 + 52` (25 heights is 50 bytes, padded to 52); `heightAt` of `65535` equals `heightMax` exactly; refusals: `bad-magic`, `truncated` (one byte short), `bad-reserved` (reserved word 1), `too-large` (samples 1026 with default limits), `bad-length` (trailing bytes). `heightfieldTriangles(3, 1)` equals `[0,3,1, 1,3,4, 1,4,2, 2,4,5, 3,6,4, 4,6,7, 4,7,5, 5,7,8]` and `heightfieldTriangles(5, 2)` equals `[0,10,2, 2,10,12, 2,12,4, 4,12,14, 10,20,12, 12,20,22, 12,22,14, 14,22,24]`; a stride that does not divide `samples - 1` throws `RangeError`. `pms1.test.ts` (these use a mesh blob built in the test with `MeshoptEncoder` directly, so this task does not depend on Task 6): `pms1Stride(0) === 8`, `pms1Stride(15) === 24`; a two-LOD, two-slot quad mesh round-trips with identical vertex bytes and indices; `decodePms1Lod(…, 1)` returns one index array; refusals: `bad-flags` for flag bit 32, `too-large` for a header claiming 16,777,217 vertices (asserted to return without allocating: pass a 68-byte buffer), `bad-length` when the sum of declared stream lengths differs from the buffer, `bad-codec` when a stream's first byte is not a meshopt header the pinned version writes, `bad-length` for a LOD whose slot ranges do not cover exactly its `indexCount`.
- [ ] **Step 2:** Run the package's tests; expected: fail.
- [ ] **Step 3:** Implement both files. `decodePms1` awaits `MeshoptDecoder.ready`. Every size is derived with `checkedMul` and compared with the limits before any typed array is created.
- [ ] **Step 4:** Run the tests and `npm run check:standard`.
- [ ] **Step 5:** Commit.

### Task 5: `engine-cook`: gates, the blob store, the cache, the GLB reader

**Files:**
- Create: `standard/packages/engine-cook/package.json` (`browser: false`; dependencies `@pof-std/contracts`, `@pof-std/engine-world`, `meshoptimizer`, `sharp`), `src/index.ts`, `src/gates.ts`, `src/store.ts`, `src/cache.ts`, `src/glb.ts`, `src/testing.ts`, `test/gates.test.ts`, `test/store.test.ts`, `test/cache.test.ts`, `test/glb.test.ts`

**Interfaces:**
- Produces:

```ts
export type GateState = 'refuse' | 'repair' | 'warn' | 'unmeasured';
export interface GateFinding { gate: string; state: GateState; subject: string; detail: string }
export interface GateLog { add(f: GateFinding): void; all(): GateFinding[]; refused(): boolean }
export function createGateLog(): GateLog;

export interface BlobStore {
  put(bytes: Uint8Array): Promise<{ sha256: string; bytes: number; existed: boolean }>;
  has(sha256: string): Promise<boolean>;
  get(sha256: string): Promise<Uint8Array>;      // rejects when absent or when the content does not hash to its name
  pathOf(sha256: string): string;                // <root>/blobs/<first two hex>/<sha256>
}
export function openBlobStore(root: string): BlobStore;
export function looseResolver(root: string): BlobResolver;   // the D7 seam's first implementation

export interface CookCache { get(key: unknown): Promise<unknown | undefined>; set(key: unknown, value: unknown): Promise<void> }
export function openCookCache(root: string): CookCache;      // key = sha256 of canonical JSON; values are JSON

export interface SourcePrimitive { slot: string; positions: Float32Array; normals?: Float32Array; uvs?: Float32Array;
  colors?: Float32Array /* rgba 0..1 */; indices: Uint32Array }
export interface SourceMesh { name: string; primitives: SourcePrimitive[] }
export function readGlb(bytes: Uint8Array, log: GateLog, subject: string): SourceMesh[] | undefined;
export function canonicalJson(value: unknown): string;       // sorted keys, no whitespace
// src/testing.ts, exported from the package so other packages' tests can use it:
export function buildGlb(meshes: SourceMesh[], o?: { translate?: [number, number, number]; indexType?: 'u8' | 'u16' | 'u32' }): Uint8Array;
```

`readGlb` reads plain GLB 2.0 (JSON chunk plus one BIN chunk), walks scenes and applies node transforms so every mesh is returned in scene space, converts every accessor type to the arrays above, and records gate findings: `refuse` for a bad container, a missing BIN chunk, an accessor outside its buffer view, any required extension, `KHR_draco_mesh_compression` or `EXT_meshopt_compression`, a primitive mode other than triangles, a non-finite position; `warn` for a primitive without normals or without UVs. A slot name is the glTF material's name, or `default`.

- [ ] **Step 1: Write the failing tests.**
  - `store.test.ts` (temporary directory): `put` of `[1,2,3]` answers the sha256 `039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81`, `bytes: 3`, `existed: false`; a second `put` answers `existed: true` and leaves one file; `get` returns the bytes; after overwriting the stored file with other bytes on disk `get` rejects with a message containing `hash`; `pathOf` ends with `blobs/03/0390…fb81`; while a `put` is in flight no file exists at `pathOf` (the write goes to a temporary name in the same folder and is renamed); a leftover temporary file from a killed run does not make `has` answer true.
  - `cache.test.ts`: a value set under `{b: 1, a: 2}` is found under `{a: 2, b: 1}`; a different key misses; a corrupt cache file is a miss, not a throw.
  - `gates.test.ts`: `refused()` is true only after a `refuse`; `all()` keeps insertion order.
  - `glb.test.ts`: `buildGlb` writes a GLB in memory. Cases: a translated node's positions come back translated; a primitive with a `u16` index accessor and one with `u8` both come back as `Uint32Array`; `COLOR_0` as normalised `u16 vec3` comes back as RGBA with alpha 1; a primitive without UVs gives a `warn` named `uv-missing` and no `uvs`; a file with `extensionsRequired: ['KHR_draco_mesh_compression']` gives `undefined` and one `refuse`; a truncated file gives `undefined` and one `refuse`.
- [ ] **Step 2:** Run `npx vitest run --config standard/vitest.config.ts packages/engine-cook`; expected: fail.
- [ ] **Step 3:** Implement. Hashing uses `node:crypto`.
- [ ] **Step 4:** Run the tests and `npm run check:standard`.
- [ ] **Step 5:** Add the `engine-cook` row to the docs. Commit.

### Task 6: `engine-cook`: mesh stages and the PMS1 encoder

**Files:**
- Create: `standard/packages/engine-cook/src/meshStages.ts`, `src/pms1Encode.ts`, `test/meshStages.test.ts`, `test/pms1Encode.test.ts`

**Interfaces:**
- Consumes: `SourceMesh`, `GateLog` (Task 5); `decodePms1`, `PMS1_FLAGS`, `pms1Stride` (Task 4).
- Produces:

```ts
export interface MeshRecipe { lodErrorsMetres: number[];     // e.g. [0, 0.05, 0.25]; the first must be 0
  maxEdgeMetres: number;                                     // scale gate: refuse a mesh larger than this
  wantTangents: boolean; keepColor: boolean }
export interface PreparedMesh { name: string; slots: string[]; flags: number; vertexCount: number;
  positions: Float32Array; normals?: Float32Array; tangents?: Float32Array /* xyzw */; uvs?: Float32Array; colors?: Uint8Array;
  lods: { errorMetres: number; indices: Uint32Array; ranges: { first: number; count: number }[] }[];
  min: [number, number, number]; max: [number, number, number] }
export function prepareMesh(src: SourceMesh, recipe: MeshRecipe, log: GateLog): Promise<PreparedMesh | undefined>;
export function encodePms1(m: PreparedMesh): Promise<{ bytes: Uint8Array; descriptor: Omit<MeshResource, 'sha256' | 'bytes'> }>;
export const PMS1_CODEC_VERSION = 1;
```

`prepareMesh`, in order: (1) gates: `refuse` a mesh with no triangle left, a bounding edge above `maxEdgeMetres` or below 1 mm (`scale`), a normal or UV array of the wrong length; `repair` by dropping degenerate triangles (two equal indices, or zero area) and unreferenced vertices, counted in the finding's detail; `repair` missing normals by area-weighted face normals; `warn` when `wantTangents` is set and UVs are missing (then no tangents). (2) merge the primitives into one vertex buffer, keeping one index range per slot in slot order. (3) tangents, when wanted: per-triangle tangents from UV derivatives accumulated per vertex, orthogonalised against the normal, handedness from the bitangent; a vertex whose UV triangle is degenerate gets any unit vector perpendicular to its normal and handedness 1. (4) LODs: LOD 0 is the merged mesh; for each further error `MeshoptSimplifier.simplify` per slot range with flags `['LockBorder', 'ErrorAbsolute']` and that target error in metres; a LOD that does not reduce the index count by at least 10 % ends the chain (a `warn`, not an error). (5) vertex cache and fetch order through `MeshoptEncoder.reorderMesh` on LOD 0, with every LOD remapped.

`encodePms1` quantises positions to the mesh's own bounds (asset-local; placements carry the transform), UVs to their own min and max so wrapping is preserved, sets `index32` when `vertexCount > 65535`, encodes with `MeshoptEncoder.encodeVertexBufferLevel(…, 2, 0)` and `encodeIndexBuffer`, and writes the Task 4 layout.

- [ ] **Step 1: Write the failing tests.**
  - `meshStages.test.ts`: a quad with one degenerate triangle added cooks to 2 triangles with a `repair` finding whose detail contains `1`; a mesh without normals gets unit normals and a `repair`; a 1 km wide mesh with `maxEdgeMetres: 500` is refused with gate `scale`; two primitives with slots `wall` and `roof` give `slots: ['wall','roof']` and ranges that cover each LOD exactly, in order; a 64×64 grid plane with errors `[0, 0.5]` gives two LODs, the second with fewer indices, every border vertex of LOD 0 still referenced in LOD 1; a UV-mapped quad with `wantTangents` gets, at every vertex, a unit tangent perpendicular to the normal within 1e-3, with `dot(tangent.xyz, dP/du) > 0` and `tangent.w * dot(cross(normal, tangent.xyz), dP/dv) > 0`, and mirroring V in the UVs flips `tangent.w` and nothing else; without UVs a `warn` named `tangent-skipped` and no tangent flag.
  - `pms1Encode.test.ts`: encode then `decodePms1` returns positions within half a quantisation step of the source (`scale / 65535 / 2` per axis); UVs spanning `-1.5..2.5` decode within `4 / 65535` and keep values outside 0..1; a vertex colour `(255, 128, 0, 255)` survives exactly; a mesh of 70,000 vertices sets `index32` and decodes `Uint32Array` indices; a mesh of 65,535 vertices does not; `descriptor.vertexStride === pms1Stride(flags)`; encoding the same `PreparedMesh` twice gives identical bytes.
- [ ] **Step 2:** Run the package's tests; expected: fail.
- [ ] **Step 3:** Implement. Read `node_modules/meshoptimizer/meshopt_encoder.d.ts` and `meshopt_simplifier.d.ts` for the exact call shapes; await each module's `ready`.
- [ ] **Step 4:** Run the tests and `npm run check:standard`.
- [ ] **Step 5:** Commit.

### Task 7: `engine-cook`: textures

**Files:**
- Modify: `standard/packages/engine-cook/src/testing.ts`
- Create: `standard/packages/engine-cook/src/ktxTool.ts`, `src/texture.ts`, `test/ktxTool.test.ts`, `test/texture.test.ts`, `test/textureHeavy.test.ts`

**Interfaces:**
- Consumes: `tools.json` (Task 1), `BlobStore`, `CookCache`, `GateLog` (Task 5), `readKtx2Info` (Task 3).
- Produces:

```ts
export interface KtxTool { version: string; sha256: string; path: string }
export function locateKtx(toolsJsonPath?: string): Promise<{ ok: true; tool: KtxTool } | { ok: false; detail: string }>;
export interface RawImage { width: number; height: number; rgba: Uint8Array }     // row 0 on top
export interface TextureJob { image: RawImage; role: TextureResource['role']; channels: 'rgb' | 'rgba';
  supercompression: 'none' | 'zstd'; gutter: number }
export interface TextureCooker { cook(job: TextureJob): Promise<TextureResource>; close(): Promise<void> }
export function createTextureCooker(o: { tool: KtxTool; store: BlobStore; cache: CookCache; jobs: number; tmpDir: string; log: GateLog }): TextureCooker;
export function ktxArgs(job: Omit<TextureJob, 'image'>, input: string, output: string): string[];
export function repack(sources: { image: RawImage; from: 0 | 1 | 2 | 3; invert?: boolean }[], width: number, height: number): Promise<RawImage>; // build one RGBA image from channels of others, resized
export const TEXTURE_CODEC_VERSION = 1;
```

Rules: `locateKtx` fails with a detail that contains `4.4.2` and the Task 1 install instruction when the file is missing, when `--version` does not report the pinned version, or when the executable's sha256 differs from `tools.json`. `ktxArgs` always yields UASTC, a full mip chain generated by the tool, `--threads 1`, no RDO, zstd level 3 only when asked, and the transfer function from the role (`baseColor` and `emissive` sRGB, the rest linear); the exact flag spellings come from the saved `ktx create --help`. `cook` refuses (a gate finding and a rejected promise) an image whose width or height is not a multiple of 4 or is outside 4..8192, or whose `rgba` length is not `width * height * 4`. It writes the image to a temporary PNG with `sharp` at compression level 1, runs the tool through a pool of at most `jobs` processes, reads the result, verifies it with `readKtx2Info` (dimensions and level count as expected), hashes each level's bytes, stores the file as one blob, deletes the temporaries, and returns the descriptor. The cache key is `{ pixels: sha256 of rgba, width, height, role, channels, supercompression, tool sha256, TEXTURE_CODEC_VERSION }`; a hit whose blob is still in the store skips the tool.

- [ ] **Step 1: Write the failing tests.**
  - `ktxTool.test.ts`: with a `tools.json` in a temporary folder pointing at a missing file, `locateKtx` answers `ok: false` with a detail containing `4.4.2`; `ktxArgs` for `role: 'baseColor'` contains an sRGB format and for `role: 'normal'` a linear one, contains `--threads` followed by `1`, contains the zstd flag only with `supercompression: 'zstd'`, and ends with the input then the output path.
  - `texture.test.ts` (uses a fake tool: `writeFakeKtxTool(dir): Promise<KtxTool>`, added to `src/testing.ts` in this task, writes a small Node script plus a launcher that accepts the same arguments as `ktx create` and writes a valid KTX2 container with a full level index and zero-filled UASTC levels): a 6×4 image is refused with gate `texture-size`; a second `cook` of the same pixels does not start the tool (count spawns); `jobs: 2` never has more than 2 processes alive; the descriptor's `levels` offsets and lengths equal `readKtx2Info` of the stored blob and each `sha256` equals the hash of that byte range; a tool that exits 1 gives a rejected promise naming the texture role and leaves no temporary file; `repack` of three grey images into `r, g, b` gives the expected bytes at a resized resolution.
  - `textureHeavy.test.ts` (only with `POF_COOK_HEAVY=1`, real `ktx`): a 256² gradient cooks to a blob whose `readKtx2Info` reports 9 levels and `vkFormat` 0 (the Basis Universal container); cooking it twice with a cleared cache gives the same sha256; cooking with `jobs: 1` and `jobs: 4` gives the same sha256.
- [ ] **Step 2:** Run the package's tests; expected: fail.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests, then `POF_COOK_HEAVY=1 npx vitest run --config standard/vitest.config.ts packages/engine-cook/test/textureHeavy.test.ts`; expected: pass, with the three sha256 comparisons equal. If the two-run comparison differs, stop and report: determinism is a phase requirement.
- [ ] **Step 5:** `npm run check:standard`. Commit.

### Task 8: `engine-cook`: the catalog writer and the CLI

**Files:**
- Create: `standard/packages/engine-cook/src/catalogWriter.ts`, `src/cli.ts`, `src/main.ts`, `test/catalogWriter.test.ts`, `test/main.test.ts`
- Modify: `standard/packages/engine-cook/package.json` (`"bin": {"poof-cook": "src/cli.ts"}`), `src/index.ts`

**Interfaces:**
- Consumes: contracts types (Task 2), `Grid` helpers (Task 3), `BlobStore` (Task 5).
- Produces:

```ts
export interface SimDraft { heightfield: ResourceDescriptor; boxes: CellEntry['sim']['boxes']; interactables: CellEntry['sim']['interactables'] }
export interface CellProducts { x: number; z: number; sim: SimDraft;
  coarse: LayerDraft; detail: LayerDraft; rooms?: { id: string; detail: LayerDraft }[] }
export interface LayerDraft { resources: ResourceDescriptor[]; terrain?: { heightfield: ResourceDescriptor; stride: number; material: MaterialDraft; entity: number };
  placements: { entity: number; mesh: ResourceDescriptor; materials: MaterialDraft[]; t: [number,number,number]; r: [number,number,number,number]; s: number }[] }
export type MaterialDraft = Omit<MaterialEntry, 'baseColor'|'normal'|'orm'|'emissive'|'light'> &
  { baseColor?: ResourceDescriptor; normal?: ResourceDescriptor; orm?: ResourceDescriptor; emissive?: ResourceDescriptor; light?: ResourceDescriptor };
export interface CatalogWriter {
  addShard(x: number, z: number, coarse: LayerDraft, cells: CellProducts[]): Promise<void>;   // interns descriptors and materials, validates with parseCatalogShard, writes the file
  finish(o: { world: Omit<World, 'catalog' | 'format'>; root: LayerDraft }): Promise<{ worldPath: string; catalogSha256: string }>;
}
export function openCatalogWriter(root: string, worldId: string, revision: number, grid: Grid): CatalogWriter;
export function runCli(argv: string[], out: { log(s: string): void; error(s: string): void }): Promise<number>;
```

Files written under the world root: `world.json`, `catalog.json`, `shards/<x>_<z>.json`, `blobs/…`. JSON is written with `canonicalJson` so the same input gives the same bytes. `addShard` refuses a shard twice, a cell outside the shard, an entity id used twice in the shard, and a descriptor whose blob is not in the store. `finish` refuses when a shard of the grid was never added. `cli.ts` installs the `@pof-std/*` resolve hook exactly as `standard/packages/bridge/src/cli.ts` does and calls `runCli`. Commands in this task: `cook inspect <file.glb>` (prints each mesh's vertex and triangle counts and every gate finding; exit 1 when refused) and `cook help`. Bad arguments exit 2.

- [ ] **Step 1: Write the failing tests.** `catalogWriter.test.ts` (temporary store with three small blobs): a 1×1-shard world writes files that `parseWorld`, `parseCatalog` and `parseCatalogShard` accept; two placements of the same mesh produce one entry in `resources`; two equal materials produce one entry in `materials`; writing the same input twice gives byte-identical `catalog.json` and the same `catalogSha256`; an entity used twice rejects with a message containing the id; a descriptor missing from the store rejects with its sha256; `finish` before every shard rejects naming the first missing shard. `main.test.ts`: `runCli(['inspect', path])` on a GLB from `buildGlb` logs the triangle count and returns 0; on a truncated file returns 1 and logs a `refuse`; `runCli(['nonsense'])` returns 2.
- [ ] **Step 2:** Run; expected: fail.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests; run `npm run cook -- help` and expect a usage text and exit 0; run `npm run check:standard`.
- [ ] **Step 5:** Commit.

### Task 9: `engine-cook`: the independent verifier

**Files:**
- Create: `standard/packages/engine-world/src/demand.ts`, `test/demand.test.ts`; `standard/packages/engine-cook/src/verify/verify.ts`, `verify/transcode.ts`, `verify/views.ts`, `verify/report.ts`, `test/verify.test.ts`, `test/verifyIndependence.test.ts`, `test/views.test.ts`
- Modify: `standard/packages/engine-cook/src/main.ts` (command `verify`), `package.json` (dependency `three` with the root range)

**Interfaces:**
- Consumes: everything from Tasks 2 to 4 and `looseResolver` (Task 5). **It may not import** `../meshStages.ts`, `../pms1Encode.ts`, `../texture.ts`, `../ktxTool.ts`, `../catalogWriter.ts` or `@pof-std/trial-world`.
- Produces:

```ts
// engine-world
export interface DemandPolicy { detailRadiusCells: number; coarseRadiusShards: number; ceilingBytes: number }
export interface DemandResult { routeMetres: number; initialBytes: number; admittedBytes: number; peakBytes: number;
  turnovers: number; distinctCells: number }
export function residentBytes(r: ResourceDescriptor): number | undefined;   // texture: sum of uastcLevelBytes; mesh: vertexCount*vertexStride + LOD0 indices; heightfield: samples*samples*2
export function routeDemand(world: World, shards: CatalogShard[], routeId: string, policy: DemandPolicy): DemandResult;
// engine-cook
export interface VerifyOptions { root: string; transcodeSample: number; views: boolean; viewsDir?: string }
export interface VerifyReport { format: 'pof.cook-verify/1'; world: string; revision: number; catalogSha256: string;
  ok: boolean; problems: { blob?: string; where: string; detail: string }[];
  blobs: number; storedBytes: number; byKind: Record<'texture'|'mesh'|'heightfield', { blobs: number; storedBytes: number }>;
  containerOnlyDuplicates: number; passesFourGiB: boolean;
  bootstrap: { blobs: number; storedBytes: number; plusManifestAndCatalog: number; codeAndDecoders: 'unmeasured' };
  demand: Record<string, { desktop: DemandResult; phoneFloor: DemandResult }>;
  transcoded: { sampled: number; failed: number; msPerMegapixel: { bc7: number } | 'unmeasured' };
  cells: number; shards: number; entities: number }
export function verifyWorld(o: VerifyOptions): Promise<VerifyReport>;
export function reportMarkdown(r: VerifyReport): string;
```

What `verifyWorld` does, using only the files under `root`: parses `world.json`, checks the catalog's hash and length against it, parses every shard listed and checks each hash; resolves every resource reachable from the root layer and from every cell's three layers and rooms; for every distinct blob checks existence, length and sha256; decodes every heightfield and mesh with the Task 4 decoders and compares counts, strides, slots, LOD index counts and bounds with the descriptor; reads every texture's KTX2 header and level index and compares dimensions, supercompression and each level's offset, length and sha256; transcodes `transcodeSample` textures chosen by a seeded shuffle of the hash list to BC7 with three's Basis transcoder and records failures and time; computes the decoded-content fingerprint (sha256 over decoded heights, decoded vertex bytes plus LOD 0 indices, or the transcoded level 0 for sampled textures) and counts blobs with different sha256 but equal fingerprint; checks that every cell of the grid appears exactly once, every entity id is unique across the world, every interactable target exists, every route point, teleport and the spawn lie inside the grid, and each route point's cell has a `sim.heightfield`; sums stored bytes per kind over distinct blobs (D2); measures the bootstrap set; runs `routeDemand` for every route under `{ detailRadiusCells: 2, coarseRadiusShards: 3, ceilingBytes: 838860800 }` (desktop) and `ceilingBytes: 419430400` (phone floor). `routeDemand` walks the route in 1 m steps; at each step the wanted set is the detail and sim layers of cells within the radius, the coarse layers of shards within the shard radius, and the root; `initialBytes` is the wanted set at the first step; `admittedBytes` sums `residentBytes` of every resource entering the wanted set afterwards for the first time; `turnovers = admittedBytes / ceilingBytes`.

`views.ts` renders, from decoded cooked data only, PNG images with a small software rasteriser (depth buffer, back-face culling, base colour sampled from the transcoded texture at a suitable level, Lambert shading from the decoded normal or the terrain's world-space normal map, sun from the upper right): one top-down overview of the whole grid from the root and shard coarse layers, and for each teleport an eye-level view (1.7 m, 70 degree field of view) and an oblique view (25 m up, 45 degrees down), 960×540.

- [ ] **Step 1: Write the failing tests.**
  - `demand.test.ts`: on a hand-built 4×1-cell world whose every cell's detail layer holds one 1024² three-level-or-more texture and nothing else, with `detailRadiusCells: 0`, `coarseRadiusShards: 0` and a route along the row: `initialBytes` equals one cell's `residentBytes`, `admittedBytes` equals three cells', `distinctCells` is 4, and `turnovers` equals `admittedBytes / ceilingBytes`; a route that goes there and back admits nothing new on the way back; a resource shared by two cells is admitted once.
  - `verify.test.ts`: builds a small world in a temporary directory with the Task 8 writer and hand-made blobs (Task 4 encoders, containers written by `writeFakeKtxTool`), then: a clean world gives `ok: true` and `storedBytes` equal to the sum of distinct blob lengths, with a mesh placed 5 times counted once; flipping one byte of a blob gives `ok: false` and a problem naming that sha256 and a cell that needs it; deleting a blob gives a problem with `missing`; a descriptor whose `vertexCount` is one too high gives a problem naming the mesh; a duplicate entity id across two shards is a problem; a teleport outside the grid is a problem; `passesFourGiB` is false for the small world; `bootstrap.codeAndDecoders` is the string `unmeasured`.
  - `verifyIndependence.test.ts`: reads every file under `src/verify/` and asserts no import specifier matches the forbidden list above.
  - `views.test.ts`: a one-cell world with a flat red terrain renders an overview whose centre pixel is red within 40 per channel and is not the background colour; the PNG has the requested size.
- [ ] **Step 2:** Run; expected: fail.
- [ ] **Step 3:** Implement. Load the transcoder from `three/examples/jsm/libs/basis/basis_transcoder.js` with its `.wasm` read from disk.
- [ ] **Step 4:** Run the tests and `npm run check:standard`. `npm run cook -- verify --world <temp world> [--transcode-sample N, default 32] [--views]` prints the markdown report; exit 0 when `ok`, 1 otherwise.
- [ ] **Step 5:** Commit.

### Task 10: `trial-world`: the world function and the heightfields

**Files:**
- Create: `standard/packages/trial-world/package.json` (`browser: false`; dependencies `@pof-std/contracts`, `@pof-std/engine-world`, `@pof-std/engine-cook`, `sharp`), `src/index.ts`, `src/rng.ts`, `src/worldFn.ts`, `src/terrain.ts`, `test/rng.test.ts`, `test/worldFn.test.ts`, `test/terrain.test.ts`

**Interfaces:**
- Produces:

```ts
export interface Recipe { id: string; seed: number; grid: Grid; cells?: { x0: number; z0: number; x1: number; z1: number };   // inclusive subset to cook; absent = all
  heightSpacing: number;            // 0.5
  detailTexels: number; coarseTexels: number; shardTexels: number; rootTexels: number; gutter: number;
  supercompression: 'none' | 'zstd'; jobs: number;
  town: { centre: [number, number]; radius: number }; bridge: { a: [number, number]; b: [number, number] } }
export function parseRecipe(input: unknown): ParseResult<Recipe>;
export function rng(seed: number, ...stream: number[]): () => number;        // deterministic, independent per stream
export interface WorldFn {
  height(x: number, z: number): number;                                      // metres
  normal(x: number, z: number): [number, number, number];                    // unit, from central differences at 0.25 m
  weights(x: number, z: number): Float32Array;                               // one weight per ground material, sum 1
  roadMask(x: number, z: number): number;  townMask(x: number, z: number): number;  waterline: number }
export const GROUND_MATERIALS: readonly string[];                            // fixed order; names used by Task 11's sets
export function createWorldFn(recipe: Recipe): WorldFn;
export function cellHeightfield(fn: WorldFn, recipe: Recipe, x: number, z: number): Heightfield;
```

The world function is pure: the same recipe and coordinates give the same number on every call and in every worker. It composes a few octaves of value noise from `rng` for relief, a river valley that the bridge site crosses, a flattened town footprint, a road network (a loop through the town and spurs to the map's edges, given as polylines derived from the seed) that flattens and lowers the terrain slightly, and cliffs where the slope passes a threshold. Heights stay inside `grid.heightMin..heightMax`. `cellHeightfield` samples `height` on the global lattice `originX + i * heightSpacing` so a shared edge is sampled at the same coordinates from both sides, and quantises with the grid's global range.

- [ ] **Step 1: Write the failing tests.** `rng.test.ts`: the first three values of `rng(1)` are equal across two calls; `rng(1, 2)` and `rng(1, 3)` differ; values are in `[0, 1)`. `worldFn.test.ts`: `height` is identical for the same input after 10,000 other calls in between; `weights` sums to 1 within 1e-6 at 1,000 seeded points and has `GROUND_MATERIALS.length` entries; the town centre has `townMask` 1 and a slope below 2 % within half the radius; `roadMask` is 1 on a road polyline's vertices; every height at 10,000 seeded points is inside the grid's range; `normal` is unit length. `terrain.test.ts` (the seam test of Review Focus 4): for a 4×4-cell recipe, for every pair of neighbouring cells, the shared edge's 65 `u16` heights are identical; the four cells around an interior corner agree on the corner sample; the samples a stride of 4 uses are the same numbers a stride of 1 uses at those lattice points (cracks between strides are closed by the executors with skirts in phase 2); `cellHeightfield` has `samples === cellSize / heightSpacing + 1`; decoding `encodePhf1` of it is exact.
- [ ] **Step 2:** Run `npx vitest run --config standard/vitest.config.ts packages/trial-world`; expected: fail.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests and `npm run check:standard`.
- [ ] **Step 5:** Add the `trial-world` row to the docs. Commit.

### Task 11: `trial-world`: the terrain bake

**Files:**
- Create: `standard/packages/trial-world/src/groundSets.ts`, `src/bake.ts`, `src/bakeWorker.ts`, `test/bake.test.ts`, `test/groundSets.test.ts`

**Interfaces:**
- Consumes: `WorldFn`, `Recipe`, `GROUND_MATERIALS` (Task 10); `RawImage`, `repack` (Task 7).
- Produces:

```ts
export interface GroundSet { name: string; metresPerTile: number; baseColor: RawImage; normal: RawImage /* tangent space, +Y up in the tile */;
  roughness: RawImage /* r channel */; source: { kit: string; files: string[]; licence: string } }
export function loadGroundSets(kitsRoot: string): Promise<GroundSet[]>;      // one per GROUND_MATERIALS name, in that order
export interface TerrainMaps { baseColor: RawImage; normal: RawImage; orm: RawImage; light: RawImage }
export function bakeRegion(fn: WorldFn, sets: GroundSet[], o: { minX: number; minZ: number; size: number; texels: number; gutter: number;
  occluders: { min: [number,number,number]; max: [number,number,number] }[]; lightTexels: number }): TerrainMaps;
export interface BakePool { bake(job: Parameters<typeof bakeRegion>[2]): Promise<TerrainMaps>; close(): Promise<void> }
export function createBakePool(recipe: Recipe, kitsRoot: string, workers: number): Promise<BakePool>;
export const SUN_DIRECTION: readonly [number, number, number];
```

`loadGroundSets` binds each `GROUND_MATERIALS` name to files of the showcase kits (default root `C:/Users/kazda/kiro/poof-showcase/games`): hex-tbs `public/maps` (`earth`, `rut`, `granite`, `stone` with `-normal` and `-rough`), crpg-fallout `public/maps` (`arroyo`, `blacktop`, `sandstone` with `-n` and `-orm`), mech-shooter `public/terrain` (`strata`, `wash` with `-nrg`), browser-strategy `art/bank.png` with `bankSurface.png` (grass, road, flagstone and soil quadrants). The implementer opens the files, establishes each packed map's channel meaning by inspection and by the game's own shader or loader code (`src/` of that game), writes the meaning in a comment beside the binding, converts every set to the three plain images above, and records source and licence from the game's `ASSETS.md`. A set whose channels cannot be established is left out and reported; at least eight sets must load.

`bakeRegion` covers the square `[minX, minX + size]` by `[minZ, minZ + size]` plus `gutter` texels on every side, so the image is `texels + 2 * gutter` wide; texel `(i, j)` is centred at `minX + (i - gutter + 0.5) * size / texels`. Per texel: blend the sets by `weights` sharpened by each set's luminance as a height (so transitions are not straight fades), sampling each set at world-space UVs `position / metresPerTile` with bilinear filtering; `baseColor` is reflectance only; `normal` is the world-space normal of the heightfield perturbed by the blended tangent-space detail normal, stored as `rgb = n * 0.5 + 0.5`; `orm` is `r` = sky occlusion (horizon scan of the heightfield over 16 directions to 24 m, plus occluder boxes), `g` = blended roughness, `b` = 0 (metal); `light` is a separate image of `lightTexels` per side holding sun visibility in `r` (a ray march along `SUN_DIRECTION` against the heightfield and occluder boxes). Sky occlusion and sun visibility are evaluated on a coarser lattice (0.25 m) and interpolated. Nothing multiplies occlusion or light into `baseColor` (D4).

- [ ] **Step 1: Write the failing tests.** `groundSets.test.ts` (skipped with a stated reason when the kits root is absent): at least eight sets load; every image has equal width and height; every set has a non-empty licence. `bake.test.ts` (uses two synthetic sets built in the test, one flat red and one flat blue, both with a flat normal and roughness 0.5): image size is `texels + 2 * gutter`; with a world function stub whose weights are `[1, 0]` the base colour is pure red everywhere; **seam**: for two regions that share an edge, the right gutter columns of the left image equal the leftmost interior columns of the right image exactly, in all four maps; on flat ground the normal texel is `(128, 255, 128)` within 1 and sky occlusion is 255; a box occluder placed between a texel and the sun along `SUN_DIRECTION` makes `light` 0 there and leaves `baseColor` unchanged; `bakeRegion` called twice gives identical bytes; the pool returns the same bytes as the direct call.
- [ ] **Step 2:** Run; expected: fail.
- [ ] **Step 3:** Implement. The worker entry is `bakeWorker.ts` run with `node:worker_threads`; images cross as transferred buffers.
- [ ] **Step 4:** Run the tests and `npm run check:standard`. Then time one 1024² region with the real sets and print texels per second; report the number.
- [ ] **Step 5:** Commit.

### Task 12: `trial-world`: kit adapters, layout, the interior, routes

**Files:**
- Create: `standard/packages/trial-world/src/kits/kitTypes.ts`, `kits/strategyTown.ts`, `kits/vale.ts`, `kits/fallout.ts`, `src/layout.ts`, `src/interior.ts`, `src/routes.ts`, `test/kits.test.ts`, `test/layout.test.ts`, `test/routes.test.ts`

**Interfaces:**
- Consumes: `readGlb`, `prepareMesh`, `encodePms1`, `TextureCooker`, `repack`, `GateLog` (Tasks 5 to 7); `WorldFn`, `Recipe`, `rng` (Task 10); identity helpers (Task 3).
- Produces:

```ts
export interface KitAsset { id: string; mesh: SourceMesh; materials: Record<string /* slot */, KitMaterial>; footprint: { min: [number, number]; max: [number, number] };
  provenance: { kit: string; file: string; node: string; licence: string } }
export interface KitMaterial { baseColor?: RawImage; normal?: RawImage; orm?: RawImage; emissive?: RawImage;
  vertexColor: 'none' | 'tint' | 'ao'; alpha: 'opaque' | 'mask'; wrap: 'repeat' | 'clamp'; flipV: boolean }
export function loadStrategyTown(kitsRoot: string, log: GateLog): Promise<KitAsset[]>;   // buildings and props of browser-strategy
export function loadVale(kitsRoot: string, log: GateLog): Promise<KitAsset[]>;           // hex-tbs rocks
export function loadFallout(kitsRoot: string, log: GateLog): Promise<KitAsset[]>;        // crpg-fallout boulders, viaduct spans, hearth furniture
export interface Site { entity: number; asset: string; t: [number, number, number]; r: [number, number, number, number]; s: number; cell: { x: number; z: number } }
export interface Layout { sites: Site[]; town: { buildings: Site[]; interiorOf: string /* asset id */ }; bridge: World['mutationSites'][number];
  boxes: Map<number /* cellIndex */, CellEntry['sim']['boxes']> }
export function planLayout(recipe: Recipe, fn: WorldFn, assets: KitAsset[]): Layout;
export interface Interior { roomId: string; mesh: SourceMesh; materials: Record<string, KitMaterial>; props: Site[]; door: { at: [number, number, number]; teleport: World['teleports'][number] } }
export function buildInterior(recipe: Recipe, building: Site, assets: KitAsset[]): Interior;
export function planRoutes(recipe: Recipe, fn: WorldFn, layout: Layout): { routes: World['routes']; teleports: World['teleports']; spawn: World['spawn'] };
```

Adapters: each loader reads its kit's GLBs with `readGlb`, splits them into named assets (one per top-level node, for example `Tea_Inn`, `Cottage`, `granite3`, `RoadSpan`), and **reproduces the game's own material logic** as plain images and flags: for browser-strategy that means reading `src/shipyard.js`, `src/surfaces.js` and `src/stock.js` (the UVs are flipped, a packed surface texture holds roughness in alpha with a remapping, colour is the atlas times the vertex tint, lanterns emit) and expressing it as `flipV`, `vertexColor: 'tint'`, a repacked `orm` and an `emissive` image; for the others, the game's loader for that kit. Each adapter file starts with a comment listing the game source files it was derived from and what each rule became. Every asset carries its provenance from the kit's `ASSETS.md`. An asset the adapter cannot bind is skipped with a `warn` finding; the town needs at least six building assets and the scatter at least twelve rock assets, or the loader reports failure.

`planLayout`: buildings on lots along the town's road loop inside `recipe.town.radius`, facing the road, not overlapping (footprints separated by at least 1 m), between 20 and 30 of them, each with an entity id `reservedEntityBase(grid) + 64 * n`; rocks scattered by a seeded Poisson process where `weights` favours stone, none on roads, in the town or under water, at most 24 per cell, entity ids `cellEntityId(grid, x, z, 1 + k)`; the bridge site at `recipe.bridge` with its two bank abutments placed now (viaduct end pieces), `entityCount` reserved for the spans that phase 6 will add, and bounds that cover both banks; a collision box per building and per rock over 1 m. Every site's `y` is the terrain height at its position. `buildInterior` makes one walkable room for the chosen building: a box of walls, floor and ceiling sized to the footprint minus 0.4 m with a doorway, between four and eight furniture props from the fallout hearth assets, a `door` interactable outside and a teleport inside. `planRoutes` produces three routes (the review's three workloads): `rural-fast` at 32 m/s, a winding path between 6,000 and 8,000 m long that stays 48 m inside the grid's edge, avoids the town and does not cross water except at the bridge site; `town-approach` at 8 m/s from 300 m outside the town along a road to its centre and through two streets; `town-orbit` at 4 m/s, a closed circle of radius 40 m around the centre; teleports `town-centre`, `interior`, `far-corner`, `bridge-west` and `cliff-top`; the spawn at the start of `town-approach`.

- [ ] **Step 1: Write the failing tests.** `kits.test.ts` (skipped with a reason when the kits root is absent): the town loader returns at least six assets with distinct ids, each with a base colour image for every slot and provenance with a licence; `Tea_Inn`'s material has `flipV: true` and `vertexColor: 'tint'`; the vale loader returns at least nine rocks each under 6 m; no gate finding is a `refuse`. `layout.test.ts` (synthetic box assets, so it always runs): 20 to 30 buildings, pairwise footprints at least 1 m apart, all inside the town radius; no rock on a road (`roadMask > 0.5`), in the town or below the waterline; at most 24 rocks in any cell; every entity id is unique and building ids are `>= reservedEntityBase`; every site's `y` equals `fn.height` at its `x, z` within 1 cm; the layout is identical for the same recipe and different for another seed; the bridge bounds contain both `recipe.bridge` points. `routes.test.ts`: `rural-fast` length is within 6,000..8,000 m, every point is at least 48 m inside the grid, no segment enters the town radius; `town-orbit`'s first and last points coincide; the five teleports exist and lie inside the grid; all route ids are unique.
- [ ] **Step 2:** Run; expected: fail.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests and `npm run check:standard`. Run `npm run cook -- inspect` on `browser-strategy/public/town.glb` and attach the output to the report.
- [ ] **Step 5:** Commit.

### Task 13: `trial-world`: generate, the miniature world, the pilot recipe

**Files:**
- Create: `standard/packages/trial-world/src/generate.ts`, `src/cli.ts`, `src/main.ts`, `recipes/mini.json`, `recipes/pilot.json`, `test/generate.test.ts`, `test/miniWorld.test.ts`; `standard/packages/engine-world/test/fixtures/mini-world/` (cooked files), `standard/packages/engine-world/test/miniWorld.test.ts`
- Modify: `standard/packages/trial-world/src/index.ts`

**Interfaces:**
- Consumes: every earlier task.
- Produces:

```ts
export interface GenerateOptions { recipe: Recipe; out: string; kitsRoot: string; synthetic?: boolean; onProgress?: (done: number, total: number) => void }
export interface GenerateResult { worldPath: string; catalogSha256: string; provenancePath: string; cells: number; gates: GateFinding[]; seconds: { bake: number; encode: number; meshes: number; total: number } }
export function generateWorld(o: GenerateOptions): Promise<GenerateResult>;
export function runCli(argv: string[], out: { log(s: string): void; error(s: string): void }): Promise<number>;
```

`generateWorld` cooks shard by shard: loads kit assets once and cooks each asset's mesh and textures once (shared blobs); for each shard bakes its coarse maps (`shardTexels` over the shard) and, for each of its cells, the heightfield, the detail maps (`detailTexels`), the cell's own coarse maps (`coarseTexels`), the placements from the layout and the sim layer; a cell's detail layer lists the heightfield at stride 1, its coarse layer the same heightfield at stride 4; every bake yields four maps, `light` at a quarter of the others' side (at least 16 texels); a terrain material's `uvScale` and `uvOffset` address the interior of its maps, inside the gutter; kit meshes are prepared with LOD errors `[0, 0.05, 0.25]` metres; rocks use LOD 0 in the detail layer and their last LOD in the coarse layer; the root layer holds maps of `rootTexels` over the whole grid and a heightfield of the whole grid at 2 m spacing (513 samples); then it writes the catalog and the manifest with `bootstrap` set to the root layer's blobs plus the spawn cell's sim and coarse blobs, and writes `provenance.json` beside it (for every source file used: kit, path, sha256, licence, and the assets or ground sets made from it; the provenance stage of the cook). With `recipe.cells` set, only those cells get detail and coarse layers; every other cell of the grid still gets its heightfield and sim layer so the catalog stays whole. `synthetic: true` replaces the kits by generated box assets and flat-colour ground sets, for tests and for the miniature world's portability. After each shard the process checks its resident set (Global Constraints). A second run over a finished or partly finished output reuses the store and the cache.

CLI: `npm run trial:world -- generate --recipe <mini|pilot|trial-1km|path> [--out <dir>] [--jobs N] [--synthetic]` and `npm run trial:world -- recipes`. Exit 1 when any gate refused; exit 2 for bad arguments.

`recipes/mini.json`: seed 7, a 2×2-cell grid of 32 m cells with `shardCells: 2`, `detailTexels: 64`, `coarseTexels: 16`, `shardTexels: 32`, `rootTexels: 32`, `gutter: 4`, `supercompression: 'none'`, the town centred so that one building, its interior room, one shared rock placed twice and the two bridge abutments all fall inside the four cells. `recipes/pilot.json`: seed 20261218, the full 32×32 grid of 32 m cells at origin `(-512, -512)` with `shardCells: 4`, height range `-64..192`, `heightSpacing: 0.5`, `detailTexels: 1024`, `coarseTexels: 128`, `shardTexels: 256`, `rootTexels: 1024`, `gutter: 4`, `supercompression: 'none'`, `jobs: 8`, and `cells` set to a 4×4 block that contains the town centre, a road, the bridge site or a cliff, and open country (the implementer picks the block by evaluating the world function and states which cell holds what).

- [ ] **Step 1: Write the failing tests.** `generate.test.ts` (synthetic, `writeFakeKtxTool` from `@pof-std/engine-cook`, a temporary directory): generating `mini` gives a world that `verifyWorld` reports `ok: true`; a second run performs no texture encode and gives the same `catalogSha256`; deleting one blob and running again restores it; a recipe with `cells` covering one cell gives detail layers for that cell only and sim layers for all four. `miniWorld.test.ts` in `trial-world` (only with `POF_COOK_HEAVY=1`): regenerating `mini` with the real tool and the real kits into a temporary directory gives the same `catalogSha256` as the committed fixture's `world.json`. `engine-world/test/miniWorld.test.ts` (always runs, reads the committed fixture with `node:fs` in the test): `parseWorld`, `parseCatalog` and every shard parse; every blob named exists in the fixture folder and hashes to its name; every mesh and heightfield decodes; the fixture holds at least one room, one placement pair sharing a mesh, one mesh with two LODs and one mutation site; the fixture folder is smaller than 3 MiB.
- [ ] **Step 2:** Run; expected: fail.
- [ ] **Step 3:** Implement `generate.ts`, the CLI and both recipes.
- [ ] **Step 4:** Run `npm run trial:world -- generate --recipe mini --out standard/packages/engine-world/test/fixtures/mini-world` with the real tool and kits; run `npm run cook -- verify --world standard/packages/engine-world/test/fixtures/mini-world --views`; expected: `ok`, and look at the three images it writes for one teleport (they are not committed). Run the tests, `POF_COOK_HEAVY=1` for `miniWorld.test.ts`, and `npm run check:standard`.
- [ ] **Step 5:** Commit the code, the recipes and the fixture folder. Note in the docs that the fixture is the world every later lane develops against and how to regenerate it.

### Task 14: The pilot, its measurements and the frozen policy (directing session)

**Files:**
- Create: `standard/packages/trial-world/recipes/trial-1km.json`, `standard/trials/evidence/phase1b-pilot.json`, `phase1b-pilot.md`, `standard/trials/evidence/phase1b-views/pilot-*.webp` (at most 12 images, each under 200 KiB)

- [ ] **Step 1:** `npm run trial:world -- generate --recipe pilot`; record `seconds` and the gate findings. Any `refuse` stops the task.
- [ ] **Step 2:** `npm run cook -- verify --world <pilot dir> --views`; expected `ok: true`. Read the eye-level and oblique images for every teleport that lies in the pilot block. Reversed faces, a missing building, a visible seam between cells, black or magenta ground, or a floating or buried object is a defect to fix before going on (one fix round through a builder lane with a scoped review).
- [ ] **Step 3: Determinism.** Cook the pilot again into a second directory with `--jobs 3`. Expected: the same `catalogSha256`. A difference stops the task.
- [ ] **Step 4: Supercompression.** Cook the pilot with `supercompression: 'zstd'` into a third directory. Record stored bytes per map role for both, the encode time for both, and the verifier's transcode time per megapixel for both.
- [ ] **Step 5: Density ladder.** For two pilot cells (one town, one open country) cook the detail maps at 256, 512, 1024, 1280 and 1536 texels and render the same eye-level and oblique views; record bytes per cell and keep the image crops. This is the quality-per-byte control: it shows what each step of density buys on screen.
- [ ] **Step 6: Projection.** From the pilot's measured bytes per cell by cell kind, project the full world's D2 total and each route's turnovers for every density of the ladder under the chosen supercompression.
- [ ] **Step 7: Freeze.** Write `trial-1km.json`: the pilot recipe without `cells`, with `supercompression` set to `zstd` if it saves at least 10 % of stored bytes and costs at most 25 % more transcode time, otherwise `none`; and `detailTexels` set to the smallest ladder value whose projected total is at least 4.6 GiB (4,939,212,390 bytes). If no value up to 1536 reaches it, stop and report to the owner with the numbers: the honest options are then a larger region or more map layers, and that is the owner's call. Record each choice and its measurement in `phase1b-pilot.md`, including what the density ladder showed.
- [ ] **Step 8:** Commit the recipe and the pilot evidence.

### Task 15: The kilometre, the check and the record (directing session)

**Files:**
- Create: `standard/trials/evidence/phase1b-world.json`, `phase1b-world.md`, `standard/trials/evidence/phase1b-views/world-*.webp` (the overview and two views per teleport, each under 250 KiB)
- Modify: `docs/architecture/standard.md`, `standard/README.md`, `standard/trials/evidence/phase1a-findings.md` (one carried gap, below), `docs/superpowers/specs/2026-12-18-poof-3d-engine-trial-design.md` (section 9's sentence about which kits have terrain and a town, corrected to what the inventory found), `.claude/fleet-memory.md`

- [ ] **Step 1:** `npm run trial:world -- generate --recipe trial-1km`. Record wall time, peak resident set and gate findings.
- [ ] **Step 2:** `npm run cook -- verify --world <dir> --views --transcode-sample 200`. **The phase check passes when all of these hold**, and the report states each one:
  1. `ok` is true: every blob reachable from the one profile exists, hashes to its name and decodes.
  2. `passesFourGiB` is true: distinct stored bytes exceed 4,294,967,296, with `containerOnlyDuplicates` equal to 0.
  3. Every route, the spawn and every teleport are valid, and every interactable target resolves.
  4. `demand['rural-fast'].desktop.turnovers` is at least 5.0.
  5. The pilot's determinism result (Task 14 Step 3) is recorded as equal.
  6. The bootstrap set plus manifest and catalog root is reported against 4 MiB, with code and decoders stated as unmeasured.
- [ ] **Step 3:** Look at the overview and every teleport's two views; convert the kept ones to WebP with `sharp` and commit them with the two evidence files. The evidence records the world's `catalogSha256`, the recipe's sha256, the toolchain versions, the sizes by kind and by layer, and every gate finding count by gate and state.
- [ ] **Step 4:** Add to `phase1a-findings.md` under "Known gaps carried into phase 2": neither Poof's WebGPU executor nor the kernel requests the `texture-compression-bc` feature, and wgpu's WebGL2 backend advertises BC support only when four extensions are present together; phase 2 starts with a compressed-texture capability probe and an upload, sample and read-back fixture, and locked execution must name the common target it used (found in the round 5 review).
- [ ] **Step 5:** Update both docs (the three formats, the three packages, how to regenerate the world and the fixture, where the evidence is). Append the fleet-memory lines (`git commit --only .claude/fleet-memory.md`). `npm run check:standard`. Commit.

---

## What this plan leaves for later phases

- Both looks. The cooked inputs (base colour, normal, occlusion/roughness/metal, emissive, light) are the same for the stylised and the realistic look; phase 3 renders both from them.
- Navigation data, and closing cracks between heightfield strides (phase 2).
- Streaming, the memory ledger and real turnovers (phase 2 and 4). Phase 1b proves the content can demand them; it does not prove an executor survives them.
- Textures, normals and LOD selection in the executors, and the compressed-texture capability probe (phase 2).
- Tiled detail materials over a coarser unique terrain, the production alternative the density ladder points at (phase 3, with the looks).
- The populated town, more interiors, vegetation, building lightmaps and new generated textures (phase 5).
- Packed or ranged delivery behind the resolver seam, and native BC7 or ASTC variants to price transcoding (phase 4).
- The bridge's spans and the world-mutation format (phase 6). Their site, bounds and entity ids exist now.
