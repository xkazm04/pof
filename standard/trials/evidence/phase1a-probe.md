# Phase 1a probe

- at: 2026-12-18T18:16:54.207Z
- commit: 748139d4c6ca00a69af3acc43d1092d16bc3b4ab
- machine: Windows_NT 10.0.26300 x64; cpu AMD Ryzen 7 7800X3D 8-Core Processor; gpu ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 (0x00002684) Direct3D11 vs_5_0 ps_5_0, D3D11)
- phase check: **pass** (0 blocking of 21 cells, 0 required missing)

| browser | api | cpu | playcanvas | poof | wgpu |
| --- | --- | --- | --- | --- | --- |
| chromium-swiftshader | cpu | pass | - | - | - |
| chromium-swiftshader | webgl2 | - | pass | pass | pass |
| chromium-swiftshader | webgpu | - | unsupported: navigator.gpu.requestAdapter returned no adapter | unsupported: navigator.gpu.requestAdapter returned no adapter | unsupported: wgpu found no webgpu adapter: No suitable graphics adapter found; noop not requested, vulkan not requested, metal not requested, dx12 not requested, gl not requested, webgpu found no adapters |
| chrome-gpu | cpu | pass | - | - | - |
| chrome-gpu | webgl2 | - | pass | pass | pass |
| chrome-gpu | webgpu | - | pass | pass | pass |
| firefox | cpu | pass | - | - | - |
| firefox | webgl2 | - | pass | pass | pass |
| firefox | webgpu | - | pass | pass | pass |

## Browsers

- chromium-swiftshader: 159.0.8154.6; WebGL renderer: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)
- chrome-gpu: 158.0.8127.108; WebGL renderer: ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 (0x00002684) Direct3D11 vs_5_0 ps_5_0, D3D11)
- firefox: 159.0; WebGL renderer: ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar (Firefox sanitises this string: it reports a generic model, not the real GPU)

## wgpu kernel

- served wasm (WebGPU and WebGL2 backends): 4372522 bytes raw, 756224 bytes Brotli-11
- sha256: cd187a22664b4e91b150d63e42fd58e461134bff8622bd6fae3d164175d19ba9
- WebGPU-only build: 616481 bytes raw, 101930 bytes Brotli-11 (a measurement only, never served)

## Presentation and conformance

ms is load-and-probe time (page load, init, the probe, the presentation check and the conformance sequence), not a benchmark.

| browser | api | executor | presentation | conformance | ms |
| --- | --- | --- | --- | --- | ---: |
| chromium-swiftshader | cpu | cpu | not-applicable | 11/11 | 11 |
| chromium-swiftshader | webgl2 | playcanvas | pass | 11/11 | 175 |
| chromium-swiftshader | webgl2 | poof | pass | 11/11 | 59 |
| chromium-swiftshader | webgl2 | wgpu | pass | 11/11 | 155 |
| chromium-swiftshader | webgpu | playcanvas | - | - | 17 |
| chromium-swiftshader | webgpu | poof | - | - | 15 |
| chromium-swiftshader | webgpu | wgpu | - | - | 35 |
| chrome-gpu | cpu | cpu | not-applicable | 11/11 | 12 |
| chrome-gpu | webgl2 | playcanvas | pass | 11/11 | 165 |
| chrome-gpu | webgl2 | poof | pass | 11/11 | 46 |
| chrome-gpu | webgl2 | wgpu | pass | 11/11 | 231 |
| chrome-gpu | webgpu | playcanvas | pass | 11/11 | 326 |
| chrome-gpu | webgpu | poof | pass | 11/11 | 255 |
| chrome-gpu | webgpu | wgpu | pass | 11/11 | 287 |
| firefox | cpu | cpu | not-applicable | 11/11 | 7 |
| firefox | webgl2 | playcanvas | pass | 11/11 | 247 |
| firefox | webgl2 | poof | pass | 11/11 | 160 |
| firefox | webgl2 | wgpu | pass | 11/11 | 228 |
| firefox | webgpu | playcanvas | pass | 11/11 | 966 |
| firefox | webgpu | poof | pass | 11/11 | 926 |
| firefox | webgpu | wgpu | pass | 11/11 | 957 |

## Memory (bytes)

Read from stats() after the destroy step and the render step. libraryGpu is a device-wide total tracked by an adopted library (PlayCanvas); it overlaps the other entries. A '-' is an entry the executor did not report: unmeasured, not zero.

| browser | api | executor | meshGpu | meshCpu | instanceGpu | instanceCpu | worldCpu | presentTargetsGpu | captureTargetsGpu | libraryGpu | wasmMemory |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| chromium-swiftshader | cpu | cpu | - | 72 | - | - | 1376256 | - | - | - | - |
| chromium-swiftshader | webgl2 | playcanvas | 60 | 60 | 11968 | 11968 | 1376256 | 262144 | 1572864 | 1626708 | - |
| chromium-swiftshader | webgl2 | poof | 72 | 0 | 9216 | 9216 | 1376256 | 262144 | 1048576 | - | - |
| chromium-swiftshader | webgl2 | wgpu | 72 | 0 | 9216 | 9216 | 10752 | 262144 | 1048576 | - | 3538944 |
| chrome-gpu | cpu | cpu | - | 72 | - | - | 1376256 | - | - | - | - |
| chrome-gpu | webgl2 | playcanvas | 60 | 60 | 11968 | 11968 | 1376256 | 262144 | 1572864 | 1626708 | - |
| chrome-gpu | webgl2 | poof | 72 | 0 | 9216 | 9216 | 1376256 | 262144 | 1048576 | - | - |
| chrome-gpu | webgl2 | wgpu | 72 | 0 | 9216 | 9216 | 10752 | 262144 | 1048576 | - | 3538944 |
| chrome-gpu | webgpu | playcanvas | 60 | 60 | 11968 | 11968 | 1376256 | 262144 | 1572864 | 2047836 | - |
| chrome-gpu | webgpu | poof | 72 | 0 | 9216 | 9216 | 1376256 | 262144 | 786432 | - | - |
| chrome-gpu | webgpu | wgpu | 72 | 0 | 9216 | 9216 | 10752 | 262144 | 1048576 | - | 3211264 |
| firefox | cpu | cpu | - | 72 | - | - | 1376256 | - | - | - | - |
| firefox | webgl2 | playcanvas | 60 | 60 | 11968 | 11968 | 1376256 | 262144 | 1572864 | 1626708 | - |
| firefox | webgl2 | poof | 72 | 0 | 9216 | 9216 | 1376256 | 262144 | 1048576 | - | - |
| firefox | webgl2 | wgpu | 72 | 0 | 9216 | 9216 | 10752 | 262144 | 1048576 | - | 3538944 |
| firefox | webgpu | playcanvas | 60 | 60 | 11968 | 11968 | 1376256 | 262144 | 1572864 | 2047836 | - |
| firefox | webgpu | poof | 72 | 0 | 9216 | 9216 | 1376256 | 262144 | 786432 | - | - |
| firefox | webgpu | wgpu | 72 | 0 | 9216 | 9216 | 10752 | 262144 | 1048576 | - | 3211264 |

## Not passing

- chromium-swiftshader / webgpu / playcanvas: unsupported: navigator.gpu.requestAdapter returned no adapter
- chromium-swiftshader / webgpu / poof: unsupported: navigator.gpu.requestAdapter returned no adapter
- chromium-swiftshader / webgpu / wgpu: unsupported: wgpu found no webgpu adapter: No suitable graphics adapter found; noop not requested, vulkan not requested, metal not requested, dx12 not requested, gl not requested, webgpu found no adapters

## Environment

| browser | isolation | origin | crossOriginIsolated | secureContext | workerSecureContext | sharedArrayBuffer | indexedDb | blobWorker | offscreenWebgl2InWorker | offscreenWebgpuInWorker | webgl2 | webgpu |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| chromium-swiftshader | none | null | false | true | false | no | error: SecurityError: Failed to execute 'open' on 'IDBFactory': acc | yes | yes | no (api-absent) | ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); parallel compile: no | no (no-adapter) |
| chromium-swiftshader | document-isolation-policy | null | true | true | false | yes | error: SecurityError: Failed to execute 'open' on 'IDBFactory': acc | yes | yes | no (api-absent) | ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); parallel compile: no | no (no-adapter) |
| chrome-gpu | none | null | false | true | false | no | error: SecurityError: Failed to execute 'open' on 'IDBFactory': acc | yes | yes | no (api-absent) | ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 (0x00002684) Direct3D11 vs_5_0 ps_5_0, D3D11); parallel compile: yes | nvidia / lovelace; features: atomic-vec2u-min-max, bgra8unorm-storage, clip-distances, core-features-and-limits, depth-clip-control, depth32float-stencil8, dual-source-blending, float32-blendable, float32-filterable, indirect-first-instance, primitive-index, rg11b10ufloat-renderable, shader-f16, subgroup-size-control, subgroups, texture-component-swizzle, texture-compression-bc, texture-compression-bc-sliced-3d, texture-compression-unaligned, texture-formats-tier1, texture-formats-tier2, timestamp-query |
| chrome-gpu | document-isolation-policy | null | true | true | false | yes | error: SecurityError: Failed to execute 'open' on 'IDBFactory': acc | yes | yes | no (api-absent) | ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 (0x00002684) Direct3D11 vs_5_0 ps_5_0, D3D11); parallel compile: yes | nvidia / lovelace; features: atomic-vec2u-min-max, bgra8unorm-storage, clip-distances, core-features-and-limits, depth-clip-control, depth32float-stencil8, dual-source-blending, float32-blendable, float32-filterable, indirect-first-instance, primitive-index, rg11b10ufloat-renderable, shader-f16, subgroup-size-control, subgroups, texture-component-swizzle, texture-compression-bc, texture-compression-bc-sliced-3d, texture-compression-unaligned, texture-formats-tier1, texture-formats-tier2, timestamp-query |
| firefox | none | null | false | true | true | no | error: SecurityError: IDBFactory.open: The operation is insecure | yes | yes | yes | ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar; parallel compile: no | ? / ?; features: bgra8unorm-storage, core-features-and-limits, depth-clip-control, depth32float-stencil8, dual-source-blending, float32-blendable, float32-filterable, indirect-first-instance, rg11b10ufloat-renderable, shader-f16, texture-compression-bc, texture-compression-bc-sliced-3d, timestamp-query |
| firefox | document-isolation-policy | null | false | true | true | no | error: SecurityError: IDBFactory.open: The operation is insecure | yes | yes | yes | ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar; parallel compile: no | ? / ?; features: bgra8unorm-storage, core-features-and-limits, depth-clip-control, depth32float-stencil8, dual-source-blending, float32-blendable, float32-filterable, indirect-first-instance, rg11b10ufloat-renderable, shader-f16, texture-compression-bc, texture-compression-bc-sliced-3d, timestamp-query |
