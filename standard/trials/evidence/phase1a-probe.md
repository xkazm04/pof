# Phase 1a probe

- at: 2026-12-18T16:09:32.664Z
- commit: e5f1cafbcba537ff8a3c5c7eddb1c2f6e693eb45
- machine: Windows_NT 10.0.26300 x64; cpu AMD Ryzen 7 7800X3D 8-Core Processor; gpu ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 (0x00002684) Direct3D11 vs_5_0 ps_5_0, D3D11)
- phase check: **pass** (0 blocking of 21 cells)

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

- chromium-swiftshader: 159.0.8154.6
- chrome-gpu: 158.0.8127.108
- firefox: 159.0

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
