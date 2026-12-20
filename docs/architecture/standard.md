# The Standard (`standard/`)

The Standard is the headless core of PoF as an open, locally run hub for AI-assisted game
developers. It lives in `standard/` inside this repo but is built as a separate package set: it
does not import the Next app, and the app imports it only through one alias. Version `0.1.0`
(`STANDARD_VERSION`).

It will hold a package format for web-playable games, a story-game engine and player, a model
broker, a sandbox, a certifier and gated know-how packs. Today it holds the wire formats
(`contracts`), the story engine and player, know-how packs, and stage 1 of the **Poof engine**:
Poof's own browser game engine for phones and desktop browsers (deterministic core, an owned
render interface with PixiJS v8 as adapter #1, input, a sandboxed host frame, a dev player) and
**Poof Bridge**, the helper that lets a game reach the player's own Claude Code / Codex
subscription. Design record: Obsidian `Spark/ideas/poof-engine.md`.

## Home and layout

```
standard/
  package.json            pof-standard (private, ESM, workspaces: packages/*)
  tsconfig.base.json      strict, noEmit, bundler resolution, .ts-extension imports, erasable syntax only
  tsconfig.json           paths: @pof-std/* -> ./packages/*/src/index.ts (+ the story-engine deep alias)
  vitest.config.ts        regex aliases for @pof-std/<name> and @pof-std/story-engine/<module>; environment node
  test/boundaries.test.ts the import-boundary gate
  PROVENANCE.md           where the story engine and player were copied from, and every deliberate change
  knowhow/
    frameworks/<id>/framework.json   one know-how pack per genre and engine (pof.framework/1)
    proposals/                       proposed rules with their proving fixtures
  packages/<name>/
    package.json          @pof-std/<name>; "pofStd": { "browser": true } when browser-safe
    src/index.ts          the package's only entry
    test/                 vitest files
```

A new package is a new folder under `packages/`: the wildcard alias, the tsconfig `include`, the
vitest `include` and the boundary test pick it up with no shared-file edit.

### Packages

| Package | Browser-safe | Role |
|---------|--------------|------|
| `@pof-std/contracts` | yes | the wire formats below |
| `@pof-std/story-engine` | yes | the decision-story format (`pof.decision-game/1`) and its pure rules. A game is one JSON document with no scripting; a document without the `format` key is read as version 1 and the read is marked `upgradedFrom: 'unversioned'`. It keeps one deep alias, `@pof-std/story-engine/<module>`, because the copied code imports by module |
| `@pof-std/story-player` | yes | the React player. Media, model answers and pictures arrive as props (`MediaResolver`, `LiveSeam`, `WorldSeam`, `PaintSeam`); with no seam a live screen plays its written choices. `frame` is optional: absent, the player draws its own dialogue box, choices, HUD and ending |
| `@pof-std/knowhow` | no | loads and validates framework packs, holds the check registry (`editorial-tells`, `fingerprint-unique`), and runs the proposal gate: a rule lands only when its check fails the failing fixture and passes the passing one |
| `@pof-std/engine-core` | yes | the deterministic headless core of the Poof engine: seeded RNG with logged purpose-tagged draws, a 60 Hz fixed-step clock, the battle model as data (zod, loaded from a `pof.engine-game/1` manifest's `data` files), a pure `step(state, command, content) -> { state, events, draws }`, typed hooks, three reference bots, a headless sweep, replay hashes and `pof.save/1` helpers |
| `@pof-std/engine-render` | yes | the engine's render seam, with no renderer library: a retained `Scene` of sprites (material = albedo/normal/emissive asset ids + blend + tint, atlas frame, x/y, z = depth), lights (point with height, ambient, rim) and layers (parallax, sort mode), edited only through the pure `applyCommands` (`add / set / remove / camera / effect / background / advance`); `diffScenes`, the layer-major 2.5D draw order, `frameView`, the measured fidelity-tier controller, and the `Renderer` / `AssetSource` interfaces. Asset ids, never URLs |
| `@pof-std/engine-pixi` | yes | adapter #1 of `Renderer` on PixiJS v8 (WebGL; WebGPU opt-in renders flat tint). Batched albedo/normal/emissive stages, one container per layer, viewport culling, unchanged frames skipped; deferred normal lighting (up to 8 point lights + ambient + rim); floor tier = CPU light tint. `test/golden.test.ts` renders a lit sample scene in headless Chromium (SwiftShader), so the Standard gate needs Playwright's Chromium; `POF_UPDATE_GOLDEN=1` rewrites the golden, `POF_RENDER_PERF=1` adds a 200-sprite perf run |
| `@pof-std/engine-input` | yes | named actions bound to keys, touch (tap anywhere + regions), mouse and gamepad. Every press carries its DOM event's own `timeStamp` and the sim frame of that time from the game's `InputClock` seam; drops key auto-repeat, the compatibility mouse echo of a touch and contact bounce; buffers early presses for timing windows |
| `@pof-std/engine-host` | yes | both sides of `pof.host/1` + `pof.ai/1`. Host: `createHost` frames the game with `sandbox="allow-scripts"` only (opaque origin), validates every message, answers each request id once, refuses undeclared stores `not-declared`, rate-limits, forwards visibility. Stores: `host` (IndexedDB on the host origin, never overwrites a newer save), `file` (download / pick a `.poofsave.json`). AI: `chainAi` over `bridgeAi` (Poof Bridge) and `keyAi` (stub) in the manifest's `playerProviders` order. Game side: `connectHost` and `createLocalStore`. Save hashes use a pure-TS sha256 (`crypto.subtle` is absent on a LAN http page); `standard/test/engine-save-hash.test.ts` pins it to engine-core's |
| `@pof-std/engine-play` | no | the dev player: `npm run play -- <gameDir> [--port N] [--lan]` serves the host page (status strip: fps, tier, bridge, stores) and the game at `/game/` (CSP `sandbox allow-scripts`) from a valid `game.poof.json`. Sample game in `engine-play/sample/`; `e2e/browserCheck.ts` drives it in headless Chromium |
| `@pof-std/bridge` | no | Poof Bridge (`npm run bridge`), see below |
| `@pof-std/engine-render3d` | yes | the boundary between the 3D spine and whatever draws (an **executor**), at boundary version 2: generational handles, world-change batches with a binary codec (destroys, then creates, then transforms; a refused batch changes nothing; each row names the part of its mesh it draws), resource commands (meshes with LODs and parts in the `pms1` or `terrain` layout, textures by level in four targets, materials naming up to five textures), the frame request (with an optional debug role), the `Executor` interface and its contract, the shared executor rules (`createRenderWorld`, `createResourceLedger`, `stageResources`, `planDraw`, `materialReady`), the camera and culling helpers (`perspective`, `lookTo`, `multiply`, `sphereInFrustum`), the reference shading equations (`shade`), the fixed probe scene with its expected pixels and the conformance scenes (built from caller-given texture levels; the texture fixtures' stated colours are constants here, and `zeroTextures` gives zero-filled levels until real bytes are wired). No WebGL, WebGPU or PlayCanvas type |
| `@pof-std/engine-exec-cpu` | yes | the CPU reference executor (boundary version 2): opaque triangles with LOD and part selection, near-plane clipping, back-face culling and the viewport limit, in plain TypeScript, with float64 vertices rounded to float32 world positions and float32 depth; colour is the material factor only (it holds no texels, so no sampling, vertex colour or lighting; `debugRole` gives 255, 0, 255 or 0, 0, 0); the neutral reference the GPU executors are compared with on entity ids and depth, and a way to test what is on screen without a GPU |
| `@pof-std/engine-exec-poof` | yes | executor 2 of the trial: Poof's own renderer, with a WebGL2 backend (`src/gl`) and a WebGPU backend (`src/gpu`) behind one router, complete at boundary version 2. Both mesh layouts with one program or pipeline per layout per pass (`pms1` decoded in the vertex stage, `terrain` as stored floats; vertex bytes uploaded as they arrive, one index buffer per LOD at its own width), the D6 vertex stage with an invariant position, back faces culled, LOD and part from `planDraw`; textures with exactly their levels, each uploaded at its own size, in the sRGB format when asked, from its own format table (`src/textures.ts`: `bc7`, `astc4x4`, `etc2` reported only when the WebGL2 extension or WebGPU device feature is present (the device asks for every compressed feature the adapter offers), `rgba8` always); a sampler per wrap (trilinear, no anisotropy), the `shade()` rule written as encoded sRGB and `debugRole`; `meshGpu` and `textureGpu` count the bytes as they arrived, so the runtime's ledger reconciles byte for byte. Within one pass a texture, a sampler and a vertex array (WebGL2), or a vertex buffer, an index buffer and a bind group (WebGPU), is bound only when it differs from what is bound; on WebGL2 a LOD's instance attributes are pointed again only when its group starts at another instance; instances are packed without a typed-array view per row; the WebGPU canvas is configured opaque in the browser's preferred canvas format (a capture's colour target stays `rgba8unorm`). WebGPU error scopes are popped in a `finally` and a rejected pop is an error; on WebGL2 `getError` (a blocking round trip to the GPU process) is called exactly once per resource batch after all its uploads, once per `render` after the draw and once per `capture`, the same policy as the PlayCanvas executor's WebGL2 path (ruling R41; the kernel's wgpu backend calls none); a WebGL2 init that fails part-way, and `destroy`, delete every GL object and release the context. Imports only `@pof-std/engine-render3d` |
| `@pof-std/engine-exec-playcanvas` | yes | executor 1 of the trial: PlayCanvas Engine pinned at 2.25.0 behind the boundary, complete at boundary 2 on WebGL2 and WebGPU (Task 13): each mesh's vertex bytes in one VertexBuffer as they arrive (both layouts through `VertexFormat`, no expansion), one IndexBuffer per LOD at its width, one PlayCanvas Mesh per (LOD, part) over them with its own primitive range and buffers owned by the executor; textures as `Texture` with exactly the levels given in BC7, ASTC 4x4, ETC2 or RGBA8 (sRGB forms when asked), the targets from the device; four ShaderMaterials (colour and ids per layout) with the D6 vertex stage (the WGSL vertex shaders return their own output struct with an `@invariant` position, since PlayCanvas's generated one has none) and the `shade()` rule; PlayCanvas keeps sampler state per texture, so a texture held materials name under both wraps gets a second copy for the other wrap (ruling R29, feature `wrap-per-texture`), counted in `textureGpu` and shown as `textureVariantGpu`; with `release-sources` it is made only in the texture's own batch and a later conflict answers `failed`; each pass puts the plan's groups in its layers in plan order. PlayCanvas keeps a CPU copy of every vertex and index buffer and of every texture's levels, measured as `meshCpu` and `textureCpu`; `createPlayCanvasExecutor({ releaseSources: true })` (feature `release-sources`, the harness query `executorConfig=release-sources`) drops the texture copies (those textures are handed the arriving bytes without a copy, since PlayCanvas uploads them in the constructor). `render` fills the colour layer only, each draw group keeps one view of its instance storage, the WebGPU device is created with `alpha: false` so PlayCanvas configures the canvas opaque as Poof does, and `stats()` keeps its measured sums until a batch commits or the device is lost. On WebGL2 `getError` is called exactly once per resource batch, per `render` and per `capture`, as in Poof's WebGL2 backend (ruling R41). `src/pcShim.ts` is the only door to PlayCanvas internals and lists every such call in `SHIM_CALLS` (ten: a frame on demand, the forward draw-call counter, the tracked GPU total, the WebGPU device, starting the WebGPU device, the device's loss flag, the WebGPU compression flags, dropping texture sources, limiting a WebGL2 texture to its levels, losing a WebGL2 context) and in `SHIM_RELIANCES` the one behaviour it relies on without calling it (the WGSL processor passing a vertex shader's own `@invariant` output struct through); the stock configuration needs all of them but dropping texture sources, so it is not "public API only". `init` answers `init-failed` for any PlayCanvas version but the pinned one, naming both. `test/shim.test.ts` reads the pinned type declarations to enforce the door, reads of tagged members and string literals that name one (a computed key) included |
| `@pof-std/engine-exec-wgpu` | yes | executor 3 of the trial: the loader and adapter for the Rust kernel in `standard/kernels/poof-kernel` (wgpu 31.0.1, one WebAssembly build for WebGPU and WebGL2), complete at boundary 2 on both APIs: it decodes PRS2, PWC2 and PFR2 with every refusal of the TypeScript decoders, reproduces `planDraw` and `commandViolation` in Rust (tested by `cargo test` against fixtures the TypeScript encoders wrote, `tests/fixtures.mjs`), draws pms1 and terrain meshes with u16 or u32 indices per LOD, textures with exactly their levels in the target's sRGB or linear format (every compressed feature the adapter offers is requested; `info.textureTargets` is what the device granted), a sampler per wrap, the WGSL of Poof's WebGPU backend (vertex stage D6, `@invariant` position, back faces culled, `shade()`, the debug role), and the viewport rule instead of clamping. The adapter answers `busy`, a loss, and the shared `createResourceLedger().check` with the kernel's limits before encoding, so the refusal order is every executor's by construction; the kernel checks the same rules again for its own safety and its refusals reach the caller as `failed` with its reason (a kernel used without this adapter has the ordering rules only from its own ledger). Resource batches are decoded without copying their vertex, index and texture bytes, and buffers are filled with `Queue::write_buffer` (on WebGPU a mapped range would be copied through WebAssembly memory); `stats()` reports `lastBatchCopyBytes` (the encoded batch that crossed into WebAssembly memory) and `lastBatchStagedBytes` (what the uploads copied inside it: on WebGPU only the 4-byte tails of buffers that are not whole words, on WebGL2 also wgpu's staging copy of every buffer and texture upload). The kernel submits to the queue after each batch's creates, inside the batch's error scopes: wgpu keeps a write pending until the next submit, so a settle of many batches would otherwise hold every batch's staging copy in WebAssembly memory at once and issue no GL upload before the first frame; with the submit one transient copy per upload remains (wgpu frees it at a later submit, once the batch's GL fence has signalled), and `wasmMemory` is the largest size the kernel has needed, not what it holds. On WebGPU the surface is configured in the canvas's preferred format (the first of the surface's capabilities, `bgra8unorm` or `rgba8unorm`), the same canvas format policy as Poof's and PlayCanvas's WebGPU paths, and the present pipelines are built for it; on WebGL2 it is `rgba8unorm`; a capture's colour target is `rgba8unorm` on both. A frame whose instances would need an instance buffer over the device's `max_buffer_size` is refused (`drawn: false`, capture rejects) and the next frame draws. `forceLoss` destroys the WebGPU device or loses the WebGL2 context through `WEBGL_lose_context`; `destroy` loses the WebGL2 context and the adapter unconfigures the WebGPU canvas, so a page can create many executors; `init` on a canvas whose WebGL2 context is lost answers `init-failed` with the text of the two TypeScript executors (wgpu would otherwise trap on it). The adapter checks a batch against its executor life before it calls the kernel and keeps `busy` per life, so a destroy in the same turn answers `failed`; a kernel trap (`WebAssembly.RuntimeError`; the build is `panic = "abort"`) is reported as "the kernel aborted" by every later call and by the next `init` on the page, never as a raw rejection; a viewport side the frame encoding cannot carry (not an integer in 0..4294967295) is refused in the adapter by the contract's viewport rule (`render` answers `drawn: false` with `viewport` in `lastRenderError`, `capture` rejects), while 0 and a side above the limit are carried to the kernel's own rule. Build with `npm run trial:kernel` (both cargo steps `--locked`; wasm-bindgen removes the `name` and `producers` sections, so `pkg/size.json` describes a file without debug names); `target/` and `pkg/` are git-ignored |
| `@pof-std/engine-world` | yes | how every runtime and tool interprets a cooked world: the cell grid (`cellIndex`, `cellAt`, `cellBounds`, `shardOf`), stable entity ids (2048 per cell, `cellEntityId`/`entityCell`), checked size arithmetic (`checkedMul`/`checkedAdd`), the blob result and decode-limit types, a KTX2 header and level-index reader, the PHF1 heightfield blob (encode, decode, `heightAt`, the one `heightfieldTriangles` order) and the PMS1 meshopt mesh blob (header and per-LOD decode; imports only `meshoptimizer/decoder`) and offline route demand (`residentBytes` per resource kind; `routeDemand` walks a route in 1 m steps, the wanted set being the detail, room and sim layers of cells within a Chebyshev cell radius, the coarse layers of shards and their cells within a shard radius, and the root, resources identified by sha256 across shards: initial, admitted, peak bytes and turnovers). The shared reading helpers: the PMS1 canonical layout (`PMS1_OFFSETS`, `pms1OffsetsOf`, `canonicalVertices`), a terrain mesh builder with skirts and parts (`buildTerrainMesh`; a skirted mesh has part 0, every index, which the colour and id passes draw, and part 1, the surface alone, for a shadow pass, since a skirt casts no shadow), the terrain frame and ground query (`layerFrame`, `groundHeightAt`), the texture level rules (`baseLevelFor`, `suffixRange`, `residentTextureBytes`) and descriptor-derived decode limits (`limitsFor`), and the level policy (`LEVELS_V1`, `wantedLevels`: per-shard terrain level and per-cell placement level around a camera cell; `activeLevels`: what is drawn given what has loaded, a shard takes its wanted level when ready, else holds a finer previous one, else the finest ready coarser one; placements have no hold; `wantedResources`: the resident set with each texture's base mip level) and its offline forecast (`forecastRoute`: initial, admitted and peak bytes, turnovers and cell transitions along a route), and the readers of the catalog revision 2 fields, each returning the value or its default so no reader repeats one (`materialKind`, `materialFamily`, `materialAlphaCutoff` with `DEFAULT_MASK_CUTOFF` 0.5, `placementTint`, `placementLight`) with `catalogShardMismatch` (a world's catalog and shard of different format revisions). No `node:*` import |
| `@pof-std/engine-cook` | no | the cook: the gate log (four states, `refuse` stops a stage), the blob store (`<root>/blobs/<2 hex>/<sha256>`, a temp-name write then a hard link to the final name, which fails with EEXIST where a rename would replace, so a blob that landed first is never overwritten; `get` re-hashes), `looseResolver` (the `BlobResolver` seam), the cook cache (one JSON file per sha256 of `canonicalJson` key; a corrupt file is a miss; `canonicalJson` throws a TypeError on anything but plain objects, arrays, strings, finite numbers, booleans and null; a key holds the `sourceDigest` of the code that decides its output (LF-normalised, read once per process): `meshCodeDigest` for meshes, the full `ktxArgs` list for textures, so an edit misses without a version bump; one gap is carried into phase 2: a bake cache entry holds its four already-encoded terrain textures and its key has no `ktxArgs`, so after changing the encoder's arguments bump `BAKE_VERSION` or cook into a fresh folder), `readGlb` (plain GLB 2.0 to scene-space `SourceMesh`es with named gates), `buildGlb` (test helper), `prepareMesh` (mesh gates, merge into one range per slot, tangents, per-slot `LockBorder` LODs, vertex-cache order per slot range and one fetch remap from LOD 0), `encodePms1` (asset-local quantisation, the PMS1 blob and its `MeshResource` descriptor), `locateKtx` (the pinned ktx 4.4.2 from `tools.json`, version and sha256 checked) and `ktxArgs`, `createTextureCooker` (raw RGBA to a KTX2 UASTC blob through a pool of at most `jobs` ktx processes; size gates, the container checked with `readKtx2Info`, the blob stored before the cache entry that names it, a `TextureResource` with per-level sha256) and `repack` (channel packing), `encodeFakeKtx2` with `writeFakeKtxTool` (a stand-in ktx for tests: UASTC solid-colour blocks, box-filtered mips, the real container layout) and `loadTranscoder` (three's Basis transcoder in Node, independent of the encoders), `openCatalogWriter` (drafts that hold whole descriptors to `shards/<x>_<z>.json`, `catalog.json` and `world.json`: descriptors interned by sha256, materials by canonical JSON, layer `resources` computed, entity uniqueness per layer and per shard, every blob checked in the store, each file validated by its contract parser and written atomically, `world.json` last; it writes catalog format revision 2: a draft material states its `kind`, and a placement's `tint` and `light` are written only when not the default) `verifyWorld` (the independent verifier under `src/verify/`, reading both catalog format revisions and refusing a shard of another revision than its catalog, which imports no encoder, writer, process pool or generator, enforced by `verifyIndependence.test.ts`: from the files alone it checks the world, catalog and shard hashes, grid coverage, entity uniqueness per level of detail, interactable targets and positions, every layer and sim heightfield against its frame (`(samples - 1) * spacing` equal to the cell size for sim, detail, cell coarse and rooms, the shard size for shard coarse, the grid size for the root) and every terrain stride against `samples - 1` (`heightfieldFrameProblems`, without relying on the contract), then reads every distinct blob 8 at a time, checks length and sha256, decodes heightfields and meshes, reads every KTX2 level index against its descriptor and inflates every level of every texture (zstd, or as stored for `none`) to exactly the length a UASTC level of the descriptor's size is, transcodes a seeded sample to BC7 with timing, counts container-only duplicates over every blob by decoded fingerprint (mesh: quantised vertices and LOD 0 indices; heightfield: samples; texture: size and inflated level 0), sums stored bytes per kind, measures the bootstrap set and runs route demand for desktop (800 MiB) and phone floor (400 MiB); problems carry `where` as `world`, `catalog`, `shard x,z`, `cell x,z detail|coarse|sim|room id` or `root` and are sorted so a report is byte-stable; a blob that is missing, unreadable or fails its hash is counted in `unreadableBlobs`, left out of every total, and stops `passesFourGiB`; a check that throws becomes a problem at its blob; a terrain the views cannot triangulate is a problem at its layer), `reportMarkdown`, the software views (`src/verify/raster.ts`, `sceneFromCatalog.ts`, `views.ts`: depth-buffered, back-face culled, Lambert-lit 960x540 PNGs from decoded blobs: a top-down overview and per teleport an eye-level and an oblique view, plus the same pair (`at-<k>-eye.png`, `at-<k>-oblique.png`) per extra viewpoint `viewAt` standing on the ground read bilinearly from the cell's cooked sim heightfield (a point outside the grid is a `world` problem and the other views are still written); textures are sampled at `textureLevel` for the target `viewTexels` (default 256 texels); each view has its own decoded-asset LRU cache bounded at 512 MiB, dropped when the view is written) and the `poof-cook` command line (`npm run cook -- inspect <file.glb>`, `verify --world <dir> [--transcode-sample N] [--views] [--views-dir <dir>] [--view-texels N] [--view-at <x>,<z>,<yawDegrees>]...` (`--view-texels` 64 to 4096, `--view-at` repeatable, yaw in degrees, both only with `--views`; prints the report, writes `<dir>/verify-report.json` only into a folder that exists, exit 0 ok, 1 problems, 2 bad arguments), `help`; `runCli` never exits the process) |
| `@pof-std/trial-world` | no | the generator of the trial world. `parseRecipe` (the generator's private input, not a wire format: a zod `strictObject` reusing `WorldGridSchema` and `Slug`; refuses a non-square grid, a `cells` block outside the grid or inverted, a `heightSpacing` that does not divide the cell, texel counts not multiples of 16, a gutter that leaves a map or its light map off the four-texel alignment, a map side above 8192, a grid origin or shard size off the 2 m coarse lattice (`COARSE_SPACING`), more than 8,191 shards (`MAX_SHARDS`, the reserved shard terrain entity range), a town or bridge outside the grid) with `lightTexelsFor` (a quarter of the side, at least 16) and `lightGutterFor` (the gutter scaled with it, so one UV transform addresses all four maps); `rng(seed, ...stream)` (sfc32 keyed by a hash of seed and stream: independent per stream); `createWorldFn` (pure, no allocation in `height`: four octaves of value-noise hills terraced into cliffs in seeded cliff zones, a river that crosses the bridge segment at its midpoint at right angles with both ends on dry banks, a flat town disc, a road loop inside the town, a road over the bridge to the far edge and spurs to the edges, indexed at construction in a 64 x 64 bin grid; every size derived from the grid extent, the height range, the town and the bridge, so it holds from 64 m to 1024 m; `weights` over the fixed twelve `GROUND_MATERIALS` by layered coverage, filling a caller's array; `normal` from central differences at 0.25 m; `roads` exposes the polylines); `cellHeightfield` (PHF1-ready heights on the global lattice `origin + (cell * per + i) * spacing`, so shared edges are bit-identical, quantised with the grid's global range); `loadGroundSets(kitsRoot, log?)` (one set per `GROUND_MATERIALS` name from hex-tbs, crpg-fallout, mech-shooter and the browser-strategy atlas quadrants, each converted to a power-of-two sRGB base colour, an OpenGL-convention tangent normal and roughness, resampled seamlessly for its repeat or mirror wrap; a set that cannot be bound becomes a copy of grass with a `ground-set-missing` warn, fewer than eight real sets throws) and `syntheticGroundSets`; `bakeRegion` (texels at global indices `round(minX * texels / size) + i - gutter`, weights, macro normal, a 16-direction 24 m horizon scan and a march towards `SUN_DIRECTION` on a world-aligned lattice of `max(0.25, size / texels)` m, so neighbours agree bit for bit at any density; each set sampled twice (axis-aligned and turned, larger, offset) from a box-filtered level matching the output texel and mixed by a world noise, sets height-blended by luminance in linear light; occluder boxes darken occlusion and light but never the base colour; with `job.relief` (revision 2 recipes, `terrainBakeJob`) the painted relief (`relief.ts`): one height profile of flat-topped stone fragments and pebbles up to 12 cm where the stony sets weigh, from which come a base colour multiplier (no light in it), a roughness offset, a sky occlusion multiplier and a normal contribution, filtered to the texel (the mean colour and roughness at coarse texels, the normal and occlusion faded out between 3 and 15 cm texels); `BAKE_VERSION` 2; each block of about 8 m of lattice nodes tests only the boxes within the sky reach or under its sun segment, found through a uniform grid (`occluderIndex.ts`), so a bake costs what the boxes near it cost, not the world's total) and `createBakePool` (worker threads, each with its own world function and sets; the worker entry installs the `@pof-std/*` resolver of `resolveHook.ts` before importing the worker code); the kit adapters `loadStrategyTown`, `loadVale` and `loadFallout` (one `KitAsset` per top-level GLB node, merged where the game always draws nodes together, re-centred to the x/z centre at the lowest y, with `kind`, a footprint, provenance and licence from the kit's ASSETS.md, and per slot a `KitMaterial`: sRGB base colour, +Y-up tangent normal, orm, sRGB emissive and the flags `vertexColor`, `alpha`, `wrap`, `flipV`, with every shader computation of the game baked into the images; an unbindable asset is a `kit-asset-unbound` warn, a loader below its minimum throws naming what it found); the material families (`kits/families.ts`: `KIT_MATERIAL_FAMILIES` from each slot name to a family, `NO_FAMILY` with a reason for each name without one, `kitMaterialFamily`; the asset cook writes every kit material as kind `standard` with its family and refuses a slot in neither table, a mask material cuts at 0.5, every terrain material is `ground`); the planners, which depend only on the recipe, its world function and the assets given: `planLayout` (buildings packed greedily on lots along the town loop and on a lattice inside it, local +z turned to the road, footprints 1 m apart, 1 m clear of road surface and 2 m clear of the avenue `town-approach` drives through the centre and of the `town-orbit` ring (trying other avenue vertices, then no avenue, then moving the orbit radius when the town is too small: `town.cross`, `town.orbitRadius`), thinned evenly to a seeded count within `town.buildings` (the recipe refuses a range outside 1..63), building n = `reservedEntityBase + 64 n`; the two abutments at the bridge points with local +x towards each other, `+ 4096`/`+ 4097`, and the `bridge` mutation site covering them, reserving `+ 4098`, 62 ids; rocks from a seeded Poisson-disc set at 4 m kept with probability equal to the stony ground weight, never on a road, in the town, under `waterline + 0.2` or in the bridge site, at most 24 per cell, `cellEntityId(grid, x, z, 1 + k)`; with `recipe.rocks` (world revision 2) rock clusters instead (`rockClusters.ts`: centres by Poisson disc at `clusterSpacing` (12 m in the r2 recipes), kept with probability the stony weight times a low-frequency, high-contrast density field (`clusterDensity`: value noise at 200 and 100 m, 0 over a bit more than half the land, a smooth ramp up to 1.5), so stony ground is either gathered into outcrops or left as a clearing (ledger R26), `clusterRocks` rocks a cluster (more where the field is dense), the dominant at the centre (scale 1.6 to `dominantScaleMax`, `Site.dominant`) and smaller rocks (0.4 to 1.1 mostly) each set touching an earlier one; the dominants placed first, the other rocks kept apart from every dominant and earlier rock; worked stone (`WORKED_STONE`: the carved `waystone`) never a dominant and never above 1.2; every footprint 1 m inside the grid; the spread measured by `rockMeasures.ts` (`clearingShare`, `closeNeighbourShare`, `quadratDispersion`); each grounded by `groundRock` (`grounding.ts`: a least-squares plane under the footprint, the up axis on its normal capped at `tiltMaxDegrees`, a full quaternion (`quatYaw` refuses one), sunk by its `burial` share, then the vertices of its lowest sixth checked against the drawn terrain triangles (`rockGround`: engine-world's `groundHeightAt` on the quantised global lattice) (an asset off the kit convention, lowest vertex at y = 0 and a footprint centred and equal to the mesh bounds, throws `RockShapeError`) and the rock lowered until none is more than 5 cm above, refused past 40 % burial together with every rock set against it; a cluster without its dominant or under `clusterRocks[0]` rocks is dropped); at most 64 a cell (`CLUSTER_ROCKS_PER_CELL`), a cluster dropped whole at the cap; `layout.rocks` lists the clusters; a grounded rock's box is `rockBox`, the bounds of its fully rotated mesh bounds with the bottom raised to the lowest drawn ground under it); a world box per building and per rock over 1 m in every cell it overlaps; `interiorOf` the first building with a shorter side of at least 5 m), `buildInterior` (a room in the building asset's frame inset 0.4 m, 2.6 m high, floor 0.1 m up, faces inward, UVs in metres, a 1.0 x 2.1 m doorway on the road side, flat-colour `floor`/`wall`/`ceiling` materials, four to eight small furniture props, crpg-fallout first, clear of each other, the doorway and the centre; the door 1 m outside, the teleport on the floor at the centre looking in) and `planRoutes` (`town-approach` along a road on dry road surface only (never over the unspanned bridge), over the avenue and two loop segments, `town-orbit` a closed circle, `rural-fast` a sweep of parallel lanes per bank joined by A* over a conservative mask and string-pulled against the exact rule, crossing only at the bridge, the shortest of several lane directions and spacings that reaches the verifier's 88 % coverage (`routeCoverage`) and the length bounds, every plan checked against the exact per-metre rule, and a throw naming the best coverage and length when none conforms; five teleports and the spawn). With a town plan (`recipe.town.plan`, world revision 2; the control recipe gives the control world unchanged, pinned by hashes in `test/controlWorld.test.ts`): `planTownGrid` (`townGrid.ts`: a square of `squareSide` turned so street 1 runs from the middle of its side 0 to the loop vertex where the approach road arrives; streets 2..N from sides 1, 3, 2 toward the nearest free loop vertices, from the side's middle or the corner beyond which the vertex lies, on the landmark's side always from a corner; `street-1..N` appended to `fn.roads` after the other roads, `fn.town`), the world function's town (height unchanged everywhere; inside the town radius `roadMask` and flagstone are the paving of the square, the streets and every road, feathered over 0.75 m, blacktop stops at the town and the rest is yard earth over soil and grass; outside the radius every output is the plan-less one), `planTown` (`townPlan.ts`: the landmark at its scale in the middle of side 2 facing street 1 as building 0, never the interior's; lots that share frontage on the square's sides (a tight run flush with each corner), the `ring-lane-1` lane frontage, both sides of every street and the ring lane, fronts 0.45 to 0.95 m (at most `setbackMax`) back from the way's edge, 0.3 to 1.0 m apart within a run, off the road surface and the sight line from `mill-approach`, to a seeded count within `town.buildings`; a seeded asset bag with no asset twice in a row on a frontage; a tint from the seven near-white `TINT_PALETTE` colours, different within 2 m (`Site.tint`, written on the building's placements, `cookShard.ts` `sitePlacement`); browser-strategy's yard props at street corners and beside doors, entity `reservedEntityBase + 4160 + k` (`PROP_OFFSET`, at most 512), listed after the rocks, boxed over 1 m), P5's three properties as functions (`townProperties.ts`: `frontage`, `enclosure` of the square's edge sampled every 0.5 m with mouths unbuilt, `sightline` from eye height against every other building's turned box), `town-orbit` as a 1.5 m/s walk (`ROUTE_SPEEDS['town-walk']`) down street 1, round the square, out along another street and back on the ring lane, `town-approach` along the approach road and street 1 into the square, `town-centre` on the square looking down street 1; `resolveAnchors` (`anchors.ts`, a registry by the review set's `source`: `town`, `terrain` and `rocks` (`rock-cluster-1` at the sunlit foot of the dominant nearest the town on open stony ground, `orbit-1` at a dominant 150 m out whose ground shadow is clear of other rocks) now, `river` and `figure` later), written by `generateWorld` into `world.json` as teleports after the five (`worldTeleports`, plan recipes only); `npm run trial:world -- town-plan --recipe <name> --out <png>` plans a recipe's town on the kits, draws it from above at 8 px per metre (`drawTownPlan`) and prints its figures and anchors. `npm run trial:world -- rocks-look --recipe <name> --out <dir>` plans a revision 2 recipe's rocks on the kits, prints the rock figures and the rock anchors' cells, bakes the detail cell holding `rock-cluster-1` and draws the relief crops, a 2D relit crop, the rocks from above (200 m and 600 m) and one cluster from the side (`rocksLook.ts`). The generator: `generateWorld` (shard by shard in z-then-x order: each placed asset cooked once (LOD errors 0/0.05/0.25 m, flipV applied to a copy of the UVs, images resized to at most `assetTexelsMax`), per shard its coarse maps and 2 m heightfield, per selected cell its heightfield (sim, detail at stride 1, coarse at stride 4), detail and coarse maps and the layout's sites at LOD 0 and the far set at the last LOD (`farSet` in `cookShard.ts`: buildings, abutments, every rock of a revision 1 world but only the cluster dominants of a revision 2 one, props detail only; `farOccluders` gives the same set's boxes as the far occluders, and a layer that draws no placements has none), the interior in `rooms`, then the root maps and 2 m heightfield, the catalog, the manifest (bootstrap: the root's blobs plus the spawn cell's sim and coarse) and `provenance.json` (every mesh and image file used: path, sha256, licence, the assets and ground sets made from it; the kit adapters record each asset's image files in `provenance.images`); cached at the bake level in `<out>/.cache` (a bake key holds `bakeCodeDigest()`, the digest of every file the bake worker runs, `BAKE_CODE_FILES`), so a second run bakes and encodes nothing (`GenerateResult.bakes` counts baked and cached regions); byte-identical for any `--jobs`; stops on any refusal before `world.json` and above 6 GiB resident), the CLI `npm run trial:world -- generate --recipe <mini|pilot|trial-1km|path> [--out] [--jobs] [--kits]` / `recipes`, and the packaged recipes `recipes/mini.json`, `recipes/pilot.json` (the 1 km grid, cooking only the 4 x 4 block of cells 11..14, 21..24 round the town centre) and `recipes/trial-1km.json` (the whole 1 km grid at the settings the pilot froze: 1280 detail texels per cell and zstd). The miniature world cooked from `mini` with the real `ktx` and kits is committed at `standard/packages/engine-world/test/fixtures/mini-world/` (about 2.2 MiB): it is the world every later lane develops against; regenerate it with `npm run trial:world -- generate --recipe mini --out standard/packages/engine-world/test/fixtures/mini-world`, check it with `npm run cook -- verify --world <that folder> --views --views-dir <a temp dir>` and `POF_COOK_HEAVY=1` `packages/trial-world/test/miniWorld.test.ts` (a changed generator, kit or tool changes its catalog hash, so commit the new folder with the change). |
| `@pof-std/engine-stream` | yes | the runtime that draws a cooked world through an executor (3D trial, phase 2). So far: the package, and six small KTX2 fixtures in `test/fixtures/textures/` cooked with the pinned `ktx` by the cook's own `createTextureCooker` (UASTC, full mips, zstd), described in `fixtures.json` (each file's `TextureResource` descriptor and its stored texel bytes): five flat 8 x 8 textures, one per material role (`base` sRGB 200, 60, 40; `normal` linear 128, 128, 255; `orm` linear 240, 120, 20; `emissive` sRGB 30, 200, 220; `light` linear 180, 180, 180) and `quad16` (sRGB, 16 x 16, four 8-texel quadrants). They transcode to exactly those bytes at level 0. `src/trace.ts` (types only) is the runtime trace: `RuntimeTrace` (revision, camera cell, `settled`, the live `InstanceRecord`s, terrain at one of four `TerrainLevel`s or a placement slot, and the live `ResourceRecord`s), the runtime's own account of what is live, which the trial's coverage verifier reads. The decode path (Task 7): `targets.ts` holds `TARGET_ORDER` (bc7, astc4x4, etc2, rgba8), `BASIS_FORMAT` and `commonTarget` (the first target every executor's mandatory list holds; rgba8 always counts as held). `codec.ts` `createTextureCodec(binaries, { nodeRequire? })` evaluates three's `basis_transcoder.js` text with `new Function` (supplying `require`, `__filename`, `__dirname`; a Node caller passes `createRequire(...)`, a page or worker leaves it out) and initialises three's `ZSTDDecoder`; `inflate` checks each level's inflated size and `transcode` turns one UASTC level into a target through `transcodeUASTCImage`, so a texture streams level by level without the KTX2 container. `decodeService.ts` `createDecodeService(codec)` decodes a texture's levels base..last from the whole blob or from its `suffixRange` bytes (refusing, by sha256 and level, a base out of range, an unaligned base on a block target, a range of the wrong length, a level outside the range or of the wrong inflated size; it never reads past the range), a PMS1 blob into a `pms1` mesh command (every LOD, one part per slot, canonical 24-byte vertices, the header's decode, radius from the descriptor's box) and a PHF1 blob into a `terrain` command through `buildTerrainMesh`, timing inflate and transcode separately. `connectDecodeWorker(worker)` gives the same answers from a worker running `serveDecodeRequests` (entry `decodeWorker.ts`; the first message, posted by `initDecodeWorker`, carries the two Basis binaries; requests and replies carry an id; an input view that covers its whole buffer is transferred and so detached, a view of part of a buffer is copied first; results come back transferred; an `error` or `messageerror` event fails every pending and later call with the event's name). Every `DecodeService` call may detach its input, so callers never reuse it. The service checks the unparsed descriptor it relies on (sides 4..8192 in multiples of 4, no more levels than the full chain, supercompression `none` or `zstd`). `chunks.ts` is the hand-off of D15: `ChunkRequest` / `ChunkReply` (`pof.chunk-request`, `pof.chunk-reply`), strict guards, and `ChunkSource`, which rejects with the reply's reason first. `testing.ts` has `fakeCodec` (zero bytes of the right lengths, no Basis) and `memoryChunks` (blobs in memory, sha256-verified whole or level by level, answering copies). The memory ledger and residency (Task 8), both pure (no I/O, timer or promise; the runtime drives them): `memoryLedger.ts` `createMemoryLedger({ ceilingBytes, headroomBytes })` books one reservation per resource generation; `reserve(key, peakBytes, { admission?, replaces?, steadyBytes?, recovery? })` fits when `total() + peakBytes <= ceilingBytes - headroomBytes`; one that replaces a live settled reservation fits when the swap fits under `ceilingBytes` (the old generation stays until the new settles, so the transient may use the headroom) and what remains after the old is released, `total() - old + steadyBytes`, fits under the soft limit, so a growing replacement never eats the headroom for good and a later replacement can always progress; a replacement must give `steadyBytes` (at most its peak) and its `settle` may not exceed it, and `replaces` naming a key that is not live or not settled leaves a plain reservation; it refuses otherwise (counted in `refusedAtCeiling`, nothing else changes) and throws for a key already live (one owner per generation). A `Reservation` records what it holds by class (`compressed`, `scratch`, `decoded`, `gpu`, `cpuRetained`) with `hold`, never above its reservation, so bytes handed from the decode worker to the executor move class and count once; `settle(steady)` drops the reservation to the steady sum (never raises it) and counts admissions by content id (bytes above the largest steady size ever settled for that id are `firstAdmissionBytes`, the rest `repeatedAdmissionBytes`, recovery re-uploads only `recoveryBytes`); `release` frees it, adding what it held to `wastedBytes` when cancelled or failed before settling. `total()` (the sum of reservations, what the ceiling is compared with), `held()` by class, `peak()`, `live()` and `counters()` read the books. `residency.ts` `createResidency({ deviceGeneration })` keeps the generations of each sha256 (key `sha256@level#n`) on the edges requested, reserved, fetching, decoding, staged, uploaded, usable, retiring, released, with any state before usable allowed straight to released; `want(map, worldRevision)` requests a sha256 newly wanted, or wanted finer than every generation not retiring (the old one keeps serving, so `usable()`, the resource can be drawn, stays true while `satisfied()`, a usable generation at the wanted level or finer, is false until the finer one is usable, and the old one becomes `retirable()` then), never downgrades for a coarser want, and a generation released or moved to retiring while its sha256 is still wanted, with nothing else serving it, is requested again at once; `advance` answers false for a stale generation number or device generation and throws for an edge the machine lacks; `next` offers requested generations that are neither stale nor from an older device, by priority then key, and one the ledger refuses simply stays requested (it holds no reservation, so nothing is released) for a later tick; `stale()` names current-device in-flight generations no longer wanted or superseded, for release as cancelled; `retirable()` names usable generations unwanted and unpinned, or replaced by a finer usable one; `deviceLost()` alone owns older device generations: it drops them for release as lost (not cancelled, so `wastedBytes` stays true) and re-requests what is wanted. A test holds `src/` to no Node import and the worker's files to no `document` or `window`. The runtime (Task 9a, the settled path): `binder.ts` `createBinder` owns the boundary ids (one u32 counter for every kind, stable per resource id: a texture or `pms1` mesh by sha256, a terrain variant by `terrainResourceId`, `sha/t<stride>/s<skirt>` plus `/p<partCells>` for the root, whose mesh is cut into one part per shard; allocated when the root or a shard is bound, sorted, so they never depend on which request finished first), one boundary material per distinct material content (`ao` vertex colour draws as `none`, factor white; the catalog revision 2 fields, a material's kind, family and cutoff and a placement's tint and light, are read through the `engine-world` readers into the bound specs but are not part of the content key and reach no executor yet: boundary version 2 has no place for them), a cell's skirted terrain drawn as its part 0 (every index), the handle pool and the live instances: one per terrain piece (translated to its layer frame's minimum corner) and one per placement slot sharing the entity id, created and destroyed in canonical order (terrain by level then position, then placements by cell, entity and slot) and in whole groups (every terrain instance of a shard, or every placement slot of a cell): when handles are short a group waits whole, terrain before placements and nearer before farther, groups that only destroy go first, placement groups leave `terrainReserve` handles (a non-negative integer below the capacity; default 256, a quarter of a smaller capacity) for terrain swaps, a destroy makes room for a create in the same batch while its handle is freed only when the batch commits (the pool holds twice the capacity), so an aborted plan gives back exactly what it took (`handlesLive`; `reset` after a device loss), and each tick that leaves groups waiting says so in `TickReport.problems`; a placement whose coarse and detail or room entries disagree on mesh, slot count, transform or materials is not bound and is reported once. `planner.ts` `cameraMatrices(pose, viewport)` (yaw 0 looks toward +z, positive yaw toward +x, positive pitch up; `perspective(fovY, width / height, near, far)`) and `planFrame`, the locked list in the given order, culled with `sphereInFrustum` once per placement so a placement is listed whole (a root piece is never culled). `wanted.ts` `computeWanted` (textures and meshes from `wantedResources`, terrain variants from the same walk, priority class rank x 1,000,000 plus Chebyshev cell distance: root 0, shard coarse 1, cell coarse terrain 2, coarse placements 3, detail 4) and `bootstrapResources` (the root with terrain maps capped at 260 texels, the spawn cell's sim heightfield, coarse terrain and coarse placements with asset maps capped at 256). `pipeline.ts` sizes a generation's reservation (compressed range, inflated scratch, decoded levels and the steady copies of `RuntimeOptions.retention`), runs its fetch and decode (a texture's level suffix as one range when the blob allows it); the request records only what its reservation holds (`compressed` when the bytes arrive, so a fetch that never delivered wastes nothing, `scratch` as well while it decodes, then `decoded`), and `createRequestPipeline` applies every deciding change in the tick that harvests it, in key order (Task 9b): a failed fetch or decode is released as failed, counted by kind and not started again before 2^min(n, 5) steps after the failed request started (n failures in a row, reset by a success; named in `problems` at the third), a generation no longer wanted when it finishes is released as cancelled (its bytes are `wastedBytes`), bytes beyond the reservation (the ledger's RangeError, or a steady size its `settle` would refuse, checked before the batch) are an estimate defect, released as failed, reported with both numbers and never started again, so `settle` names the resource; a generation settles before it is usable; after a device loss every reservation is released as lost, the jobs of the old device are ignored when they finish, and what the old executor held reserves again with `recovery: true`. `runtime.ts` `createWorldRuntime`: `setCamera`, `tick` (harvest shard loads and requests, set the wanted set, cancel what is stale, pin what is drawn, one resource batch within the upload budget with retirements, uploads and materials whose textures are held, one world batch toward `activeLevels` with readiness from residency, then start requests under the ledger; it awaits `RuntimeOptions.wait` or `Promise.race` of work in flight only when nothing finished and nothing else changed), `settle` (rejects naming what is pending; by default after 2000 + 8 x (wanted + held resources) ticks, re-evaluated after every tick so a cold start or a jump raises it, R20; an explicit limit is honoured as given), `frame`, `trace`, `stats` (resident and submitted counts, ledger bytes and counters, `fallbackCells`, `reconcile`: ledger gpu plus cpuRetained against the executor's kept copies, wrap variants left out: `textureVariantGpu` is taken from `textureGpu`, and from `textureCpu` when sources are kept, and shown as `variantGpu` (omitted when the executor reports none), so a texture held under two wraps reconciles equal and still shows its cost), `wanted`, `releaseAll` (the same limit); `tick`, `settle` and `releaseAll` run their steps on one promise chain, so steps never interleave and a frame loop may call `tick` without awaiting the last one; a step reads the camera once at its start and uses it for everything, `trace` and `frame` describe the last completed step and its camera, a `setCamera` made while a step is suspended takes effect at the next step and that step reports `settled: false`, and with no camera a step is settled once nothing is wanted, held, drawn or in flight, while `trace()` then reports not settled and no instance. When things go wrong (Task 9b): a resource batch the executor refuses or throws on applied nothing (uploads stay staged, retirements pending) and the next one waits 2^min(n, 5) steps; a world batch refused or thrown on aborts its plan in a `finally` and is made again next step; while `executor.isLost()` (read at the start of every step, and after a batch refusal that names a loss, which counts as a loss only when `isLost()` agrees) a step makes no executor call, starts nothing, is not settled and reports the loss once, and `settle` and `releaseAll` reject at once with `the executor reports a loss` (the caller destroys, initialises and calls `deviceLost()` first); `deviceLost()`, called after the caller destroyed and initialised the executor, bumps the device generation, drops the old generations through `residency.deviceLost()` releasing their reservations as lost, forgets held resources, materials, instances and handles, restarts revision and sequence at 0, clears the reported problems and keeps the camera; what was held at a loss stays a recovery until it is reloaded, through a second loss too. `stats().failures` counts fetch, decode, batch, world, shards and estimate; `stats().handles` compares the pool with the live instances; `debug()` (for verification only) gives the device generation and the live residency generations. A request that fails after its resource stopped being wanted is cancelled, not counted or paced. `testing.ts` adds `recordingExecutor` (records accepted batches, enforces sequence and revision with `createResourceLedger` and `createRenderWorld`, counts bytes like the CPU reference), `syntheticWorld({ cells, shardCells })` (real PHF1 and PMS1 bytes, fake textures with real level sha256s laid out smallest level first) and `shardLoader`, and for adversity (Task 9b): `scriptedChunks(inner, rules)` (answers only on `step()`, a rule holding, failing or reversing the replies it matches; the runtime's `wait` is `step`, so a tick with nothing finished advances the script one step and cannot hang), `failingExecutor(inner, plan)` (refuses or throws on listed or armed calls without reaching the inner executor, loses the device from a given resource batch until `destroy` then `init`), `lateArrivalSteps` (the six steps of D16(c) computed from the world: settle at the start, late detail textures held 3 steps, a shard border crossing whose refined shard's coarse terrain replies come in reverse with one held 10 steps, two cells forward and straight back before anything arrives, a refused resource batch, a teleport to the farthest corner), `cellPose`, `runLateArrival(steps, hooks)` (the driver the Node tests and the browser harness share; it returns per step its ticks, how many requests each rule matched and its cold-start ticks, and tells `onTick` which ticks are cold: only those of `settle-at-start` before the first trace that covers every cell exactly once, `coversEveryCell`), `stepsThatHeldNothing` (a step with a rule that matched nothing is a failure unless the script marked it `skipped`; a note alone exempts nothing) and `lifecycleProblems(runtime, ledger, ceilingBytes)`, the one shared check of the ledger and residency invariants. Timing a step reports (`TickReport.ms`) keeps latency and work apart: `decode` is the decodes' latency (call to answer, with a worker's queue), `decodeWork` their own time where they ran (`DecodedTexture.workMs`, `DecodedMeshes.ms`, carried back in the worker's reply). `firstFrameResources` is what the runtime as built fetches before its first frame (the root class of its own wanted set, by its own fetch rule `requestBytes`), beside the planned D11 set of `bootstrapResources`, which no code path loads. A shard that cannot be loaded is named in `problems` with the loader's reason; a mesh whose bounding radius is not above 0 makes the step reject instead of being culled as a point; `wastedBytes` is memory held at a cancelled or failed release, not transfer, and `refusedAtCeiling` counts steps that met a refusal |
| `@pof-std/engine-materials` | yes | the two looks of the 3D trial as versioned data and the shading arithmetic every executor's shaders are checked against (phase 3). A look is data: `LOOKS` holds `realistic-v1` and `stylised-v1`, each a frozen id and flat record of numbers and lists (sun, sky and fog defaults, exposure, the display curve's five coefficients, water colours, and for the stylised look the band thresholds, shade tint, per-family tables and the three sampling controls: normal detail, normal mip bias, colour suppression); per-family tables have `FAMILY_SLOTS` entries, slot 0 for no family and then `MATERIAL_FAMILIES` in order (`familyIndex`); `lookHash` is FNV-1a over the id and the sorted keys with every number as its float32 bits, so it does not depend on key order (`looks.ts`, `lookHash.ts`). The arithmetic is normative: every term is one exported function with its formula in its comment, written in operations a shader has (`vec.ts`), in linear scene-referred RGB with `sunRadiance` as the radiance of a white surface facing the sun, so no pi appears. `shadeLit(look, surface, light)` takes the path the id names and returns the linear radiance, the display values and the terms (`direct`, `ambient`, `specular`, `fog`). `shadeRealistic` (`realistic.ts`): Lambert, a GGX lobe with a roughness floor, Schlick Fresnel and a closed-form Smith visibility from the sun, the analytic sky as environment specular through a closed-form environment BRDF, hemisphere ambient, occlusion on the indirect terms only, sun visibility on the sun's terms only. `shadeStylised` (`stylised.ts`) is a separate path, not a filter: colour from a coarser sample by family (`SurfaceInputs.baseColorCoarse`), bands decided on a normal between the geometric and the mapped one, three softened bands and a resharpened shadow edge (`stylisedSunLight`), shade moved toward the look's shade tint and given form of its own by the smoothed normal's y (`shadeForm`: a lighter, cooler tone facing the sky, a darker, warmer one on walls and undersides, one softened step), a soft-edged accent on named families in place of a lobe, a per-family palette response, and fog grouped into softened planes toward a tinted colour. Shared: sun fade by elevation, `hemisphereAmbient`, `skyColor` (gradient plus glow) in `sky.ts`; closed-form height fog between `cameraHeight` and the point's `height` in `fog.ts`; exposure (`applyExposure`), the rational display curve, the sRGB transfer and `toByte` in `display.ts`; the emissive (`addEmissive`) in `compose.ts`; `waterColor` over its own exported terms `waterBodyLight` and `waterGlint` in `water.ts`; `REFERENCE_MATERIALS` (plaster, timber, grass, sandstone, granite, metal) and `referenceLight`, against which sun, sky, exposure and curve are tuned together. Degenerate inputs give finite values. A shader port must declare `highp` float precision in fragment shaders (WebGL2's default there is `mediump`) and should write the GGX denominator near its peak without cancellation, `1 - N.H^2 = |N x H|^2`. The tests rebuild the source with every arithmetic step rounded to float32 (`test/float32Build.ts`) and require the displayed bytes to agree within 1; `POF_TRIAL_SWATCHES=<file.png>` writes the swatch sheet of both looks. The parameter values stay tunable until the phase's Task 12 freezes them. Imports `@pof-std/contracts` only |
| `@pof-std/engine-trial` | no | the trial harness: frames a probe page with `sandbox="allow-scripts"`, runs every browser, graphics API and executor against the probe scene, a presentation check and the conformance sequence, probes what the sandboxed frame can reach (texture targets per API included), and writes a report with a phase check. The world harness (`harness/world.ts`, `harness/chunkHost.ts`, `harness/worldClient.ts`) runs the stream runtime in the same frame with the decode worker while the host page fetches and verifies every byte (see "The world harness" below). `npm run trial:probe -- [--headed]` writes `standard/trials/evidence/`. `src/coverage.ts` is the coverage verifier, `verifyCoverage`: for one frame it derives from the catalog, the camera cell and the runtime trace what must be drawn and reports five rules: every cell covered by exactly one terrain instance (`terrain-hole`, `terrain-overlap`); every live placement whole, once, and in its cell, with slot and LOD counts taken from the catalog mesh rather than the trace (`placement-partial`, `placement-duplicate`, `wrong-entity`); with `culled: true` the list may leave instances out, but a placement is culled whole, so some slots listed and others not is `placement-partial`; when settled, terrain levels and placement lods equal what the radii require and every required placement is live (`wrong-lod`, `placement-missing`); every mesh, material and named texture live (`dependency`); the executor's count matching the list (`draw-account`). It shares no code with the planner (a test reads its imports: types only from `engine-stream`, nothing named `levels` or `forecast`, no `engine-world`), because a check that reuses the planner's logic cannot notice what the planner leaves out. Phase 2's fixed views and CPU references (`src/views.ts`, `src/references.ts`, `src/compare.ts`, `npm run trial:phase2 -- views|refs`): twelve outdoor views and one pose per cell change of `rural-fast`, the CPU executor's capture of each settled frame written to `<world>/.refs/<policy>/` with an index (copied to `trials/phase2/references-index.json`), and `compareCapture`, which judges a GPU capture against its reference on ids, interior ids, missing, extra and shrunk entities, linear depth, lost terrain and terrain holes under `trials/phase2/thresholds.json` (`why` holds failures only, notes apart); the world frame's modes `route`, `timed` and `present` (see "The world harness" below); the phase 2 run (`npm run trial:phase2 -- run|sizes|shots`, `src/phase2Run.ts`, `phase2Report.ts`, `sizes.ts`): the three renderers through the cooked world in each browser, one fresh page per mode (views, route, late, timed) on the common texture target, a `pof.trial-phase2/1` report whose `phaseCheck` reads each required cell's views, the page's route `exitCheck` on `rural-fast` with 101 poses and the late run with its release, gives no verdict for a partial run or unfrozen thresholds; the references checked against the world before any browser launches and each reference file against its sha256; the report so far rewritten to `<base>.inprogress.json` after every cell mode; and the download sizes per executor (code as Brotli-11 plus first-load content, against 4 MiB, twice: what the runtime as built fetches before its first frame, and the planned D11 set it does not load) (see "The phase 2 run" in the architecture doc). The final fix wave of phase 2 made the figures say what they are and the checks see their failures: each cell keeps its probe page's result and a required cell whose probe failed is blocked (R39); the run identifies its code at the start and the end and refuses a full run on a dirty `standard/`; the references are bound to the commit entry by entry; `npm run trial:phase2 -- cullcheck` checks frustum culling on the CPU reference without the planner's list and commits `trials/phase2/cull-check.json`; latency and work are separate columns; the timed table separates the display's intervals from each frame's work; a page that answers nothing is diagnosed from the host page's kept progress. Phase 3 (`npm run trial:phase3 -- review-set|shots`, `src/phase3.ts`, `phase3Shots.ts`, `reviewSet.ts`): the review set checked and listed, its views and arcs resolved to camera poses against the anchors a cooked world's `world.json` carries as teleports (`resolveReviewView`, `resolveReviewViews`, `resolveReviewArc`), and `shots` saving one unlit picture per view through the `present` mode with the pose in the query (see "Phase 3: the review set and the world revisions") |

### The 3D executor trial

Poof is choosing who draws its 3D games by measurement. Three executors implement one interface from
`engine-render3d` and are compared on the same content: PlayCanvas behind an adapter, Poof's own
TypeScript renderer, and a Rust/wgpu kernel. A CPU rasteriser is the reference. Design:
`docs/superpowers/specs/2026-12-18-poof-3d-engine-trial-design.md`.

**Boundary version 2** (`BOUNDARY_VERSION = 2`, phase 2) carries a cooked world. Three binary layouts,
little-endian, every section 4-byte aligned, each refusing every unknown value with its own reason:

- **PRS2, resource batches.** A mesh command carries its layout (`pms1`, 24 bytes a vertex: quantised
  u16 position, i8 normal and tangent, u16 uv, u8 colour, decoded with the command's `decode` offsets
  and scales; or `terrain`, 20 bytes: f32 position and uv as stored), its vertex bytes as they are, one
  index width (16 or 32) and one or more LODs, each with its indices and its parts (first, count pairs;
  the same number of parts in every LOD). A texture command carries its target (`bc7`, `astc4x4`,
  `etc2` or `rgba8`), sRGB flag, size and levels, level 0 first, each exactly `levelBytes` long (16
  bytes a 4 x 4 block on a block target, 4 a texel on `rgba8`). A material carries its base colour,
  five texture ids in `TEXTURE_ROLES` order (`baseColor`, `normal`, `orm`, `emissive`, `light`; 0
  for none), a uv scale and offset, the wrap, whether the vertex colour tints, and the normal space. A
  release names a mesh, texture or material.
- **PWC2, world batches.** As PWC1, with a `parts` column after `materials`: the part of its mesh each
  row draws. `boundsRadii` is the radius of a sphere about the transform's translation.
- **PFR2, frames.** As PFR1; flag bits 2..4 hold an optional `debugRole` (0 for none, else 1 + the
  role's index), which makes the output that role's stored texel bytes (255, 0, 255 where the material
  has no texture in it).

The encoders take the host's endianness as a parameter, so the big-endian refusal is tested. The
`engine-render3d` layout constants restate `engine-world`'s `PMS1_OFFSETS` and `TERRAIN_STRIDE`
(the boundary imports no world package). The CPU reference draws all of boundary 2 and reports no `boundary-v1-drawing`; so do Poof's own executor (Task 12), PlayCanvas (Task 13) and the Rust/wgpu kernel (Task 14) on WebGL2 and WebGPU, so no executor draws at boundary 1 any more. The feature stays in the harness for an executor that would report it: it draws the phase 1a way (LOD 0 and the row's part, flat base colour, no texture, no culling) and the conformance steps that check what it does not do are recorded as not run for it.

**The executor contract** (`engine-render3d/src/executor.ts` states it; every executor obeys it):

- **Lifecycle.** Nothing works before a successful `init` (`executor is not initialised`); a second
  `init` answers `init-failed: already initialised`; `destroy` resets everything and is safe twice.
  Capacity comes from `ExecutorInit.capacity` (default `DEFAULT_EXECUTOR_CAPACITY`, 16384). Loss is
  sticky and read with `isLost()`; an executor never recovers by itself: the caller destroys, inits
  and replays. `forceLoss()` loses the context or device on purpose (`WEBGL_lose_context`,
  `device.destroy()`). On WebGL2 `destroy` loses the canvas's context, and a lost context does not come
  back: the next `init` needs a new canvas (`init` on the same one answers `init-failed`, saying so). A
  canvas is needed at `init` on WebGL2 and by PlayCanvas (`api-unavailable` without one); Poof and the
  kernel on WebGPU initialise without one and only `render` answers `drawn: false`; the CPU reference
  presents nothing and answers `drawn: true`.
- **`render` and `capture`.** `render` draws colour only, with a depth buffer, to the canvas at the
  frame's viewport, and answers `drawn: true` only when a frame was submitted; a failure is kept in
  `stats().lastRenderError` as `{ frame, message }`, an asynchronous GPU error under the frame that
  submitted it. A late error is kept only until the next `render` is issued (a newer clean `render`
  clears it), so a caller that needs it reads `stats()` before it renders again. `drawCalls` is the
  executor's own count and is not comparable across executors (plan groups in the CPU reference, Poof and
  the kernel; the library's count in PlayCanvas). Entity ids and depth exist only in `capture`, whose targets are created on the first
  capture. A viewport side must be an integer in 1..`maxTextureSize`: anything else (0, a fraction, above
  the limit) is refused with `viewport` in the reason, never clamped, truncated or wrapped (`encodeFrame`
  throws for a side that is not an integer in 0..4294967295, so a kernel never receives another size).
- **Refusals change nothing.** `RenderWorld.apply` refuses a malformed batch before anything else, the
  resource ledger checks every command against `commandViolation` in a fixed order the kernel mirrors
  (ids integers 1..4294967295; vertex bytes a multiple of the layout's stride, a `pms1` decode finite as float32, the width the boundary carries, so 1e39 is refused like infinity, in the material's uv too,
  parts inside their index buffers, indices below the vertex count; a known texture target, then one the executor
  lists in `info.textureTargets` (an executor passes its list to `ResourceLedger.check` as `textureTargets`, ruling R28,
  so a batch naming a target the device lacks answers `failed` in command order), texture sides, level count, block
  alignment, `maxTextureSize`, then every level exactly `levelBytes`; colour bytes 0..255, texture ids
  0..4294967295, finite uv, known enumerations; a command a JavaScript caller shaped wrongly, with an unknown `op` or release kind or a missing field, is `failed` as `malformed` and never a throw), and `failed` from `applyResources` means no resource
  changed. A locked draw list whose handles and LODs differ in length throws the same RangeError in `planDraw` as in `encodeFrame`. The encoder throws for what PRS2 cannot carry (a non-u32 id, a colour byte out of range, an
  unknown enumeration, checked field by field) and carries the rest for the kernel to refuse. GPU
  executors create a batch's objects under error checks and commit only if none fired. A second
  `applyResources` while one has not settled answers `busy`. Creating under a held id replaces at
  commit; the old object is drawn until then.
- **Presence and drawing.** A row is drawn only when its mesh, its material and every texture the
  material names are held (`materialReady`, shared by every executor), else it is skipped and counted;
  a locked handle that is not live is counted
  in `ignoredHandles`. A row draws its part at the frame's LOD for it (the last LOD for one past it).
  The vertex stage is `world = model * local`, then `clip = projection * view * world`, position
  invariant; a triangle counter-clockwise on screen is front-facing and a clockwise one is culled; uv
  (0, 0) is the first stored texel of level 0; colour is `shade()` of `shading.ts` (texel times base colour times vertex tint, in linear
  space).
- **Memory.** `stats().resourceBytes` has named entries with the same scope in every executor
  (`meshGpu`, `meshCpu`, `textureGpu`, `textureCpu`, `textureVariantGpu` (extra GPU copies a library needed to honour per-material sampler state, included in `textureGpu`), `instanceGpu`, `instanceCpu`, `worldCpu`, `presentTargetsGpu`,
  `captureTargetsGpu`, `libraryGpu`, `wasmMemory`). An executor with a separate memory (the WebAssembly kernel) also reports
  `lastBatchCopyBytes` and `lastBatchStagedBytes` for the last resource batch. An entry an executor cannot measure is omitted,
  never zero.
- **Formats.** The three binary layouts refuse unknown flags, operations, kinds, layouts, index widths,
  texture targets, enumerations and non-zero reserved bytes, each with its own reason. `BOUNDARY_VERSION` is checked against the Rust kernel at init, so a
  stale kernel build is refused with the command that rebuilds it.

**The harness** runs, in every browser, graphics API and executor cell: the probe (draw and read back),
a presentation check (what reached the canvas), and a twenty-three-step conformance sequence
(`engine-trial/harness/conformance.ts`, scenes from `buildConformanceScene`) that every executor must
answer identically. The first eleven are the phase 1a rules. The twelve boundary-2 steps each start from a
fresh init (with a new canvas) and share no state: `busy` (an overlapping `applyResources` answers
busy and the first succeeds), `refusal-order` (the first broken rule in command order wins: `failed`
before `unknown-id` and the reverse; when the executor lacks one of bc7, astc4x4 and etc2, also a valid 4 x 4 texture
in the first target it lacks before a release of an unknown id: `failed` naming the target, and `unknown-id` when swapped;
when it lists all four the step says `unsupported-target case not applicable: every target is supported`), `lods-and-parts` (each LOD and part of a two-LOD, two-part mesh
at its pixel, a LOD past the last draws the last, a missing part is skipped), `cull` (a back-facing
quad leaves the background), `textured` (each quadrant of `quad16` within 6 of `shade()`),
`roles` (each `debugRole` shows its fixture's stored bytes, 255, 0, 255 where the material lacks it),
`replace-texture` (a texture two materials share is replaced: both change), `shared-texture-wraps` (`quad16` shared by a `repeat` and a `clamp` material of uv scale 2: at uv 1.25 the repeat quad shows the top-left quadrant and the clamp quad the top-right edge texel, at uv 0.25 both the top-left), `failed-replace` (a
replacement one byte short is `failed`: both unchanged), `viewport-differs` (a 48 x 32 viewport on a
64 canvas: the capture and the presented canvas have that size), `viewport-limit` (a side of 0 or
`maxTextureSize + 1` is refused with `viewport` by `render` and `capture`), `forced-loss`
(after `forceLoss` every loss rule holds; destroy, init and replay draw again). For an executor with
`boundary-v1-drawing` every boundary-2 step but `busy` and `forced-loss` is recorded as not run,
which the report prints as not run and the phase check does not count against it. For an executor that compares
texel colours (neither `no-textures` nor `boundary-v1-drawing`) the scene's texels are the six fixtures' real bytes,
decoded by the decode worker for its first texture target; otherwise no worker starts and they are zero-filled.
When they are zero-filled, or the executor reports `no-textures` (the CPU reference), the five texture steps skip only
the colours that come from texels (each sample says whether it does) and say so; ids, flat colours and
255, 0, 255 are always checked. The phase check
encodes which cells the spec requires: a browser that fails to launch is a failure, and `unsupported`
blocks when another executor passed in the same cell or the environment shows the API. Only a full
default run writes the committed evidence; a filtered run (`--only`, `--browsers`) writes
git-ignored `phase1a-probe.partial.*` files. The environment probe also records, per browser, the texture
targets each API offers the frame independent of any executor (`textureTargets`: WebGL2 from raw
`getExtension` calls for bptc, astc and etc, WebGPU from the adapter's `texture-compression-*` features or
`no-adapter`; rgba8 always), printed as a short table.

**The world harness** runs the stream runtime inside the same sandboxed frame (`world.html`, sent with
the same `sandbox allow-scripts` CSP; the host frames it when its query has `mode`). The frame has an opaque
origin and no storage, and the server sends `/world/*` (the world's `world.json`, catalog, `shards/*.json`,
`blobs/**` and `.refs/**`, nothing else, never outside its directory; `Range` on blobs answers 206 with
exactly the range or 416; which of the five kinds a path is, is decided on the resolved file) without a CORS
header, so only the same-origin host page can read the world. Any other route (a root path, `/@fs/`, `/@id/`)
whose file resolves under the served world or the committed mini world fixture answers 403, so the frame cannot
read the world around the host through vite. The
host page (`harness/chunkHost.ts`) answers three services, each only for messages from the frame's window
with origin `null`, counting requests, bytes, refusals and ignored messages on `window.__trial.services`:
chunks (one HTTP request per `ChunkRequest`, a `Range` header for a texture's level suffix, the sha256 of the
whole blob or of each level checked with `crypto.subtle`, the buffer transferred; refusals `missing`, `hash`,
`range`), documents (`pof.doc-request` for `world.json`, the catalog the world names and the shards the catalog
names, the sha256 checked when given) and references (`pof.ref-request` for a file under `.refs/`). One path rule
holds for all three: a path with `%`, a backslash, a NUL or a `.`/`..`/empty segment is refused, and after URL
normalisation its pathname must still start with the service's own prefix. A request whose body fails mid-read is
answered `missing` with the reason. The frame's
clients (`harness/worldClient.ts`) reject a request not answered in 30 s with `missing: timeout`, so the wall
clock lives in the harness, not the runtime. The decode worker starts from a Blob the frame makes: a module
worker from such a Blob does not start in Chromium, so the Blob is a classic bootstrap that loads the
worker entry (`/worker/decode.ts`) with dynamic `import()` and holds early messages until it has; it
receives three's Basis files (served at `/codec/`) in its init message, and a worker that does not start
is a failure naming the decode worker on every page (`unsupported` is only for an API the browser lacks, so a
required cell cannot vanish as unsupported), never replaced silently by in-process decoding (`decode=inprocess`
selects that for diagnosis). `openWorld(q)` (`harness/worldOpen.ts`, shared by every mode) builds the executor from the registry at
the reference capture size (`REFERENCE_SIZE` of `src/views.ts`, 320 x 180), the texture target (`target=auto`: the first of `TARGET_ORDER` the executor
lists), the runtime with `LEVELS_V1`, an 800 MiB ledger with 64 MiB headroom and the executor's retention.
`mode=views` settles one pose (`x`, `y`, `z`, `yaw`, `pitch` as `outdoor-views.json` gives them, or `view=spawn`,
`CAMERA.eyeHeight` above the spawn cell's sim heightfield) with the reference camera's lens (`CAMERA` of
`src/views.ts`; no lens number is typed in the harness), fails when the runtime's camera cell is not the pose's,
and posts the pose it used, the capture's ids and depth (and colour with `colour=1`) with `verifyCoverage` of
the culled frame. Coverage, in every mode, is checked against
the shards within `coarseRadiusShards` of the camera's shard, loaded through the document service by a loader of
its own, never the runtime's, so what the runtime chose to load cannot shrink what is required; a shard that
cannot be loaded fails the run, naming it. `mode=late` runs the late-arrival script with the same per-tick
invariants as the Node test, on a 96 x 54 capture of each tick, and also fails when its `refused-batch` step
refused nothing or when the release after its last step (`release`, the route's figures) leaves anything; the policy is `LEVELS_V1` unless `radii=d,c,k` is given (the mini world's 2 x 2 grid lies inside
every radius of `LEVELS_V1`, so its tests pass `radii=0,0,0`; its one shard skips step 3, which the script marks `skipped` with a note: only a skipped step is exempt from the held-nothing guard, a note alone exempts nothing, so the shard-border step that runs must hold what its note says). A step that throws no longer loses the run: the steps that finished are answered with `failure` saying what stopped it, and a release that threw is `unmeasured`; `mode=conformance` runs the conformance sequence on real texels. `mode=route` (`harness/worldRoute.ts`; `route`
default `rural-fast`, `passes` default 2, `limit` the first k poses, `colour=1`, `settleTicks` for tests) walks the
route's poses (`routePoses`, each paired with the reference entry `route-NNN` read through the reference service; an
index for another catalog, policy or size, or a missing entry, fails before the walk) with one runtime and one
executor life for every pass and no release between passes, so pass 2's content high-water mark against pass 1's is a
leak check. Per pose it ticks until settled within the runtime's own limit, checks the camera cell, requires the
memory ledger to reconcile with the executor (`stats().reconcile.equal`: a settled pose where the ledger's kept bytes are not the executor's own counters fails, in `route` and in `views`), verifies
coverage, captures at 320 x 180, compares with the reference in the frame under the committed thresholds, and
compares the draw list's hash with the entry's `drawHash` (recorded, not a condition). Per pass it records the
ledger's peaks, the executor's content high-water mark (`meshGpu + textureGpu - textureVariantGpu`), the counters'
change and plan decision D2's three boundaries (`harness/worldMeter.ts`, which keeps two kinds of time apart: work, measured where it runs with no waiting in it, and latency, request to answer with queueing, whose sums over concurrent requests exceed the elapsed time. (a) `fetchLatencyMs` and `decodeLatencyMs` are latencies; `decodeWorkMs` is the decodes' own time, measured inside the decode worker and carried back in each reply; the host page's own fetch and sha256 work is timed in the host page (`ServiceCounters.fetchMs`, `verifyMs`) and copied by the runner per page, (b) the spine's batch assembly time and the kernel's `lastBatchCopyBytes` and
`lastBatchStagedBytes` summed after each batch, (c) the wall time of `applyResources`, which ends before the GPU
finishes its asynchronous upload). After the last pass it releases everything and reads live reservations and the
executor's bytes, which must be zero (and the WebAssembly memory, recorded, not a condition); nothing is verified after the release. A throw during or after the passes (an executor loss, a release that rejects) ends the run but not the result: what was gathered is answered with `failure`. The result carries `referenceIndexSha256`, the sha256 of the index the page read, and the `pipeline` it ran with (requests in flight, decode workers). Only the first three failing poses of a
pass send their capture out. Its `status` says every pose walked passed and the release left nothing; whether the run
was the settled-route exit check (D16 b) is `exitCheck` (ruling R32: the whole route, at least two passes, every later
pass's high-water mark at most 2 % above pass 1's (a pass-1 mark of 0 leaves it `unmeasured`, never within), no tick refused at the ledger ceiling (`refusedAtCeiling` counts ticks that met a refusal, not resources), every settled pose reconciled (`reconciled`), and status pass), decided in the
page so a limited or single-pass run can never be read as the full check. `mode=timed` (`harness/worldTimed.ts`; `route`, a `seconds` cap, 1280 x 720) settles at
the route's start, measures the display (`display`: the refresh interval over idle animation frames, and the clock's resolution) and traverses the route in real time at the route's speed, one tick and one `render` on the visible
canvas per animation frame. It records two kinds of time that are not to be read as one another: the intervals between animation frames (`frameMs`, quantised to the display's refresh interval, with `intervalShare`, the share that lasted one, two, and three or more refreshes) and each frame's own times on the page's thread, wall time and not CPU time (`work`, each as p50, p95, p99 and max): `tickWallMs`, the awaited tick, which is not one kind of work but the sum of `uploadWaitMs` (the tick's time inside the executor, `TickReport.ms.upload`: the awaited `applyResources` and `applyWorld`, the executor's batch application including, on WebGPU, the wait for its error scopes, during which the browser may run other tasks, and on WebGL2 the synchronous `getError`) and `spineMs` (the rest: the runtime's own part of the tick, the same code for every executor, an upper bound on its CPU work); `planMs`, the frame plan; `renderMs`, the `render` call; `harnessMs`, the harness's own reading. It also records frames over 100 ms with their tick's uploads and
batches, cells shown from a parent (a lower bound: the trace's terrain against `wantedLevels`, gathered when the runtime counts a fallback cell or the tick reports a problem, with the runtime's own `fallbackCells` summed beside it and, per stretch, the camera's distance to the cell when it first showed; the smallest of those is the nearest observed, and the true nearest may be smaller, since a stretch that was not gathered could be nearer), the `pipeline` (requests in flight, decode workers: the decode path, not the level policy, sets how far streaming lags), the maxima beside the desktop and
phone-floor ceilings of the spec (`ENVELOPES`; a figure an envelope does not bound says `not declared`) and whether
the page stayed visible. An executor keeps a late GPU error only until the next `render` is issued, so the loop reads `stats().lastRenderError` before each `render` and once more one frame after the last (`lateErrorFrames`); the mode answers `fail` when a frame was not drawn, on a late error, or when animation frames stop (`stalled`: a no-frame watchdog of 5 s, in `present` too); its figures are otherwise recorded, never a pass condition of the phase. `mode=present` (`view` a reference entry id or a
pose, default 1920 x 1080) settles, renders at least ten frames and keeps the page alive for a screenshot; the host
sizes the frame to the visible canvas for these two modes. An absent figure is `unmeasured`, never 0. The frame
posts one `TrialWorldResult`, kept on `window.__trial.world`. Before that it posts progress messages (the stage, the pass and pose, what it awaits), of which the host keeps the last on `window.__trial.progress`, so a page that never answers can still say where it stopped; the decode service carries the chunk clients' wall clock (`withDecodeClock`), so a decode that never answers fails its request instead of hanging a tick.
`test/worldHarness.test.ts` proves it in headless Chromium on the mini world: the views capture's ids equal
a Node run of the same runtime and pose, and `mode=route` with the CPU reference passes two passes of the mini
world's three `rural-fast` poses against references written into the test's copy, continues one executor life,
releases to zero, and names the pose of a pass made to fail.

**Fixed views, CPU references and the comparison** (Task 11; `engine-trial/src/views.ts`, `references.ts`,
`compare.ts`, `phase2.ts`). Phase 2's exit check compares each GPU executor's capture of fixed poses with the CPU
reference's capture of the same frame. The poses (`views.ts`, pure, the caller supplies `ground(x, z)`): captures
are 320 x 180, the camera is fovY 70 degrees, near 0.1 m, far 2,048 m (the near plane was 0.5 m until the cooked
terraces showed an eye 1.7 m above steep ground closer than that to the slope, so the near plane cut the ground
away). `outdoorViews` gives twelve views in a fixed order: `spawn-eye`; `<teleport>-eye` and `<teleport>-oblique`
for `town-centre`, `bridge-west`, `cliff-top`, `far-corner`; `rural-fast-25`, `-50`, `-75`. An eye view stands
1.7 m above the ground with the point's yaw and pitch 0; an oblique is that eye 25 m back along the view and 25 m
up, pitched -30 degrees; the route views stand at that fraction of the route's length looking along it. A missing
teleport or route throws. `routePoses` walks a route in 1 m steps as `routeDemand` does and gives the start and the
first step inside each newly entered cell, looking along the segment. `npm run trial:phase2 -- views` writes them
for the cooked world to `standard/trials/phase2/outdoor-views.json` (full precision, the catalog sha256, the policy
id). A reference (`references.ts`, Node) is the CPU executor's capture of the frame the runtime plans after it
settles at a pose, run in Node on the world folder (`diskChunks`: whole blobs or level ranges, sha256-verified as
the host page does): textures decode with `fakeCodec` (the reference reads no texel), meshes and heightfields for
real; `LEVELS_V1`, target `bc7`, an 800 MiB ledger with 64 MiB headroom, the CPU retention, the default capacity;
the views share one runtime that teleports, the route walks its poses in order with one runtime. After each settle
the runtime's camera cell must be the pose's, `verifyCoverage` of the culled frame (over shards `references.ts`
loads itself) must find nothing, and the capture must have no terrain hole; any of these throws naming the pose.
Files, an interface the browser harness reads through its reference service: `<world>/.refs/<policy>/<id>.bin`
(entity ids as u32 then depth as f32, little-endian, row 0 first) and `index.json` (`ReferenceIndex`: catalog
sha256, policy, size, and per entry the pose, camera cell, file sha256, submitted and resident instance and
triangle counts, `drawHash` = sha256 of the draw list's (entity, LOD) pairs, `holes` and `terrainEntities`). A
run writes into a sibling folder `<policy>.tmp-<pid>` and renames it into place only when every pose has passed,
so a run that fails leaves the previous references whole; a second run of the same command writes the same bytes
(on `trial-1km` the route's 101 files too, although a settle's tick count can differ by one between runs).
`npm run trial:phase2 -- refs
[--what views|route|all] [--transitions N]` writes the twelve views and route poses 0..N of `rural-fast`
(`route-000`..), refuses a world whose catalog does not hash to `world.json`'s record, prints the index path, the
seconds, the largest resident and submitted triangle counts and the ledger peak, and copies the index to
`standard/trials/phase2/references-index.json` (committed, the evidence of which references a browser run was
compared with). Its `run` block holds the headline numbers: seconds and cold-settle ticks per run, the ledger peak,
the largest resident triangles (with the instances at that pose), the largest instance count and the largest
submitted counts; a `--what all` run measures them all, a partial run only its own seconds and cold settle, and a
figure not observed is `"unmeasured"`, never 0. The comparison (`compare.ts`,
`compareCapture(reference, got, camera, thresholds, terrainIds)`, rulings R24 and R25) passes only when every
condition holds: `idDiff`, the fraction of pixels whose id differs, at most `idDiffMax`; no interior difference
(`interiorDiffMax` 0: a pixel is interior when every reference pixel within Chebyshev 2 has its id, and a wrong id
away from every edge is never a rasterisation difference); no missing or extra entity (an id with at least
`missingEntityMinPixels` pixels in one capture and none in the other); no shrunk entity (ruling R26: an id with at
least `shrunkEntityMinPixels` reference pixels must keep at least `shrunkEntityKeep` of them, counted by id anywhere
in the capture, because a thin entity that loses most of its pixels changes too few to fail `idDiff` and none of them
is interior; one with none left is missing, not also shrunk); depth over matching non-background pixels,
the fraction off by more than `max(depthAbsMetres, depthRel x d)` in linear depth at most `1 - depthQuantile`;
`terrainLost` 0 (pixels background in the capture where the reference has terrain and no background within
Chebyshev 2: terrain turned to sky away from the reference's own sky silhouette is a crack or missing ground,
enclosed or not); and `terrainHoles` 0 (enclosed background, not 4-connected to the top row, whose whole
8-neighbourhood border is terrain). Reported only: `holes`, all enclosed background (sky through an opening of a
building is enclosed too), and `largestRegion`, the largest 8-connected set of differing pixels, which adds a
line to `notes` above `largestRegionReport` without failing (`why` holds failures only, so `why.length === 0` means
passed), because a one-pixel shift along a long edge is a
large region and correct. It throws for captures of different sizes or of no pixels, and when the reference draws
something but `terrainIds` is empty, so a missing terrain list cannot switch the terrain rules off. The thresholds
live in `standard/trials/phase2/thresholds.json` (`idDiffMax` 0.001, `interiorDiffMax` 0,
`largestRegionReport` 12, `missingEntityMinPixels` 6, 0.02 m, 0.002, 0.999, `shrunkEntityMinPixels` 24,
`shrunkEntityKeep` 0.5). They are frozen (`"frozen": true`) since the calibration of 2026-12-20: on a real GPU the twelve
views differ from the reference on at most 12 isolated silhouette pixels; a value
changes only with a written reason. One has, by ruling R40, before any executor comparison was recorded: `idDiffMax` started at 0.005 (288 of a capture's 57,600 pixels) and is 0.001 (57 pixels), 4.75 times the worst disagreement seen on any real GPU cell (12 pixels), which would have rejected nothing seen. The reason: 83 % of the entity appearances in the twelve references have fewer than 6 pixels and 92 % have no interior pixel, so for them `idDiff` is the only rule, and at 288 pixels a view could lose about 130 of its 815 visible entities whole and still pass. A one-pixel shift along silhouettes that totals more than 57 pixels now fails. The depth rule is unchanged. `interiorPixels(capture)` counts
what the interior rule protects: on the 113 references, drawn interior pixels are 24.8 % to 98.1 % of the picture,
median 49.4 %.
`test/crack.test.ts` (only with `POF_TRIAL_WORLD=1`) looks across the edge between a detail and a coarse cell of
`trial-1km`: no terrain hole under `LEVELS_V1`, 6 terrain-hole pixels with `skirtMetres: 0`.

**The phase 2 run, its report and the sizes** (Task 15b; `engine-trial/src/phase2Run.ts`, `phase2Report.ts`,
`sizes.ts`). `npm run trial:phase2 -- run [--headed] [--only executor=<id>[,<id>]] [--browsers a,b] [--apis
webgl2,webgpu] [--passes n] [--modes views,route,late,timed] [--route-limit n] [--timed-seconds s] [--world <dir>]
[--out <dir>]` takes the three renderers (`poof`, `playcanvas`, `wgpu`; the CPU executor is the reference, not a
cell) through the cooked world in phase 1a's browsers (`chrome-gpu`, the installed Chrome, always headed; `firefox`, the Firefox build Playwright ships, not the installed Firefox, headed with `--headed`;
`chromium-swiftshader`, Playwright's Chromium on SwiftShader; the report names each with its version). Before any browser launches it opens the world (`openReferenceWorld`: the catalog must hash
to `world.json`'s record) and the references at `.refs/levels-v1/index.json`, and refuses (exit 2) an index whose
catalog, policy or size is not the world's. The references live outside git, so a full run requires the committed
`trials/phase2/references-index.json` and that every entry equals the world folder's field by field (`indexDifferences`: id, file, sha256, pose, camera cell, counts, draw hash, holes and the terrain entities the runner hands to `compareCapture`; a partial run records the differences), and each route page echoes the sha256 of the index it read, which `phaseCheck` requires to be the runner's. A full run also refuses to start while `git status --porcelain -- standard` lists anything outside `standard/trials/evidence/`, and without a committed culling check that passed for the world's catalog, over the 113 reference poses at 320 x 180, with its culling having left something out (`trials/phase2/cull-check.json`, below). The run reads the code at its start and at its end (`readCodeState`: HEAD, `git rev-parse HEAD:standard`, the dirty paths, the sha256 of the served `pkg/poof_kernel_bg.wasm` and of its glue `pkg/poof_kernel.js`) and records both: the server serves the working tree live for hours, so a run during which what it executes changed (the tree of `standard/`, its uncommitted changes, either kernel file) gives no verdict. HEAD alone does not void it: other sessions commit to this checkout, and a HEAD that moved while the tree of `standard/` did not change is printed as a note (`codeNotes`). Per browser and API it first opens the phase 1a probe frame once per executor (the probe scene and the conformance steps) to read
`info.textureTargets` (or `unsupported`); the probe's result is kept on the cell (`probe`: status, detail, the conformance steps counted) and a required cell whose probe did not pass, or whose conformance sequence did not run whole (all 23 steps run, none failed: a step not run is `ok` in the probe's own status, so the status alone does not say so), is blocked (ruling R39, `probeProblem`), though its modes still run; such a probe also makes the cell's own status `fail`, so a partial run exits 1 for it. It chooses the common target (the first of `bc7`, `astc4x4`, `etc2`, `rgba8`
that poof and playcanvas both accept) and gives it to every page; an executor that lacks it runs its own first
target and the report says so. A cell is browser, API, executor and configuration; each mode runs on fresh pages in
the order views (one page per view, the capture compared with the CPU reference in the runner after the reference file's sha256 is
checked against its index entry and the page's policy against the index's; a mismatch fails the view naming it), route (every pass in
one page, compared in the frame), late, timed (brought to the front first, 1280 x 720). A page that fails or times out
fails its mode with the detail and the run goes on; a page that answered nothing is not left as a bare timeout: the runner reads what the host page kept (the frame's last progress message, the services' counters, the ignored messages) and the page's own errors into the detail, and every mode keeps the host page's service counters (`ModeRecord.host`: the work the host did, `fetchMs` and `verifyMs`); a page answering `unsupported` ends its cell. SwiftShader cells
run the views only (R34); PlayCanvas with `release-sources` runs the settled route only, in Chrome, reported and not
required. Every page timeout is a named constant of at least three times its measured duration. A run with any
filter is partial: it writes `standard/trials/evidence/phase2-static.partial.json` and `.md` (git-ignored) and no
verdict, and exits 1 when a cell it ran that is not a finding failed. After every cell mode the run rewrites
`<base>.inprogress.json` (git-ignored; written under a temporary name and renamed, so it is always a whole file) with the report so far, marked partial and interrupted so it can never carry
a verdict, and renames it to `<base>.json` at the end, so a run that dies loses at most one page's work; a full run in
which no world page answered writes nothing over the evidence and exits 1; a full run writes `phase2-static.json` and `.md`, exits 1 when blocked, and refuses to start (exit 2) while
`thresholds.json` says `"frozen": false` or without `--headed` (headless Firefox has no WebGPU adapter, and the timed
traversal needs a visible page). The report (`pof.trial-phase2/1`, `Phase2Report`) holds the OS, each
browser's version and WebGL renderer, the thresholds used, the world's catalog sha256 (from its own documents) and
level policy, the references' catalog, policy, size and `index.json` sha256 apart from them with their differences from the committed index, the culling check as read, the count of world pages
that answered, the code at the start and at the end (`code`),
the filters, and per cell its role (`required`, `finding`, `reported`), the target and whether it is the common one,
and per mode a `ModeRecord` (status, detail, the pages' wall time, and what the page answered: the twelve views with
their comparisons, the route result with every pose's record and its diagnosis captures reduced to ids, the late
result, the timed result with `valid` false when the page was hidden on some frame); every absent figure is
`unmeasured`. `phaseCheck` reads, for each required cell (poof and playcanvas on WebGL2 and WebGPU, wgpu on WebGPU,
in installed Chrome and in Playwright's Firefox build): present and supported; a probe page that passed (R39); on the common target; all twelve views pass (the page's checks and
the comparison); the route is `rural-fast` with `fullPoses` 101 and `exitCheck.pass` from the page (R32), every
pass's ledger peak at most 838,860,800 bytes, the release zero, compared under the report's thresholds and against the reference index the runner checked; the late
run passed with no problem, no step that held nothing, and a release at the end that left nothing (the late page's
`release.zero`: `mode=late` now releases everything after its last step with the route's `releaseFigures` and fails
unless nothing is left; a result without release figures is `unmeasured` and blocks). Findings (SwiftShader, the kernel on WebGL2) and
reported cells never block, the timed traversal is never a condition, and there is `no-verdict`, while what would block is still listed, for a partial run, unfrozen thresholds, what the run executes having changed or been dirty during the run (`codeProblems`), references that are not the committed ones, or no passing culling check for the world. `npm run trial:phase2 -- cullcheck [--world <dir>] [--out <file>]` (`src/cullCheck.ts`) is the one check of frustum culling that does not go through the planner's own list (the references, the executors and the coverage verifier all draw the culled list, and the verifier accepts any whole instance it leaves out): at every reference pose, the twelve views and the route's 101, the CPU reference captures the settled frame culled and with every live instance, and the two captures must be identical in entity ids and depth; it writes the committed `trials/phase2/cull-check.json` (`CullCheck`: catalog sha256, policy, poses, `equal`, the first difference if any, how many instances the culling left out, the date), about eight minutes on the cooked world. The Markdown leads with the phase check and the required cells'
table, then findings and reported cells, then the figures, each with its unit and what it contains: the views,
memory per executor and configuration, the three boundaries, the route's poses, late arrival, the timed traversal,
the envelopes and the figures' known limits. `npm run trial:phase2 -- sizes [--world <dir>] [--out <dir>]` builds
one vite production bundle per executor (the executor and `engine-stream`'s runtime with the contract parsers;
PlayCanvas's library is inside its bundle) and the decode worker, measures them and three's two Basis files raw and
Brotli-11, measures the kernel from the files the server serves, `pkg/poof_kernel.js` and `pkg/poof_kernel_bg.wasm` (with its sha256; `unmeasured` with the build hint when
absent; `pkg/size.json` is read only for the WebGPU-only build, never summed, and only when its `sha256` names the served wasm), and sums per executor against 4,194,304 bytes the code (Brotli-11) and the content of a first load, twice (ruling R38). As built: `world.json`, the catalog and the blobs of `firstFrameResources` (engine-stream: the root class of the runtime's own wanted set with no shard loaded, at its own levels, costed by its own fetch rule), the root layer at level 0, which is what the runtime fetches today before it can draw. Planned: those documents, the spawn shard and the D11 bootstrap
blobs of `bootstrapResources`, which no code path loads (the runtime never asks for the capped root). Documents are summed as Brotli-11 (raw listed), blobs as stored (already compressed), with the world's catalog sha256 beside them; a header sentence says which one the runtime loads, and a notes block lists what no sum contains (the host page and its services, the game's code, the further shard documents a settle reads, HTTP framing, the Brotli a server would have to apply); it prints the table and writes `phase2-sizes.json` and `.md` only with `--out`. `npm run
trial:phase2 -- shots [--only executor=<id>] [--apis ...] [--out <dir>]` opens `mode=present` headed in Chrome at
`town-centre-eye`, `cliff-top-oblique` and `route-050` at 1920 x 1080 and saves the canvas to
`standard/trials/evidence/phase2-views/<executor>-<api>-<view>.png`.

**Phase 2 evidence** (the full run of 2026-12-20 at `e9d582111`, phase check `pass`): `standard/trials/evidence/`
holds `phase2-static.json` and `.md` (the run), `phase2-sizes.json` and `.md`, `phase2-findings.md` (what the
figures mean, what they do not say, and every gap left open), and `phase2-views/` (nine distinct pictures as
WebP: per view, one for the three executors on WebGPU, whose PNG files were byte-identical, one for Poof and
PlayCanvas on WebGL2, likewise identical, and one for the kernel on WebGL2).

**Phase 3: the review set and the world revisions** (`engine-trial/src/reviewSet.ts`, `phase3.ts`). The picture
review is judged on a fixed set, `standard/trials/phase3/review-views.json` (`pof.trial-review-set/1`), written
before any art tuning: twenty views in seven groups (4 landscape, 4 town, 3 material, 3 river, 2 shadow, 2
transition, 2 character; at least ten at a player's eye height of 1.7 m), three moving sequences (a stretch of a
route, two arcs around an anchor) and the three phase 2 pictures as before-and-after. A view is a camera at an
*anchor* plus an offset `[right, forward]` in the anchor's frame, looking at a point given the same way; the file
declares each anchor in words (its place, what it faces, which part of the world generator resolves it, and
whether the pilot region must contain it) and the world generator turns anchors into poses. `parseReviewSet`
refuses a file whose shape changed (the counts above, an undeclared anchor, a repeated id), and `pilotViews`
lists the views whose anchors all lie in the pilot. `npm run trial:phase3 -- review-set` checks and lists the set.
The cook writes each resolved anchor into `world.json` as a teleport with the anchor's id, and `resolveReviewView`
(pure: the caller gives the anchor map and `ground(x, z)`) turns a view into a camera pose. Forward is the anchor's
facing (yaw 0 looks toward +z, positive yaw toward +x) and right is the right hand of someone at the anchor looking
along it, which in the trial's right-handed, Y-up frame is (-cos yaw, sin yaw): facing +z, right is -x, the side
the renderer draws on the right of the picture. The camera stands at the anchor moved by its offset, at the ground
there plus its height (`'player'` is `playerHeight`), and looks at the target anchor moved by the target's offset, at
the ground there plus the target's height; yaw and pitch follow from the two points and the lens is phase 2's
reference camera. A view whose anchor the world lacks (it was cooked before that anchor's source was resolved), a
camera below the ground or one standing at the point it looks at is an error naming the view; `resolveReviewViews`
answers the poses it could resolve and a reason for each other view. An arc sequence (`resolveReviewArc`) is a
number of poses at a constant angular speed on its circle: 0 degrees stands in front of the anchor on its facing and
positive degrees go to its right. `npm run trial:phase3 -- shots --world <dir> [--views id,id | --pilot]
[--only executor=<id>] [--apis webgl2,webgpu] [--out <dir>] [--size WxH]` (`phase3Shots.ts`) reads the world's
teleports as the anchors, resolves each view on its own against the cooked cells' sim heightfields (`withGround`),
and saves one picture per view as `<executor>-<api>-<view>.png` through the world page's `present` mode with the
pose in the query (`presentShots`, shared with phase 2's `shots`), unlit, as the executor draws today. Defaults:
`poof` on WebGPU, 1920 x 1080, every view that resolves (the others are listed, not failed); with `--views` or
`--pilot` every view named must be written, or the command exits 1. The view's tick is not applied yet: the unlit
drawing has no water time.
The new world is the recipe `trial-1km-r2` (r1's grid, seed and texel sizes, plus two optional recipe blocks:
`town.plan`, the street town, and `rocks`, the grounded rock clusters; a recipe without them, such as r1's, keeps
giving revision 1's world), and `pilot-r2` is the same recipe restricted to a rectangle of cells, so its blobs are
the full cook's. `trial-1km` (r1) stays cooked as the performance control.

**Import rules** in `standard/test/boundaries.test.ts`: an executor package may import no other
executor; only `engine-trial` may import any of them; only `engine-exec-playcanvas` may import
`playcanvas`. The walker scans `src/`, `harness/` and `test/`. Browser tests that need the real GPU
run only with `POF_TRIAL_GPU=1` and are reported as skipped otherwise.

**Phase 1a evidence** is in `standard/trials/evidence/`: `phase1a-probe.md` (the matrix, kernel sizes,
memory table and environment) and `phase1a-findings.md` (what was learned about each executor and the
game frame). Every executor passes on WebGL2 and WebGPU in Chrome and Firefox on the trial PC. The
findings that shape later phases: PlayCanvas keeps a CPU copy of every buffer and compiles pipelines on
first use (blocking on WebGPU); the kernel's WebGL2 backend costs about 654 KB compressed, so two
artifacts is the better default; IndexedDB is refused inside the opaque-origin game frame; WebGPU in a
worker is absent in Chrome there, so worker rendering cannot be relied on.

**The trial world (phase 1b)** is the content every later phase renders and streams: 1,024 m by 1,024 m
in 1,024 cells of 32 m and 64 shards, a canyon with a river, a town of 26 buildings with one furnished
room, 6,930 rocks, a bridge site whose spans arrive later as a world change, three recorded routes and
five teleports. Three formats carry it: `pof.world/1` (the manifest), `pof.catalog/2` (the root) and
`pof.catalog-shard/2` (one per shard; the phase 2 worlds and the cooked control world are revision 1, still read), over content-addressed blobs: KTX2 UASTC textures with zstd,
`PMS1` meshes and `PHF1` heightfields. Three packages make and read it: `engine-world` (how a runtime
interprets it), `engine-cook` (the cook and the independent verifier) and `trial-world` (the
generator). The cooked world is 5.84 GiB and is not committed:

- **Regenerate the world:** `npm run trial:world -- generate --recipe trial-1km` (about 45 minutes at 8
  jobs; output in `POOF_TRIAL_WORLD_DIR`, default `C:/Users/kazda/kiro/poof-trial-world`, folder
  `trial-1km`). It needs the showcase kits and the pinned `ktx` of `engine-cook/tools.json`. The same
  recipe, kits and tools give the same catalog sha256 for any `--jobs`; a second run over the same
  folder bakes and encodes nothing.
- **Check it:** `npm run cook -- verify --world <folder> --views --transcode-sample 200`.
- **The committed miniature** (`engine-world/test/fixtures/mini-world/`, about 2.2 MiB, recipe `mini`)
  is what tests and later lanes develop against; its regeneration command is in the `trial-world` row
  above.

**Phase 1b evidence** is in `standard/trials/evidence/`: `phase1b-pilot.md` (determinism, zstd against
none, the density ladder and why 1280 texels was frozen), `phase1b-world.md` (the phase check, sizes
by layer, route demand, the cook) and `phase1b-views/`. The world holds 6,269,544,517 distinct stored
bytes (over the 4 GiB the trial requires), 97.7 % of it unique terrain texture, and its long route
turns an 800 MiB ceiling over 7.67 times while never wanting more than 298 MiB at once. Two findings
shape later phases: the bootstrap set is 10.9 MiB when whole blobs are fetched, against the 4 MiB the
spec names, so phase 2 must fetch mip levels by range or give far levels of detail smaller textures;
and unique terrain texture stops paying for itself on screen near 3 cm per texel, which points at tiled
detail materials over a coarser unique map for a production world.

**How a cooked world is drawn (phase 2).** `engine-stream`'s runtime turns a camera into a draw list in
fixed steps, with no timer. The level policy `levels-v1` (`engine-world/levels.ts`) maps the camera's cell
to a terrain level per shard and cell and a placement level per cell; the wanted set is `wantedResources`
for textures and meshes, so it cannot drift from the forecast, plus one terrain variant per heightfield,
stride and skirt, each with a priority by class and distance. Every wanted resource is a residency
generation that reserves its peak bytes in the memory ledger before anything is fetched; the host page
hands over a texture's level suffix as one range verified level by level (D15), and the decode service
turns it, or a PMS1 or PHF1 blob, into a boundary command, in a worker or in process. A tick sends at most
one resource batch within the upload budget and one world batch: a generation settles to its steady bytes
when the executor accepts it, a finer level replaces a texture under the same id, and what is no longer
wanted or was replaced retires only once nothing drawn uses it. The binder owns the boundary ids (stable
per resource), the materials (one per distinct content) and the handles, and keeps one world instance per
terrain piece and per placement slot exactly while `activeLevels` says its representation is ready (a
shard shows its parent until all its cells are ready, D9). The planner lists the live instances in a
fixed order, culls each placement whole by one sphere and chooses its LOD per frame, so a coarse-to-detail
change creates and destroys nothing. Across the boundary the executor sees only resource batches, world
batches and locked frames; `trace()` is the runtime's account of what is live, which `engine-trial`'s
coverage verifier checks against the catalog.

When things go wrong the world on screen stays whole. A failed fetch or decode is released and tried again
after 2, 4, 8, 16, then 32 steps; a reply that arrives for a resource no longer wanted is dropped and its bytes
counted as waste; an estimate found too small is reported and not retried. A resource batch the executor
refuses applied nothing and is offered again after the same pacing; a refused world batch aborts its plan, so
no handle leaks. While the executor reports a loss the runtime makes no executor call; once the caller has
destroyed and initialised it, `deviceLost()` forgets everything the old executor held and the next steps load
it again, booked as recovery rather than admission. The late-arrival script (`lateArrivalSteps`, D16(c)) is a
function of the world, so the same six steps run in Node and, later, in a browser against each executor:
settle, late detail textures, a shard border with reversed and held replies, a move forward and straight back,
a refused batch, a teleport. `runLateArrival` drives it one tick at a time and reports what each step did, so a
rule that held nothing fails the run instead of passing it. The tests check after every tick that
`verifyCoverage` finds nothing in the unculled frame captured by the CPU reference (its level and LOD rules only
when the trace is settled; the one exemption is the first step's cold start, before the first trace that covers
every cell, because nothing can be drawn before the root arrives), that `lifecycleProblems` finds nothing (the
ledger under its ceiling, every reservation owned by a live generation of the current device; never exempt), and
at the end of each step that the trace is settled and the books reconcile.

### Engine core law

`engine-core` never reads a clock, timer, ambient random source or global; `test/determinism.test.ts`
holds the canary, and a self-test proves each pattern fires. Time enters only as frames (`tick`) and
press frames stamped by the input layer. Randomness is the `RngState` inside the battle state, every
draw logged with its purpose. A step never changes its input, and a JSON round-trip of any state
changes nothing: same seed and commands give the same replay hash. Timing is graded by the press's
own frame against the impact frame; Assist widens only the clean half-width. A battle fields at most
3 foes. An unknown hook, effect, skill, unit or status is refused at load with `{file, path}`. A save
with a newer `v` is refused; an older one goes through the game's migration chain.

**Finding (2026-12-18):** Chromium denies IndexedDB and localStorage to the opaque-origin game
frame (`SecurityError`), so the `local` store reports `unavailable` inside the Poof host; a game
hosted by Poof must declare `host` (or `file`) to persist.

### Poof Bridge (`@pof-std/bridge`)

The helper a player runs on their own computer so a browser game's host page (never the game
frame) can use the player's Claude Code or Codex subscription. No Poof servers.
`npm run bridge -- [serve] [--port 47321] [--lan] [--allow g1,g2]`; `devices`, `revoke <device>`,
`allow <g1,g2> | --all`. State in `$POOF_BRIDGE_HOME` or `~/.poof/bridge` (`devices.json` keeps the
sha256 of each token, never the token). `cli.ts` installs a Node resolve hook for `@pof-std/*`, so
the package runs under plain Node 24.

- Protocol `pof.bridge/1`: `GET status` (any origin), `POST pair` (the 6-digit terminal code:
  single use, 5 min, rotated after 5 wrong tries), `POST ai` (bearer token). Refusals use the
  `pof.ai/1` vocabulary; malformed bodies are 400 `{error:'bad-request', issues}`.
- Admission: loopback and private/link-local peers only; CORS reflects the origin and answers
  Private Network Access preflights.
- Guards: per-device and per-game cap (20/min), prompt cap (32k chars), 60 s timeout, 2 concurrent
  children; revocation aborts a device's in-flight call within 2 s.
- Providers implement `{ id, available(), run(req, signal) }`; every child goes through one spawn
  door (prompt on stdin, empty temp cwd, metered API keys stripped, tree-kill by PID).
  `claude-code`: `-p --output-format json --tools "" --restricted --strict-mcp-config --max-turns 1`.
  `codex`: `exec -s read-only --ignore-user-config` with its tool features disabled.
- Open: a phone on Wi-Fi reaching the bridge from an `https` host page is mixed content (untested);
  the subscription terms of each provider must be checked before players use it.

Two copies of the story engine exist until Gravitone consumes these packages: the copy here is the
one that moves forward, and `standard/PROVENANCE.md` names the source commit a later port starts from.

## Boundaries

Enforced by `standard/test/boundaries.test.ts`, which walks every `packages/*/src` file and reads
its import, export-from, dynamic-import and require specifiers. Its self-tests prove each rule
fires on a sample.

- Nothing under `standard/` imports `@/…`, any path into the app's `src/`, or `next` / `next/*`.
- A package whose `package.json` has `"pofStd": { "browser": true }` imports no `node:*` module and
  no bare Node builtin (`fs`, `path`, `child_process`, `crypto`, `os`, `url`, `http`, `https`,
  `net`, `worker_threads`). `contracts` is browser-safe.
- Cross-package imports use `@pof-std/<package>`. Relative imports carry their `.ts` / `.tsx`
  extension. ESM only, erasable TypeScript only (no `enum`, `namespace`, parameter properties;
  `erasableSyntaxOnly` enforces it).
- Third-party dependencies resolve from the repo-root `node_modules`, and each package declares the
  ones it uses with the root's version range, so the Standard can later be installed alone.

## The formats (`@pof-std/contracts`)

Every format has a zod schema, an inferred type, a format constant and a `parseX(input: unknown)`
that returns `{ ok: true, value } | { ok: false, issues: { path, message }[] }` and never throws.
`path` is dotted (`files.1.path`; `''` is the root). Objects are strict: an unknown key is an
issue. Optional keys are omitted, never `null`. Shared primitives (`common.ts`): `Slug`,
`SemVer` (no build metadata), `Sha256` (lowercase), `RelPath` (posix, relative, no `..`, no
backslash, no drive letter, and no `.` or empty segment so each file has one spelling), `IsoTime`
(UTC `Z` only), `HttpsUrl`. Format ids, field names and enum values are a contract; a change is a
new format version. Fixtures for every format sit in `packages/contracts/fixtures/`
(`<name>.valid.json`, `<name>.invalid.json`).

**`pof.package/1`** (`pof.package.json`). The manifest of one web-playable package: id, semver,
title, the engine (`story`: a game file plus a player; `web`: one entry page), every file with
its sha256 and size, the AI block, an audience rating, the AI disclosure, author, license (SPDX
or `proprietary`) and build provenance. File paths are unique, and every path the engine names is
listed in `files`, so a package can be verified file by file.

**AI block.** `ai.capabilities[]` says what the game may ask a model for: a `kind` (text, image,
speech), `modes` in order of preference (`none`, `player`, `developer`, `device`), and a
`fallback`. A `none` capability is exactly `['none']` with fallback `authored`. A `developer`
endpoint is present if and only if `developer` is one of the modes. The game never holds a key;
the host decides who serves.

**`pof.ai/1`.** The messages between a game and its host: `ai.request` (messages, an optional
JSON-schema for structured output, an optional image prompt), `ai.result` (either an output with
where it ran and its usage, or a refusal reason from a closed list), `ai.status` and
`ai.status.result`. `isAiMessage` is a cheap structural check for a message listener;
`parseAiMessage` validates the body.

**`pof.evidence/1`** (`build/evidence/<kind>.json`). One machine-written check result from a game
repo, pinned to the commit it ran at, with optional counts, metrics and artifact paths (relative
to the evidence dir). It generalises `pof.godot-evidence/1` (see
[game-workspaces.md](game-workspaces.md)): `fromGodotEvidence` converts a legacy file, mapping
`godotVersion` to `engine: { kind: 'godot', version }` and normalising an offset `builtAt` to the
same instant in UTC; `parseAnyEvidence` accepts either.

**`pof.game/1`** (`pof.game.json`). The manifest at a game repo's root: id, title, the framework
it follows, the engine kind (`ue5`, `godot`, `web`, `story`), and its design and evidence folders
(evidence defaults to `build/evidence`).

**`pof.framework/1`** (`framework.json`). A know-how pack for one genre on one engine: pillars,
rules (each with its source, the version that introduced it and, when one exists, the check that
proves it), the evidence kinds a game produces, and the rubric an analysis pass scores against.
Pillar, rule and dimension ids are unique.

**`pof.knowhow-proposal/1`.** A proposed new rule for a framework, with a pass fixture and a fail
fixture and the reason. The rule must name its `check`: a rule that cannot be checked cannot be
proven, so it cannot be proposed.

**`pof.dimensions/1`.** The default list of a game's design decisions: eight areas and the decisions
in each (`area.key` ids, who answers each), as tested on the Floor Plan. A genre pack may add
decisions with `extendDimensions`, never redefine one.

**`pof.status-snapshot/4`.** One game's project status as the Floor Plan reads it: decisions with
state, answer and provenance (who, when, the source file, the evidence), ranked problems with
cause, mover and choices, readiness, history, the owner's pending clicks, the agent's views of each
room and the hall, and the launch countdown. Poof assembles it
from its own database; see [project-status.md](./project-status.md).

**Engine formats.** `pof.engine-game/1` (`game.poof.json`): a Poof-engine game's content
manifest: data files in load order, the hooks module, `saves.stores` (`local` | `host` | `file`,
the developer's choice; the host refuses the rest), the AI block, and `playerProviders` (per
`player` capability: `bridge` and/or `key` in preference order). `pof.save/1`: one save envelope
in every store (`v` = the game's payload version, `gameRev`, slot `auto|quick|manual-N`, `hash` =
sha256 of the canonical payload JSON). `pof.host/1`: the postMessage protocol between a sandboxed
game frame and its host (hello/welcome, lifecycle, save list/get/put/delete/import, answers by id
with a closed refusal list; `pof.ai/1` rides the same channel). `pof.bridge/1`: Poof Bridge's HTTP
protocol (status, pair, ai).

**World and catalog.** `pof.world/1`: the manifest of a cooked world: the cell grid (origin,
`cellSize` metres, cell counts up to 1024, `shardCells` dividing both), the codec profile
(`ktx2-uastc`, `pms1`, `phf1`), the catalog by path, hash and size, the bootstrap blobs, spawn, routes,
teleports, mutation sites and the toolchain. `pof.catalog/2` is the catalog root: the shard list
(unique by `(x, z)`), the whole-world coarse layer and its own resource and material tables.
`pof.catalog-shard/2` is one self-contained shard: its resource descriptors (texture, mesh,
heightfield, content-addressed by sha256), materials, a coarse layer and the cells (sim data plus
coarse, detail and room layers). A layer's `resources` list must name every resource it draws; a
placement names a mesh, a `lod` below the mesh's LOD count and one material per mesh slot; indices
must be in range and of the right kind. A terrain's `stride` divides its heightfield's `samples - 1`. Entity ids are positive 32-bit numbers (at most 4,294,967,295). Sizes are safe integers.
Format revision 2 (the number in `format`; the document's `revision` counts the world's content revisions) adds what
lighting needs: every material carries `kind` (`standard` or `water`, `MATERIAL_KINDS`), may carry `family` (one of
`MATERIAL_FAMILIES`: ground, stone, timber, plaster, fabric, metal, vegetation, painted; it picks look parameters, never a
pipeline) and carries `alphaCutoff` in (0, 1) exactly when `alpha` is `mask`; a placement may carry `tint` (four integers
0..255, default white) and `light` (`{ sun, sky }`, integers 0..255, default 255 and 255), and a writer omits a default.
A writer writes `/2` only (`CATALOG_FORMAT`, `CATALOG_SHARD_FORMAT`). Revision 1 (`CATALOG_FORMAT_R1`,
`CATALOG_SHARD_FORMAT_R1`) still parses and refuses every revision 2 field, so nothing writes a half-new `/1`;
`catalogRevision(doc)` answers 1 or 2, and `engine-world`'s readers give a `/1` document its defaults (kind `standard`,
no family, a mask cut at 0.5, white tint, light 255 and 255). A world's catalog and its shards are one revision: the
places that open a world's shards (the verifier, the reference world, the harness) refuse a mix, naming both files.

**Reading a cooked world.** What the numbers mean, for a runtime that may import `engine-world` and
`contracts` but neither `engine-cook` nor `trial-world` (each rule names the file it is read from):

- **Units.** Metres, right-handed, Y up (`contracts/src/world.ts`). `yaw` (spawn, teleports) is in
  radians: 0 looks toward +z, positive turns toward +x, so the heading is `(sin yaw, 0, cos yaw)`
  (`trial-world/src/geometry2d.ts` `yawOf = atan2(dx, dz)`; `engine-cook/src/verify/views.ts`). Only the
  verifier's `--view-at` takes degrees. Route points are `[x, z]`.
- **Where a heightfield sits.** A layer's terrain heightfield starts at the minimum corner of its frame and
  spans it: the cell (`grid.origin + (x, z) * cellSize`) for sim, detail, cell coarse and rooms, the shard
  (`origin + (sx, sz) * shardCells * cellSize`) for shard coarse, the grid (`origin`) for the root
  (`views.ts`, `trial-world/src/terrain.ts`, `cookTerrain.ts`). Sample `(ix, iz)` is at
  `min + (ix, iz) * spacing`, rows of increasing z, each row in increasing x; its height in metres is
  `heightMin + (heightMax - heightMin) * q / 65535` for the stored u16 `q` (`engine-world/src/phf1.ts`
  `heightAt`). The verifier refuses a heightfield whose `(samples - 1) * spacing` is not its frame.
- **Triangles.** `heightfieldTriangles(samples, stride)` (`phf1.ts`) is the one order: grid cells of
  `stride` samples, row-major (z, then x); per cell with corners a (x, z), b (x+, z), c (x, z+), d (x+, z+)
  the triangles (a, c, b) and (b, c, d). Detail terrain is stride 1, cell coarse stride 4, shard coarse and
  root stride 1 over a 2 m field (`trial-world/src/cookShard.ts`, `generate.ts`).
- **Terrain UVs.** `uv = (position.xz - min) / extent`, then `uv * uvScale + uvOffset` from the
  material, which addresses the interior inside the gutter (`scale = texels / (texels + 2 gutter)`,
  `offset = gutter / (texels + 2 gutter)`, `cookTerrain.ts` `terrainMaterial`). The same transform
  maps all four maps, the smaller light map included: its gutter is scaled with its side
  (`trial-world/src/recipe.ts` `lightGutterFor`). Image row 0 is minimum z, and texel `i` of a map
  (counted from the first gutter texel) is centred at
  `(round(min * texels / size) + i - gutter + 0.5) * size / texels` (`trial-world/src/bake.ts`);
  `gutter` in a texture descriptor counts level-0 texels. Terrain materials use `wrap: 'clamp'`.
- **Placements.** `world = t + rotate(r, s * local)`: scale (uniform `s`), rotate by the unit
  quaternion `r` in x, y, z, w order, translate by `t` (`engine-cook/src/verify/sceneFromCatalog.ts`
  `drawPlacement`). `lod` is the LOD of the mesh the placement draws: 0 in detail layers, the mesh's last
  in coarse layers (`cookShard.ts`). An asset's local origin is the centre of its x/z bounds at its lowest
  y (`trial-world/src/kits/kitTypes.ts`).
- **Texture roles** (`bake.ts` `TerrainMaps`, `kitTypes.ts`). `baseColor`: sRGB reflectance only;
  nothing multiplies occlusion or light into it; alpha matters only with `alpha: 'mask'` (the verifier's
  views drop texels below 128). `normal`: linear, `rgb = n * 0.5 + 0.5`; `normalSpace: 'world'`
  (terrain) is a world-space unit normal, flat ground (128, 255, 128); `'tangent'` (assets) is tangent
  space, +X toward column +1 and +Y (green) toward image row 0, with the PMS1 tangent's w (+127 or
  -127) the handedness, the sign of `dot(cross(n, t), dP/dv)` (`engine-cook/src/meshTangents.ts`,
  `pms1Encode.ts`); `'none'` means no normal map is used. `orm`: linear, r = occlusion (255 = open
  sky), g = roughness, b = metal. `light` (terrain only): r = sun visibility from the terrain alone, g from the terrain
  and the static occluders that stay drawn at distance (255 = lit; until those are baked a writer may write r into both). `emissive`: sRGB, no intensity. `vertexColor`: `tint` multiplies base colour by the
  mesh's colour, `ao` is occlusion, `none` unused. `wrap`: `repeat` or `clamp`. Asset UVs have
  v = 0 at image row 0.
- **The sun.** The light maps were baked for the unit vector from the ground toward the sun
  `normalize(0.45, 0.7, 0.55)` = (0.4511, 0.7018, 0.5514), about 44.6 degrees up (`bake.ts`
  `SUN_DIRECTION`). It is a constant of the generator and absent from the manifest until the next format
  change; a runtime that lights the scene itself needs it.
- **Levels of detail.** Root (whole grid), shard coarse, cell coarse, and detail with rooms
  (`cookShard.ts`). A placement keeps its entity id at every level; terrain has a different id per level:
  the cell's `cellEntityId(grid, x, z, 0)` for detail and cell coarse, `reservedEntityBase + 8192 +
  sz * (cellsX / shardCells) + sx` for shard coarse, `reservedEntityBase + 16383` for the root
  (`engine-world/src/identity.ts`, `cookShard.ts`). A level-selection rule is the runtime's.
- **Resident bytes.** `residentBytes` (`engine-world/src/demand.ts`) counts a texture as its UASTC
  levels, 16 bytes per 4x4 block (8 bits per texel), which assumes a block-compressed upload (BC7 or ASTC
  4x4); an RGBA8 fallback is four times that. A mesh is its vertices plus LOD 0 indices, a heightfield 2
  bytes per sample.
- **Blobs.** Textures are KTX2 UASTC (vkFormat 0), each level zstd-supercompressed or stored as is
  (`supercompression`), with every level's offset, stored length and sha256 in the descriptor, level 0
  first; `readKtx2Info` (`engine-world/src/ktx2.ts`) reads the header and level index. Meshes are PMS1
  (`decodePms1`, `decodePms1Lod` and `pms1Stride` in `engine-world/src/pms1.ts`); heightfields are PHF1
  (`decodePhf1`, `heightAt`, `heightfieldTriangles` in `phf1.ts`). The decoders are the specification.

**Certification.** `pof.challenge/1` binds a package hash to a fresh 32-byte nonce (base64url),
a suite and an expiry; `issuer: 'local'` is self-issued. `pof.transcript/1` is the runner's answer:
every check with its tier (`security`, `playability`, `originality`, `analysis`) and status, a
`reason` on every `fail` or `deferred`, an optional model analysis pinned by prompt and response
hashes, and an optional ed25519 signature. `pof.certificate/1` grades a transcript (score 0..100,
a free-string grade in this version, and how far it was verified).

## Gates

| Gate | Command | Covers |
|------|---------|--------|
| Typecheck | `tsgo -p standard/tsconfig.json --noEmit` | every package's `src` and `test`, and `standard/test` |
| Tests | `vitest run --config standard/vitest.config.ts` | contract fixtures and rules, the boundary test, the engine and player suites, the know-how gate |
| Both | `npm run check:standard` (repo root) or `npm run validate` in `standard/` | the two above, in order |

The Standard has no lint gate yet: `eslint.config.mjs` ignores `standard/**`. The root
`npm run typecheck` excludes `standard/`, and the root vitest run does not include its tests; it
is gated by `check:standard`, which `npm run validate` runs last.

One suite is not ported: the player's save-store tests need the `fake-indexeddb` dev dependency,
which this repo does not install (`standard/PROVENANCE.md` lists it).

## How the PoF app imports it

The root `tsconfig.json` maps `@pof-std/*` to `./standard/packages/*/src/index.ts` and enables
`allowImportingTsExtensions` (the Standard's sources import with `.ts` extensions); the root
`vitest.config.ts` has the same mapping as a regex alias beside `@`. App code imports
`@pof-std/contracts` like any module; `src/__tests__/lib/standard/contractsImport.test.ts` proves
the seam by parsing a Standard fixture from the app's test runner. The dependency runs one way:
the app may import the Standard, never the reverse.
