# The PoF Standard

A headless core for web-playable games: a package format, the contracts every tool exchanges, a
story-game engine and its browser player, gated know-how packs, and (in later packages) a pack
step, a model broker, a sandbox and a certifier. It runs without the PoF app; the app imports it.

## Packages

| Package | Browser-safe | What it holds |
|---------|--------------|---------------|
| `@pof-std/contracts` | yes | zod schemas, types and non-throwing parsers for `pof.package/1`, the AI block and `pof.ai/1`, `pof.evidence/1`, `pof.game/1`, `pof.framework/1`, `pof.knowhow-proposal/1`, `pof.challenge/1`, `pof.transcript/1`, `pof.certificate/1`, `pof.world/1`, `pof.catalog/1`, `pof.catalog-shard/1` |
| `@pof-std/story-engine` | yes | the decision-story game format (`pof.decision-game/1`) and its pure rules: parse, walk, run, reconcile, state search, validation. Imported by module: `@pof-std/story-engine/<module>` |
| `@pof-std/story-player` | yes | the React player for a story game: stage, shell pages, saves, input, audio, the model seams (`LiveSeam`, `WorldSeam`, `PaintSeam`), and a default frame so it draws a whole game alone |
| `@pof-std/knowhow` | no (reads files) | framework packs (`pof.framework/1`), the registry of pure checks, and the proposal gate |
| `@pof-std/engine-render3d` | yes | the boundary between the 3D spine and an executor, at boundary version 2 (PRS2, PWC2, PFR2): handles, world-change batches with a part per row, resource commands (meshes with LODs and parts, textures by level, materials), the frame request, the `Executor` interface and its contract, shared executor rules, camera, culling and shading helpers, and the probe and conformance scenes (texture fixtures' stated colours, `zeroTextures`) |
| `@pof-std/engine-world` | yes | how runtimes and tools interpret a cooked world: the cell grid, stable entity ids, checked size arithmetic, blob result types and a KTX2 header reader, the PHF1 heightfield and PMS1 mesh blobs, offline route demand (`routeDemand`, `residentBytes`), and the shared reading helpers: the PMS1 canonical layout, a terrain mesh builder with skirts and parts, the terrain frame and ground query, texture level rules, descriptor-derived decode limits, and the level policy (`wantedLevels`, `activeLevels`, `wantedResources`) with its route memory forecast (`forecastRoute`) |
| `@pof-std/engine-cook` | no | the asset compiler (cook) of the 3D trial: the gate log (refuse, repair, warn, unmeasured), the content-addressed blob store and its loose resolver, the cook cache (keys hold a digest of the code that decides their output; `canonicalJson` refuses non-plain data), the GLB reader and `buildGlb` for tests, the mesh stages (`prepareMesh`) and the PMS1 encoder (`encodePms1`), texture cooking to KTX2 UASTC with the pinned ktx tool (`locateKtx`, `createTextureCooker`, `repack`), a stand-in ktx for tests (`writeFakeKtxTool`) and the Basis transcoder wrapper (`loadTranscoder`), the catalog writer (`openCatalogWriter`), the independent world verifier (`verifyWorld`, `reportMarkdown`: every heightfield against its cell, shard or grid frame and every terrain stride, every blob read and decoded, every texture level inflated to its UASTC length, container-only duplicates over every blob, software views at a chosen texture target and extra ground-standing viewpoints) and the `poof-cook` command line (`npm run cook -- help`, `verify --world <dir> [--views] [--view-texels N] [--view-at <x>,<z>,<yawDegrees>]...`) |
| `@pof-std/trial-world` | no | the generator of the 3D trial's world: the recipe and its parser, a deterministic per-stream random source, the pure world function (hills, cliffs, a river under the bridge, the town, the roads, twelve ground materials), per-cell heightfields on the global lattice, the twelve tiling ground sets bound to the showcase kits, and the terrain bake (base colour, world normal, occlusion/roughness, sun-visibility light map) direct or on a pool of worker threads, and the kit adapters that turn the showcase games' buildings, rocks, bridge pieces and furniture into renderer-neutral assets with the games' material logic baked into plain images, and the planners: the town layout, the rocks and the bridge site, one walkable interior, and the routes, teleports and spawn. The generator: `generateWorld` (shard by shard in z-then-x order: each placed asset cooked once (LOD errors 0/0.05/0.25 m, flipV applied to a copy of the UVs, images resized to at most `assetTexelsMax`), per shard its coarse maps and 2 m heightfield, per selected cell its heightfield (sim, detail at stride 1, coarse at stride 4), detail and coarse maps and the layout's sites at LOD 0 and at the last LOD, the interior in `rooms`, then the root maps and 2 m heightfield, the catalog, the manifest (bootstrap: the root's blobs plus the spawn cell's sim and coarse) and `provenance.json` (every mesh and image file used: path, sha256, licence, the assets and ground sets made from it; the kit adapters record each asset's image files in `provenance.images`); cached at the bake level in `<out>/.cache`, so a second run bakes and encodes nothing (`GenerateResult.bakes` counts baked and cached regions); byte-identical for any `--jobs`; stops on any refusal before `world.json` and above 6 GiB resident), the CLI `npm run trial:world -- generate --recipe <mini|pilot|trial-1km|path> [--out] [--jobs] [--kits]` / `recipes`, and the packaged recipes `recipes/mini.json`, `recipes/pilot.json` (the 1 km grid, cooking only the 4 x 4 block of cells 11..14, 21..24 round the town centre) and `recipes/trial-1km.json` (the whole 1 km grid at the settings the pilot froze: 1280 detail texels per cell and zstd). The miniature world cooked from `mini` with the real `ktx` and kits is committed at `standard/packages/engine-world/test/fixtures/mini-world/` (about 2.2 MiB): it is the world every later lane develops against; regenerate it with `npm run trial:world -- generate --recipe mini --out standard/packages/engine-world/test/fixtures/mini-world`, check it with `npm run cook -- verify --world <that folder> --views --views-dir <a temp dir>` and `POF_COOK_HEAVY=1` `packages/trial-world/test/miniWorld.test.ts` (a changed generator, kit or tool changes its catalog hash, so commit the new folder with the change). |
| `@pof-std/engine-exec-cpu`, `-poof`, `-playcanvas`, `-wgpu` | yes | the executors of the 3D trial: a CPU reference (the full boundary-2 rules for ids and depth, flat colour only), Poof's own WebGL2 and WebGPU renderer, PlayCanvas 2.25.0 behind a shim, and the adapter for the Rust kernel in `kernels/poof-kernel` |
| `@pof-std/engine-stream` | yes | the runtime that draws a cooked world through an executor (3D trial, phase 2; modules arrive task by task): so far the package, its texture fixtures in `test/fixtures/textures/`, the runtime trace types (`src/trace.ts`), and the decode path: the target order and `commonTarget` (`targets.ts`), the texture codec over three's Basis and zstd builds, one level at a time (`codec.ts`), the decode service that turns texture level ranges, PMS1 meshes and PHF1 heightfields into boundary resource commands, in process or through a worker (`decodeService.ts`, worker entry `decodeWorker.ts`), the chunk hand-off messages and guards (`chunks.ts`), the test doubles `fakeCodec` and `memoryChunks` (`testing.ts`), the memory ledger that reserves each resource generation's peak bytes under the ceiling minus a headroom only a replacement may use, and only for the swap (what remains after the old generation is released must fit under the soft limit), tracks held bytes by class and counts admissions, waste and refusals (`memoryLedger.ts`), and the residency state machine that turns the wanted set into requested, stale and retirable generations, replacing finer without a gap and never downgrading (`residency.ts`) |
| `@pof-std/engine-trial` | no | the trial harness (`npm run trial:probe`, `npm run trial:kernel`); evidence in `trials/evidence/`; and `verifyCoverage`, the coverage verifier that checks one frame against the catalog under five rules (terrain coverage, whole placements, culled whole or not at all, settled levels and lods, dependencies, draw account) and shares no code with the planner, so it can see what the planner leaves out |

Know-how data lives beside the packages in `knowhow/`: one folder per framework under
`knowhow/frameworks/`, proposals under `knowhow/proposals/` (see `knowhow/README.md`). Where the
engine and player came from, and what changed on the way, is in `PROVENANCE.md`.

## Boundaries

- No import of the PoF app: no `@/…`, nothing under the repo's `src/`, no `next`.
- A package with `"pofStd": { "browser": true }` imports no Node builtin (`node:*`, `fs`, `path`, …).
- Packages import each other as `@pof-std/<name>`; relative imports carry their `.ts` extension.
- ESM, strict TypeScript, erasable syntax only. Optional keys are omitted, never `null`.

`test/boundaries.test.ts` enforces the first two over every `packages/*/src` file.

## Gates

From the repo root:

```
npm run check:standard
```

It runs `tsgo -p standard/tsconfig.json --noEmit`, then `vitest run --config standard/vitest.config.ts`.
Inside `standard/`, `npm run validate` does the same. There is no lint gate yet.

Architecture: `docs/architecture/standard.md`.
