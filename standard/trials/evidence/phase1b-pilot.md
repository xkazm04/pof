# Phase 1b pilot

The pilot cooks sixteen cells of the 1 km trial world (a 4 x 4 block, cells 11..14 x 21..24: half town,
half open country) with the real kits and the real `ktx` encoder, to measure what the full cook will
cost and to freeze its two open settings. Run of 2026-12-19 on the trial PC (Ryzen 7 7800X3D), Node
v24, KTX-Software 4.4.2, meshoptimizer 1.1.1. The numbers are in `phase1b-pilot.json` beside this file;
the pictures are in `phase1b-views/pilot-*.webp`. Cooked output is not committed.

## Result

- **The frozen recipe is `trial-1km.json`: 1280 detail texels per 32 m cell (2.5 cm per texel), zstd
  supercompression.** Projected stored size 5.89 GiB; projected 7.73 memory turnovers on the long route
  at the desktop ceiling.
- **The cook is deterministic.** Four cooks of the pilot (8 jobs; 3 jobs; 8 jobs again; 5 jobs after
  the final review's fixes) give the same catalog hash `ab7a81dc…133e2a`.
- **The verifier passes the pilot**: 1,216 blobs, every one present and hashing to its name; every
  mesh and heightfield decodes, every level of all 173 textures inflates to its predicted size and all
  173 transcode to BC7; no container-only duplicate (checked with the verifier of commit `a3a05bb98`
  on the fourth cook).
- **One defect was found and fixed.** The first cook took 2 h 12 min, of which 2 h 8 min was a single
  terrain bake: the whole-world map tested each of its 1.08 million lattice points against all 6,930
  rock and building boxes. The bake now indexes its occluders (commit `e6d3b836c`); the same cook takes
  1 min 51 s and produces the same bytes.

## What the pilot does not say

- **Nothing about frame rate or loading in a browser.** No executor has drawn this world yet.
- **Nothing about phones.** Every number comes from one desktop PC.
- **The full world's size is a projection** until Task 15 cooks it. The projection leaves out the
  rocks and props placed outside the pilot block, so it is low by that amount. The zstd ratio is taken
  from sixteen cells near the town; canyon cells may compress differently.

## Cook time

| cook | jobs | assets | terrain bake | terrain encode | total |
| --- | ---: | ---: | ---: | ---: | ---: |
| first (before the fix) | 8 | 52.8 s | 7,840.2 s | 34.7 s | 7,935.5 s |
| second | 3 | 53.0 s | 20.9 s | 59.6 s | 141.0 s |
| third | 8 | 49.4 s | 21.0 s | 33.1 s | 110.9 s |
| fourth (after the final fixes) | 5 | 42.8 s | 17.2 s | 39.9 s | 106.5 s |

Gate findings: 19 `lod-chain` warnings, no refusal. 37 terrain regions baked (16 detail, 16 cell
coarse, 4 shard coarse, 1 root). Peak resident set 1.7 GiB against a 6 GiB limit.

## Supercompression

Same recipe at 1024 texels, cooked with and without zstd (level 3) on the UASTC textures.

| | none | zstd | change |
| --- | ---: | ---: | ---: |
| stored bytes, pilot | 120,679,304 | 105,048,588 | -13.0 % |
| texture bytes, pilot | 106,276,720 | 90,646,004 | -14.7 % |
| base colour, per open cell | 1,443,536 | 1,399,804 | -3.0 % |
| normal, per open cell | 1,443,536 | 1,347,704 | -6.6 % |
| occlusion/roughness, per open cell | 1,443,536 | 1,109,583 | -23.1 % |
| light map, per open cell | 91,488 | 3,496 | -96.2 % |
| terrain encode time | 33.1 s | 33.4 s | +1 % |
| transcode to BC7, ms per megapixel (three runs) | 51.7, 48.2, 49.6 | 49.5, 49.2, 44.2 | within noise |

The rule was: zstd if it saves at least 10 % of stored bytes and costs at most 25 % more transcode
time. It saves 13.0 % and its transcode cost is not measurable here, so **zstd is chosen**. Two things
follow. Resident memory does not change (a texture is the same size once loaded), so turnovers are the
same either way. And at 1024 texels the zstd world projects to 3.81 GiB, under the 4 GiB the trial
must exceed, so the next density step is needed (below).

## Density ladder

The pilot cooked at five densities with zstd. Stored size and route demand are projected to the full
1,024 cells. "Peak" is the largest set of bytes the route wants resident at any one step.

| detail texels | cm per texel | bytes per open cell | projected world | over 4 GiB | long route, desktop turnovers | peak wanted |
| ---: | ---: | ---: | ---: | --- | ---: | ---: |
| 256 | 12.5 | 271,221 | 0.39 GiB | no | 0.47 | 127 MiB |
| 512 | 6.3 | 1,004,568 | 1.09 GiB | no | 1.40 | 147 MiB |
| 1024 | 3.1 | 3,860,587 | 3.81 GiB | no | 5.02 | 225 MiB |
| **1280** | **2.5** | **6,045,155** | **5.89 GiB** | **yes** | **7.73** | **283 MiB** |
| 1536 | 2.1 | 8,643,602 | 8.37 GiB | yes | 11.02 | 354 MiB |

The rule was: the smallest density whose projected world reaches 4.6 GiB (4,939,212,390 bytes, the
4 GiB requirement with margin). **1280 is chosen.**

What the pictures show (`pilot-ladder-open.webp` and `pilot-ladder-town.webp`: the same patch of ground
at the five densities, left to right, sampled at full resolution from 1.7 m eye height):

- 256 is blocks. 512 is soft: paving joints and grass blades are smears.
- 1024 is the first step where single flagstones, their joints and tufts of grass read clearly.
- **1280 is hard to tell from 1024 in these views.** It was chosen for the size requirement, not for
  the look. 1536 is visibly crisper again.
- So the honest reading is that unique terrain texture stops paying for itself on screen near 3 cm per
  texel, while its cost keeps growing with the square of the density. That supports the plan's note
  that a production world would use tiled detail materials over a coarser unique map (phase 3).

The views are a software rasteriser with nearest sampling and no mip selection; they show texel
density near the camera, not how an executor will filter it.

## Other measurements carried forward

- **The wanted set never reaches the ceiling.** At 1280 the long route wants at most 283 MiB at once
  against ceilings of 800 MiB (desktop) and 400 MiB (phone floor). The turnover figure counts the bytes
  that must stream through (6.04 GiB admitted along the route), which is what phase 4 has to survive.
  At 1536 the peak (354 MiB) comes close to the phone floor's ceiling.
- **Bootstrap.** At 1280 with zstd the six bootstrap blobs are 4,208,953 bytes (4.01 MiB), 4,228,621
  with the manifest and catalog, against the 4 MiB the spec names; code and decoders are unmeasured.
  The root terrain's three 1040-texel maps are most of it.
- **Town routes turn over little**: `town-approach` 0.90 and `town-orbit` 0.27 at the desktop ceiling.
  They test detail and draw load, not streaming.
- **Projected full cook**: about 70 minutes at 8 jobs (terrain encode is about 3 s per cell).

## Views

| file | what it shows |
| --- | --- |
| `pilot-overview.webp` | the whole grid from the root map: canyon, river, town disc, roads |
| `pilot-town-oblique-1280.webp` | the town from 25 m up: buildings on the paving, the street junction |
| `pilot-interior-eye-1280.webp` | the one furnished room |
| `pilot-ladder-open.webp`, `pilot-ladder-town.webp` | the five densities side by side |
| `pilot-open-eye-{256,1024,1280,1536}.webp` | open country at eye height, per density |
| `pilot-town-eye-{1024,1280}.webp` | the town square at eye height, per density |

Ground outside the pilot block is empty near the camera in these views: those cells have no layers in
a pilot cook.
