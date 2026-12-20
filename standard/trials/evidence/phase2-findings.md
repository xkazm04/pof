# Phase 2 findings

Phase 2 of the 3D engine trial: three retained static renderers draw the cooked 1 km world from one
streaming runtime, and are compared with a CPU reference on entity ids and depth.

The figures come from one full run of `npm run trial:phase2 -- run --headed` on 2026-12-20 at commit
`e9d582111` (8,393 s), recorded in `phase2-static.json` and `phase2-static.md` beside this file. Sizes
are in `phase2-sizes.md`, pictures in `phase2-views/`. This file says what the figures mean, what they
do not say, and what is left open.

## Result

- **The phase check passes**: 0 blocking conditions, 0 required cells missing. The tree of `standard/`
  and the served kernel files were the same at the start and the end of the run.
- **Ten required cells pass every mode**: the owned TypeScript renderer and PlayCanvas on WebGL2 and
  WebGPU, and the Rust kernel on WebGPU, each in Chrome 158 and in Playwright's Firefox 159.
- Per required cell:
  - the probe page with 23 of 23 conformance steps;
  - 12 of 12 fixed views against the CPU reference;
  - the settled route with 101 of 101 poses in each of two passes (100 cell transitions);
  - the scripted late-arrival sequence with 0 problems;
  - a release that leaves zero bytes.
- **The spec's exit check is met**: agreement with the reference on entity ids and depth for the fixed
  outdoor views, and 100 cell transitions with no missing required geometry (0 coverage problems on
  every pose of every cell).
- **The kernel on WebGL2 also passes every mode** in both browsers. It is a findings cell and would not
  have blocked.

### Agreement with the reference

- Worst id disagreement on a real GPU: 0.021 % of pixels (12 of 57,600), all on silhouettes. Interior
  disagreement is 0 in every view, and no entity is missing, extra or shrunk.
- Depth is outside its tolerance on at most 0.007 % of matching pixels.
- The figures are the same for all three executors, with one or two pixels of difference between
  WebGL2 and WebGPU on four views.
- The frozen thresholds are `idDiffMax` 0.001, `interiorDiffMax` 0, depth 0.02 m absolute or 0.2 %
  relative at the 99.9th percentile.
- A separate check showed that frustum culling in the planner changes no picture: 113 poses on the CPU
  reference with and without culling give identical ids and depth, with 326,410 instances left out.

### Memory

Bytes, settled route, the same in Chrome and Firefox. The ceiling is 838,860,800.

| executor | ledger peak (pass 1 / pass 2) | GPU content high water | retained CPU copies |
| --- | ---: | ---: | ---: |
| Poof (WebGL2 and WebGPU) | 309,087,536 / 316,569,911 | 254,723,892 | 0 |
| Rust kernel (WebGL2 and WebGPU) | 309,087,536 / 316,569,911 | 254,723,892 | 0 |
| PlayCanvas, stock | 576,724,616 / 586,024,175 | 254,723,892 | 237,090,328 |
| PlayCanvas, `release-sources` | 347,321,496 / 354,803,871 | 254,723,892 | 30,306,744 |

- The content high-water mark is identical in both passes of every cell (ratio 1), so nothing grows
  between passes.
- No tick was refused at the ceiling.
- The ledger's kept bytes equalled the executor's own counters at every pose of every cell.
- A 5.84 GiB world therefore runs in about 295 to 302 MiB of tracked memory on the two executors that
  keep no CPU copy.

## What this does not say

- **Nothing about phones.** No phone was measured, and nothing here predicts one. The phone-floor
  ceilings appear beside the figures as information only.
- **Nothing about graphics quality.** Shading is unlit base colour on a black background. The verdict
  is ids and depth; colour is not in it. Phase 3 is where the two looks are built and judged.
- **No ranking of the executors by speed.** The timed traversal is one run per cell, in a fixed order,
  with no repeat and no cooldown, on one machine (Ryzen 7 7800X3D, RTX 4090). Differences of a few
  percent between cells are not findings.
- **Nothing about a network.** The world is served from a local disk over loopback.
- **Firefox means Playwright's Firefox build**, not the installed browser, and its WebGPU cells need a
  visible window.

### What the ids-and-depth verdict cannot see

Listed by the final review. Each of these would still pass:

- an entity at the wrong place, or with the wrong mesh, part or material, if the runtime's binder is
  wrong: the reference shares the binder, and the coverage verifier reads no transform or identity of
  mesh, part or material;
- any wrong texture, colour, texture coordinate, mip level or alpha mask;
- a strip of far terrain one or two pixels high replaced by sky along the skyline;
- a hole between terrain levels within 2 px of the reference's sky;
- a wrong level of detail far away;
- a thin object under 24 px that shrinks to one pixel;
- z-fighting inside one entity.

The reviewer measured at three poses that every placement's mesh hash equals the catalog's and every
captured id is a listed entity, so the gap is structural and no live defect was found. Phase 3 adds an
independent catalog-to-draw check and seeded defects against it.

## What the pictures show

Nine pictures at 1920 by 1080 in `phase2-views/` (three views, saved as WebP at quality 90 from the
captured PNG files). I looked at all three views.

- **The three executors draw the same picture.** On WebGPU the three executors' PNG files are
  byte-identical at all three views. On WebGL2, Poof's and PlayCanvas's are byte-identical.
- **WebGL2 against WebGPU**: 0.08 % to 0.68 % of pixels differ, and more than 99 % of those differ by
  one step in one colour channel. Nothing is visible to the eye.
- **The kernel on WebGL2** is closer to the WebGPU picture than to the TypeScript WebGL2 one (0.007 %
  to 0.07 % of pixels differ from WebGPU). The reviewer's explanation, not proven, is image
  orientation: the hand-written GL executors draw upright, so interpolation differs in its last bits.
- **No missing piece, wrong texture or seam** in any of the three views.
- **`town-centre-eye`**: a large empty paved plaza with small buildings at the rim. It reads as a toy
  scene. That is the world's content, not a renderer defect.
- **`cliff-top-oblique`**: terrain, the dry river bed, the road, terraces and rock scatter out to the
  horizon. The scatter is dense and evenly spread, and the material bands have hard edges.
- **`route-050`**: rocks at eye level. Several sit visibly into or above the ground, because scatter is
  placed by the height at its centre. The ground texture is blurred at close range.
- All three are unlit with a black sky. Phase 3 addresses the town, the rock placement, the river
  surface and lighting.

## Texture targets

- Every GPU cell used **BC7** as the common target, in both browsers and on both APIs.
- ASTC 4x4 and ETC2 were uploaded and sampled only by the probe fixtures on SwiftShader's WebGL2,
  which advertises them. On a real GPU and on WebGPU they are unexercised.
- Textures are transcoded once in the runtime's decode worker (Basis UASTC with zstd) and handed to
  the executor as ready levels. No executor contains a decoder, and the kernel's artifact carries none.

## Where the time goes

Wall time on the page's thread in milliseconds, timed traversal of the fast route (6,449 m), 50th and
95th percentile. None is CPU time, and the GPU process's own time is in none.

| cell | spine | upload wait | render call | frames at one refresh |
| --- | ---: | ---: | ---: | ---: |
| Chrome, WebGL2, Poof | 10.5 / 16.9 | 0.4 / 2.7 | 1.8 / 3.3 | 88.9 % |
| Chrome, WebGL2, PlayCanvas | 8.9 / 14.4 | 0.5 / 2.9 | 2.0 / 3.4 | 93.5 % |
| Chrome, WebGL2, kernel | 8.9 / 13.7 | 0.2 / 2.4 | 1.2 / 1.8 | 97.6 % |
| Chrome, WebGPU, Poof | 9.5 / 15.5 | 0.5 / 2.1 | 0.6 / 1.3 | 95.4 % |
| Chrome, WebGPU, PlayCanvas | 8.9 / 13.8 | 0.6 / 2.7 | 1.0 / 1.7 | 96.9 % |
| Chrome, WebGPU, kernel | 13.3 / 23.6 | 0.7 / 4.1 | 1.0 / 1.8 | 76.6 % |
| Firefox, WebGL2 (three executors) | 15 / 21 to 30 | 0 to 1 / 3 to 4 | 2 to 3 / 3 to 5 | 47.8 to 55.9 % |
| Firefox, WebGPU (three executors) | 19 to 20 / 28 to 32 | 1 / 4 to 5 | 1 to 2 / 2 to 4 | 26.8 to 39.8 % |

- **The spine fills the frame.** "Spine" is the runtime's own part of a tick, the same TypeScript for
  every executor. It is the tick's wall time minus the time inside the executor, so it is an upper
  bound on the spine's CPU work.
- **The render call is small** on this GPU: at most 3.4 ms at the 95th percentile in Chrome, for 2.9
  to 3.1 million submitted triangles in about 172 draw calls.
- **The kernel's WebGPU cell in Chrome is the slowest Chrome cell and its WebGL2 cell the fastest.**
  The spine is the same code in both, so this is most likely run-to-run variation or order in the
  run. One traversal cannot tell, and I did not repeat it.
- **Firefox is slower in the spine** by roughly a factor of 1.5 to 2, and its clock resolves 1 ms.
- No cell had an undrawn frame or a late GPU error.

### Frames over 100 ms

- Chrome, WebGL2, Poof: one, 133 ms, at 1 m, with no upload in that tick. One render call of 117 ms.
- Firefox, WebGL2, PlayCanvas: one, 133 ms, at 0 m, no upload. One render call of 117 ms.
- Firefox, WebGPU, PlayCanvas: one, 133 ms, at 2 m, no upload.
- Firefox, WebGL2, kernel: six, 100 to 117 ms, between 1,432 m and 2,021 m, each with one batch of
  1,888 to 2,382,532 bytes.
- The three at the start are in the first frames after the clock starts and carry no upload. The cause
  was not investigated; a first-use shader or pipeline compile would fit, and that is a guess.

### Decode is the streaming bottleneck

- Per settled pass in Chrome, decode work inside the worker is 52 to 65 s, while decode latency summed
  over requests is 332 to 576 s. Requests wait in the queue of the single decode worker.
- On the timed traversal, terrain was drawn from a coarser parent in 286,957 to 605,411 cell-frames
  per cell. The nearest such cell observed was 62 to 63 m from the camera. The longest stretch was 274
  to 490 frames.
- The lag belongs to the decode path (eight requests in flight behind one worker, detail last in the
  request order), not to the level policy's radii. Phase 3 tries a worker pool and look-ahead.
- Firefox's host page spends 283 to 427 s on sha256 verification per cell against about 5 s in Chrome.
  The cause was not investigated.

### The three boundaries (plan decision D2)

- **Fetch and decode**: above. Each pass moves 3.16 to 3.18 GB of chunk bytes in 8,043 to 8,142
  requests.
- **Delivery to the executor**: assembling batches costs 0.6 to 1.3 s per pass in Chrome. The kernel
  reports its own copies: 3.73 GB cross into WebAssembly memory per pass (once the size of the
  uploads), and a further 3.73 GB is staged inside it on WebGL2, against 0 on WebGPU.
- **Executor upload**: `applyResources` takes 4.0 to 7.7 s per pass in Chrome over 4,615 to 8,239
  batches. It ends when the executor returns; the GPU finishes uploads after that, in no figure.

## The forecast against the measurement

- The offline forecast gave 7.70 turnovers of the ceiling over the fast route's 266 transitions.
- The settled route uploads 3,727,891,800 bytes in pass 1 over 101 poses, which is 4.44 times the
  ceiling.
- The two are not the same quantity (different route length; the forecast counts stored bytes and
  never forgets), so they are not compared as a ratio. Both say the workload turns the ceiling over
  several times, which is what phase 4 needs.
- The ledger peak is 37 % of the ceiling on the two executors without CPU copies and 70 % on stock
  PlayCanvas.

## PlayCanvas

- **Retained copies.** Stock PlayCanvas keeps a CPU copy of every texture and mesh: 206,783,584 bytes
  of textures and 30,306,744 of meshes at the end of a pass, so its ledger peak is about 1.87 times
  the others'.
- **With `release-sources`** the texture copies go, and the peak falls to 331 to 338 MiB. That
  configuration releases the copies through an internal call, and it passed the settled route on both
  APIs in Chrome. It was not run in the other modes or in Firefox.
- **The stock configuration is not public API only.** It needs five calls through the pinned shim.
  Also outside the public API and not priced: the WebGPU initialisation path, the context-lost flag,
  the WGSL processor behaviour that an `@invariant` workaround relies on, and one computed-key read of
  the compressed-texture extension flags.
- **The pin is exact in `package.json`**, but nothing refuses another version at run time. On a later
  patch release a renamed internal field would degrade silently: no error scopes, and a forced loss
  that only marks.

## The Rust kernel

- **WebAssembly memory**: 14.6 MB on WebGPU and 29.6 MB on WebGL2 in Chrome (13.1 and 25.1 MB in
  Firefox). Before the fix wave the WebGL2 figure was 229.6 MB, because the kernel never submitted its
  queue after uploads and wgpu's pending writes piled up.
- **Artifact as served** (both backends): 2,337,791 bytes raw, 647,864 with Brotli 11, plus 18,105 of
  glue. A WebGPU-only build measures 285,430 raw and 88,963 with Brotli; it is a measurement and is
  not served.
- wgpu's WebGL2 backend makes no `getError` call. The two TypeScript executors make one per render,
  one per resource batch and one per capture.
- No panic is reachable from input bytes, by the review of the decoders. The kernel is built with
  `panic = "abort"`, so a panic would end the instance.

## First-download size against 4 MiB

The spec's figure is 4,194,304 bytes of playable transfer. Code and documents are summed as Brotli 11;
blobs as stored.

| executor | code | as built | within 4 MiB | planned set | within 4 MiB |
| --- | ---: | ---: | --- | ---: | --- |
| Poof | 309,167 | 4,514,922 | no | 1,843,032 | yes |
| PlayCanvas | 520,138 | 4,725,893 | no | 2,054,003 | yes |
| Rust kernel | 966,378 | 5,172,133 | no | 2,500,243 | yes |

- **As built, the budget is not met.** The runtime loads the root layer at its full level, 4,198,525
  bytes of blobs, before its first frame.
- **The planned set** (the root capped at 260 texels plus the spawn cell) is 1,455,525 bytes of blobs.
  No code path loads it yet. Phase 3 wires it.
- No sum contains the host page, the game's own code, HTTP framing, or the shard documents a settle at
  the spawn reads beyond its own (23 of 64, 5,952,650 raw bytes).

## Against the phone-floor ceilings (information only)

| figure | maximum on the timed traversal | phone-floor ceiling |
| --- | ---: | ---: |
| submitted triangles | 2,685,420 to 3,059,834 | 400,000 |
| draw calls | 172 to 177 | 160 |
| ledger total, Poof and kernel | 285 to 316 MB | 419,430,400 |
| ledger total, stock PlayCanvas | 482 to 574 MB | 419,430,400 |

The level policy `levels-v1` was not tuned for the phone floor. A phone would need a different policy,
and no figure here says how it would perform.

## SwiftShader

- All three executors pass the probe and 23 of 23 conformance steps on SwiftShader's WebGL2.
- All twelve views fail there, mainly on depth: 0.06 % to 3.5 % of matching pixels are outside the
  tolerance, and id disagreement reaches 0.3 %. The three executors fail alike.
- Route, late and timed modes were not run on a software rasteriser.
- SwiftShader Chromium has no WebGPU adapter.
- These are findings cells and do not block. The cause of the depth difference was not investigated.

## Gaps carried in from phases 1a and 1b

| gap | state |
| --- | --- |
| Overlapping `applyResources` calls | Closed. The contract has a `busy` answer, with a conformance step. |
| The kernel adapter's refusal order | Closed. One shared check in command order, ported to the kernel. |
| A rejected `popErrorScope` treated as no error | Closed. It counts as an error. |
| `lastRenderError` can belong to the frame before | Open by nature. It is read before each render and one frame after the last; a later error is not seen. |
| Rendering at a viewport that differs from the canvas | Closed. A conformance step runs it in every cell. |
| The kernel clamps the viewport | Closed. Nothing is clamped; an out-of-range side is refused by every executor. |
| WebGPU device loss in a browser | Partly. A forced loss is a conformance step; a real loss is not exercised. |
| Upload copies in the kernel | Measured (above), not reduced. Phase 4 attributes them. |
| PlayCanvas's tracked GPU total | Carried. It is reported apart from content bytes. |
| Init-failure paths leak GL objects | Carried, in Poof's WebGL2 backend and in the kernel. |
| Compressed textures never uploaded | Closed for BC7; ASTC and ETC2 as described above. |
| A test that could not fail (`changes.test.ts`) | Closed. |
| Kernel's coarse "API unavailable" answer | Carried. wgpu does not expose the difference. |
| Bootstrap size | Open: not met as built (above). Phase 3. |
| One shared rule for levels of detail | Closed. The policy lives in the runtime, with an independent coverage verifier. |
| Decoders in each executor | Closed another way. One decode worker in the runtime; no executor decodes. |
| Shared browser-safe helpers | Closed (`engine-world`). |
| A resumed cook keeps old terrain textures after an encoder change | Carried. Phase 3 re-cooks. |
| A late recipe refusal | Carried. |
| A texture blob cannot serve two roles | Carried. Phase 5. |
| Collision and baked shadow for the bridge approaches | Carried. Phases 5 and 6. |
| Scatter has no far representation; stair-stepped light map | Carried. Phase 3. |

## New gaps, left open on purpose

**Where the four backends answer differently on the same input** (none is reachable in the run):

- a destroy during a pending `init`;
- a 16-bit index of 65535: WebGL2 treats it as primitive restart, WebGPU and the reference draw it.
  The cook never writes one;
- an instance list above the buffer limit: the kernel refuses it, the TypeScript executors do not, and
  in Poof one oversized frame leaves later frames broken;
- no canvas at init;
- duplicate handles in a draw list;
- draw calls are not one quantity across executors.

**The runtime** (phase 4):

- a device loss during a suspended step can let a late answer from the old executor write state;
- decode has no timeout;
- there is no shedding at the ceiling and no hysteresis on a cell border;
- a handle slot retires at generation 4095, so capacity can shrink over a very long session;
- far placement groups are not evicted to free handles for nearer cells.

**What the ledger leaves out**: the catalog and shard documents, the decode worker's heaps, an
executor's transient copies, render targets and instance buffers. `meshGpu` and `textureGpu` are sums
over held maps, not measurements from the GPU.

**The host page**: chunk verification is not anchored in the frame's own hashes for a zero-length
level or for bytes between levels, and there is no cap on concurrency or message size. Making the
chunk hand-off an official host format waits for the cache in phase 4.

**PlayCanvas, parked from the fix wave**: init has no closing GL error check and the capture's check
precedes its readback, so a GL error there would be blamed on the next batch or render. Phase 3
reopens this executor.

**Conformance does not cover**: recovery onto the same canvas (a destroy loses the WebGL2 context in
all three executors), a real device loss, or an upload error in the middle of a batch.

**The run itself**: one in-progress file rename failed with `EPERM` near the end (after the Firefox
cells). The run continued and wrote its final files; the in-progress file is only a progress copy.

**Process**: two implementer lanes attempted a Python command against the project's rule. Neither
ran. Implementer lanes moved to a stronger model afterwards and no further slip occurred.

## Reproduce

```
npm run trial:kernel
npm run trial:phase2 -- run --headed      # about 2 h 20 min; needs the cooked world
npm run trial:phase2 -- sizes --out standard/trials/evidence
npm run trial:phase2 -- shots --out <dir>
```

The cooked world is not in the repository. It is read from `POOF_TRIAL_WORLD_DIR` (folder `trial-1km`,
catalog sha256 `9a1665ef7353b61262b16a495127e3b9dd878f4f83b3c53e6b64db059c2bc543`).
