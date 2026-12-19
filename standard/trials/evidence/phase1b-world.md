# Phase 1b: the 1 km trial world

The world every later phase of the 3D executor trial renders, streams and measures: 1,024 m by 1,024 m,
1,024 cells of 32 m in 64 shards, cooked from `standard/packages/trial-world/recipes/trial-1km.json`
(sha256 `00951f69…f7e329`) with the real showcase kits and KTX-Software 4.4.2. Cook (commit `18aaaa8e9`)
and verification (commit `a3a05bb98`, after the final review's fixes to the verifier) of
2026-12-19 on the trial PC (Ryzen 7 7800X3D), Node v24.14.0, meshoptimizer 1.1.1, sharp 0.35.6. The
numbers are in `phase1b-world.json`; the pictures are `phase1b-views/world-*.webp`. How the two open
settings were chosen is in `phase1b-pilot.md`.

Catalog sha256 `9a1665ef7353b61262b16a495127e3b9dd878f4f83b3c53e6b64db059c2bc543`.

The cooked world is not committed (5.84 GiB). Regenerate it with
`npm run trial:world -- generate --recipe trial-1km` (output: `POOF_TRIAL_WORLD_DIR`, default
`C:/Users/kazda/kiro/poof-trial-world`, in the folder `trial-1km`; about 45 minutes) and check it with
`npm run cook -- verify --world <that folder> --views --transcode-sample 200`. The same recipe, kits
and tools give the same catalog hash.

## The phase check

| | check | result |
| --- | --- | --- |
| 1 | every blob reachable from the profile exists, hashes to its name and decodes | **pass**: 8,915 blobs, no problem, none unreadable. Every mesh and heightfield is decoded; every level of every texture is inflated to the size its descriptor predicts; all 7,806 textures transcode to BC7 at level 0 |
| 2 | more than 4 GiB of distinct stored bytes, no container-only duplicate | **pass**: 6,269,544,517 bytes (5.839 GiB); 0 duplicates, counted over every blob by its decoded content (for a texture: its size and its inflated level 0) |
| 3 | every route, the spawn and every teleport valid; interactable targets resolve | **pass**: three routes inside the grid, the spawn and five teleports on the cooked ground (within 2 mm; the interior one 0.10 m above its floor), one interactable resolved |
| 4 | `rural-fast` turns the desktop ceiling over at least 5.0 times | **pass**: 7.67 |
| 5 | the pilot's determinism result is equal | **pass**: four pilot cooks, one hash |
| 6 | the bootstrap set with manifest and catalog, reported against 4 MiB | **reported: 10.91 MiB, over** (see below); code and decoders unmeasured |

Checks 1 to 5 are the pass conditions. Check 6 is a reported figure, and it is not good news.

## What this does not say

- **Nothing about frame rate, loading time or memory in a browser.** No executor has drawn this world.
  The demand figures are an offline walk over the catalog, not a measurement of a runtime.
- **Nothing about phones.** One desktop PC produced every number.
- **Not that the world looks finished.** It is trial content: the town has 26 buildings on a 180 m
  paved disc and one furnished room, there is no vegetation, and the bridge has its two approach ramps
  but no spans (they arrive as a world change in phase 6).

## Size

| layer | distinct blobs | stored bytes |
| --- | ---: | ---: |
| terrain: cell detail maps (1,296 texels a side) | 3,749 | 6,124,939,487 |
| terrain: cell coarse maps | 3,766 | 78,960,470 |
| terrain: shard coarse maps | 256 | 16,940,798 |
| terrain: root maps | 4 | 3,674,113 |
| asset textures | 31 | 27,167,789 |
| heightfields | 1,076 | 9,638,064 |
| meshes | 33 | 8,223,796 |
| **total** | **8,915** | **6,269,544,517** |

By kind: textures 6,251,682,657 bytes in 7,806 blobs, meshes 8,223,796 in 33, heightfields 9,638,064
in 1,076. 8,053 distinct entities; 6,958 placed assets, each at full detail and at its last level of
detail; 8,054 collision boxes.

**97.7 % of the world is unique terrain texture.** That is how the trial reaches a world larger than
memory from about 35 MB of models and asset textures, and it is the honest weakness of this content:
it stresses streaming and texture memory hard and geometry lightly.

The pilot projected 6,325,390,250 bytes and 7.73 turnovers; the cook gave 6,269,544,517 (0.9 % less)
and 7.67.

## Route demand (offline)

Detail within 2 cells, coarse within 3 shards, the root always. Bytes are resident bytes (a texture's
uncompressed levels). "Admitted" is everything that has to come in after the first step; turnovers are
admitted bytes over the ceiling.

| route | metres | cells | initial | admitted | peak wanted | turnovers, desktop (800 MiB) | turnovers, phone floor (400 MiB) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `rural-fast` | 6,449 | 258 | 190 MiB | 5.99 GiB | 298 MiB | 7.67 | 15.33 |
| `town-approach` | 496 | 22 | 242 MiB | 728 MiB | 286 MiB | 0.91 | 1.82 |
| `town-orbit` | 251 | 10 | 286 MiB | 215 MiB | 298 MiB | 0.27 | 0.54 |

Resident bytes count a texture at 8 bits per texel, which assumes it is uploaded block-compressed (BC7
or ASTC 4x4). No executor has uploaded a compressed texture yet (a gap carried from phase 1a); as
uncompressed RGBA the same textures are four times larger.

On that assumption the wanted set never exceeds 298 MiB, so a runtime that holds exactly what it wants
stays under both ceilings. The test of phase 4 is whether an executor can let 6 GiB pass through that window without
stalling or leaking.

## Bootstrap: over the spec's figure

The spec names a playable first transfer of at most 4 MiB. The bootstrap set as phase 1b defined it
(the root layer plus the spawn cell's sim and coarse layers, whole blobs) is 20 blobs and 11,421,689
bytes; 11,442,361 (10.91 MiB) with `world.json` and the catalog root.

- The root layer alone is 4,200,477 bytes: three 1,040-texel maps, a light map and the 2 m heightfield.
- The spawn cell's coarse layer is 7,221,212 bytes, nearly all of it the 1,024-texel textures of the
  five rocks standing in that cell. A coarse layer draws its assets at their last level of detail but
  names their full textures.

Nothing in the cook needs to change to fix this: every texture descriptor already lists each mip level
with its offset, size and hash, so a runtime can fetch the small levels first. Fetching whole blobs is
what costs 10.9 MiB. Phase 2 decides between ranged level fetches and smaller textures for the far
levels of detail, and measures code and decoders, which are not counted here at all.

## Cook

| | |
| --- | --- |
| wall time | 43 min 12 s at 8 jobs |
| assets (meshes and their textures) | 57.8 s |
| terrain bake (2,113 regions) | 274.1 s |
| terrain encode (`ktx`, UASTC + zstd) | 2,246.6 s |
| peak resident set | 3,360 MiB (limit 6 GiB) |
| gate findings | 24 `lod-chain` warnings, no refusal |
| transcode, level 0 to BC7 (all 7,806 textures) | 15.9 ms per megapixel, none failed |

## What the views show

Software renders from the cooked data only (`world-*.webp`; textures sampled near 1,024 texels,
nearest sampling, no mip selection).

- `world-overview`: the canyon and river crossing the map, the town disc with its ring road, four
  roads, terraced cliff lines.
- `world-bridge-west-*`: the road running to the bridge, both approach ramps with their road markings,
  the gap where the spans will go, boulders on both banks.
- `world-cliff-top-*`: banded cliffs and a mesa across the valley.
- `world-town-centre-*`, `world-interior-*`: the town's buildings upright on the paving, the street
  ring, the furnished room.
- `world-far-corner-*`: open country: grass, soil, a road.

One thing visible in them that later phases own: rocks are drawn only where a coarse layer is loaded
(eight cells in these views) and stop there, because the root layer holds terrain only. An executor needs a far representation for scatter, or the
edge will show.

## Carried into later phases

Found by the reviews of phase 1b and left open on purpose. None changes a result above.

- **Bootstrap size** (above): 10.91 MiB with whole blobs against the spec's 4 MiB. Phase 2.
- **One shared rule for levels of detail.** Terrain has a different entity id at each level (cell,
  shard, root) while a placed asset keeps its id, so the executors cannot be compared on entity ids
  until they select levels the same way. The root at stride 1 is 524,288 triangles, above the phone
  floor's 400,000 by itself, so `stride` has to be treated as a floor. Phase 2.
- **Decoders in each executor.** zstd and UASTC decoding are proven only for the Basis build that ships
  with three (the verifier). PlayCanvas ships its own build, and the Rust kernel needs both inside a
  WebAssembly artifact whose size phase 1a already flagged. Phase 2's compressed-texture probe starts
  there.
- **Shared browser-safe helpers.** The terrain frame, a ground-height query on the canonical triangles
  (the verifier's own is bilinear, good enough for placing a camera only) and the PMS1 vertex layout
  should be exported once from `engine-world` before three executors each write their own. A decoder
  should take its limits from the descriptor. Phase 2, first task.
- **A resumed cook after changing the encoder's arguments keeps old terrain textures.** A bake cache
  entry holds its four encoded textures and its key has no encoder arguments. Until that is fixed: bump
  `BAKE_VERSION` or cook into a fresh folder. A fresh cook is unaffected.
- **A recipe whose cell is not a multiple of four height samples** is refused only when the first shard
  is written, after the asset stage. The packaged recipes are fine.
- **A texture blob cannot serve two roles** (the writer refuses two descriptors for one sha256). Not
  reached by this world; generated content in phase 5 will reach it.
- **No collision box and no baked shadow for the bridge approaches; the furnished room sits inside its
  building's collision box.** Phases 5 and 6.
- **Scatter has no far representation** (above): rocks end where the coarse layers end. Phase 3.
- **The light map is sampled from a lattice of lit-or-not points**, so shadow edges are stair-stepped.
  Phase 3, with the looks; only the light maps re-encode.
- **Source meshes from outside the kits** (NaN positions, zero normals, exotic GLB features) are not
  all gated. None occurs in the 525,749 cooked vertices; phases 5 and 6 feed the cook new sources.

