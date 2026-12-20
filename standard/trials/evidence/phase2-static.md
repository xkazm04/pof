# Phase 2: static renderers on the 1 km world

- phase check: **pass**; 0 blocking condition(s) in required cells, 0 required cell(s) missing
- at: 2026-12-20T01:51:29.185Z; commit: e9d582111ade764851ac5767745391d14f0856d9; wall time 8393.4 s
- code at the start: HEAD e9d582111ade764851ac5767745391d14f0856d9, tree of standard/ bfab62ab70b9899e81d1622555066af829ea55e2, standard/ clean, kernel wasm sha256 0c77c9d223a58d6066a40233ea35ddc63b66e038f927255edb20c828ab83ae7d, kernel glue sha256 df18cf64ac020125efbfaf3fec9890442789dadfa74f466359940ed8744eda56
- code at the end: HEAD e9d582111ade764851ac5767745391d14f0856d9, tree of standard/ bfab62ab70b9899e81d1622555066af829ea55e2, standard/ clean, kernel wasm sha256 0c77c9d223a58d6066a40233ea35ddc63b66e038f927255edb20c828ab83ae7d, kernel glue sha256 df18cf64ac020125efbfaf3fec9890442789dadfa74f466359940ed8744eda56
- machine: Windows_NT 10.0.26300 x64; cpu AMD Ryzen 7 7800X3D 8-Core Processor; gpu ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 (0x00002684) Direct3D11 vs_5_0 ps_5_0, D3D11)
- world: trial-1km; catalog sha256 9a1665ef7353b61262b16a495127e3b9dd878f4f83b3c53e6b64db059c2bc543 (from the world's own documents); level policy levels-v1
- references: catalog sha256 9a1665ef7353b61262b16a495127e3b9dd878f4f83b3c53e6b64db059c2bc543; policy levels-v1; size 320 x 180; index.json sha256 a4bb0c2dad2198d2b32aa4b3554693e08c3f0061c32bcbef76667156d12e46bd; every entry equal to the committed index, field by field
- culling check (2026-12-20T00:48:42.684Z): 113 poses (12 views, 101 route poses) captured on the CPU reference with and without frustum culling: identical ids and depth; culling left out 326,410 instances over 113 poses; catalog 9a1665ef7353b61262b16a495127e3b9dd878f4f83b3c53e6b64db059c2bc543
- world pages that answered: 218
- thresholds: frozen ({"idDiffMax":0.001,"interiorDiffMax":0,"largestRegionReport":12,"missingEntityMinPixels":6,"depthAbsMetres":0.02,"depthRel":0.002,"depthQuantile":0.999,"shrunkEntityMinPixels":24,"shrunkEntityKeep":0.5,"frozen":true})
- chrome-gpu: installed Chrome, version 158.0.8127.108; WebGL renderer ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 (0x00002684) Direct3D11 vs_5_0 ps_5_0, D3D11)
- firefox: Playwright's Firefox build (not the installed Firefox), version 159.0; WebGL renderer ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar
- chromium-swiftshader: Playwright's Chromium on SwiftShader, version 159.0.8154.6; WebGL renderer ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)

## Required cells

Adapter: the string the executor reported for the device it drew on (a software adapter here would mean the cell did not run on the GPU). Probe: the cell's probe page, which runs the probe scene and the conformance steps before the modes; a required cell whose probe did not pass is blocked.

| browser | api | executor | adapter | target | probe | views | route | late | timed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| chrome-gpu | webgl2 | poof | ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 (0x00002684) Direct3D11 vs_5_0 ps_5_0, D3D11) | bc7 | pass; conformance 23/23 | pass; 12/12 views | pass; 101/101, 101/101 poses; exit check pass; release zero | pass; 6 steps, 750 ticks, 0 problems, zero at end true | pass; spine p95 16.9 ms, upload wait p95 2.7 ms, render p95 3.3 ms, interval p95 33.4 ms, 10852 frames, 6,448.62 of 6,448.62 m |
| chrome-gpu | webgl2 | playcanvas | ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 (0x00002684) Direct3D11 vs_5_0 ps_5_0, D3D11) | bc7 | pass; conformance 23/23 | pass; 12/12 views | pass; 101/101, 101/101 poses; exit check pass; release zero | pass; 6 steps, 656 ticks, 0 problems, zero at end true | pass; spine p95 14.4 ms, upload wait p95 2.9 ms, render p95 3.4 ms, interval p95 33.3 ms, 11337 frames, 6,448.62 of 6,448.62 m |
| chrome-gpu | webgpu | poof | nvidia lovelace | bc7 | pass; conformance 23/23 | pass; 12/12 views | pass; 101/101, 101/101 poses; exit check pass; release zero | pass; 6 steps, 890 ticks, 0 problems, zero at end true | pass; spine p95 15.5 ms, upload wait p95 2.1 ms, render p95 1.3 ms, interval p95 16.9 ms, 11515 frames, 6,448.62 of 6,448.62 m |
| chrome-gpu | webgpu | playcanvas | nvidia lovelace | bc7 | pass; conformance 23/23 | pass; 12/12 views | pass; 101/101, 101/101 poses; exit check pass; release zero | pass; 6 steps, 882 ticks, 0 problems, zero at end true | pass; spine p95 13.8 ms, upload wait p95 2.7 ms, render p95 1.7 ms, interval p95 16.8 ms, 11679 frames, 6,448.62 of 6,448.62 m |
| chrome-gpu | webgpu | wgpu | nvidia lovelace | bc7 | pass; conformance 23/23 | pass; 12/12 views | pass; 101/101, 101/101 poses; exit check pass; release zero | pass; 6 steps, 845 ticks, 0 problems, zero at end true | pass; spine p95 23.6 ms, upload wait p95 4.1 ms, render p95 1.8 ms, interval p95 33.5 ms, 9521 frames, 6,448.62 of 6,448.62 m |
| firefox | webgl2 | poof | ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar | bc7 | pass; conformance 23/23 | pass; 12/12 views | pass; 101/101, 101/101 poses; exit check pass; release zero | pass; 6 steps, 637 ticks, 0 problems, zero at end true | pass; spine p95 22 ms, upload wait p95 3 ms, render p95 3 ms, interval p95 33.38 ms, 8289 frames, 6,448.62 of 6,448.62 m |
| firefox | webgl2 | playcanvas | ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar | bc7 | pass; conformance 23/23 | pass; 12/12 views | pass; 101/101, 101/101 poses; exit check pass; release zero | pass; 6 steps, 566 ticks, 0 problems, zero at end true | pass; spine p95 21 ms, upload wait p95 3 ms, render p95 5 ms, interval p95 33.38 ms, 7781 frames, 6,448.62 of 6,448.62 m |
| firefox | webgpu | poof | webgpu | bc7 | pass; conformance 23/23 | pass; 12/12 views | pass; 101/101, 101/101 poses; exit check pass; release zero | pass; 6 steps, 763 ticks, 0 problems, zero at end true | pass; spine p95 31 ms, upload wait p95 4 ms, render p95 2 ms, interval p95 50.04 ms, 6681 frames, 6,448.62 of 6,448.62 m |
| firefox | webgpu | playcanvas | webgpu | bc7 | pass; conformance 23/23 | pass; 12/12 views | pass; 101/101, 101/101 poses; exit check pass; release zero | pass; 6 steps, 765 ticks, 0 problems, zero at end true | pass; spine p95 32 ms, upload wait p95 5 ms, render p95 4 ms, interval p95 50.06 ms, 6272 frames, 6,448.62 of 6,448.62 m |
| firefox | webgpu | wgpu | webgpu | bc7 | pass; conformance 23/23 | pass; 12/12 views | pass; 101/101, 101/101 poses; exit check pass; release zero | pass; 6 steps, 523 ticks, 0 problems, zero at end true | pass; spine p95 28 ms, upload wait p95 5 ms, render p95 2 ms, interval p95 47.34 ms, 7195 frames, 6,448.62 of 6,448.62 m |

## Findings cells (never blocking: SwiftShader, the kernel on WebGL2)

| browser | api | executor | adapter | target | probe | views | route | late | timed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| chrome-gpu | webgl2 | wgpu | ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 (0x00002684) Direct3D11 vs_5_0 ps_5_0, D3D11) WebGL 2.0 (OpenGL ES 3.0 Chromium) | bc7 | pass; conformance 23/23 | pass; 12/12 views | pass; 101/101, 101/101 poses; exit check pass; release zero | pass; 6 steps, 606 ticks, 0 problems, zero at end true | pass; spine p95 13.7 ms, upload wait p95 2.4 ms, render p95 1.8 ms, interval p95 16.8 ms, 11806 frames, 6,448.62 of 6,448.62 m |
| firefox | webgl2 | wgpu | ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar WebGL 2.0 | bc7 | pass; conformance 23/23 | pass; 12/12 views | pass; 101/101, 101/101 poses; exit check pass; release zero | pass; 6 steps, 637 ticks, 0 problems, zero at end true | pass; spine p95 30 ms, upload wait p95 4 ms, render p95 3 ms, interval p95 50.04 ms, 7762 frames, 6,448.62 of 6,448.62 m |
| chromium-swiftshader | webgl2 | poof | ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) | bc7 | pass; conformance 23/23 | fail: spawn-eye: depth off on 1.2485 % of 30436 matching pixels (380), above 0.1000 %; town-centre-eye: depth off on 3.4743 % of 29445 matching pixels (1023), above 0; 0/12 views | not run (not run on a software rasteriser) | not run (not run on a software rasteriser) | not run (not run on a software rasteriser) |
| chromium-swiftshader | webgl2 | playcanvas | ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) | bc7 | pass; conformance 23/23 | fail: spawn-eye: depth off on 1.2485 % of 30436 matching pixels (380), above 0.1000 %; town-centre-eye: depth off on 3.4743 % of 29445 matching pixels (1023), above 0; 0/12 views | not run (not run on a software rasteriser) | not run (not run on a software rasteriser) | not run (not run on a software rasteriser) |
| chromium-swiftshader | webgl2 | wgpu | ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) WebGL 2.0 (OpenGL ES 3.0 Chromium) | bc7 | pass; conformance 23/23 | fail: spawn-eye: idDiff 0.1007 % (58 pixels) is above 0.1000 %; depth off on 1.2880 % of 30435 matching pixels (392), above 0.1000 %; town-centre-eye: depth off on 3.; 0/12 views | not run (not run on a software rasteriser) | not run (not run on a software rasteriser) | not run (not run on a software rasteriser) |
| chromium-swiftshader | webgpu | poof | unmeasured | unmeasured | unsupported: navigator.gpu.requestAdapter returned no adapter; conformance unmeasured | unsupported: navigator.gpu.requestAdapter returned no adapter | - | - | - |
| chromium-swiftshader | webgpu | playcanvas | unmeasured | unmeasured | unsupported: navigator.gpu.requestAdapter returned no adapter; conformance unmeasured | unsupported: navigator.gpu.requestAdapter returned no adapter | - | - | - |
| chromium-swiftshader | webgpu | wgpu | unmeasured | unmeasured | unsupported: wgpu found no webgpu adapter: No suitable graphics adapter found; noop not requested, vulkan not requested, metal not requested, dx12 not requested, gl not requ; conformance unmeasured | unsupported: wgpu found no webgpu adapter: No suitable graphics adapter found; noop not requested, vulkan not requested, metal not requested, dx12 not requested, gl not requested, webgpu found no adapters | - | - | - |

## Reported cells (PlayCanvas with release-sources, not required)

| browser | api | executor | adapter | target | probe | views | route | late | timed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| chrome-gpu | webgl2 | playcanvas (release-sources) | ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 (0x00002684) Direct3D11 vs_5_0 ps_5_0, D3D11) | bc7 | pass; conformance 23/23 | not run (release-sources runs the settled route only) | pass; 101/101, 101/101 poses; exit check pass; release zero | not run (release-sources runs the settled route only) | not run (release-sources runs the settled route only) |
| chrome-gpu | webgpu | playcanvas (release-sources) | nvidia lovelace | bc7 | pass; conformance 23/23 | not run (release-sources runs the settled route only) | pass; 101/101, 101/101 poses; exit check pass; release zero | not run (release-sources runs the settled route only) | not run (release-sources runs the settled route only) |

## The twelve views

Per view: the page's checks (settled at the pose, no coverage or lifecycle problem, the ledger reconciled with the executor) and the runner's `compareCapture` against the CPU reference. idDiff: fraction of pixels whose id differs. Reconcile: the ledger's kept bytes against the executor's own counters at the settled pose.

| cell | view | pass | idDiff | interiorDiff | missing / extra / shrunk | depthOver | reconcile | why |
| --- | --- | --- | ---: | ---: | --- | ---: | --- | --- |
| chrome-gpu / webgl2 / poof | spawn-eye | pass | 0.016 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 234,938,036, executor 234,938,036) | - |
| chrome-gpu / webgl2 / poof | town-centre-eye | pass | 0.012 % | 0.000 % | 0 / 0 / 0 | 0.007 % | equal (ledger 263,713,672, executor 263,713,672) | - |
| chrome-gpu / webgl2 / poof | town-centre-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.006 % | equal (ledger 254,974,360, executor 254,974,360) | - |
| chrome-gpu / webgl2 / poof | bridge-west-eye | pass | 0.012 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 254,551,912, executor 254,551,912) | - |
| chrome-gpu / webgl2 / poof | bridge-west-oblique | pass | 0.016 % | 0.000 % | 0 / 0 / 0 | 0.002 % | equal (ledger 255,540,088, executor 255,540,088) | - |
| chrome-gpu / webgl2 / poof | cliff-top-eye | pass | 0.007 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 222,015,240, executor 222,015,240) | - |
| chrome-gpu / webgl2 / poof | cliff-top-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.004 % | equal (ledger 221,732,904, executor 221,732,904) | - |
| chrome-gpu / webgl2 / poof | far-corner-eye | pass | 0.000 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 150,805,604, executor 150,805,604) | - |
| chrome-gpu / webgl2 / poof | far-corner-oblique | pass | 0.017 % | 0.000 % | 0 / 0 / 0 | 0.002 % | equal (ledger 98,402,584, executor 98,402,584) | - |
| chrome-gpu / webgl2 / poof | rural-fast-25 | pass | 0.002 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 245,664,528, executor 245,664,528) | - |
| chrome-gpu / webgl2 / poof | rural-fast-50 | pass | 0.009 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 271,535,632, executor 271,535,632) | - |
| chrome-gpu / webgl2 / poof | rural-fast-75 | pass | 0.009 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 243,952,388, executor 243,952,388) | - |
| chrome-gpu / webgl2 / playcanvas | spawn-eye | pass | 0.016 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 469,876,072, executor 469,876,072, wrap variants 0) | - |
| chrome-gpu / webgl2 / playcanvas | town-centre-eye | pass | 0.012 % | 0.000 % | 0 / 0 / 0 | 0.007 % | equal (ledger 527,427,344, executor 527,427,344, wrap variants 0) | - |
| chrome-gpu / webgl2 / playcanvas | town-centre-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.006 % | equal (ledger 509,948,720, executor 509,948,720, wrap variants 0) | - |
| chrome-gpu / webgl2 / playcanvas | bridge-west-eye | pass | 0.012 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 509,103,824, executor 509,103,824, wrap variants 0) | - |
| chrome-gpu / webgl2 / playcanvas | bridge-west-oblique | pass | 0.016 % | 0.000 % | 0 / 0 / 0 | 0.002 % | equal (ledger 511,080,176, executor 511,080,176, wrap variants 0) | - |
| chrome-gpu / webgl2 / playcanvas | cliff-top-eye | pass | 0.007 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 444,030,480, executor 444,030,480, wrap variants 0) | - |
| chrome-gpu / webgl2 / playcanvas | cliff-top-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.004 % | equal (ledger 443,465,808, executor 443,465,808, wrap variants 0) | - |
| chrome-gpu / webgl2 / playcanvas | far-corner-eye | pass | 0.000 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 301,611,208, executor 301,611,208, wrap variants 0) | - |
| chrome-gpu / webgl2 / playcanvas | far-corner-oblique | pass | 0.017 % | 0.000 % | 0 / 0 / 0 | 0.002 % | equal (ledger 196,805,168, executor 196,805,168, wrap variants 0) | - |
| chrome-gpu / webgl2 / playcanvas | rural-fast-25 | pass | 0.002 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 491,329,056, executor 491,329,056, wrap variants 0) | - |
| chrome-gpu / webgl2 / playcanvas | rural-fast-50 | pass | 0.009 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 543,071,264, executor 543,071,264, wrap variants 0) | - |
| chrome-gpu / webgl2 / playcanvas | rural-fast-75 | pass | 0.009 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 487,904,776, executor 487,904,776, wrap variants 0) | - |
| chrome-gpu / webgl2 / wgpu | spawn-eye | pass | 0.016 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 234,938,036, executor 234,938,036) | - |
| chrome-gpu / webgl2 / wgpu | town-centre-eye | pass | 0.012 % | 0.000 % | 0 / 0 / 0 | 0.007 % | equal (ledger 263,713,672, executor 263,713,672) | - |
| chrome-gpu / webgl2 / wgpu | town-centre-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.006 % | equal (ledger 254,974,360, executor 254,974,360) | - |
| chrome-gpu / webgl2 / wgpu | bridge-west-eye | pass | 0.012 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 254,551,912, executor 254,551,912) | - |
| chrome-gpu / webgl2 / wgpu | bridge-west-oblique | pass | 0.016 % | 0.000 % | 0 / 0 / 0 | 0.002 % | equal (ledger 255,540,088, executor 255,540,088) | - |
| chrome-gpu / webgl2 / wgpu | cliff-top-eye | pass | 0.007 % | 0.000 % | 0 / 0 / 0 | 0.004 % | equal (ledger 222,015,240, executor 222,015,240) | - |
| chrome-gpu / webgl2 / wgpu | cliff-top-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.002 % | equal (ledger 221,732,904, executor 221,732,904) | - |
| chrome-gpu / webgl2 / wgpu | far-corner-eye | pass | 0.000 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 150,805,604, executor 150,805,604) | - |
| chrome-gpu / webgl2 / wgpu | far-corner-oblique | pass | 0.021 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 98,402,584, executor 98,402,584) | - |
| chrome-gpu / webgl2 / wgpu | rural-fast-25 | pass | 0.002 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 245,664,528, executor 245,664,528) | - |
| chrome-gpu / webgl2 / wgpu | rural-fast-50 | pass | 0.007 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 271,535,632, executor 271,535,632) | - |
| chrome-gpu / webgl2 / wgpu | rural-fast-75 | pass | 0.009 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 243,952,388, executor 243,952,388) | - |
| chrome-gpu / webgpu / poof | spawn-eye | pass | 0.016 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 234,938,036, executor 234,938,036) | - |
| chrome-gpu / webgpu / poof | town-centre-eye | pass | 0.012 % | 0.000 % | 0 / 0 / 0 | 0.007 % | equal (ledger 263,713,672, executor 263,713,672) | - |
| chrome-gpu / webgpu / poof | town-centre-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.006 % | equal (ledger 254,974,360, executor 254,974,360) | - |
| chrome-gpu / webgpu / poof | bridge-west-eye | pass | 0.012 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 254,551,912, executor 254,551,912) | - |
| chrome-gpu / webgpu / poof | bridge-west-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.002 % | equal (ledger 255,540,088, executor 255,540,088) | - |
| chrome-gpu / webgpu / poof | cliff-top-eye | pass | 0.007 % | 0.000 % | 0 / 0 / 0 | 0.004 % | equal (ledger 222,015,240, executor 222,015,240) | - |
| chrome-gpu / webgpu / poof | cliff-top-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.002 % | equal (ledger 221,732,904, executor 221,732,904) | - |
| chrome-gpu / webgpu / poof | far-corner-eye | pass | 0.000 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 150,805,604, executor 150,805,604) | - |
| chrome-gpu / webgpu / poof | far-corner-oblique | pass | 0.021 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 98,402,584, executor 98,402,584) | - |
| chrome-gpu / webgpu / poof | rural-fast-25 | pass | 0.002 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 245,664,528, executor 245,664,528) | - |
| chrome-gpu / webgpu / poof | rural-fast-50 | pass | 0.007 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 271,535,632, executor 271,535,632) | - |
| chrome-gpu / webgpu / poof | rural-fast-75 | pass | 0.009 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 243,952,388, executor 243,952,388) | - |
| chrome-gpu / webgpu / playcanvas | spawn-eye | pass | 0.016 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 469,876,072, executor 469,876,072, wrap variants 0) | - |
| chrome-gpu / webgpu / playcanvas | town-centre-eye | pass | 0.012 % | 0.000 % | 0 / 0 / 0 | 0.007 % | equal (ledger 527,427,344, executor 527,427,344, wrap variants 0) | - |
| chrome-gpu / webgpu / playcanvas | town-centre-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.006 % | equal (ledger 509,948,720, executor 509,948,720, wrap variants 0) | - |
| chrome-gpu / webgpu / playcanvas | bridge-west-eye | pass | 0.012 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 509,103,824, executor 509,103,824, wrap variants 0) | - |
| chrome-gpu / webgpu / playcanvas | bridge-west-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.002 % | equal (ledger 511,080,176, executor 511,080,176, wrap variants 0) | - |
| chrome-gpu / webgpu / playcanvas | cliff-top-eye | pass | 0.007 % | 0.000 % | 0 / 0 / 0 | 0.004 % | equal (ledger 444,030,480, executor 444,030,480, wrap variants 0) | - |
| chrome-gpu / webgpu / playcanvas | cliff-top-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.002 % | equal (ledger 443,465,808, executor 443,465,808, wrap variants 0) | - |
| chrome-gpu / webgpu / playcanvas | far-corner-eye | pass | 0.000 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 301,611,208, executor 301,611,208, wrap variants 0) | - |
| chrome-gpu / webgpu / playcanvas | far-corner-oblique | pass | 0.021 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 196,805,168, executor 196,805,168, wrap variants 0) | - |
| chrome-gpu / webgpu / playcanvas | rural-fast-25 | pass | 0.002 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 491,329,056, executor 491,329,056, wrap variants 0) | - |
| chrome-gpu / webgpu / playcanvas | rural-fast-50 | pass | 0.007 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 543,071,264, executor 543,071,264, wrap variants 0) | - |
| chrome-gpu / webgpu / playcanvas | rural-fast-75 | pass | 0.009 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 487,904,776, executor 487,904,776, wrap variants 0) | - |
| chrome-gpu / webgpu / wgpu | spawn-eye | pass | 0.016 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 234,938,036, executor 234,938,036) | - |
| chrome-gpu / webgpu / wgpu | town-centre-eye | pass | 0.012 % | 0.000 % | 0 / 0 / 0 | 0.007 % | equal (ledger 263,713,672, executor 263,713,672) | - |
| chrome-gpu / webgpu / wgpu | town-centre-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.006 % | equal (ledger 254,974,360, executor 254,974,360) | - |
| chrome-gpu / webgpu / wgpu | bridge-west-eye | pass | 0.012 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 254,551,912, executor 254,551,912) | - |
| chrome-gpu / webgpu / wgpu | bridge-west-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.002 % | equal (ledger 255,540,088, executor 255,540,088) | - |
| chrome-gpu / webgpu / wgpu | cliff-top-eye | pass | 0.007 % | 0.000 % | 0 / 0 / 0 | 0.004 % | equal (ledger 222,015,240, executor 222,015,240) | - |
| chrome-gpu / webgpu / wgpu | cliff-top-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.002 % | equal (ledger 221,732,904, executor 221,732,904) | - |
| chrome-gpu / webgpu / wgpu | far-corner-eye | pass | 0.000 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 150,805,604, executor 150,805,604) | - |
| chrome-gpu / webgpu / wgpu | far-corner-oblique | pass | 0.021 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 98,402,584, executor 98,402,584) | - |
| chrome-gpu / webgpu / wgpu | rural-fast-25 | pass | 0.002 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 245,664,528, executor 245,664,528) | - |
| chrome-gpu / webgpu / wgpu | rural-fast-50 | pass | 0.007 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 271,535,632, executor 271,535,632) | - |
| chrome-gpu / webgpu / wgpu | rural-fast-75 | pass | 0.009 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 243,952,388, executor 243,952,388) | - |
| firefox / webgl2 / poof | spawn-eye | pass | 0.016 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 234,938,036, executor 234,938,036) | - |
| firefox / webgl2 / poof | town-centre-eye | pass | 0.012 % | 0.000 % | 0 / 0 / 0 | 0.007 % | equal (ledger 263,713,672, executor 263,713,672) | - |
| firefox / webgl2 / poof | town-centre-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.006 % | equal (ledger 254,974,360, executor 254,974,360) | - |
| firefox / webgl2 / poof | bridge-west-eye | pass | 0.012 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 254,551,912, executor 254,551,912) | - |
| firefox / webgl2 / poof | bridge-west-oblique | pass | 0.016 % | 0.000 % | 0 / 0 / 0 | 0.002 % | equal (ledger 255,540,088, executor 255,540,088) | - |
| firefox / webgl2 / poof | cliff-top-eye | pass | 0.007 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 222,015,240, executor 222,015,240) | - |
| firefox / webgl2 / poof | cliff-top-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.004 % | equal (ledger 221,732,904, executor 221,732,904) | - |
| firefox / webgl2 / poof | far-corner-eye | pass | 0.000 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 150,805,604, executor 150,805,604) | - |
| firefox / webgl2 / poof | far-corner-oblique | pass | 0.017 % | 0.000 % | 0 / 0 / 0 | 0.002 % | equal (ledger 98,402,584, executor 98,402,584) | - |
| firefox / webgl2 / poof | rural-fast-25 | pass | 0.002 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 245,664,528, executor 245,664,528) | - |
| firefox / webgl2 / poof | rural-fast-50 | pass | 0.009 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 271,535,632, executor 271,535,632) | - |
| firefox / webgl2 / poof | rural-fast-75 | pass | 0.009 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 243,952,388, executor 243,952,388) | - |
| firefox / webgl2 / playcanvas | spawn-eye | pass | 0.016 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 469,876,072, executor 469,876,072, wrap variants 0) | - |
| firefox / webgl2 / playcanvas | town-centre-eye | pass | 0.012 % | 0.000 % | 0 / 0 / 0 | 0.007 % | equal (ledger 527,427,344, executor 527,427,344, wrap variants 0) | - |
| firefox / webgl2 / playcanvas | town-centre-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.006 % | equal (ledger 509,948,720, executor 509,948,720, wrap variants 0) | - |
| firefox / webgl2 / playcanvas | bridge-west-eye | pass | 0.012 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 509,103,824, executor 509,103,824, wrap variants 0) | - |
| firefox / webgl2 / playcanvas | bridge-west-oblique | pass | 0.016 % | 0.000 % | 0 / 0 / 0 | 0.002 % | equal (ledger 511,080,176, executor 511,080,176, wrap variants 0) | - |
| firefox / webgl2 / playcanvas | cliff-top-eye | pass | 0.007 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 444,030,480, executor 444,030,480, wrap variants 0) | - |
| firefox / webgl2 / playcanvas | cliff-top-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.004 % | equal (ledger 443,465,808, executor 443,465,808, wrap variants 0) | - |
| firefox / webgl2 / playcanvas | far-corner-eye | pass | 0.000 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 301,611,208, executor 301,611,208, wrap variants 0) | - |
| firefox / webgl2 / playcanvas | far-corner-oblique | pass | 0.017 % | 0.000 % | 0 / 0 / 0 | 0.002 % | equal (ledger 196,805,168, executor 196,805,168, wrap variants 0) | - |
| firefox / webgl2 / playcanvas | rural-fast-25 | pass | 0.002 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 491,329,056, executor 491,329,056, wrap variants 0) | - |
| firefox / webgl2 / playcanvas | rural-fast-50 | pass | 0.009 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 543,071,264, executor 543,071,264, wrap variants 0) | - |
| firefox / webgl2 / playcanvas | rural-fast-75 | pass | 0.009 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 487,904,776, executor 487,904,776, wrap variants 0) | - |
| firefox / webgl2 / wgpu | spawn-eye | pass | 0.016 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 234,938,036, executor 234,938,036) | - |
| firefox / webgl2 / wgpu | town-centre-eye | pass | 0.012 % | 0.000 % | 0 / 0 / 0 | 0.007 % | equal (ledger 263,713,672, executor 263,713,672) | - |
| firefox / webgl2 / wgpu | town-centre-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.006 % | equal (ledger 254,974,360, executor 254,974,360) | - |
| firefox / webgl2 / wgpu | bridge-west-eye | pass | 0.012 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 254,551,912, executor 254,551,912) | - |
| firefox / webgl2 / wgpu | bridge-west-oblique | pass | 0.016 % | 0.000 % | 0 / 0 / 0 | 0.002 % | equal (ledger 255,540,088, executor 255,540,088) | - |
| firefox / webgl2 / wgpu | cliff-top-eye | pass | 0.007 % | 0.000 % | 0 / 0 / 0 | 0.004 % | equal (ledger 222,015,240, executor 222,015,240) | - |
| firefox / webgl2 / wgpu | cliff-top-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.002 % | equal (ledger 221,732,904, executor 221,732,904) | - |
| firefox / webgl2 / wgpu | far-corner-eye | pass | 0.000 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 150,805,604, executor 150,805,604) | - |
| firefox / webgl2 / wgpu | far-corner-oblique | pass | 0.021 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 98,402,584, executor 98,402,584) | - |
| firefox / webgl2 / wgpu | rural-fast-25 | pass | 0.002 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 245,664,528, executor 245,664,528) | - |
| firefox / webgl2 / wgpu | rural-fast-50 | pass | 0.007 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 271,535,632, executor 271,535,632) | - |
| firefox / webgl2 / wgpu | rural-fast-75 | pass | 0.009 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 243,952,388, executor 243,952,388) | - |
| firefox / webgpu / poof | spawn-eye | pass | 0.016 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 234,938,036, executor 234,938,036) | - |
| firefox / webgpu / poof | town-centre-eye | pass | 0.012 % | 0.000 % | 0 / 0 / 0 | 0.007 % | equal (ledger 263,713,672, executor 263,713,672) | - |
| firefox / webgpu / poof | town-centre-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.006 % | equal (ledger 254,974,360, executor 254,974,360) | - |
| firefox / webgpu / poof | bridge-west-eye | pass | 0.012 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 254,551,912, executor 254,551,912) | - |
| firefox / webgpu / poof | bridge-west-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.002 % | equal (ledger 255,540,088, executor 255,540,088) | - |
| firefox / webgpu / poof | cliff-top-eye | pass | 0.007 % | 0.000 % | 0 / 0 / 0 | 0.004 % | equal (ledger 222,015,240, executor 222,015,240) | - |
| firefox / webgpu / poof | cliff-top-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.002 % | equal (ledger 221,732,904, executor 221,732,904) | - |
| firefox / webgpu / poof | far-corner-eye | pass | 0.000 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 150,805,604, executor 150,805,604) | - |
| firefox / webgpu / poof | far-corner-oblique | pass | 0.021 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 98,402,584, executor 98,402,584) | - |
| firefox / webgpu / poof | rural-fast-25 | pass | 0.002 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 245,664,528, executor 245,664,528) | - |
| firefox / webgpu / poof | rural-fast-50 | pass | 0.007 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 271,535,632, executor 271,535,632) | - |
| firefox / webgpu / poof | rural-fast-75 | pass | 0.009 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 243,952,388, executor 243,952,388) | - |
| firefox / webgpu / playcanvas | spawn-eye | pass | 0.016 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 469,876,072, executor 469,876,072, wrap variants 0) | - |
| firefox / webgpu / playcanvas | town-centre-eye | pass | 0.012 % | 0.000 % | 0 / 0 / 0 | 0.007 % | equal (ledger 527,427,344, executor 527,427,344, wrap variants 0) | - |
| firefox / webgpu / playcanvas | town-centre-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.006 % | equal (ledger 509,948,720, executor 509,948,720, wrap variants 0) | - |
| firefox / webgpu / playcanvas | bridge-west-eye | pass | 0.012 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 509,103,824, executor 509,103,824, wrap variants 0) | - |
| firefox / webgpu / playcanvas | bridge-west-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.002 % | equal (ledger 511,080,176, executor 511,080,176, wrap variants 0) | - |
| firefox / webgpu / playcanvas | cliff-top-eye | pass | 0.007 % | 0.000 % | 0 / 0 / 0 | 0.004 % | equal (ledger 444,030,480, executor 444,030,480, wrap variants 0) | - |
| firefox / webgpu / playcanvas | cliff-top-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.002 % | equal (ledger 443,465,808, executor 443,465,808, wrap variants 0) | - |
| firefox / webgpu / playcanvas | far-corner-eye | pass | 0.000 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 301,611,208, executor 301,611,208, wrap variants 0) | - |
| firefox / webgpu / playcanvas | far-corner-oblique | pass | 0.021 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 196,805,168, executor 196,805,168, wrap variants 0) | - |
| firefox / webgpu / playcanvas | rural-fast-25 | pass | 0.002 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 491,329,056, executor 491,329,056, wrap variants 0) | - |
| firefox / webgpu / playcanvas | rural-fast-50 | pass | 0.007 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 543,071,264, executor 543,071,264, wrap variants 0) | - |
| firefox / webgpu / playcanvas | rural-fast-75 | pass | 0.009 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 487,904,776, executor 487,904,776, wrap variants 0) | - |
| firefox / webgpu / wgpu | spawn-eye | pass | 0.016 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 234,938,036, executor 234,938,036) | - |
| firefox / webgpu / wgpu | town-centre-eye | pass | 0.012 % | 0.000 % | 0 / 0 / 0 | 0.007 % | equal (ledger 263,713,672, executor 263,713,672) | - |
| firefox / webgpu / wgpu | town-centre-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.006 % | equal (ledger 254,974,360, executor 254,974,360) | - |
| firefox / webgpu / wgpu | bridge-west-eye | pass | 0.012 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 254,551,912, executor 254,551,912) | - |
| firefox / webgpu / wgpu | bridge-west-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.002 % | equal (ledger 255,540,088, executor 255,540,088) | - |
| firefox / webgpu / wgpu | cliff-top-eye | pass | 0.007 % | 0.000 % | 0 / 0 / 0 | 0.004 % | equal (ledger 222,015,240, executor 222,015,240) | - |
| firefox / webgpu / wgpu | cliff-top-oblique | pass | 0.014 % | 0.000 % | 0 / 0 / 0 | 0.002 % | equal (ledger 221,732,904, executor 221,732,904) | - |
| firefox / webgpu / wgpu | far-corner-eye | pass | 0.000 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 150,805,604, executor 150,805,604) | - |
| firefox / webgpu / wgpu | far-corner-oblique | pass | 0.021 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 98,402,584, executor 98,402,584) | - |
| firefox / webgpu / wgpu | rural-fast-25 | pass | 0.002 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 245,664,528, executor 245,664,528) | - |
| firefox / webgpu / wgpu | rural-fast-50 | pass | 0.007 % | 0.000 % | 0 / 0 / 0 | 0.003 % | equal (ledger 271,535,632, executor 271,535,632) | - |
| firefox / webgpu / wgpu | rural-fast-75 | pass | 0.009 % | 0.000 % | 0 / 0 / 0 | 0.000 % | equal (ledger 243,952,388, executor 243,952,388) | - |
| chromium-swiftshader / webgl2 / poof | spawn-eye | FAIL | 0.094 % | 0.000 % | 0 / 0 / 0 | 1.249 % | equal (ledger 234,938,036, executor 234,938,036) | depth off on 1.2485 % of 30436 matching pixels (380), above 0.1000 % |
| chromium-swiftshader / webgl2 / poof | town-centre-eye | FAIL | 0.095 % | 0.000 % | 0 / 0 / 0 | 3.474 % | equal (ledger 263,713,672, executor 263,713,672) | depth off on 3.4743 % of 29445 matching pixels (1023), above 0.1000 % |
| chromium-swiftshader / webgl2 / poof | town-centre-oblique | FAIL | 0.139 % | 0.003 % | 0 / 0 / 0 | 0.183 % | equal (ledger 254,974,360, executor 254,974,360) | idDiff 0.1389 % (80 pixels) is above 0.1000 %; interiorDiff 0.0035 % (2 pixels) is above 0.0000 %; depth off on 0.1826 % of 46562 matching pixels (85), above 0.1000 % |
| chromium-swiftshader / webgl2 / poof | bridge-west-eye | FAIL | 0.194 % | 0.003 % | 0 / 0 / 0 | 0.068 % | equal (ledger 254,551,912, executor 254,551,912) | idDiff 0.1944 % (112 pixels) is above 0.1000 %; interiorDiff 0.0035 % (2 pixels) is above 0.0000 % |
| chromium-swiftshader / webgl2 / poof | bridge-west-oblique | FAIL | 0.238 % | 0.002 % | 0 / 0 / 0 | 0.072 % | equal (ledger 255,540,088, executor 255,540,088) | idDiff 0.2378 % (137 pixels) is above 0.1000 %; interiorDiff 0.0017 % (1 pixels) is above 0.0000 % |
| chromium-swiftshader / webgl2 / poof | cliff-top-eye | FAIL | 0.158 % | 0.000 % | 0 / 0 / 0 | 0.487 % | equal (ledger 222,015,240, executor 222,015,240) | idDiff 0.1580 % (91 pixels) is above 0.1000 %; depth off on 0.4868 % of 28350 matching pixels (138), above 0.1000 % |
| chromium-swiftshader / webgl2 / poof | cliff-top-oblique | FAIL | 0.269 % | 0.002 % | 0 / 0 / 0 | 0.222 % | equal (ledger 221,732,904, executor 221,732,904) | idDiff 0.2691 % (155 pixels) is above 0.1000 %; interiorDiff 0.0017 % (1 pixels) is above 0.0000 %; depth off on 0.2223 % of 49481 matching pixels (110), above 0.1000 % |
| chromium-swiftshader / webgl2 / poof | far-corner-eye | FAIL | 0.028 % | 0.000 % | 0 / 0 / 0 | 0.347 % | equal (ledger 150,805,604, executor 150,805,604) | depth off on 0.3470 % of 37176 matching pixels (129), above 0.1000 % |
| chromium-swiftshader / webgl2 / poof | far-corner-oblique | FAIL | 0.101 % | 0.000 % | 0 / 0 / 0 | 0.171 % | equal (ledger 98,402,584, executor 98,402,584) | idDiff 0.1007 % (58 pixels) is above 0.1000 %; depth off on 0.1706 % of 53923 matching pixels (92), above 0.1000 % |
| chromium-swiftshader / webgl2 / poof | rural-fast-25 | FAIL | 0.038 % | 0.000 % | 0 / 0 / 0 | 0.234 % | equal (ledger 245,664,528, executor 245,664,528) | depth off on 0.2338 % of 38060 matching pixels (89), above 0.1000 % |
| chromium-swiftshader / webgl2 / poof | rural-fast-50 | FAIL | 0.057 % | 0.003 % | 0 / 0 / 0 | 0.726 % | equal (ledger 271,535,632, executor 271,535,632) | interiorDiff 0.0035 % (2 pixels) is above 0.0000 %; depth off on 0.7255 % of 32665 matching pixels (237), above 0.1000 % |
| chromium-swiftshader / webgl2 / poof | rural-fast-75 | FAIL | 0.089 % | 0.000 % | 0 / 0 / 0 | 1.724 % | equal (ledger 243,952,388, executor 243,952,388) | depth off on 1.7240 % of 37355 matching pixels (644), above 0.1000 % |
| chromium-swiftshader / webgl2 / playcanvas | spawn-eye | FAIL | 0.094 % | 0.000 % | 0 / 0 / 0 | 1.249 % | equal (ledger 469,876,072, executor 469,876,072, wrap variants 0) | depth off on 1.2485 % of 30436 matching pixels (380), above 0.1000 % |
| chromium-swiftshader / webgl2 / playcanvas | town-centre-eye | FAIL | 0.095 % | 0.000 % | 0 / 0 / 0 | 3.474 % | equal (ledger 527,427,344, executor 527,427,344, wrap variants 0) | depth off on 3.4743 % of 29445 matching pixels (1023), above 0.1000 % |
| chromium-swiftshader / webgl2 / playcanvas | town-centre-oblique | FAIL | 0.139 % | 0.003 % | 0 / 0 / 0 | 0.183 % | equal (ledger 509,948,720, executor 509,948,720, wrap variants 0) | idDiff 0.1389 % (80 pixels) is above 0.1000 %; interiorDiff 0.0035 % (2 pixels) is above 0.0000 %; depth off on 0.1826 % of 46562 matching pixels (85), above 0.1000 % |
| chromium-swiftshader / webgl2 / playcanvas | bridge-west-eye | FAIL | 0.194 % | 0.003 % | 0 / 0 / 0 | 0.068 % | equal (ledger 509,103,824, executor 509,103,824, wrap variants 0) | idDiff 0.1944 % (112 pixels) is above 0.1000 %; interiorDiff 0.0035 % (2 pixels) is above 0.0000 % |
| chromium-swiftshader / webgl2 / playcanvas | bridge-west-oblique | FAIL | 0.238 % | 0.002 % | 0 / 0 / 0 | 0.072 % | equal (ledger 511,080,176, executor 511,080,176, wrap variants 0) | idDiff 0.2378 % (137 pixels) is above 0.1000 %; interiorDiff 0.0017 % (1 pixels) is above 0.0000 % |
| chromium-swiftshader / webgl2 / playcanvas | cliff-top-eye | FAIL | 0.158 % | 0.000 % | 0 / 0 / 0 | 0.487 % | equal (ledger 444,030,480, executor 444,030,480, wrap variants 0) | idDiff 0.1580 % (91 pixels) is above 0.1000 %; depth off on 0.4868 % of 28350 matching pixels (138), above 0.1000 % |
| chromium-swiftshader / webgl2 / playcanvas | cliff-top-oblique | FAIL | 0.269 % | 0.002 % | 0 / 0 / 0 | 0.222 % | equal (ledger 443,465,808, executor 443,465,808, wrap variants 0) | idDiff 0.2691 % (155 pixels) is above 0.1000 %; interiorDiff 0.0017 % (1 pixels) is above 0.0000 %; depth off on 0.2223 % of 49481 matching pixels (110), above 0.1000 % |
| chromium-swiftshader / webgl2 / playcanvas | far-corner-eye | FAIL | 0.028 % | 0.000 % | 0 / 0 / 0 | 0.347 % | equal (ledger 301,611,208, executor 301,611,208, wrap variants 0) | depth off on 0.3470 % of 37176 matching pixels (129), above 0.1000 % |
| chromium-swiftshader / webgl2 / playcanvas | far-corner-oblique | FAIL | 0.101 % | 0.000 % | 0 / 0 / 0 | 0.171 % | equal (ledger 196,805,168, executor 196,805,168, wrap variants 0) | idDiff 0.1007 % (58 pixels) is above 0.1000 %; depth off on 0.1706 % of 53923 matching pixels (92), above 0.1000 % |
| chromium-swiftshader / webgl2 / playcanvas | rural-fast-25 | FAIL | 0.038 % | 0.000 % | 0 / 0 / 0 | 0.234 % | equal (ledger 491,329,056, executor 491,329,056, wrap variants 0) | depth off on 0.2338 % of 38060 matching pixels (89), above 0.1000 % |
| chromium-swiftshader / webgl2 / playcanvas | rural-fast-50 | FAIL | 0.057 % | 0.003 % | 0 / 0 / 0 | 0.726 % | equal (ledger 543,071,264, executor 543,071,264, wrap variants 0) | interiorDiff 0.0035 % (2 pixels) is above 0.0000 %; depth off on 0.7255 % of 32665 matching pixels (237), above 0.1000 % |
| chromium-swiftshader / webgl2 / playcanvas | rural-fast-75 | FAIL | 0.089 % | 0.000 % | 0 / 0 / 0 | 1.724 % | equal (ledger 487,904,776, executor 487,904,776, wrap variants 0) | depth off on 1.7240 % of 37355 matching pixels (644), above 0.1000 % |
| chromium-swiftshader / webgl2 / wgpu | spawn-eye | FAIL | 0.101 % | 0.000 % | 0 / 0 / 0 | 1.288 % | equal (ledger 234,938,036, executor 234,938,036) | idDiff 0.1007 % (58 pixels) is above 0.1000 %; depth off on 1.2880 % of 30435 matching pixels (392), above 0.1000 % |
| chromium-swiftshader / webgl2 / wgpu | town-centre-eye | FAIL | 0.080 % | 0.000 % | 0 / 0 / 0 | 3.494 % | equal (ledger 263,713,672, executor 263,713,672) | depth off on 3.4936 % of 29454 matching pixels (1029), above 0.1000 % |
| chromium-swiftshader / webgl2 / wgpu | town-centre-oblique | FAIL | 0.134 % | 0.000 % | 0 / 0 / 0 | 0.157 % | equal (ledger 254,974,360, executor 254,974,360) | idDiff 0.1337 % (77 pixels) is above 0.1000 %; depth off on 0.1568 % of 46566 matching pixels (73), above 0.1000 % |
| chromium-swiftshader / webgl2 / wgpu | bridge-west-eye | FAIL | 0.184 % | 0.002 % | 0 / 0 / 0 | 0.060 % | equal (ledger 254,551,912, executor 254,551,912) | idDiff 0.1840 % (106 pixels) is above 0.1000 %; interiorDiff 0.0017 % (1 pixels) is above 0.0000 % |
| chromium-swiftshader / webgl2 / wgpu | bridge-west-oblique | FAIL | 0.245 % | 0.002 % | 0 / 0 / 0 | 0.086 % | equal (ledger 255,540,088, executor 255,540,088) | idDiff 0.2448 % (141 pixels) is above 0.1000 %; interiorDiff 0.0017 % (1 pixels) is above 0.0000 % |
| chromium-swiftshader / webgl2 / wgpu | cliff-top-eye | FAIL | 0.155 % | 0.003 % | 0 / 0 / 0 | 0.480 % | equal (ledger 222,015,240, executor 222,015,240) | idDiff 0.1545 % (89 pixels) is above 0.1000 %; interiorDiff 0.0035 % (2 pixels) is above 0.0000 %; depth off on 0.4796 % of 28355 matching pixels (136), above 0.1000 % |
| chromium-swiftshader / webgl2 / wgpu | cliff-top-oblique | FAIL | 0.299 % | 0.000 % | 0 / 0 / 0 | 0.168 % | equal (ledger 221,732,904, executor 221,732,904) | idDiff 0.2986 % (172 pixels) is above 0.1000 %; depth off on 0.1678 % of 49472 matching pixels (83), above 0.1000 % |
| chromium-swiftshader / webgl2 / wgpu | far-corner-eye | FAIL | 0.031 % | 0.000 % | 0 / 0 / 0 | 0.344 % | equal (ledger 150,805,604, executor 150,805,604) | depth off on 0.3443 % of 37175 matching pixels (128), above 0.1000 % |
| chromium-swiftshader / webgl2 / wgpu | far-corner-oblique | FAIL | 0.102 % | 0.000 % | 0 / 0 / 0 | 0.161 % | equal (ledger 98,402,584, executor 98,402,584) | idDiff 0.1024 % (59 pixels) is above 0.1000 %; depth off on 0.1613 % of 53923 matching pixels (87), above 0.1000 % |
| chromium-swiftshader / webgl2 / wgpu | rural-fast-25 | FAIL | 0.036 % | 0.000 % | 0 / 0 / 0 | 0.236 % | equal (ledger 245,664,528, executor 245,664,528) | depth off on 0.2365 % of 38061 matching pixels (90), above 0.1000 % |
| chromium-swiftshader / webgl2 / wgpu | rural-fast-50 | FAIL | 0.059 % | 0.002 % | 0 / 0 / 0 | 0.713 % | equal (ledger 271,535,632, executor 271,535,632) | interiorDiff 0.0017 % (1 pixels) is above 0.0000 %; depth off on 0.7133 % of 32665 matching pixels (233), above 0.1000 % |
| chromium-swiftshader / webgl2 / wgpu | rural-fast-75 | FAIL | 0.092 % | 0.000 % | 0 / 0 / 0 | 1.724 % | equal (ledger 243,952,388, executor 243,952,388) | depth off on 1.7239 % of 37357 matching pixels (644), above 0.1000 % |

## Memory per executor and configuration (settled route)

Per pass. Ledger peak: the largest ledger total after any tick (exact; the ceiling is 838,860,800 B). It varies with in-flight timing from run to run: it is reported as observed. Content high water: the executor's largest `meshGpu + textureGpu - textureVariantGpu` after any tick. meshCpu, textureCpu (retained copies), wasmMemory and the reconcile (the ledger's kept bytes against the executor's own counters, in bytes) are read at the end of the pass. Ticks refused at the ceiling: ticks that met a refusal, not the resources that could not start. Release: what `releaseAll` left after the last pass, and the WebAssembly memory read after it (a WebAssembly memory never shrinks: it is the page's high-water mark, not what the kernel holds).

| cell | pass | ledger peak | content high water | meshCpu | textureCpu | wasmMemory | reconcile at the end | ticks refused at the ceiling | release |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: | --- |
| chrome-gpu / webgl2 / poof | 1 | 309,087,536 B (294.8 MiB) | 254,723,892 B (242.9 MiB) | 0 B | 0 B | unmeasured | equal (ledger 237,090,328, executor 237,090,328) | 0 |  |
| chrome-gpu / webgl2 / poof | 2 | 316,569,911 B (301.9 MiB) | 254,723,892 B (242.9 MiB) | 0 B | 0 B | unmeasured | equal (ledger 237,090,328, executor 237,090,328) | 0 | zero; wasmMemory after unmeasured |
| chrome-gpu / webgl2 / poof | ratio | high water last pass over first: 1 | | | | | | | |
| chrome-gpu / webgl2 / playcanvas | 1 | 576,724,616 B (550.0 MiB) | 254,723,892 B (242.9 MiB) | 30,306,744 B | 206,783,584 B | unmeasured | equal (ledger 474,180,656, executor 474,180,656, wrap variants 0) | 0 |  |
| chrome-gpu / webgl2 / playcanvas | 2 | 586,024,175 B (558.9 MiB) | 254,723,892 B (242.9 MiB) | 30,306,744 B | 206,783,584 B | unmeasured | equal (ledger 474,180,656, executor 474,180,656, wrap variants 0) | 0 | zero; wasmMemory after unmeasured |
| chrome-gpu / webgl2 / playcanvas | ratio | high water last pass over first: 1 | | | | | | | |
| chrome-gpu / webgl2 / playcanvas (release-sources) | 1 | 347,321,496 B (331.2 MiB) | 254,723,892 B (242.9 MiB) | 30,306,744 B | 0 B | unmeasured | equal (ledger 267,397,072, executor 267,397,072, wrap variants 0) | 0 |  |
| chrome-gpu / webgl2 / playcanvas (release-sources) | 2 | 354,803,871 B (338.4 MiB) | 254,723,892 B (242.9 MiB) | 30,306,744 B | 0 B | unmeasured | equal (ledger 267,397,072, executor 267,397,072, wrap variants 0) | 0 | zero; wasmMemory after unmeasured |
| chrome-gpu / webgl2 / playcanvas (release-sources) | ratio | high water last pass over first: 1 | | | | | | | |
| chrome-gpu / webgl2 / wgpu | 1 | 309,087,536 B (294.8 MiB) | 254,723,892 B (242.9 MiB) | 0 B | 0 B | 29,556,736 B | equal (ledger 237,090,328, executor 237,090,328) | 0 |  |
| chrome-gpu / webgl2 / wgpu | 2 | 316,569,911 B (301.9 MiB) | 254,723,892 B (242.9 MiB) | 0 B | 0 B | 29,556,736 B | equal (ledger 237,090,328, executor 237,090,328) | 0 | zero; wasmMemory after 29,556,736 B |
| chrome-gpu / webgl2 / wgpu | ratio | high water last pass over first: 1 | | | | | | | |
| chrome-gpu / webgpu / poof | 1 | 309,087,536 B (294.8 MiB) | 254,723,892 B (242.9 MiB) | 0 B | 0 B | unmeasured | equal (ledger 237,090,328, executor 237,090,328) | 0 |  |
| chrome-gpu / webgpu / poof | 2 | 316,569,911 B (301.9 MiB) | 254,723,892 B (242.9 MiB) | 0 B | 0 B | unmeasured | equal (ledger 237,090,328, executor 237,090,328) | 0 | zero; wasmMemory after unmeasured |
| chrome-gpu / webgpu / poof | ratio | high water last pass over first: 1 | | | | | | | |
| chrome-gpu / webgpu / playcanvas | 1 | 576,724,616 B (550.0 MiB) | 254,723,892 B (242.9 MiB) | 30,306,744 B | 206,783,584 B | unmeasured | equal (ledger 474,180,656, executor 474,180,656, wrap variants 0) | 0 |  |
| chrome-gpu / webgpu / playcanvas | 2 | 586,024,175 B (558.9 MiB) | 254,723,892 B (242.9 MiB) | 30,306,744 B | 206,783,584 B | unmeasured | equal (ledger 474,180,656, executor 474,180,656, wrap variants 0) | 0 | zero; wasmMemory after unmeasured |
| chrome-gpu / webgpu / playcanvas | ratio | high water last pass over first: 1 | | | | | | | |
| chrome-gpu / webgpu / playcanvas (release-sources) | 1 | 347,321,496 B (331.2 MiB) | 254,723,892 B (242.9 MiB) | 30,306,744 B | 0 B | unmeasured | equal (ledger 267,397,072, executor 267,397,072, wrap variants 0) | 0 |  |
| chrome-gpu / webgpu / playcanvas (release-sources) | 2 | 354,803,871 B (338.4 MiB) | 254,723,892 B (242.9 MiB) | 30,306,744 B | 0 B | unmeasured | equal (ledger 267,397,072, executor 267,397,072, wrap variants 0) | 0 | zero; wasmMemory after unmeasured |
| chrome-gpu / webgpu / playcanvas (release-sources) | ratio | high water last pass over first: 1 | | | | | | | |
| chrome-gpu / webgpu / wgpu | 1 | 309,087,536 B (294.8 MiB) | 254,723,892 B (242.9 MiB) | 0 B | 0 B | 14,614,528 B | equal (ledger 237,090,328, executor 237,090,328) | 0 |  |
| chrome-gpu / webgpu / wgpu | 2 | 316,569,911 B (301.9 MiB) | 254,723,892 B (242.9 MiB) | 0 B | 0 B | 14,614,528 B | equal (ledger 237,090,328, executor 237,090,328) | 0 | zero; wasmMemory after 14,614,528 B |
| chrome-gpu / webgpu / wgpu | ratio | high water last pass over first: 1 | | | | | | | |
| firefox / webgl2 / poof | 1 | 309,087,536 B (294.8 MiB) | 254,723,892 B (242.9 MiB) | 0 B | 0 B | unmeasured | equal (ledger 237,090,328, executor 237,090,328) | 0 |  |
| firefox / webgl2 / poof | 2 | 316,569,911 B (301.9 MiB) | 254,723,892 B (242.9 MiB) | 0 B | 0 B | unmeasured | equal (ledger 237,090,328, executor 237,090,328) | 0 | zero; wasmMemory after unmeasured |
| firefox / webgl2 / poof | ratio | high water last pass over first: 1 | | | | | | | |
| firefox / webgl2 / playcanvas | 1 | 576,724,616 B (550.0 MiB) | 254,723,892 B (242.9 MiB) | 30,306,744 B | 206,783,584 B | unmeasured | equal (ledger 474,180,656, executor 474,180,656, wrap variants 0) | 0 |  |
| firefox / webgl2 / playcanvas | 2 | 586,024,175 B (558.9 MiB) | 254,723,892 B (242.9 MiB) | 30,306,744 B | 206,783,584 B | unmeasured | equal (ledger 474,180,656, executor 474,180,656, wrap variants 0) | 0 | zero; wasmMemory after unmeasured |
| firefox / webgl2 / playcanvas | ratio | high water last pass over first: 1 | | | | | | | |
| firefox / webgl2 / wgpu | 1 | 309,087,536 B (294.8 MiB) | 254,723,892 B (242.9 MiB) | 0 B | 0 B | 25,100,288 B | equal (ledger 237,090,328, executor 237,090,328) | 0 |  |
| firefox / webgl2 / wgpu | 2 | 316,569,911 B (301.9 MiB) | 254,723,892 B (242.9 MiB) | 0 B | 0 B | 25,100,288 B | equal (ledger 237,090,328, executor 237,090,328) | 0 | zero; wasmMemory after 25,100,288 B |
| firefox / webgl2 / wgpu | ratio | high water last pass over first: 1 | | | | | | | |
| firefox / webgpu / poof | 1 | 309,087,536 B (294.8 MiB) | 254,723,892 B (242.9 MiB) | 0 B | 0 B | unmeasured | equal (ledger 237,090,328, executor 237,090,328) | 0 |  |
| firefox / webgpu / poof | 2 | 316,569,911 B (301.9 MiB) | 254,723,892 B (242.9 MiB) | 0 B | 0 B | unmeasured | equal (ledger 237,090,328, executor 237,090,328) | 0 | zero; wasmMemory after unmeasured |
| firefox / webgpu / poof | ratio | high water last pass over first: 1 | | | | | | | |
| firefox / webgpu / playcanvas | 1 | 576,724,616 B (550.0 MiB) | 254,723,892 B (242.9 MiB) | 30,306,744 B | 206,783,584 B | unmeasured | equal (ledger 474,180,656, executor 474,180,656, wrap variants 0) | 0 |  |
| firefox / webgpu / playcanvas | 2 | 586,024,175 B (558.9 MiB) | 254,723,892 B (242.9 MiB) | 30,306,744 B | 206,783,584 B | unmeasured | equal (ledger 474,180,656, executor 474,180,656, wrap variants 0) | 0 | zero; wasmMemory after unmeasured |
| firefox / webgpu / playcanvas | ratio | high water last pass over first: 1 | | | | | | | |
| firefox / webgpu / wgpu | 1 | 309,087,536 B (294.8 MiB) | 254,723,892 B (242.9 MiB) | 0 B | 0 B | 13,107,200 B | equal (ledger 237,090,328, executor 237,090,328) | 0 |  |
| firefox / webgpu / wgpu | 2 | 316,569,911 B (301.9 MiB) | 254,723,892 B (242.9 MiB) | 0 B | 0 B | 13,107,200 B | equal (ledger 237,090,328, executor 237,090,328) | 0 | zero; wasmMemory after 13,107,200 B |
| firefox / webgpu / wgpu | ratio | high water last pass over first: 1 | | | | | | | |

Ledger peak by class (bytes; a lower bound per class: sampled after each tick, so a hold made and dropped between ticks is missed):

| cell | pass | compressed | scratch | decoded | gpu | cpuRetained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| chrome-gpu / webgl2 / poof | 1 | 14,662,416 | 11,757,312 | 0 | 254,723,892 | 0 |
| chrome-gpu / webgl2 / poof | 2 | 14,662,416 | 11,757,312 | 0 | 254,723,892 | 0 |
| chrome-gpu / webgl2 / playcanvas | 1 | 14,537,776 | 11,757,312 | 0 | 254,723,892 | 254,723,892 |
| chrome-gpu / webgl2 / playcanvas | 2 | 14,662,416 | 11,757,312 | 0 | 254,723,892 | 254,723,892 |
| chrome-gpu / webgl2 / playcanvas (release-sources) | 1 | 14,662,416 | 11,757,312 | 0 | 254,723,892 | 39,169,524 |
| chrome-gpu / webgl2 / playcanvas (release-sources) | 2 | 14,662,416 | 11,757,312 | 0 | 254,723,892 | 39,169,524 |
| chrome-gpu / webgl2 / wgpu | 1 | 14,537,776 | 11,757,312 | 0 | 254,723,892 | 0 |
| chrome-gpu / webgl2 / wgpu | 2 | 14,662,416 | 11,757,312 | 0 | 254,723,892 | 0 |
| chrome-gpu / webgpu / poof | 1 | 14,662,416 | 11,757,312 | 5,067,984 | 254,723,892 | 0 |
| chrome-gpu / webgpu / poof | 2 | 14,662,416 | 11,757,312 | 4,743,808 | 254,723,892 | 0 |
| chrome-gpu / webgpu / playcanvas | 1 | 14,662,416 | 11,757,312 | 4,590,400 | 254,723,892 | 254,723,892 |
| chrome-gpu / webgpu / playcanvas | 2 | 14,662,416 | 11,757,312 | 4,590,400 | 254,723,892 | 254,723,892 |
| chrome-gpu / webgpu / playcanvas (release-sources) | 1 | 14,662,416 | 11,757,312 | 5,708,940 | 254,723,892 | 39,169,524 |
| chrome-gpu / webgpu / playcanvas (release-sources) | 2 | 14,799,865 | 11,757,312 | 4,888,624 | 254,723,892 | 39,169,524 |
| chrome-gpu / webgpu / wgpu | 1 | 14,662,416 | 11,757,312 | 4,746,772 | 254,723,892 | 0 |
| chrome-gpu / webgpu / wgpu | 2 | 14,662,416 | 11,757,312 | 4,834,180 | 254,723,892 | 0 |
| firefox / webgl2 / poof | 1 | 14,662,416 | 11,757,312 | 0 | 254,723,892 | 0 |
| firefox / webgl2 / poof | 2 | 14,471,237 | 11,757,312 | 0 | 254,723,892 | 0 |
| firefox / webgl2 / playcanvas | 1 | 14,296,724 | 11,757,312 | 0 | 254,723,892 | 254,723,892 |
| firefox / webgl2 / playcanvas | 2 | 14,445,480 | 11,757,312 | 0 | 254,723,892 | 254,723,892 |
| firefox / webgl2 / wgpu | 1 | 14,471,237 | 11,757,312 | 0 | 254,723,892 | 0 |
| firefox / webgl2 / wgpu | 2 | 14,601,880 | 11,757,312 | 0 | 254,723,892 | 0 |
| firefox / webgpu / poof | 1 | 14,662,416 | 11,757,312 | 4,746,772 | 254,723,892 | 0 |
| firefox / webgpu / poof | 2 | 14,662,416 | 11,757,312 | 2,954,064 | 254,723,892 | 0 |
| firefox / webgpu / playcanvas | 1 | 14,512,434 | 11,757,312 | 4,659,364 | 254,723,892 | 254,723,892 |
| firefox / webgpu / playcanvas | 2 | 14,601,880 | 11,757,312 | 4,481,376 | 254,723,892 | 254,723,892 |
| firefox / webgpu / wgpu | 1 | 14,601,880 | 11,757,312 | 4,615,636 | 254,723,892 | 0 |
| firefox / webgpu / wgpu | 2 | 14,601,880 | 11,757,312 | 4,764,396 | 254,723,892 | 0 |

## The three boundaries (plan decision D2), per settled pass

Two kinds of time, never to be compared with each other. WORK is measured where the work runs, with no waiting in it: decode work inside the decode worker (it travels back in the decode's reply), delivery in the spine, and the host page's fetch and sha256 work in the host page (next table, per page). LATENCY is request to answer as the frame sees it, so it holds the wait on the pages' event loops and in the one decode worker's queue; latencies of concurrent requests overlap, so their sums exceed the pass's wall time.

(a) fetch latency: every chunk request from the frame's request to the verified bytes handled in the frame. Decode latency: every successful decode from its call to its answer (worker round trip and queue included). Decode work: the same decodes' own time in the worker (inflate, transcode, mesh decode). (b) delivery: the spine's assembly of resource batches (work); batch copy and staged bytes: the executor's `lastBatchCopyBytes` / `lastBatchStagedBytes` summed over accepted batches (only the WebAssembly kernel reports them). (c) applyResources: wall time of every `applyResources` call (also the executor-side part of (b), and what the executor awaits before it answers); it ends before the GPU finishes its asynchronous upload. applyWorld: wall time of world batches.

| cell | pass | pass wall time | (a) fetch LATENCY | requests / bytes | (a) decode LATENCY | (a) decode WORK | (b) delivery | (b) batch copy bytes | (b) staged bytes | (c) applyResources | batches / upload bytes | (c) applyWorld |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| chrome-gpu / webgl2 / poof | 1 | 117.4 s | 279,138 ms | 8,142 / 3,181,231,436 B | 473,087 ms | 53,808 ms | 1,074 ms | unmeasured | unmeasured | 5,532 ms | 8,239 / 3,727,891,800 B | 117 ms (833 batches) |
| chrome-gpu / webgl2 / poof | 2 | 126.5 s | 314,948 ms | 8,043 / 3,161,167,986 B | 500,115 ms | 55,221 ms | 1,105 ms | unmeasured | unmeasured | 5,976 ms | 8,142 / 3,691,104,564 B | 116 ms (780 batches) |
| chrome-gpu / webgl2 / playcanvas | 1 | 115.9 s | 273,961 ms | 8,142 / 3,181,231,436 B | 460,324 ms | 51,938 ms | 1,025 ms | unmeasured | unmeasured | 6,610 ms | 8,239 / 3,727,891,800 B | 112 ms (833 batches) |
| chrome-gpu / webgl2 / playcanvas | 2 | 120.9 s | 292,957 ms | 8,043 / 3,161,167,986 B | 477,574 ms | 52,143 ms | 989 ms | unmeasured | unmeasured | 6,633 ms | 8,142 / 3,691,104,564 B | 100 ms (780 batches) |
| chrome-gpu / webgl2 / playcanvas (release-sources) | 1 | 114.9 s | 266,361 ms | 8,142 / 3,181,231,436 B | 464,435 ms | 52,759 ms | 1,012 ms | unmeasured | unmeasured | 6,038 ms | 8,239 / 3,727,891,800 B | 108 ms (833 batches) |
| chrome-gpu / webgl2 / playcanvas (release-sources) | 2 | 141.8 s | 353,433 ms | 8,043 / 3,161,167,986 B | 550,780 ms | 59,317 ms | 1,165 ms | unmeasured | unmeasured | 7,743 ms | 8,142 / 3,691,104,564 B | 118 ms (780 batches) |
| chrome-gpu / webgl2 / wgpu | 1 | 143.4 s | 349,516 ms | 8,142 / 3,181,231,436 B | 576,004 ms | 64,684 ms | 1,307 ms | 3,728,724,824 B | 3,727,893,768 B | 4,660 ms | 8,239 / 3,727,891,800 B | 173 ms (833 batches) |
| chrome-gpu / webgl2 / wgpu | 2 | 115.6 s | 271,760 ms | 8,043 / 3,161,167,986 B | 474,081 ms | 53,216 ms | 1,013 ms | 3,691,940,096 B | 3,691,105,668 B | 4,008 ms | 8,142 / 3,691,104,564 B | 136 ms (780 batches) |
| chrome-gpu / webgpu / poof | 1 | 106.4 s | 147,163 ms | 8,142 / 3,181,231,436 B | 429,763 ms | 65,368 ms | 858 ms | unmeasured | unmeasured | 5,491 ms | 4,736 / 3,727,891,800 B | 130 ms (751 batches) |
| chrome-gpu / webgpu / poof | 2 | 105.0 s | 143,661 ms | 8,043 / 3,161,167,986 B | 412,898 ms | 62,292 ms | 861 ms | unmeasured | unmeasured | 5,505 ms | 4,669 / 3,691,104,564 B | 115 ms (708 batches) |
| chrome-gpu / webgpu / playcanvas | 1 | 83.1 s | 109,958 ms | 8,142 / 3,181,231,436 B | 338,348 ms | 52,443 ms | 631 ms | unmeasured | unmeasured | 5,833 ms | 4,740 / 3,727,891,800 B | 103 ms (752 batches) |
| chrome-gpu / webgpu / playcanvas | 2 | 85.6 s | 110,188 ms | 8,043 / 3,161,167,986 B | 346,926 ms | 53,183 ms | 634 ms | unmeasured | unmeasured | 5,820 ms | 4,674 / 3,691,104,564 B | 101 ms (714 batches) |
| chrome-gpu / webgpu / playcanvas (release-sources) | 1 | 81.3 s | 108,113 ms | 8,142 / 3,181,231,436 B | 333,572 ms | 51,663 ms | 622 ms | unmeasured | unmeasured | 5,071 ms | 4,757 / 3,727,891,800 B | 103 ms (751 batches) |
| chrome-gpu / webgpu / playcanvas (release-sources) | 2 | 84.6 s | 111,006 ms | 8,043 / 3,161,167,986 B | 338,861 ms | 52,149 ms | 633 ms | unmeasured | unmeasured | 5,355 ms | 4,666 / 3,691,104,564 B | 95 ms (707 batches) |
| chrome-gpu / webgpu / wgpu | 1 | 80.9 s | 107,516 ms | 8,142 / 3,181,231,436 B | 332,363 ms | 51,934 ms | 620 ms | 3,728,682,620 B | 0 B | 6,611 ms | 4,722 / 3,727,891,800 B | 129 ms (748 batches) |
| chrome-gpu / webgpu / wgpu | 2 | 94.6 s | 125,682 ms | 8,043 / 3,161,167,986 B | 374,203 ms | 57,969 ms | 723 ms | 3,691,897,772 B | 0 B | 7,200 ms | 4,615 / 3,691,104,564 B | 150 ms (704 batches) |
| firefox / webgl2 / poof | 1 | 169.0 s | 659,039 ms | 8,142 / 3,181,231,436 B | 421,282 ms | 48,042 ms | 1,905 ms | unmeasured | unmeasured | 7,465 ms | 8,239 / 3,727,891,800 B | 157 ms (829 batches) |
| firefox / webgl2 / poof | 2 | 165.2 s | 637,606 ms | 8,043 / 3,161,167,986 B | 418,526 ms | 46,970 ms | 1,649 ms | unmeasured | unmeasured | 6,945 ms | 8,142 / 3,691,104,564 B | 138 ms (778 batches) |
| firefox / webgl2 / playcanvas | 1 | 200.4 s | 814,853 ms | 8,142 / 3,181,231,436 B | 455,309 ms | 52,156 ms | 2,084 ms | unmeasured | unmeasured | 11,375 ms | 8,239 / 3,727,891,800 B | 163 ms (828 batches) |
| firefox / webgl2 / playcanvas | 2 | 253.6 s | 1,069,983 ms | 8,043 / 3,161,167,986 B | 554,735 ms | 56,355 ms | 2,606 ms | unmeasured | unmeasured | 12,915 ms | 8,142 / 3,691,104,564 B | 190 ms (776 batches) |
| firefox / webgl2 / wgpu | 1 | 174.7 s | 693,355 ms | 8,142 / 3,181,231,436 B | 425,037 ms | 48,401 ms | 2,092 ms | 3,728,724,824 B | 3,727,893,768 B | 6,728 ms | 8,239 / 3,727,891,800 B | 159 ms (828 batches) |
| firefox / webgl2 / wgpu | 2 | 201.5 s | 818,060 ms | 8,043 / 3,161,167,986 B | 472,459 ms | 52,010 ms | 2,288 ms | 3,691,940,096 B | 3,691,105,668 B | 7,544 ms | 8,142 / 3,691,104,564 B | 183 ms (779 batches) |
| firefox / webgpu / poof | 1 | 137.3 s | 421,448 ms | 8,142 / 3,181,231,436 B | 308,389 ms | 48,801 ms | 1,400 ms | unmeasured | unmeasured | 9,513 ms | 6,036 / 3,727,891,800 B | 152 ms (762 batches) |
| firefox / webgpu / poof | 2 | 134.0 s | 404,680 ms | 8,043 / 3,161,167,986 B | 302,578 ms | 47,017 ms | 1,251 ms | unmeasured | unmeasured | 8,706 ms | 6,072 / 3,691,104,564 B | 129 ms (730 batches) |
| firefox / webgpu / playcanvas | 1 | 149.6 s | 473,883 ms | 8,142 / 3,181,231,436 B | 319,489 ms | 50,900 ms | 1,428 ms | unmeasured | unmeasured | 12,858 ms | 6,104 / 3,727,891,800 B | 159 ms (771 batches) |
| firefox / webgpu / playcanvas | 2 | 171.7 s | 576,838 ms | 8,043 / 3,161,167,986 B | 326,734 ms | 53,699 ms | 1,676 ms | unmeasured | unmeasured | 14,475 ms | 5,959 / 3,691,104,564 B | 188 ms (710 batches) |
| firefox / webgpu / wgpu | 1 | 133.1 s | 402,312 ms | 8,142 / 3,181,231,436 B | 306,203 ms | 48,415 ms | 1,284 ms | 3,728,698,628 B | 0 B | 11,762 ms | 6,056 / 3,727,891,800 B | 130 ms (764 batches) |
| firefox / webgpu / wgpu | 2 | 142.5 s | 445,287 ms | 8,043 / 3,161,167,986 B | 305,802 ms | 49,080 ms | 1,421 ms | 3,691,912,724 B | 0 B | 11,879 ms | 5,861 / 3,691,104,564 B | 131 ms (714 batches) |

The host page's work for the route page (every pass, the cold start and the reference files; measured in the host page and copied by the runner). Fetch work: each request from its `fetch` call to its body in hand (the browser's queueing for a socket, the server's read and the loopback transfer; requests overlap, so it still sums concurrent HTTP). Verify work: sha256 of what was fetched.

| cell | chunk requests / refused | chunk bytes | chunk fetch WORK | chunk verify WORK | documents: requests, fetch + verify | references: requests, fetch |
| --- | ---: | ---: | ---: | ---: | --- | --- |
| chrome-gpu / webgl2 / poof | 16,185 / 0 | 6,342,399,422 B | 66,714 ms | 4,875 ms | 124, 1,748 ms + 18 ms | 203, 852 ms |
| chrome-gpu / webgl2 / playcanvas | 16,185 / 0 | 6,342,399,422 B | 59,882 ms | 4,626 ms | 124, 1,814 ms + 20 ms | 203, 681 ms |
| chrome-gpu / webgl2 / playcanvas (release-sources) | 16,185 / 0 | 6,342,399,422 B | 66,154 ms | 4,852 ms | 124, 1,954 ms + 19 ms | 203, 681 ms |
| chrome-gpu / webgl2 / wgpu | 16,185 / 0 | 6,342,399,422 B | 68,360 ms | 4,968 ms | 124, 2,195 ms + 19 ms | 203, 653 ms |
| chrome-gpu / webgpu / poof | 16,185 / 0 | 6,342,399,422 B | 98,017 ms | 5,191 ms | 124, 2,048 ms + 20 ms | 203, 730 ms |
| chrome-gpu / webgpu / playcanvas | 16,185 / 0 | 6,342,399,422 B | 77,040 ms | 4,564 ms | 124, 1,855 ms + 19 ms | 203, 616 ms |
| chrome-gpu / webgpu / playcanvas (release-sources) | 16,185 / 0 | 6,342,399,422 B | 78,535 ms | 4,595 ms | 124, 2,145 ms + 18 ms | 203, 710 ms |
| chrome-gpu / webgpu / wgpu | 16,185 / 0 | 6,342,399,422 B | 82,791 ms | 4,734 ms | 124, 1,789 ms + 19 ms | 203, 608 ms |
| firefox / webgl2 / poof | 16,185 / 0 | 6,342,399,422 B | 751,843 ms | 283,122 ms | 124, 4,922 ms + 1,107 ms | 203, 755 ms |
| firefox / webgl2 / playcanvas | 16,185 / 0 | 6,342,399,422 B | 1,081,996 ms | 426,967 ms | 124, 4,737 ms + 804 ms | 203, 938 ms |
| firefox / webgl2 / wgpu | 16,185 / 0 | 6,342,399,422 B | 866,875 ms | 340,697 ms | 124, 3,516 ms + 439 ms | 203, 758 ms |
| firefox / webgpu / poof | 16,185 / 0 | 6,342,399,422 B | 399,546 ms | 302,957 ms | 124, 3,198 ms + 304 ms | 203, 806 ms |
| firefox / webgpu / playcanvas | 16,185 / 0 | 6,342,399,422 B | 504,046 ms | 386,926 ms | 124, 3,093 ms + 274 ms | 203, 784 ms |
| firefox / webgpu / wgpu | 16,185 / 0 | 6,342,399,422 B | 415,928 ms | 305,809 ms | 124, 2,807 ms + 325 ms | 203, 720 ms |

## Settled route, per pose (summary; every pose is in the JSON)

Reconciled: poses where the memory ledger's kept bytes equalled the executor's own counters after the settle (a pose where they differ fails). Reference index: the sha256 of the index.json the page read, which the phase check requires to be the runner's.

| cell | pass | poses passed | worst idDiff | draw hash equal | reconciled | coverage problems | ticks median / max | wall time | failing poses |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| chrome-gpu / webgl2 / poof | 1 | 101/101 | 0.021 % | 101/101 | 101/101 | 0 | 30 / 775 | 117.4 s | - |
| chrome-gpu / webgl2 / poof | 2 | 101/101 | 0.021 % | 101/101 | 101/101 | 0 | 30 / 639 | 126.5 s | - |
| chrome-gpu / webgl2 / poof | reference index | a4bb0c2dad2198d2b32aa4b3554693e08c3f0061c32bcbef76667156d12e46bd | | | | | | | |
| chrome-gpu / webgl2 / playcanvas | 1 | 101/101 | 0.021 % | 101/101 | 101/101 | 0 | 30 / 775 | 115.9 s | - |
| chrome-gpu / webgl2 / playcanvas | 2 | 101/101 | 0.021 % | 101/101 | 101/101 | 0 | 30 / 639 | 120.9 s | - |
| chrome-gpu / webgl2 / playcanvas | reference index | a4bb0c2dad2198d2b32aa4b3554693e08c3f0061c32bcbef76667156d12e46bd | | | | | | | |
| chrome-gpu / webgl2 / playcanvas (release-sources) | 1 | 101/101 | 0.021 % | 101/101 | 101/101 | 0 | 30 / 775 | 114.9 s | - |
| chrome-gpu / webgl2 / playcanvas (release-sources) | 2 | 101/101 | 0.021 % | 101/101 | 101/101 | 0 | 30 / 639 | 141.8 s | - |
| chrome-gpu / webgl2 / playcanvas (release-sources) | reference index | a4bb0c2dad2198d2b32aa4b3554693e08c3f0061c32bcbef76667156d12e46bd | | | | | | | |
| chrome-gpu / webgl2 / wgpu | 1 | 101/101 | 0.019 % | 101/101 | 101/101 | 0 | 30 / 775 | 143.4 s | - |
| chrome-gpu / webgl2 / wgpu | 2 | 101/101 | 0.019 % | 101/101 | 101/101 | 0 | 30 / 639 | 115.6 s | - |
| chrome-gpu / webgl2 / wgpu | reference index | a4bb0c2dad2198d2b32aa4b3554693e08c3f0061c32bcbef76667156d12e46bd | | | | | | | |
| chrome-gpu / webgpu / poof | 1 | 101/101 | 0.019 % | 101/101 | 101/101 | 0 | 26 / 424 | 106.4 s | - |
| chrome-gpu / webgpu / poof | 2 | 101/101 | 0.019 % | 101/101 | 101/101 | 0 | 26 / 330 | 105.0 s | - |
| chrome-gpu / webgpu / poof | reference index | a4bb0c2dad2198d2b32aa4b3554693e08c3f0061c32bcbef76667156d12e46bd | | | | | | | |
| chrome-gpu / webgpu / playcanvas | 1 | 101/101 | 0.019 % | 101/101 | 101/101 | 0 | 26 / 416 | 83.1 s | - |
| chrome-gpu / webgpu / playcanvas | 2 | 101/101 | 0.019 % | 101/101 | 101/101 | 0 | 26 / 332 | 85.6 s | - |
| chrome-gpu / webgpu / playcanvas | reference index | a4bb0c2dad2198d2b32aa4b3554693e08c3f0061c32bcbef76667156d12e46bd | | | | | | | |
| chrome-gpu / webgpu / playcanvas (release-sources) | 1 | 101/101 | 0.019 % | 101/101 | 101/101 | 0 | 26 / 419 | 81.3 s | - |
| chrome-gpu / webgpu / playcanvas (release-sources) | 2 | 101/101 | 0.019 % | 101/101 | 101/101 | 0 | 26 / 333 | 84.6 s | - |
| chrome-gpu / webgpu / playcanvas (release-sources) | reference index | a4bb0c2dad2198d2b32aa4b3554693e08c3f0061c32bcbef76667156d12e46bd | | | | | | | |
| chrome-gpu / webgpu / wgpu | 1 | 101/101 | 0.019 % | 101/101 | 101/101 | 0 | 26 / 413 | 80.9 s | - |
| chrome-gpu / webgpu / wgpu | 2 | 101/101 | 0.019 % | 101/101 | 101/101 | 0 | 26 / 332 | 94.6 s | - |
| chrome-gpu / webgpu / wgpu | reference index | a4bb0c2dad2198d2b32aa4b3554693e08c3f0061c32bcbef76667156d12e46bd | | | | | | | |
| firefox / webgl2 / poof | 1 | 101/101 | 0.021 % | 101/101 | 101/101 | 0 | 30 / 774 | 169.0 s | - |
| firefox / webgl2 / poof | 2 | 101/101 | 0.021 % | 101/101 | 101/101 | 0 | 30 / 639 | 165.2 s | - |
| firefox / webgl2 / poof | reference index | a4bb0c2dad2198d2b32aa4b3554693e08c3f0061c32bcbef76667156d12e46bd | | | | | | | |
| firefox / webgl2 / playcanvas | 1 | 101/101 | 0.021 % | 101/101 | 101/101 | 0 | 30 / 774 | 200.4 s | - |
| firefox / webgl2 / playcanvas | 2 | 101/101 | 0.021 % | 101/101 | 101/101 | 0 | 30 / 639 | 253.6 s | - |
| firefox / webgl2 / playcanvas | reference index | a4bb0c2dad2198d2b32aa4b3554693e08c3f0061c32bcbef76667156d12e46bd | | | | | | | |
| firefox / webgl2 / wgpu | 1 | 101/101 | 0.019 % | 101/101 | 101/101 | 0 | 30 / 774 | 174.7 s | - |
| firefox / webgl2 / wgpu | 2 | 101/101 | 0.019 % | 101/101 | 101/101 | 0 | 30 / 639 | 201.5 s | - |
| firefox / webgl2 / wgpu | reference index | a4bb0c2dad2198d2b32aa4b3554693e08c3f0061c32bcbef76667156d12e46bd | | | | | | | |
| firefox / webgpu / poof | 1 | 101/101 | 0.019 % | 101/101 | 101/101 | 0 | 25 / 530 | 137.3 s | - |
| firefox / webgpu / poof | 2 | 101/101 | 0.019 % | 101/101 | 101/101 | 0 | 25 / 468 | 134.0 s | - |
| firefox / webgpu / poof | reference index | a4bb0c2dad2198d2b32aa4b3554693e08c3f0061c32bcbef76667156d12e46bd | | | | | | | |
| firefox / webgpu / playcanvas | 1 | 101/101 | 0.019 % | 101/101 | 101/101 | 0 | 25 / 524 | 149.6 s | - |
| firefox / webgpu / playcanvas | 2 | 101/101 | 0.019 % | 101/101 | 101/101 | 0 | 24 / 442 | 171.7 s | - |
| firefox / webgpu / playcanvas | reference index | a4bb0c2dad2198d2b32aa4b3554693e08c3f0061c32bcbef76667156d12e46bd | | | | | | | |
| firefox / webgpu / wgpu | 1 | 101/101 | 0.019 % | 101/101 | 101/101 | 0 | 25 / 565 | 133.1 s | - |
| firefox / webgpu / wgpu | 2 | 101/101 | 0.019 % | 101/101 | 101/101 | 0 | 25 / 430 | 142.5 s | - |
| firefox / webgpu / wgpu | reference index | a4bb0c2dad2198d2b32aa4b3554693e08c3f0061c32bcbef76667156d12e46bd | | | | | | | |

## Late arrival

A step whose rule matched no request held nothing and fails the run; only a step the script marked skipped is exempt (its note says why).

| cell | step | ticks | cold ticks | matches | note |
| --- | --- | ---: | ---: | --- | --- |
| chrome-gpu / webgl2 / poof | settle-at-start | 268 | 6 | - | - |
| chrome-gpu / webgl2 / poof | late-detail | 231 | 0 | 378 | - |
| chrome-gpu / webgl2 / poof | shard-border | 78 | 0 | 1, 15 | refines shard (0, 1); the coarse terrain of cell (3, 7) is held 10 steps |
| chrome-gpu / webgl2 / poof | there-and-back | 13 | 0 | 6 | - |
| chrome-gpu / webgl2 / poof | refused-batch | 22 | 0 | - | - |
| chrome-gpu / webgl2 / poof | teleport | 138 | 0 | - | - |
| chrome-gpu / webgl2 / poof | (all) | 750 | | refused in step 1 | 0 problems; the release left nothing |
| chrome-gpu / webgl2 / playcanvas | settle-at-start | 276 | 7 | - | - |
| chrome-gpu / webgl2 / playcanvas | late-detail | 199 | 0 | 378 | - |
| chrome-gpu / webgl2 / playcanvas | shard-border | 52 | 0 | 1, 15 | refines shard (0, 1); the coarse terrain of cell (3, 7) is held 10 steps |
| chrome-gpu / webgl2 / playcanvas | there-and-back | 12 | 0 | 6 | - |
| chrome-gpu / webgl2 / playcanvas | refused-batch | 20 | 0 | - | - |
| chrome-gpu / webgl2 / playcanvas | teleport | 97 | 0 | - | - |
| chrome-gpu / webgl2 / playcanvas | (all) | 656 | | refused in step 1 | 0 problems; the release left nothing |
| chrome-gpu / webgl2 / wgpu | settle-at-start | 227 | 6 | - | - |
| chrome-gpu / webgl2 / wgpu | late-detail | 197 | 0 | 378 | - |
| chrome-gpu / webgl2 / wgpu | shard-border | 51 | 0 | 1, 15 | refines shard (0, 1); the coarse terrain of cell (3, 7) is held 10 steps |
| chrome-gpu / webgl2 / wgpu | there-and-back | 12 | 0 | 6 | - |
| chrome-gpu / webgl2 / wgpu | refused-batch | 19 | 0 | - | - |
| chrome-gpu / webgl2 / wgpu | teleport | 100 | 0 | - | - |
| chrome-gpu / webgl2 / wgpu | (all) | 606 | | refused in step 1 | 0 problems; the release left nothing |
| chrome-gpu / webgpu / poof | settle-at-start | 307 | 6 | - | - |
| chrome-gpu / webgpu / poof | late-detail | 317 | 0 | 378 | - |
| chrome-gpu / webgpu / poof | shard-border | 87 | 0 | 1, 15 | refines shard (0, 1); the coarse terrain of cell (3, 7) is held 10 steps |
| chrome-gpu / webgpu / poof | there-and-back | 14 | 0 | 6 | - |
| chrome-gpu / webgpu / poof | refused-batch | 23 | 0 | - | - |
| chrome-gpu / webgpu / poof | teleport | 142 | 0 | - | - |
| chrome-gpu / webgpu / poof | (all) | 890 | | refused in step 1 | 0 problems; the release left nothing |
| chrome-gpu / webgpu / playcanvas | settle-at-start | 302 | 6 | - | - |
| chrome-gpu / webgpu / playcanvas | late-detail | 318 | 0 | 378 | - |
| chrome-gpu / webgpu / playcanvas | shard-border | 84 | 0 | 1, 15 | refines shard (0, 1); the coarse terrain of cell (3, 7) is held 10 steps |
| chrome-gpu / webgpu / playcanvas | there-and-back | 14 | 0 | 6 | - |
| chrome-gpu / webgpu / playcanvas | refused-batch | 23 | 0 | - | - |
| chrome-gpu / webgpu / playcanvas | teleport | 141 | 0 | - | - |
| chrome-gpu / webgpu / playcanvas | (all) | 882 | | refused in step 1 | 0 problems; the release left nothing |
| chrome-gpu / webgpu / wgpu | settle-at-start | 291 | 7 | - | - |
| chrome-gpu / webgpu / wgpu | late-detail | 305 | 0 | 378 | - |
| chrome-gpu / webgpu / wgpu | shard-border | 76 | 0 | 1, 15 | refines shard (0, 1); the coarse terrain of cell (3, 7) is held 10 steps |
| chrome-gpu / webgpu / wgpu | there-and-back | 13 | 0 | 6 | - |
| chrome-gpu / webgpu / wgpu | refused-batch | 23 | 0 | - | - |
| chrome-gpu / webgpu / wgpu | teleport | 137 | 0 | - | - |
| chrome-gpu / webgpu / wgpu | (all) | 845 | | refused in step 1 | 0 problems; the release left nothing |
| firefox / webgl2 / poof | settle-at-start | 216 | 6 | - | - |
| firefox / webgl2 / poof | late-detail | 229 | 0 | 378 | - |
| firefox / webgl2 / poof | shard-border | 61 | 0 | 1, 15 | refines shard (0, 1); the coarse terrain of cell (3, 7) is held 10 steps |
| firefox / webgl2 / poof | there-and-back | 13 | 0 | 6 | - |
| firefox / webgl2 / poof | refused-batch | 15 | 0 | - | - |
| firefox / webgl2 / poof | teleport | 103 | 0 | - | - |
| firefox / webgl2 / poof | (all) | 637 | | refused in step 1 | 0 problems; the release left nothing |
| firefox / webgl2 / playcanvas | settle-at-start | 196 | 7 | - | - |
| firefox / webgl2 / playcanvas | late-detail | 196 | 0 | 378 | - |
| firefox / webgl2 / playcanvas | shard-border | 48 | 0 | 1, 15 | refines shard (0, 1); the coarse terrain of cell (3, 7) is held 10 steps |
| firefox / webgl2 / playcanvas | there-and-back | 11 | 0 | 6 | - |
| firefox / webgl2 / playcanvas | refused-batch | 18 | 0 | - | - |
| firefox / webgl2 / playcanvas | teleport | 97 | 0 | - | - |
| firefox / webgl2 / playcanvas | (all) | 566 | | refused in step 1 | 0 problems; the release left nothing |
| firefox / webgl2 / wgpu | settle-at-start | 243 | 8 | - | - |
| firefox / webgl2 / wgpu | late-detail | 198 | 0 | 378 | - |
| firefox / webgl2 / wgpu | shard-border | 50 | 0 | 1, 15 | refines shard (0, 1); the coarse terrain of cell (3, 7) is held 10 steps |
| firefox / webgl2 / wgpu | there-and-back | 11 | 0 | 6 | - |
| firefox / webgl2 / wgpu | refused-batch | 19 | 0 | - | - |
| firefox / webgl2 / wgpu | teleport | 116 | 0 | - | - |
| firefox / webgl2 / wgpu | (all) | 637 | | refused in step 1 | 0 problems; the release left nothing |
| firefox / webgpu / poof | settle-at-start | 233 | 5 | - | - |
| firefox / webgpu / poof | late-detail | 308 | 0 | 378 | - |
| firefox / webgpu / poof | shard-border | 74 | 0 | 1, 15 | refines shard (0, 1); the coarse terrain of cell (3, 7) is held 10 steps |
| firefox / webgpu / poof | there-and-back | 11 | 0 | 6 | - |
| firefox / webgpu / poof | refused-batch | 14 | 0 | - | - |
| firefox / webgpu / poof | teleport | 123 | 0 | - | - |
| firefox / webgpu / poof | (all) | 763 | | refused in step 1 | 0 problems; the release left nothing |
| firefox / webgpu / playcanvas | settle-at-start | 235 | 3 | - | - |
| firefox / webgpu / playcanvas | late-detail | 309 | 0 | 378 | - |
| firefox / webgpu / playcanvas | shard-border | 74 | 0 | 1, 15 | refines shard (0, 1); the coarse terrain of cell (3, 7) is held 10 steps |
| firefox / webgpu / playcanvas | there-and-back | 11 | 0 | 6 | - |
| firefox / webgpu / playcanvas | refused-batch | 14 | 0 | - | - |
| firefox / webgpu / playcanvas | teleport | 122 | 0 | - | - |
| firefox / webgpu / playcanvas | (all) | 765 | | refused in step 1 | 0 problems; the release left nothing |
| firefox / webgpu / wgpu | settle-at-start | 173 | 4 | - | - |
| firefox / webgpu / wgpu | late-detail | 191 | 0 | 378 | - |
| firefox / webgpu / wgpu | shard-border | 49 | 0 | 1, 15 | refines shard (0, 1); the coarse terrain of cell (3, 7) is held 10 steps |
| firefox / webgpu / wgpu | there-and-back | 10 | 0 | 6 | - |
| firefox / webgpu / wgpu | refused-batch | 14 | 0 | - | - |
| firefox / webgpu / wgpu | teleport | 86 | 0 | - | - |
| firefox / webgpu / wgpu | (all) | 523 | | refused in step 1 | 0 problems; the release left nothing |

## Timed traversal: one traversal per cell, fixed order, one machine (recorded, never a pass condition)

Each cell is one real-time traversal, in the run's fixed order, with no repeat and no cooldown, in one GPU process per browser: differences of a few percent between cells are not findings. The page answers `fail` when a frame was not drawn, when the executor reported a GPU error after a frame it had answered as drawn (late errors), or when animation frames stopped. A traversal from a page that was hidden on some frame is INVALID: a hidden page throttles animation frames.

Per-frame times: milliseconds of wall time on the page's thread, as p50 / p95 / p99 / max; none is CPU time and the GPU process's own time is in none. Tick wall: the awaited runtime tick, which is not one kind of work: it is the spine plus the upload wait. Upload wait: the tick's time inside the executor (`applyResources` and `applyWorld`: its uploads and GPU object creation, which differ per executor) INCLUDING what the executor waits for before it answers, on WebGPU its error scopes' answer from the GPU process, during which the browser may run other tasks, on WebGL2 the synchronous `getError`. Spine: tick wall minus upload wait, the runtime's own part of the tick (the same code for every executor), an upper bound on its CPU work. Plan: the frame plan. Render: the executor's `render` call alone. Refresh: the display's refresh interval measured over idle animation frames before the clock starts, and the clock's resolution.

| cell | valid | frames | metres | refresh interval (clock resolution) | tick wall | upload wait | spine | plan | render | tick wall + plan + render | harness reads | undrawn | late errors | render error | problems |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- |
| chrome-gpu / webgl2 / poof | yes | 10,852 | 6,449 / 6,449 | 16.7 ms (0.1 ms) | 11.4 / 18.5 / 23.9 / 52.9 | 0.4 / 2.7 / 4.3 / 38.3 | 10.5 / 16.9 / 21.3 / 36.9 | 1.4 / 2.7 / 3.5 / 9.9 | 1.8 / 3.3 / 7.3 / 117.4 | 14.9 / 23.5 / 29.2 / 131.8 | 1.1 / 1.9 / 2.4 / 7.6 | 0 | 0 | none | none |
| chrome-gpu / webgl2 / playcanvas | yes | 11,337 | 6,449 / 6,449 | 16.7 ms (0.1 ms) | 10 / 15.9 / 20.9 / 34.5 | 0.5 / 2.9 / 4.1 / 16.7 | 8.9 / 14.4 / 18.6 / 28.5 | 1.3 / 2.3 / 3.1 / 9 | 2 / 3.4 / 5.1 / 50.1 | 13.2 / 21.2 / 27.2 / 60.6 | 1.2 / 2.2 / 2.9 / 8.9 | 0 | 0 | none | none |
| chrome-gpu / webgl2 / wgpu | yes | 11,806 | 6,449 / 6,449 | 16.7 ms (0.1 ms) | 9.6 / 14.7 / 18.6 / 33.4 | 0.2 / 2.4 / 3 / 9.3 | 8.9 / 13.7 / 17.6 / 30.3 | 1.3 / 2.3 / 2.9 / 11.2 | 1.2 / 1.8 / 2.3 / 11.5 | 12.1 / 18.2 / 23.1 / 35.7 | 0.9 / 1.6 / 2.1 / 7.4 | 0 | 0 | none | none |
| chrome-gpu / webgpu / poof | yes | 11,515 | 6,449 / 6,449 | 16.7 ms (0.1 ms) | 10.2 / 16.6 / 21.6 / 41.6 | 0.5 / 2.1 / 3.8 / 14.9 | 9.5 / 15.5 / 19.7 / 34.1 | 1.3 / 2.7 / 3.6 / 10.7 | 0.6 / 1.3 / 1.9 / 9.2 | 12.2 / 20.1 / 26 / 49.2 | 1 / 1.8 / 2.4 / 11.6 | 0 | 0 | none | none |
| chrome-gpu / webgpu / playcanvas | yes | 11,679 | 6,449 / 6,449 | 16.7 ms (0.1 ms) | 9.8 / 15.9 / 21.4 / 34.7 | 0.6 / 2.7 / 6.8 / 14.6 | 8.9 / 13.8 / 18.1 / 34.7 | 1.4 / 2.4 / 3.1 / 9.4 | 1 / 1.7 / 2.2 / 15.6 | 12.2 / 19.3 / 25.5 / 39.4 | 1.1 / 2.1 / 2.9 / 7.7 | 0 | 0 | none | none |
| chrome-gpu / webgpu / wgpu | yes | 9,521 | 6,449 / 6,449 | 16.7 ms (0.1 ms) | 14.4 / 25.7 / 31.4 / 45.4 | 0.7 / 4.1 / 6.3 / 19.3 | 13.3 / 23.6 / 28.4 / 39.6 | 1.7 / 3.2 / 4.5 / 11.9 | 1 / 1.8 / 2.6 / 11.6 | 17.1 / 29.6 / 36.8 / 57 | 1.3 / 2.4 / 3.3 / 10 | 0 | 0 | none | none |
| firefox / webgl2 / poof | yes | 8,289 | 6,449 / 6,449 | 16.68 ms (1 ms) | 16 / 23 / 28 / 67 | 1 / 3 / 4 / 19 | 15 / 22 / 26 / 48 | 2 / 4 / 5 / 11 | 2 / 3 / 4 / 16 | 20 / 29 / 34 / 73 | 2 / 3 / 4 / 17 | 0 | 0 | none | none |
| firefox / webgl2 / playcanvas | yes | 7,781 | 6,449 / 6,449 | 16.68 ms (1 ms) | 16 / 23 / 28 / 43 | 1 / 3 / 5 / 12 | 15 / 21 / 26 / 39 | 2 / 4 / 6 / 10 | 3 / 5 / 7 / 117 | 21 / 30 / 37 / 134 | 3 / 4 / 6 / 12 | 0 | 0 | none | none |
| firefox / webgl2 / wgpu | yes | 7,762 | 6,449 / 6,449 | 16.68 ms (1 ms) | 16 / 31 / 42 / 100 | 0 / 4 / 5 / 18 | 15 / 30 / 41 / 97 | 2 / 5 / 7 / 21 | 2 / 3 / 5 / 27 | 20 / 38 / 51 / 117 | 2 / 4 / 6 / 15 | 0 | 0 | none | none |
| firefox / webgpu / poof | yes | 6,681 | 6,449 / 6,449 | 16.68 ms (1 ms) | 21 / 33 / 40 / 64 | 1 / 4 / 7 / 17 | 20 / 31 / 38 / 60 | 3 / 6 / 8 / 17 | 1 / 2 / 3 / 11 | 26 / 39 / 48 / 72 | 3 / 5 / 6 / 12 | 0 | 0 | none | none |
| firefox / webgpu / playcanvas | yes | 6,272 | 6,449 / 6,449 | 16.68 ms (1 ms) | 21 / 35 / 44 / 68 | 1 / 5 / 9 / 33 | 20 / 32 / 41 / 63 | 3 / 6 / 9 / 18 | 2 / 4 / 5 / 27 | 27 / 43 / 55 / 81 | 3 / 6 / 7 / 18 | 0 | 0 | none | none |
| firefox / webgpu / wgpu | yes | 7,195 | 6,449 / 6,449 | 16.68 ms (1 ms) | 20 / 31 / 37 / 53 | 1 / 5 / 10 / 23 | 19 / 28 / 33 / 49 | 3 / 5 / 7 / 16 | 1 / 2 / 3 / 6 | 24 / 37 / 43 / 58 | 2 / 4 / 5 / 9 | 0 | 0 | none | none |

Intervals between animation frames, quantised to the display's refresh interval: an interval lasts a whole number of refreshes, so these percentiles say how many refreshes frames took, not what the renderer cost (the desktop envelope's gates, p95 16.7 ms and p99 25 ms, are one refresh at 60 Hz: 16.7 against 16.9 ms is timer rounding). Share: the fraction of intervals that lasted one, two, and three or more refreshes. Slow frames: intervals over 100 ms, with the upload bytes and batches of the tick that filled them.

| cell | interval p50 / p95 / p99 / max (ms) | share at 1 / 2 / 3+ refreshes | slow frames |
| --- | ---: | ---: | --- |
| chrome-gpu / webgl2 / poof | 16.7 / 33.4 / 33.4 / 133.3 | 88.9 % / 10.9 % / 0.2 % | 1: 133 ms at 1 m (0 B, 0 batches) |
| chrome-gpu / webgl2 / playcanvas | 16.7 / 33.3 / 33.4 / 50.1 | 93.5 % / 6.4 % / 0.1 % | 0 |
| chrome-gpu / webgl2 / wgpu | 16.7 / 16.8 / 33.4 / 49.9 | 97.6 % / 2.4 % / 0.0 % | 0 |
| chrome-gpu / webgpu / poof | 16.7 / 16.9 / 33.4 / 66.9 | 95.4 % / 4.3 % / 0.3 % | 0 |
| chrome-gpu / webgpu / playcanvas | 16.7 / 16.8 / 33.4 / 66.8 | 96.9 % / 2.7 % / 0.4 % | 0 |
| chrome-gpu / webgpu / wgpu | 16.7 / 33.5 / 50.1 / 66.9 | 76.6 % / 20.4 % / 3.0 % | 0 |
| firefox / webgl2 / poof | 16.7 / 33.38 / 50.02 / 83.4 | 55.9 % / 42.4 % / 1.7 % | 0 |
| firefox / webgl2 / playcanvas | 33.32 / 33.38 / 50.04 / 133.38 | 47.8 % / 49.1 % / 3.0 % | 1: 133 ms at 0 m (0 B, 0 batches) |
| firefox / webgl2 / wgpu | 16.7 / 50.04 / 66.7 / 116.8 | 54.9 % / 36.4 % / 8.7 % | 6: 100 ms at 1,432 m (1,888 B, 1 batches); 117 ms at 1,501 m (83,424 B, 1 batches); 117 ms at 1,750 m (113,120 B, 1 batches) |
| firefox / webgpu / poof | 33.34 / 50.04 / 54.74 / 83.36 | 31.6 % / 55.4 % / 13.0 % | 0 |
| firefox / webgpu / playcanvas | 33.36 / 50.06 / 66.7 / 133.46 | 26.8 % / 55.3 % / 17.9 % | 1: 133 ms at 2 m (0 B, 0 batches) |
| firefox / webgpu / wgpu | 33.32 / 47.34 / 50.98 / 66.74 | 39.8 % / 51.6 % / 8.7 % | 0 |

Cells shown from a parent: terrain drawn coarser than the policy wants at that distance, gathered only on frames where the runtime counts such a cell or the tick reports a problem, so the counts are a lower bound (episodes; cell-frames summed; the runtime's own fallback count summed over every frame beside it). Nearest observed: the smallest ground distance from the camera to such a cell when it first showed, among the stretches gathered; the true nearest may be smaller. How far streaming lags the camera belongs to the decode path (the requests in flight wait for the decode workers; detail is last in the request order), not to the level policy.

| cell | requests in flight / decode workers | parent episodes / cell-frames | runtime fallback cell-frames | nearest observed parent cell (the true nearest may be smaller) | longest parent stretch |
| --- | ---: | ---: | ---: | ---: | --- |
| chrome-gpu / webgl2 / poof | 8 / 1 | 7,398 / 390,760 | 390,760 | 63 m | cell (19, 13) 385 frames from 159 m, wanted rank 3, shown 1 |
| chrome-gpu / webgl2 / playcanvas | 8 / 1 | 7,423 / 358,367 | 358,367 | 63 m | cell (17, 12) 371 frames from 145 m, wanted rank 3, shown 1 |
| chrome-gpu / webgl2 / wgpu | 8 / 1 | 7,446 / 311,586 | 311,586 | 63 m | cell (21, 12) 374 frames from 131 m, wanted rank 3, shown 1 |
| chrome-gpu / webgpu / poof | 8 / 1 | 7,443 / 298,226 | 298,226 | 63 m | cell (21, 10) 290 frames from 70 m, wanted rank 3, shown 2 |
| chrome-gpu / webgpu / playcanvas | 8 / 1 | 7,448 / 286,957 | 286,957 | 63 m | cell (21, 10) 274 frames from 70 m, wanted rank 3, shown 2 |
| chrome-gpu / webgpu / wgpu | 8 / 1 | 7,402 / 356,309 | 356,309 | 63 m | cell (17, 12) 308 frames from 145 m, wanted rank 3, shown 1 |
| firefox / webgl2 / poof | 8 / 1 | 7,255 / 420,648 | 420,648 | 63 m | cell (8, 21) 401 frames from 167 m, wanted rank 3, shown 1 |
| firefox / webgl2 / playcanvas | 8 / 1 | 7,216 / 420,305 | 420,305 | 62 m | cell (25, 12) 393 frames from 204 m, wanted rank 3, shown 1 |
| firefox / webgl2 / wgpu | 8 / 1 | 7,162 / 417,494 | 417,494 | 62 m | cell (10, 15) 386 frames from 199 m, wanted rank 3, shown 1 |
| firefox / webgpu / poof | 8 / 1 | 6,691 / 592,798 | 592,798 | 62 m | cell (8, 4) 490 frames from 291 m, wanted rank 3, shown 1 |
| firefox / webgpu / playcanvas | 8 / 1 | 6,684 / 578,828 | 578,828 | 62 m | cell (8, 4) 450 frames from 292 m, wanted rank 3, shown 1 |
| firefox / webgpu / wgpu | 8 / 1 | 6,786 / 605,411 | 605,411 | 63 m | cell (9, 1) 457 frames from 205 m, wanted rank 3, shown 1 |

## Envelopes (maxima over the timed traversal beside each envelope's ceiling)

Triangles and instances are counts; draw groups are the runtime's planned groups; draw calls are each executor's own count of its last colour pass and are not comparable across executors; ledger total in bytes. `not declared`: the envelope names no ceiling for that figure.

| cell | figure | max | desktop-reference-v1 | phone-floor-v1 |
| --- | --- | ---: | ---: | ---: |
| chrome-gpu / webgl2 / poof | residentTriangles | 6,205,372 | not declared | not declared |
| chrome-gpu / webgl2 / poof | submittedTriangles | 2,937,816 | not declared | 400,000 |
| chrome-gpu / webgl2 / poof | residentInstances | 6,080 | not declared | not declared |
| chrome-gpu / webgl2 / poof | submittedInstances | 2,771 | not declared | not declared |
| chrome-gpu / webgl2 / poof | drawGroups | 172 | not declared | not declared |
| chrome-gpu / webgl2 / poof | drawCalls | 172 | not declared | 160 |
| chrome-gpu / webgl2 / poof | ledgerTotal | 304,430,639 | 838,860,800 | 419,430,400 |
| chrome-gpu / webgl2 / playcanvas | residentTriangles | 6,269,884 | not declared | not declared |
| chrome-gpu / webgl2 / playcanvas | submittedTriangles | 2,937,432 | not declared | 400,000 |
| chrome-gpu / webgl2 / playcanvas | residentInstances | 6,080 | not declared | not declared |
| chrome-gpu / webgl2 / playcanvas | submittedInstances | 2,771 | not declared | not declared |
| chrome-gpu / webgl2 / playcanvas | drawGroups | 174 | not declared | not declared |
| chrome-gpu / webgl2 / playcanvas | drawCalls | 174 | not declared | 160 |
| chrome-gpu / webgl2 / playcanvas | ledgerTotal | 572,276,719 | 838,860,800 | 419,430,400 |
| chrome-gpu / webgl2 / wgpu | residentTriangles | 6,277,948 | not declared | not declared |
| chrome-gpu / webgl2 / wgpu | submittedTriangles | 2,937,432 | not declared | 400,000 |
| chrome-gpu / webgl2 / wgpu | residentInstances | 6,080 | not declared | not declared |
| chrome-gpu / webgl2 / wgpu | submittedInstances | 2,771 | not declared | not declared |
| chrome-gpu / webgl2 / wgpu | drawGroups | 177 | not declared | not declared |
| chrome-gpu / webgl2 / wgpu | drawCalls | 177 | not declared | 160 |
| chrome-gpu / webgl2 / wgpu | ledgerTotal | 310,089,243 | 838,860,800 | 419,430,400 |
| chrome-gpu / webgpu / poof | residentTriangles | 6,294,076 | not declared | not declared |
| chrome-gpu / webgpu / poof | submittedTriangles | 3,027,688 | not declared | 400,000 |
| chrome-gpu / webgpu / poof | residentInstances | 6,080 | not declared | not declared |
| chrome-gpu / webgpu / poof | submittedInstances | 2,771 | not declared | not declared |
| chrome-gpu / webgpu / poof | drawGroups | 174 | not declared | not declared |
| chrome-gpu / webgpu / poof | drawCalls | 174 | not declared | 160 |
| chrome-gpu / webgpu / poof | ledgerTotal | 316,441,855 | 838,860,800 | 419,430,400 |
| chrome-gpu / webgpu / playcanvas | residentTriangles | 6,294,076 | not declared | not declared |
| chrome-gpu / webgpu / playcanvas | submittedTriangles | 3,059,834 | not declared | 400,000 |
| chrome-gpu / webgpu / playcanvas | residentInstances | 6,080 | not declared | not declared |
| chrome-gpu / webgpu / playcanvas | submittedInstances | 2,771 | not declared | not declared |
| chrome-gpu / webgpu / playcanvas | drawGroups | 172 | not declared | not declared |
| chrome-gpu / webgpu / playcanvas | drawCalls | 172 | not declared | 160 |
| chrome-gpu / webgpu / playcanvas | ledgerTotal | 573,824,557 | 838,860,800 | 419,430,400 |
| chrome-gpu / webgpu / wgpu | residentTriangles | 6,269,884 | not declared | not declared |
| chrome-gpu / webgpu / wgpu | submittedTriangles | 2,905,176 | not declared | 400,000 |
| chrome-gpu / webgpu / wgpu | residentInstances | 6,080 | not declared | not declared |
| chrome-gpu / webgpu / wgpu | submittedInstances | 2,771 | not declared | not declared |
| chrome-gpu / webgpu / wgpu | drawGroups | 172 | not declared | not declared |
| chrome-gpu / webgpu / wgpu | drawCalls | 172 | not declared | 160 |
| chrome-gpu / webgpu / wgpu | ledgerTotal | 304,430,639 | 838,860,800 | 419,430,400 |
| firefox / webgl2 / poof | residentTriangles | 5,951,796 | not declared | not declared |
| firefox / webgl2 / poof | submittedTriangles | 2,926,196 | not declared | 400,000 |
| firefox / webgl2 / poof | residentInstances | 6,066 | not declared | not declared |
| firefox / webgl2 / poof | submittedInstances | 2,772 | not declared | not declared |
| firefox / webgl2 / poof | drawGroups | 172 | not declared | not declared |
| firefox / webgl2 / poof | drawCalls | 172 | not declared | 160 |
| firefox / webgl2 / poof | ledgerTotal | 294,829,750 | 838,860,800 | 419,430,400 |
| firefox / webgl2 / playcanvas | residentTriangles | 5,927,824 | not declared | not declared |
| firefox / webgl2 / playcanvas | submittedTriangles | 2,929,752 | not declared | 400,000 |
| firefox / webgl2 / playcanvas | residentInstances | 6,080 | not declared | not declared |
| firefox / webgl2 / playcanvas | submittedInstances | 2,772 | not declared | not declared |
| firefox / webgl2 / playcanvas | drawGroups | 172 | not declared | not declared |
| firefox / webgl2 / playcanvas | drawCalls | 172 | not declared | 160 |
| firefox / webgl2 / playcanvas | ledgerTotal | 552,751,774 | 838,860,800 | 419,430,400 |
| firefox / webgl2 / wgpu | residentTriangles | 5,932,854 | not declared | not declared |
| firefox / webgl2 / wgpu | submittedTriangles | 2,926,196 | not declared | 400,000 |
| firefox / webgl2 / wgpu | residentInstances | 6,080 | not declared | not declared |
| firefox / webgl2 / wgpu | submittedInstances | 2,771 | not declared | not declared |
| firefox / webgl2 / wgpu | drawGroups | 172 | not declared | not declared |
| firefox / webgl2 / wgpu | drawCalls | 172 | not declared | 160 |
| firefox / webgl2 / wgpu | ledgerTotal | 298,394,687 | 838,860,800 | 419,430,400 |
| firefox / webgpu / poof | residentTriangles | 5,579,654 | not declared | not declared |
| firefox / webgpu / poof | submittedTriangles | 2,685,420 | not declared | 400,000 |
| firefox / webgpu / poof | residentInstances | 5,933 | not declared | not declared |
| firefox / webgpu / poof | submittedInstances | 2,772 | not declared | not declared |
| firefox / webgpu / poof | drawGroups | 172 | not declared | not declared |
| firefox / webgpu / poof | drawCalls | 172 | not declared | 160 |
| firefox / webgpu / poof | ledgerTotal | 285,289,053 | 838,860,800 | 419,430,400 |
| firefox / webgpu / playcanvas | residentTriangles | 5,577,606 | not declared | not declared |
| firefox / webgpu / playcanvas | submittedTriangles | 2,689,428 | not declared | 400,000 |
| firefox / webgpu / playcanvas | residentInstances | 5,933 | not declared | not declared |
| firefox / webgpu / playcanvas | submittedInstances | 2,771 | not declared | not declared |
| firefox / webgpu / playcanvas | drawGroups | 172 | not declared | not declared |
| firefox / webgpu / playcanvas | drawCalls | 172 | not declared | 160 |
| firefox / webgpu / playcanvas | ledgerTotal | 482,333,110 | 838,860,800 | 419,430,400 |
| firefox / webgpu / wgpu | residentTriangles | 5,581,702 | not declared | not declared |
| firefox / webgpu / wgpu | submittedTriangles | 2,689,232 | not declared | 400,000 |
| firefox / webgpu / wgpu | residentInstances | 5,948 | not declared | not declared |
| firefox / webgpu / wgpu | submittedInstances | 2,770 | not declared | not declared |
| firefox / webgpu / wgpu | drawGroups | 172 | not declared | not declared |
| firefox / webgpu / wgpu | drawCalls | 172 | not declared | 160 |
| firefox / webgpu / wgpu | ledgerTotal | 294,829,750 | 838,860,800 | 419,430,400 |

## Known limits of the figures

- the ledger peak depends on in-flight timing and is reported per pass as observed (294.8 to 309 MiB over three Node runs of the trial world)
- compressed bytes are held when the fetch's bytes arrive, not before, so a fetch that fails adds nothing to wastedBytes; a request cancelled or failed after its bytes arrived adds what it held
- wastedBytes is memory a cancelled or failed request held at its release (compressed, scratch and decoded bytes), not bytes transferred in vain
- scratch is held as the estimate of the decode (a texture's largest level inflated, 0 for a mesh) from a fetch's arrival until its decode answers, never as bytes measured in the decoder; between requests held().scratch reads 0
- fetchLatencyMs and decodeLatencyMs are latencies (request to answer, with the wait on the pages' event loops and in the one decode worker's queue), summed over concurrent requests, so they exceed the elapsed time; they are not work
- decodeWorkMs (measured inside the decode worker) and the host page's fetchMs and verifyMs (measured in the host page, per page) are work; the host's fetchMs still sums overlapping HTTP requests and holds the browser's queueing for a socket
- applyResourcesMs ends when the executor returns; GPU uploads complete asynchronously after that and are in no figure
- refusedAtCeiling counts ticks that met a refusal at the ledger's ceiling, not the resources that could not start
- the reconcile compares the ledger's kept bytes with the executor's own counters; it does not see the catalog and shard documents, the decode worker's heaps, an executor's transient copies, render targets or instance buffers
- the timed table is one traversal per cell, in a fixed order, on one machine: no repeat, no cooldown between cells, one GPU process per browser
- the interval percentiles are quantised to the display's refresh interval: an interval lasts one, two or more refreshes, so a p95 of 16.7 against 16.9 ms is timer rounding, and a percentile flips when a few frames miss one refresh
- the per-frame times are wall time on the page's thread, not CPU time, and the GPU process's own time is in none of them; the tick's wall time is not one kind of work: it is the spine plus the upload wait
- upload wait is the executor's batch application inside the tick (applyResources and applyWorld: its uploads and GPU object creation, which differ per executor) including what it waits for before it answers: on WebGPU the error scopes' answer from the GPU process, during which the browser may run other tasks, on WebGL2 the synchronous getError after the batch
- spine is the tick's wall time minus the upload wait: the runtime's own part of the tick, the same code for every executor; as wall time it is an upper bound on the spine's CPU work
- the counts of cells shown from a parent are a lower bound: gathered only on frames where the runtime counts a cell drawn coarser than wanted or the tick reports a problem, and terrain only; the nearest such cell is the nearest observed, and the true nearest may be smaller
- how far streaming lags the camera belongs to the decode path (one decode worker behind the requests in flight, detail last in the request order), not to the level policy's radii, which only set the lead
- an executor keeps a late GPU error only until the next render is issued: it is read before each render and one frame after the last, so an error that arrives later than that is not seen
- drawCalls is each executor's own count of its last colour pass and is not comparable across executors
