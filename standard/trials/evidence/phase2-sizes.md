# Phase 2: download sizes

- at: 2026-12-20T04:12:02.228Z; commit: e9d582111ade764851ac5767745391d14f0856d9
- budget per executor: 4,194,304 bytes (code and documents as Brotli-11, blobs as stored)

Which content the runtime loads today: the AS-BUILT first-frame content, the root layer at level 0, which is what the runtime fetches before it can draw anything. The D11 bootstrap set (the root with capped textures and the spawn cell's coarse layer) is PLANNED: no code path asks for the capped root, so it is not what the runtime loads, and its sum says what the plan would cost, not what a first load costs now.

## Code

| part | raw bytes | Brotli-11 bytes | contains |
| --- | ---: | ---: | --- |
| poof bundle | 246,057 | 65,295 | engine-exec-poof and engine-stream's runtime with the contract parsers; leaves out the host page and its chunk service, the game's own code, the decode worker, the Basis transcoder files and the kernel (each measured on its own) |
| playcanvas bundle | 1,332,054 | 276,266 | engine-exec-playcanvas with the PlayCanvas library (production build) inside, and engine-stream's runtime with the contract parsers; leaves out the host page and its chunk service, the game's own code, the decode worker, the Basis transcoder files and the kernel (each measured on its own) |
| wgpu bundle | 213,908 | 56,537 | engine-exec-wgpu (the JavaScript side of the kernel boundary) and engine-stream's runtime with the contract parsers; leaves out the host page and its chunk service, the game's own code, the decode worker, the Basis transcoder files and the kernel (each measured on its own) |
| decode worker | 82,303 | 26,568 | engine-stream's decode worker with meshoptimizer's decoder |
| basis_transcoder.js | 57,529 | 13,699 | three's Basis transcoder glue, as served |
| basis_transcoder.wasm | 527,333 | 203,605 | the transcoder, as served |
| kernel glue (poof_kernel.js) | 134,908 | 18,105 | wgpu only, the served file |
| kernel wasm, both backends | 2,337,791 | 647,864 | wgpu only, the served file, sha256 0c77c9d223a58d6066a40233ea35ddc63b66e038f927255edb20c828ab83ae7d |
| kernel wasm, WebGPU only | 285,430 | 88,963 | a measurement only, never served or summed (from pkg/size.json, when it describes the served build) |

## Content

World trial-1km, catalog sha256 9a1665ef7353b61262b16a495127e3b9dd878f4f83b3c53e6b64db059c2bc543. Documents are summed as Brotli-11, as they would be served; blobs as stored, since they are already compressed, for a block-compressed target and for rgba8, the larger summed.

| content | raw bytes | Brotli-11 bytes | in the as-built sum | in the planned sum |
| --- | ---: | ---: | ---: | ---: |
| document world.json | 6,258 | 2,352 | 2,352 | 2,352 |
| document catalog.json | 14,414 | 4,878 | 4,878 | 4,878 |
| document shards/0_2.json | 286,194 | 71,110 | - | 71,110 |
| AS BUILT first-frame blobs (5 resources: the root layer at level 0), block-compressed target | 4,198,525 | (stored compressed) | 4,198,525 | - |
| AS BUILT first-frame blobs, rgba8 target | 4,198,525 | (stored compressed) | - | - |
| PLANNED D11 bootstrap blobs, block-compressed target | 1,455,525 | (stored compressed) | - | 1,455,525 |
| PLANNED D11 bootstrap blobs, rgba8 target | 1,455,525 | (stored compressed) | - | - |

## Per executor

Code: the executor bundle, the decode worker and the two Basis files (and for wgpu the kernel glue and the served wasm), each as Brotli-11. As built: code, the world and catalog documents, and the first-frame blobs (level policy levels-v1): what the runtime loads today before its first frame. Planned: code, all three documents and the D11 bootstrap blobs: not what the runtime loads.

| executor | code (Brotli-11) | AS BUILT content | AS BUILT sum | within 4,194,304 | PLANNED D11 content | PLANNED sum | within 4,194,304 |
| --- | ---: | ---: | ---: | --- | ---: | ---: | --- |
| poof | 309,167 | 4,205,755 | 4,514,922 | NO | 1,533,865 | 1,843,032 | yes |
| playcanvas | 520,138 | 4,205,755 | 4,725,893 | NO | 1,533,865 | 2,054,003 | yes |
| wgpu | 966,378 | 4,205,755 | 5,172,133 | NO | 1,533,865 | 2,500,243 | yes |

## What no sum contains

- the host page and its services (the chunk, document and reference services, and the frame-side clients): the trial's harness, which a game's own host replaces
- the game's own code
- the further shard documents a settle reads (counted below, not compressed here), and everything the runtime fetches after its first frame: shard coarse terrain, cell coarse terrain, detail and placements
- HTTP framing: one request and its headers per resource (a range request per texture), and the responses' headers
- the Brotli a server would have to apply: the code and document figures assume Brotli quality 11, and the trial server sends them uncompressed
- what the runtime starts beside the root while shard documents arrive (up to its request concurrency): the as-built figure is the least a first frame fetches, never the most
- shard documents a settle at the spawn reads beyond the spawn's own: 23 of the catalog's 64, 5,952,650 raw bytes in all
