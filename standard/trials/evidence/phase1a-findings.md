# Phase 1a findings

What the first phase of the 3D executor trial learned, beyond pass and fail. The numbers are in
`phase1a-probe.md` beside this file (run of 2026-12-18 at commit `748139d4c`, on the trial PC: Ryzen 7
7800X3D, RTX 4090, Chrome 158, Firefox 159, Playwright Chromium 159 on SwiftShader). Design:
`docs/superpowers/specs/2026-12-18-poof-3d-engine-trial-design.md`.

Phase 1a compares three executors behind one interface: PlayCanvas 2.25.0 behind an adapter, Poof's own
TypeScript renderer, and a Rust kernel on wgpu 31 compiled to WebAssembly. A CPU rasteriser is the
reference they are checked against.

## Result

- All three executors draw the probe scene, read back colour, ids and depth, and present to the canvas
  on WebGL2 and WebGPU in Chrome and Firefox. 18 of 21 cells pass.
- The 3 cells that do not pass are WebGPU on headless SwiftShader Chromium, which has no WebGPU adapter.
  The spec allows that.
- Every cell that runs also passes the same eleven-step conformance sequence: use before init, a
  sequence gap, an unknown id, a bad resource, a revision gap, a missing mesh, a frame with no draw
  list, a mid-tone colour, a wide id, a second init, and use after destroy. The four executors give the
  same answer at every step.
- Every GPU executor draws the probe in exactly 3 draw calls (103 instances, 206 triangles after the
  destroy step).

## What phase 1a does not say

- **Nothing about speed.** The `ms` column is page load plus the probe, on a scene of 104 quads. The
  first timing comparison belongs to a later phase with real content.
- **Nothing about phones.** Every number comes from one desktop PC. Phone performance is never inferred
  from it.
- **Little about memory at scale.** The memory table is for one quad mesh and about a hundred instances.
  It shows what each executor keeps, not what a world costs.

## PlayCanvas 2.25.0

- **The public route to its renderer is an application plus a camera.** `ForwardRenderer`, `Camera` and
  `AppBase.render()` are marked `@ignore` in the published types. The adapter creates an `AppBase` and
  one camera and never calls `start()`.
- **Four internal members are used, all in one file** (`engine-exec-playcanvas/src/pcShim.ts`), each with
  why it is needed and what breaks if PlayCanvas changes it: rendering one frame on demand, the forward
  draw-call counter, the tracked GPU byte total, and the WebGPU device (for error scopes). A test reads
  the pinned type declarations and fails if the adapter touches an internal outside the shim.
- **It keeps a CPU copy of every vertex and index buffer**, with no public way to release it. The memory
  table shows it: `meshCpu` equals `meshGpu` and `instanceCpu` equals `instanceGpu`. Poof's renderer and
  the kernel keep no copy of mesh data. For a streamed world larger than phone memory this doubles the
  cost of geometry unless the adapter reaches inside.
- **It compiles shaders and pipelines on the first frame of each pass and target format.** On WebGPU
  that pipeline creation is synchronous and blocks the frame. Nothing compiled after those first frames
  in the probe. The decision rule counts unavoidable hitches over 100 ms, so phase 2 must measure this
  with real materials.
- **Its tracked GPU total** (`libraryGpu`) covers textures and vertex, index, uniform and storage
  buffers. For the same scene it reads 1,626,708 bytes on WebGL2 and 2,047,836 on WebGPU. Phase 1a did
  not attribute the 421,128-byte difference.
- **Its instance buffers** are one per draw group, sized to a power of two of at least 16 instances, at
  68 bytes per instance (the other two executors use 72 bytes and one shared layout).
- **A development server resolves the package to its debug build.** The harness now forces the
  production build; a timing taken without that would measure the debug build.

## Poof's own TypeScript renderer

- It needed no internal of any library, and the WebGL2 and WebGPU backends share the rules that decide
  what is drawn (`engine-render3d`: draw plan, resource ledger, instance packing).
- Its capture targets cost 16 bytes per pixel on WebGL2 and 12 on WebGPU; PlayCanvas's cost 24. That
  difference is the test's own read-back, not a game's frame.
- It does only what the probe asks. PlayCanvas arrives with materials, lights and culling; Poof's
  renderer has none of them yet, so the probe cannot rank the two.

## Rust kernel on wgpu 31

- **Download size.** One build serving both APIs is 4,372,522 bytes, 756,224 with Brotli. A WebGPU-only
  build is 616,481 bytes, 101,930 with Brotli. So wgpu's WebGL2 backend costs about 654 KB compressed
  that a WebGPU player would download for nothing. Two artifacts is the better default. The phone
  envelope allows a 4 MiB cold download for the whole game.
- **wgpu does not report WebGL2 context loss.** The kernel checks the context itself.
- **A read-back that never completes takes about 10 seconds to reject.**
- **wgpu leaves the canvas configured after the device is destroyed, and Firefox then stops firing
  animation frames for the whole tab.** The adapter now unconfigures the canvas at destroy. Found
  because the Firefox WebGPU cell timed out with a correct result already posted.
- **wgpu does not tell a missing context or adapter from other failures of the same call**, so the
  kernel answers `api-unavailable` for any error from those two calls, where the TypeScript executors
  can answer `init-failed`.
- **WebAssembly memory** stood at 3.2 MB (WebGPU) and 3.5 MB (WebGL2) after the probe.
- **Its world storage grows with use** (10,752 bytes here), while the TypeScript world preallocates for
  its capacity (1,376,256 bytes for 16,384 entities). Same scope, different allocation policy; compare
  `worldCpu` across executors only at the same fill.
- A stale kernel build is refused at init: the kernel reports its boundary version and format magics,
  and the adapter compares them.

## All executors

- **A WebGPU validation error in `render` arrives after `render` has answered.** WebGPU reports such
  errors asynchronously, so `render` says `drawn: true` once the frame is submitted and the error shows
  later in `stats().lastRenderError`. A caller that needs certainty reads both.
- **The canvas depth buffer's size is an estimate** on WebGL2 and in PlayCanvas (4 bytes per pixel); the
  browser owns that allocation. Poof on WebGPU and the kernel report their own depth textures exactly.
- **Not yet exercised in a real browser:** rendering at a viewport that differs from the canvas size
  (tested in Node with a fake context only), and WebGPU device loss (WebGL2 context loss is tested in
  a browser for PlayCanvas and the kernel).

## The game frame

The game runs in a sandboxed frame with an opaque origin (`sandbox="allow-scripts"`). Measured in
Chrome 158 and Firefox 159:

- **IndexedDB is refused** in both browsers, with and without the isolation header. A streamed world
  cannot keep a chunk cache there from inside the frame; the host page has to hold it, or another
  store has to be proven.
- **Blob workers and WebGL2 in a worker work** in both.
- **WebGPU in a worker:** absent in Chrome, because a Blob worker of an opaque frame is not a secure
  context; present in Firefox when it runs with a window (headless Firefox found no adapter). Rendering
  from a worker is therefore not a design the trial can rely on for WebGPU.
- **Shared memory:** with `Document-Isolation-Policy`, Chrome makes the frame cross-origin isolated and
  SharedArrayBuffer works while the origin stays `null`. Firefox ignores the header. Nothing may require
  shared memory.
- **Firefox hides the real GPU.** Its WebGL renderer string names a generic model (a GTX 980 on this
  RTX 4090 machine), so a report cannot identify the GPU from Firefox alone.
- The harness is served over http on loopback. The frame reported a secure context, so that is not why
  Chrome's worker lacks WebGPU; an https-served frame is unmeasured.

## Known gaps carried into phase 2

Small defects found by the reviews of phase 1a and left open on purpose. None changes a phase 1a
result; each matters once the executors hold real content.

- **Overlapping `applyResources` calls.** The contract assumes the caller awaits each call. Two
  overlapping calls with the same sequence number both succeed in the TypeScript WebGPU executors (and
  the first batch's objects leak), while the kernel refuses the second. Phase 2 states the rule in the
  contract and makes every executor give the same answer.
- **The kernel adapter's refusal order.** When a resource batch cannot be encoded, the adapter answers
  `failed` without first checking for an unknown id, so one mixed batch gets `unknown-id` from the
  TypeScript executors and `failed` from the kernel. It also reports every encoding exception as
  `malformed`.
- **GPU error scopes.** A rejected `popErrorScope` that is not a device loss is treated as "no error",
  and a throw between push and pop in Poof's WebGPU `render` leaves a scope pushed.
- **`lastRenderError` can belong to the frame before.** WebGPU errors arrive late, so the field means
  "an error from a recent frame".
- **Rendering at a viewport that differs from the canvas** has never run in a browser, in any GPU
  executor. Phase 2 adds it to the conformance sequence.
- **The kernel clamps the viewport** to the device's largest texture size; the TypeScript executors do
  not. A viewport over the limit would be presented at different sizes.
- **WebGPU device loss** is not exercised in a browser.
- **Upload copies.** The kernel holds each mesh about three times in WebAssembly memory during upload,
  and its adapter makes one extra full-frame copy per capture. Both matter when phase 4 attributes
  boundary costs.
- **PlayCanvas's tracked GPU total** includes its dynamic uniform-buffer pool, can grow with frames, and
  is stale after a device loss.
- **Init-failure paths** in Poof's WebGL2 backend can leak the GL objects created before the failure.
- **Compressed textures have never been uploaded by any executor.** Neither Poof's WebGPU executor nor
  the kernel requests the `texture-compression-bc` feature, and wgpu's WebGL2 backend advertises BC
  support only when four extensions are present together. Phase 2 starts with a compressed-texture
  capability probe and an upload, sample and read-back fixture, and locked execution must name the
  common target it used. (Found in the review of the phase 1b plan.)
- One test (`changes.test.ts`, the little-endian host check) cannot fail on any machine that runs it.
