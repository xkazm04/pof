# Poof 3D Trial, Phase 1a: Boundary and Executor Probes Implementation Plan

> **Retired 2026-12-22.** Poof's own 3D engine was removed in favour of Godot; this document is history. See "No 3D engine" in `docs/architecture/standard.md`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Define the boundary between Poof's 3D spine and an executor, and prove that three executors (PlayCanvas, Poof's own TypeScript renderer, a Rust/wgpu kernel) each draw and read back one fixed test scene inside the real sandboxed game frame, in every browser and graphics API this PC offers.

**Architecture:** A new browser-safe package, `engine-render3d`, holds the boundary: generational handles, world-change batches with a binary codec, resource commands, the frame request and the `Executor` interface, plus a fixed probe scene with its expected pixels. A CPU executor runs in Node and is the neutral reference. Three GPU executors implement the same interface in their own packages. A Node harness, `engine-trial`, frames a probe page with `sandbox="allow-scripts"`, runs every browser × API × executor cell, and writes an evidence report.

**Tech Stack:** TypeScript (erasable syntax, ESM), vitest, Playwright (Chromium, Chrome, Firefox), vite, WebGL2, WebGPU, PlayCanvas Engine 2.25.0, Rust 1.97 with wgpu and wasm-bindgen.

**Spec:** `docs/superpowers/specs/2026-12-18-poof-3d-engine-trial-design.md` (sections 4, 6.2, 6.3, 8, 10.1, 12). This plan covers the code half of trial phase 1. The content half (the 4 GiB trial world, the asset compiler's first version and the resource catalog) is plan 1b, written next. Phases 2 to 8 each get their own plan when the previous phase's check answers yes.

## Global Constraints

- Packages live under `standard/packages/<name>/` with `package.json` (`"name": "@pof-std/<name>"`, `"version": "0.1.0"`, `"private": true`, `"type": "module"`, `"main": "src/index.ts"`, `"exports": {".": "./src/index.ts"}`), `src/index.ts` as the only entry, and tests in `test/`.
- A browser-safe package carries `"pofStd": { "browser": true }` and imports no `node:*` module and no bare Node builtin.
- ESM only. Erasable TypeScript only: no `enum`, no `namespace`, no parameter properties. Relative imports carry the `.ts` extension. Cross-package imports use `@pof-std/<name>`.
- Optional keys are omitted, never `null`.
- No PlayCanvas, wgpu or WebGL type is visible to `engine-render3d` or to game code. Only `engine-exec-playcanvas` imports `playcanvas`.
- The game frame is sandboxed with exactly `allow-scripts`. The sandbox is never loosened. Nothing may require shared memory.
- A missing measurement is recorded as unmeasured. It is never a pass and never a zero.
- New root dependencies and toolchains are installed in Task 1 only, by the directing session. No builder lane installs anything.
- No standalone `python` invocation in any form.
- Git: stage per path, never `git add -A`, never stash, never amend, never push. Commit with `git commit -m "<msg>" -- <paths>` and confirm `git show --stat HEAD` lists only your files.
- Gates, from the repo root: `npx tsgo -p standard/tsconfig.json --noEmit` and `npx vitest run --config standard/vitest.config.ts <filter>` (filters are relative to `standard/`). The whole gate is `npm run check:standard`.
- Conventions fixed by this plan: coordinates are right-handed, Y up, metres; matrices are column-major `Float32Array(16)`; a projection maps depth to 0 (near) to 1 (far); a capture's row 0 is the top row; colours are 8-bit and are written to the target with no tone mapping and no sRGB conversion; all binary encodings are little-endian.

## Review Focus

1. **An executor whose `init` never settles** (a browser that hangs creating a device). Expected: that cell is recorded as `fail` with detail `timeout` after 30 s and the matrix continues. Pinned in Task 5.
2. **A graphics API that is absent or refuses a device.** Expected: `init` resolves `{ ok: false, reason: 'api-unavailable' }` and never throws; the cell is `unsupported` with a detail. Pinned in Tasks 6, 7 and 8.
3. **A world-change batch that arrives twice, out of order, or names a stale handle.** Expected: refused as a whole, with the world unchanged. Pinned in Task 2.
4. **A truncated or corrupt binary buffer.** Expected: the decoder returns a refusal; the Rust kernel returns an error and does not panic, because a panic ends the WASM instance. Pinned in Tasks 2 and 9.
5. **A vertically flipped capture.** WebGL2 and WebGPU disagree on the framebuffer's origin. Expected: the probe scene is asymmetric top to bottom, so a flipped capture fails by name. Pinned in Task 3.

---

## File structure

```
standard/packages/engine-render3d/      boundary types, codecs, render world, probe scene (browser-safe)
standard/packages/engine-exec-cpu/      CPU reference executor: opaque triangles, flat colour, ids, depth (browser-safe)
standard/packages/engine-exec-poof/     executor 2: src/gl/ (WebGL2), src/gpu/ (WebGPU) (browser-safe)
standard/packages/engine-exec-playcanvas/  executor 1, with src/pcShim.ts as the only door to PlayCanvas internals (browser-safe)
standard/packages/engine-exec-wgpu/     executor 3: loader and adapter for the kernel (browser-safe)
standard/kernels/poof-kernel/           the Rust crate; target/ and pkg/ are git-ignored
standard/packages/engine-trial/         Node harness: server, sandboxed host page, probe frame, matrix, report, CLI
standard/trials/evidence/               committed evidence: phase1a-probe.json, phase1a-probe.md
```

Tasks 1 to 5 run in order. Tasks 6, 7, 8 and 9 touch disjoint folders and may run as parallel lanes. Task 10 needs 5. Task 11 is last.

---

### Task 1: Toolchains and dependencies (directing session only)

**Files:**
- Modify: `package.json`, `package-lock.json` (root), `.gitignore`

**Interfaces:**
- Produces: `playcanvas` resolvable from the repo-root `node_modules`; Playwright's Firefox build; the `wasm32-unknown-unknown` Rust target; the `wasm-bindgen` CLI.

- [ ] **Step 1: Install PlayCanvas at an exact version**

Run: `npm install --save-dev --save-exact playcanvas@2.25.0`
Expected: `package.json` shows `"playcanvas": "2.25.0"` with no caret. 2.25.0 is the version whose source the spec's findings were read from.

- [ ] **Step 2: Install Playwright's Firefox**

Run: `npx playwright install firefox`
Expected: exit 0. Chromium is already installed for the 2D golden test.

- [ ] **Step 3: Install the Rust WASM toolchain**

Run: `rustup target add wasm32-unknown-unknown` then `cargo install wasm-bindgen-cli`
Expected: `rustup target list --installed` lists `wasm32-unknown-unknown`; `wasm-bindgen --version` prints a version. Record that version: Task 9 pins the `wasm-bindgen` crate to the same one.

- [ ] **Step 4: Ignore build output**

Append to `.gitignore`: `standard/kernels/*/target/` and `standard/kernels/*/pkg/`.

- [ ] **Step 5: Verify and commit**

Run: `npm run check:standard`
Expected: the same pass count as before this task (77 files / 962 tests at stage 1; later counts are fine if green).
Commit: `git commit -m "chore(standard): toolchains for the 3D executor trial (playcanvas 2.25.0, wasm target)" -- package.json package-lock.json .gitignore`

---

### Task 2: `engine-render3d`: handles, world-change batches, render world

**Files:**
- Create: `standard/packages/engine-render3d/package.json` (browser-safe, no dependencies), `src/index.ts`, `src/handles.ts`, `src/changes.ts`, `src/world.ts`
- Test: `standard/packages/engine-render3d/test/handles.test.ts`, `test/changes.test.ts`, `test/world.test.ts`

**Interfaces:**
- Produces:

```ts
// handles.ts
export type Handle = number;            // u32: low 20 bits slot index, high 12 bits generation. 0 is never a live handle.
export const INVALID_HANDLE = 0;
export interface HandlePool {
  alloc(): Handle;                      // INVALID_HANDLE when no slot is free
  free(h: Handle): boolean;             // false for a stale or invalid handle
  isLive(h: Handle): boolean;
  indexOf(h: Handle): number;           // slot index, or -1 when not live
  liveCount(): number;
}
export function createHandlePool(capacity: number): HandlePool;   // capacity <= 1_048_575

// changes.ts
export interface WorldChangeBatch {
  revision: number;                     // the world's revision after this batch; must be previous + 1
  create: { handles: Uint32Array; entityIds: Uint32Array; meshes: Uint32Array; materials: Uint32Array; boundsRadii: Float32Array; transforms: Float32Array /* 16 per entry */ };
  transform: { handles: Uint32Array; transforms: Float32Array /* 16 per entry */ };
  destroy: { handles: Uint32Array };
}
export function emptyBatch(revision: number): WorldChangeBatch;
export function encodeBatch(b: WorldChangeBatch): ArrayBuffer;
export type DecodeResult<T> = { ok: true; value: T } | { ok: false; reason: 'bad-magic' | 'truncated' | 'bad-length' };
export function decodeBatch(buf: ArrayBuffer): DecodeResult<WorldChangeBatch>;   // arrays are views into buf, not copies

// world.ts
export type ApplyRefusal = { reason: 'revision-gap' | 'duplicate-handle' | 'stale-handle' | 'capacity'; index: number };
export interface RenderWorldView {
  readonly count: number;               // live instances; they occupy dense rows 0..count-1
  readonly handles: Uint32Array; readonly entityIds: Uint32Array; readonly meshes: Uint32Array;
  readonly materials: Uint32Array; readonly boundsRadii: Float32Array; readonly transforms: Float32Array;
}
export interface RenderWorld {
  apply(b: WorldChangeBatch): { ok: true; revision: number } | { ok: false; refusal: ApplyRefusal };
  revision(): number;                   // 0 before the first batch
  view(): RenderWorldView;
}
export function createRenderWorld(capacity: number): RenderWorld;
```

Order inside one batch (ruled during execution, binds every executor including the Rust world): destroys apply first, then creates, then transforms. Capacity is checked on the net count (live - destroys + creates). A transform may name a handle created in the same batch. A handle destroyed in a batch may not also be created (`duplicate-handle`) or transformed (`stale-handle`) in it. A create naming handle 0 is `stale-handle`. `index` in a refusal is the index within its own section.

Binary layout of an encoded batch: a 24-byte header of six `u32` (magic `0x31435750`, which reads "PWC1"; revision; create count; transform count; destroy count; zero), then in order `create.handles`, `create.entityIds`, `create.meshes`, `create.materials`, `create.boundsRadii`, `create.transforms`, `transform.handles`, `transform.transforms`, `destroy.handles`.

- [ ] **Step 1: Write the failing tests**

```ts
// handles.test.ts
it('a freed slot is reused under a new generation and the old handle is stale', () => {
  const p = createHandlePool(4);
  const a = p.alloc(); expect(a).not.toBe(INVALID_HANDLE); expect(p.isLive(a)).toBe(true);
  expect(p.free(a)).toBe(true); expect(p.isLive(a)).toBe(false); expect(p.free(a)).toBe(false);
  const b = p.alloc();
  expect(b).not.toBe(a); expect(p.indexOf(b)).toBe(a & 0xfffff); expect(p.indexOf(a)).toBe(-1);
});
it('returns INVALID_HANDLE when full and never hands out 0', () => {
  const p = createHandlePool(2);
  expect(p.alloc()).not.toBe(0); expect(p.alloc()).not.toBe(0); expect(p.alloc()).toBe(INVALID_HANDLE);
  expect(p.liveCount()).toBe(2);
});
it('retires a slot whose generation is exhausted instead of wrapping', () => {
  const p = createHandlePool(1);
  for (let i = 0; i < 4095; i++) expect(p.free(p.alloc())).toBe(true);
  expect(p.alloc()).toBe(INVALID_HANDLE);
});

// changes.test.ts
it('round-trips a batch through the binary codec', () => { /* build a batch with 2 creates, 1 transform, 1 destroy; expect decodeBatch(encodeBatch(b)) to deep-equal b; expect byteLength === 24 + 2*(5*4 + 64) + 1*(4 + 64) + 1*4 */ });
it('refuses bad magic, a truncated buffer and a length that disagrees with the counts', () => {
  expect(decodeBatch(new ArrayBuffer(8))).toEqual({ ok: false, reason: 'truncated' });
  /* flip the first byte -> 'bad-magic'; drop the last 4 bytes -> 'bad-length' */
});

// world.test.ts
it('applies creates, transforms and destroys and keeps rows dense', () => { /* create 3, destroy the middle one: view().count === 2 and both remaining handles are present */ });
it('refuses a revision gap or a repeated revision and changes nothing', () => {
  /* apply revision 1; apply revision 3 -> { ok:false, refusal:{reason:'revision-gap', index:0} }; apply revision 1 again -> same reason; revision() stays 1 and view().count is unchanged */
});
it('refuses a whole batch when one entry is bad', () => {
  /* batch 2 creates one valid instance and transforms a handle that was never created -> 'stale-handle' with that entry's index; the valid create is NOT applied */
});
it('refuses a duplicate create and a create beyond capacity', () => { /* 'duplicate-handle', 'capacity' */ });
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run --config standard/vitest.config.ts packages/engine-render3d`
Expected: FAIL, the modules do not exist.

- [ ] **Step 3: Implement `handles.ts`, `changes.ts`, `world.ts` and export them from `index.ts`**

`apply` validates the whole batch first and writes only if every entry is valid. Destroy moves the last dense row into the freed row. The caller owns handle allocation; the world only records which handles are live.

- [ ] **Step 4: Run tests and typecheck**

Run: `npx vitest run --config standard/vitest.config.ts packages/engine-render3d` and `npx tsgo -p standard/tsconfig.json --noEmit`
Expected: PASS, 0 type errors. `standard/test/boundaries.test.ts` picks the package up with no edit.

- [ ] **Step 5: Commit**

`git add standard/packages/engine-render3d` then `git commit -m "feat(standard): engine-render3d handles, world-change batches and render world" -- standard/packages/engine-render3d`

---

### Task 3: `engine-render3d`: resources, frame request, the `Executor` interface, the probe scene

**Files:**
- Create: `standard/packages/engine-render3d/src/resources.ts`, `src/frame.ts`, `src/executor.ts`, `src/probeScene.ts`, `src/mat4.ts`
- Modify: `standard/packages/engine-render3d/src/index.ts`
- Test: `test/resources.test.ts`, `test/frame.test.ts`, `test/probeScene.test.ts`, `test/fixtures/probe-world.bin`, `test/fixtures/probe-resources.bin`, `test/fixtures/probe-frame.bin`

**Interfaces:**
- Consumes: `Handle`, `WorldChangeBatch`, `encodeBatch`, `DecodeResult`, `ApplyRefusal` from Task 2.
- Produces:

```ts
// resources.ts
export type ResourceCommand =
  | { op: 'createMesh'; id: number; positions: Float32Array /* xyz */; indices: Uint32Array }
  | { op: 'createMaterial'; id: number; baseColor: [number, number, number, number] /* 0..255 */ }
  | { op: 'release'; kind: 'mesh' | 'material'; id: number };
export interface ResourceBatch { seq: number; commands: ResourceCommand[] }   // seq must be previous + 1, starting at 1
export function encodeResources(b: ResourceBatch): ArrayBuffer;                // magic 0x31535250 ("PRS1")
export function decodeResources(buf: ArrayBuffer): DecodeResult<ResourceBatch>;

// frame.ts
export interface LockedDrawList { handles: Uint32Array; lods: Uint8Array }
export interface FrameRequest {
  frame: number; tick: number; alpha: number;
  view: Float32Array; projection: Float32Array;
  viewport: { width: number; height: number };
  resetHistory: boolean;
  draw?: LockedDrawList;                // present: locked execution. absent: the executor decides what to draw.
}
export function encodeFrame(f: FrameRequest): ArrayBuffer;                     // magic 0x31524650 ("PFR1")
export function decodeFrame(buf: ArrayBuffer): DecodeResult<FrameRequest>;

// mat4.ts
export function ortho(left: number, right: number, bottom: number, top: number, near: number, far: number): Float32Array; // depth 0..1
export function identity(): Float32Array;
export function translateScale(x: number, y: number, z: number, s: number): Float32Array;

// executor.ts
export type GraphicsApi = 'webgl2' | 'webgpu' | 'cpu';
export type ExecutorId = 'playcanvas' | 'poof' | 'wgpu' | 'cpu';
export interface ExecutorInit { canvas?: HTMLCanvasElement | OffscreenCanvas; api: GraphicsApi; width: number; height: number }
export interface ExecutorInfo { executor: ExecutorId; api: GraphicsApi; adapter: string; features: string[] }
export type InitResult = { ok: true; info: ExecutorInfo } | { ok: false; reason: 'api-unavailable' | 'init-failed'; detail: string };
export interface Capture {
  width: number; height: number;
  color: Uint8Array;        // RGBA8, row 0 is the top row
  entityIds: Uint32Array;   // 0 where nothing was drawn
  depth: Float32Array;      // 0 near .. 1 far, 1 where nothing was drawn
}
export interface ExecutorStats {
  drawCalls: number; triangles: number; instances: number;   // of the last colour pass
  skippedInstances: number;                                  // instances not drawn because their mesh or material is not present yet
  resourceBytes: { cpu?: number; gpu?: number };             // what this executor itself holds; a side it cannot know is omitted, never zeroed
  appliedRevision: number; appliedResourceSeq: number;
}
export interface Executor {
  init(o: ExecutorInit): Promise<InitResult>;
  applyResources(b: ResourceBatch): Promise<{ ok: true; seq: number } | { ok: false; reason: 'seq-gap' | 'unknown-id' | 'failed'; detail: string }>;
  applyWorld(b: WorldChangeBatch): { ok: true; revision: number } | { ok: false; refusal: ApplyRefusal };
  render(f: FrameRequest): { drawn: boolean };
  capture(f: FrameRequest): Promise<Capture>;
  stats(): ExecutorStats;
  destroy(): void;
}
// One rule for every executor: applyWorld never refuses for a missing resource. render and capture skip an
// instance whose mesh or material is not present and count it in skippedInstances. applyResources answers
// 'unknown-id' only for a release of an id it does not hold.

// probeScene.ts
export interface ProbeSample { name: string; x: number; y: number; color: [number, number, number]; entityId: number; depth: number }
export interface ProbeScene { resources: ResourceBatch; world: WorldChangeBatch; frame: FrameRequest; samples: ProbeSample[]; expectedInstances: 104; expectedTriangles: 208 }
export interface ProbeFailure { sample: string; field: 'color' | 'entityId' | 'depth' | 'size'; expected: string; actual: string }
export const PROBE_COLOR_TOLERANCE = 2;      // per channel
export const PROBE_DEPTH_TOLERANCE = 0.002;
export function buildProbeScene(): ProbeScene;
export function checkCapture(c: Capture, samples: readonly ProbeSample[]): ProbeFailure[];
export function probeDestroyStep(scene: ProbeScene): { world: WorldChangeBatch; samples: ProbeSample[] };   // revision 2: destroys entity 101
```

The probe scene, exactly. Viewport 256×256, clear colour (0,0,0), `view = identity()`, `projection = ortho(-8, 8, -8, 8, 0, 16)`, locked draw list naming every handle with LOD 0. Mesh 1 is a unit quad in the XY plane centred on the origin, two triangles, counter-clockwise seen from +Z. Materials 1 red (255,0,0), 2 green (0,255,0), 3 blue (0,0,255), 4 white (255,255,255). Handles come from `createHandlePool(256)` in creation order. Instances, created in this order (D before C on purpose):

| Entity | Material | `translateScale(x, y, z, s)` | Covers pixels x, y | Depth |
|--------|----------|------------------------------|--------------------|-------|
| 101 (A) | 1 red | (-4, 4, -4, 4) | 32..96, 32..96 | 0.25 |
| 102 (B) | 2 green | (4, 4, -8, 4) | 160..224, 32..96 | 0.5 |
| 104 (D) | 4 white | (0, -3, -6, 2) | 112..144, 160..192 | 0.375 |
| 103 (C) | 3 blue | (0, -3, -12, 6) | 80..176, 128..224 | 0.75 |
| 1000 + 10·j + i, for i, j in 0..9 | 2 green | (4.2 + 0.4·i, -4.2 - 0.4·j, -2, 0.2) | about 3 px each | 0.125 |

Samples: `A` (64, 64) red 101 0.25; `B` (192, 64) green 102 0.5; `C` (96, 144) blue 103 0.75; `D-over-C` (128, 176) white 104 0.375; `background` (16, 16) black 0 1; `grid-first` (195, 195) green 1000 0.125; `grid-last` (252, 252) green 1099 0.125. After `probeDestroyStep`, sample `A` becomes black, id 0, depth 1 and the others are unchanged.

- [ ] **Step 1: Write the failing tests**

```ts
// probeScene.test.ts
it('is deterministic and matches the committed fixtures byte for byte', () => {
  const s = buildProbeScene();
  expect(new Uint8Array(encodeBatch(s.world))).toEqual(readFixture('probe-world.bin'));       // POF_UPDATE_FIXTURE=1 rewrites the three fixtures
  expect(new Uint8Array(encodeResources(s.resources))).toEqual(readFixture('probe-resources.bin'));
  expect(new Uint8Array(encodeFrame(s.frame))).toEqual(readFixture('probe-frame.bin'));
  expect(s.world.create.handles.length).toBe(104);
});
it('checkCapture passes a capture painted from the table and names each kind of failure', () => {
  const s = buildProbeScene(); const good = paintExpected(s);          // test helper: fills rectangles from the table above
  expect(checkCapture(good, s.samples)).toEqual([]);
  const wrongSize = { ...good, width: 128 };
  expect(checkCapture(wrongSize, s.samples)[0].field).toBe('size');
});
it('a vertically flipped capture fails by name', () => {
  const s = buildProbeScene(); const flipped = flipRows(paintExpected(s));
  const names = checkCapture(flipped, s.samples).map((f) => f.sample);
  expect(names).toContain('A'); expect(names).toContain('D-over-C');
});
// resources.test.ts / frame.test.ts: round-trip each codec; truncated and bad-magic buffers are refused; a frame with and without `draw` both round-trip.
```

- [ ] **Step 2: Run and see them fail.** Run: `npx vitest run --config standard/vitest.config.ts packages/engine-render3d`. Expected: FAIL.

- [ ] **Step 3: Implement the five files and export them.** Encoded resources: header `u32` magic, seq, command count; then per command `u32` op (1 createMesh, 2 createMaterial, 3 release) and `u32` id, followed by: createMesh `u32` vertex count, `u32` index count, positions, indices; createMaterial four `u8`; release `u32` kind (1 mesh, 2 material). Encoded frame: `u32` magic, frame, tick; `f32` alpha; `u32` flags (bit 0 resetHistory, bit 1 has draw list), width, height; view; projection; then if flagged `u32` count, handles, lods padded to a multiple of 4 bytes.

- [ ] **Step 4: Write the fixtures once, review them, run again.** Run: `POF_UPDATE_FIXTURE=1 npx vitest run --config standard/vitest.config.ts packages/engine-render3d/test/probeScene.test.ts`, then the same without the variable. Expected: PASS both times; `probe-world.bin` is 24 + 104·84 = 8,760 bytes.

- [ ] **Step 5: Commit.** `git add standard/packages/engine-render3d` then `git commit -m "feat(standard): engine-render3d executor interface, codecs and probe scene" -- standard/packages/engine-render3d`

---

### Task 4: `engine-exec-cpu`, the neutral reference, and the boundary rules

**Files:**
- Create: `standard/packages/engine-exec-cpu/package.json` (browser-safe, depends on `@pof-std/engine-render3d`), `src/index.ts`, `src/raster.ts`
- Modify: `standard/test/boundaries.test.ts`
- Test: `standard/packages/engine-exec-cpu/test/cpu.test.ts`

**Interfaces:**
- Consumes: everything Task 3 produces.
- Produces: `export function createCpuExecutor(): Executor` (accepts `api: 'cpu'` only, needs no canvas, `info.adapter === 'cpu-reference'`).
- Produces in `boundaries.test.ts`: two new rules in `violationsOf`, each with a self-test in the existing self-test block: `'executor-import'` (a file under `packages/engine-render3d/` or any package that is not `engine-exec-*` or `engine-trial` imports `@pof-std/engine-exec-*`) and `'playcanvas-import'` (a file outside `packages/engine-exec-playcanvas/` imports `playcanvas`).

- [ ] **Step 1: Write the failing tests**

```ts
// cpu.test.ts
it('draws the probe scene exactly', async () => {
  const ex = createCpuExecutor(); const s = buildProbeScene();
  expect((await ex.init({ api: 'cpu', width: 256, height: 256 })).ok).toBe(true);
  expect((await ex.applyResources(s.resources)).ok).toBe(true);
  expect(ex.applyWorld(s.world)).toEqual({ ok: true, revision: 1 });
  expect(checkCapture(await ex.capture(s.frame), s.samples)).toEqual([]);
  expect(ex.stats()).toMatchObject({ instances: 104, triangles: 208, appliedRevision: 1, appliedResourceSeq: 1 });
});
it('reflects a destroy in the next capture', async () => { /* apply probeDestroyStep(s).world, capture, checkCapture against its samples -> [] */ });
it('refuses any api but cpu and a resource seq gap', async () => {
  /* init({api:'webgl2'}) -> {ok:false, reason:'api-unavailable'}; applyResources with seq 2 first -> {ok:false, reason:'seq-gap'} */
});
it('skips an instance whose mesh is not present and counts it', async () => {
  /* the probe scene plus one extra create naming mesh 99: applyWorld is ok, capture still passes checkCapture, stats().skippedInstances === 1 */
});
```

- [ ] **Step 2: Run and see them fail.** Run: `npx vitest run --config standard/vitest.config.ts packages/engine-exec-cpu test/boundaries.test.ts`.

- [ ] **Step 3: Implement.** `raster.ts` rasterises opaque triangles with a depth buffer using edge functions at pixel centres; nearer depth wins; ties keep the first drawn. It models no transparency, no shading and no clipping beyond the viewport, and `info.features` says so: `['opaque-triangles', 'flat-color', 'no-transparency', 'no-near-clip']`.

- [ ] **Step 4: Run tests and typecheck.** Expected: PASS, including every existing boundary test.

- [ ] **Step 5: Commit.** `git add standard/packages/engine-exec-cpu` then `git commit -m "feat(standard): CPU reference executor and executor import boundaries" -- standard/packages/engine-exec-cpu standard/test/boundaries.test.ts`

---

### Task 5: `engine-trial`: the sandboxed probe harness, matrix and report

**Files:**
- Create: `standard/packages/engine-trial/package.json` (not browser-safe; depends on `@pof-std/engine-render3d`, `@pof-std/engine-exec-cpu`, `@pof-std/engine-host`; devDependencies `@playwright/test`, `vite` at the root's ranges), `src/index.ts`, `src/report.ts`, `src/matrix.ts`, `src/server.ts`, `src/cli.ts`, `harness/host.html`, `harness/host.ts`, `harness/frame.html`, `harness/frame.ts`, `harness/registry.ts`
- Modify: `package.json` (root): add script `"trial:probe": "node standard/packages/engine-trial/src/cli.ts probe"`
- Test: `standard/packages/engine-trial/test/report.test.ts`, `test/harness.test.ts`

**Interfaces:**
- Consumes: `Executor`, `buildProbeScene`, `checkCapture`, `probeDestroyStep`, `ProbeFailure`, `ExecutorInfo`, `ExecutorId`, `GraphicsApi`; `GAME_FRAME_SANDBOX` from `@pof-std/engine-host`.
- Produces:

```ts
// report.ts
export type BrowserId = 'chromium-swiftshader' | 'chrome-gpu' | 'firefox';
export type CellStatus = 'pass' | 'fail' | 'unsupported' | 'not-built';
export interface ProbeCell {
  browser: BrowserId; browserVersion: string; api: GraphicsApi; executor: ExecutorId;
  status: CellStatus; detail: string;            // required non-empty unless status is 'pass'
  failures: ProbeFailure[]; info?: ExecutorInfo; stats?: ExecutorStats; ms: number;
}
export interface ProbeReport { format: 'pof.trial-probe/1'; at: string; commit: string; machine: { os: string; cpu: string; gpu: string }; cells: ProbeCell[]; env: unknown[] /* Task 10 */; kernel?: { rawBytes: number; brotliBytes: number } }
export function phaseCheck(r: ProbeReport): { pass: boolean; blocking: ProbeCell[] };   // blocking = every 'fail' and 'not-built' cell, and every non-pass cell with an empty detail
export function toMarkdown(r: ProbeReport): string;

// harness/registry.ts  (the one place executors are registered; Tasks 6 to 9 each add one line)
export const EXECUTORS: Partial<Record<ExecutorId, () => Promise<Executor>>>;

// matrix.ts
export interface MatrixOptions { browsers?: BrowserId[]; apis?: GraphicsApi[]; executors?: ExecutorId[]; headed?: boolean; cellTimeoutMs?: number /* default 30_000 */ }
export function runMatrix(o?: MatrixOptions): Promise<ProbeReport>;
```

The harness page creates its iframe with `sandbox` set to exactly `GAME_FRAME_SANDBOX`, and the server also sends `Content-Security-Policy: sandbox allow-scripts` on `frame.html`. The frame reads `executor` and `api` from its query string, runs init, resources, world, capture, check, then the destroy step and a second check, and posts one result message to its parent. An executor absent from `EXECUTORS` yields `not-built`. An `init` that answers `api-unavailable` yields `unsupported` with the executor's detail. `chrome-gpu` launches installed Chrome (`channel: 'chrome'`) headed; `chromium-swiftshader` uses the flags in `standard/packages/engine-pixi/test/harness/serve.ts`.

- [ ] **Step 1: Write the failing tests**

```ts
// report.test.ts
it('phaseCheck blocks on fail, on not-built, and on a non-pass cell without a detail', () => { /* three synthetic reports */ });
it('toMarkdown prints one row per browser and api with a column per executor', () => { /* contains "| chrome-gpu | webgpu |" and the words pass / unsupported */ });

// harness.test.ts   (headless, SwiftShader, no GPU needed)
it('runs the cpu executor inside the sandboxed frame and passes both checks', async () => {
  const r = await runMatrix({ browsers: ['chromium-swiftshader'], apis: ['cpu'], executors: ['cpu'] });
  expect(r.cells).toHaveLength(1); expect(r.cells[0]).toMatchObject({ status: 'pass', failures: [] });
}, 120_000);
it('the frame really is sandboxed: its origin is opaque', async () => { /* the frame reports self.origin === 'null' in its result */ });
it('an executor that is not registered is not-built, not a failure of the run', async () => { /* executors: ['wgpu'] before Task 9 -> status 'not-built' */ });
it('an init that never settles becomes fail/timeout and the next cell still runs', async () => {
  /* register a test-only executor id via a query flag `hang=1` handled in frame.ts; cellTimeoutMs: 2000; expect detail 'timeout' and a following cpu cell with status 'pass' */
}, 120_000);
```

- [ ] **Step 2: Run and see them fail.** Run: `npx vitest run --config standard/vitest.config.ts packages/engine-trial`.

- [ ] **Step 3: Implement.** Model `server.ts` on the vite-in-process pattern of `standard/packages/engine-pixi/test/harness/serve.ts` (free port, `close()` shuts everything it started, nothing is killed by name). `cli.ts probe [--headed] [--only executor=<id>] [--browsers a,b]` writes `standard/trials/evidence/phase1a-probe.json` and `.md` and exits 1 when `phaseCheck` does not pass.

- [ ] **Step 4: Run tests and typecheck.** Expected: PASS.

- [ ] **Step 5: Commit.** `git add standard/packages/engine-trial` then `git commit -m "feat(standard): engine-trial sandboxed probe harness, matrix and report" -- standard/packages/engine-trial package.json`

---

### Task 6: `engine-exec-poof`, WebGL2 backend

**Files:**
- Create: `standard/packages/engine-exec-poof/package.json` (browser-safe, depends on `@pof-std/engine-render3d`), `src/index.ts`, `src/gl/glExecutor.ts`, `src/gl/shaders.ts`
- Modify: `standard/packages/engine-trial/harness/registry.ts` (add `poof`)
- Test: `standard/packages/engine-exec-poof/test/init.test.ts`, `standard/packages/engine-trial/test/poofGl.test.ts`

**Interfaces:**
- Consumes: Task 3's interface, Task 5's `runMatrix`.
- Produces: `export function createPoofExecutor(): Executor` (`info.executor === 'poof'`; for WebGL2 `info.adapter` is the unmasked renderer string when the extension allows it, else `'webgl2'`).

- [ ] **Step 1: Write the failing tests**

```ts
// init.test.ts (node, no DOM)
it('answers api-unavailable without a canvas and never throws', async () => {
  const r = await createPoofExecutor().init({ api: 'webgl2', width: 256, height: 256 });
  expect(r).toMatchObject({ ok: false, reason: 'api-unavailable' });
});
// poofGl.test.ts
it('poof on WebGL2 passes the probe in headless Chromium', async () => {
  const r = await runMatrix({ browsers: ['chromium-swiftshader'], apis: ['webgl2'], executors: ['poof'] });
  expect(r.cells[0]).toMatchObject({ status: 'pass', failures: [] });
  expect(r.cells[0].stats).toMatchObject({ instances: 103, triangles: 206, skippedInstances: 0 });   // stats are read after the destroy step (ruled during execution)
  expect(r.cells[0].stats!.drawCalls).toBeLessThanOrEqual(8);      // instanced by mesh and material, not 104 draws
}, 120_000);
```

- [ ] **Step 2: Run and see them fail.**

- [ ] **Step 3: Implement.** Instanced draws grouped by mesh and material; per-instance transform, colour and entity id as instance attributes; one colour target plus an entity-id target and a depth texture in a framebuffer of the viewport size; `capture` reads back colour, ids and depth and flips rows so row 0 is the top. Depth must come out as 0 near to 1 far for the given projection. `resourceBytes.gpu` is the sum of the buffers and textures this executor created; `cpu` is the bytes it keeps after upload (it keeps none).

- [ ] **Step 4: Run tests and typecheck.** Expected: PASS.

- [ ] **Step 5: Commit.** `git commit -m "feat(standard): engine-exec-poof WebGL2 backend passes the probe" -- standard/packages/engine-exec-poof standard/packages/engine-trial/harness/registry.ts standard/packages/engine-trial/test/poofGl.test.ts` (after `git add` of the new paths)

---

### Task 7: `engine-exec-poof`, WebGPU backend

**Files:**
- Create: `standard/packages/engine-exec-poof/src/gpu/gpuExecutor.ts`, `src/gpu/shaders.ts`
- Modify: `standard/packages/engine-exec-poof/src/index.ts` (route `api: 'webgpu'`)
- Test: `standard/packages/engine-exec-poof/test/init.test.ts` (extend), `standard/packages/engine-trial/test/poofGpu.test.ts`

**Interfaces:**
- Consumes: as Task 6. Produces: the same `createPoofExecutor()`, now answering `api: 'webgpu'`.

- [ ] **Step 1: Write the failing tests**

```ts
// init.test.ts
it('answers api-unavailable when navigator.gpu is missing or returns no adapter', async () => {
  /* stub globalThis.navigator = { gpu: { requestAdapter: async () => null } } -> { ok:false, reason:'api-unavailable' }; restore afterwards */
});
// poofGpu.test.ts  (needs a real GPU: skipped with a printed reason unless POF_TRIAL_GPU=1)
it('poof on WebGPU passes the probe in installed Chrome', async () => {
  const r = await runMatrix({ browsers: ['chrome-gpu'], apis: ['webgpu'], executors: ['poof'], headed: true });
  expect(r.cells[0]).toMatchObject({ status: 'pass', failures: [] });
}, 180_000);
```

- [ ] **Step 2: Run and see them fail.** Run the node test always; run the GPU test with `POF_TRIAL_GPU=1`.

- [ ] **Step 3: Implement.** Pipelines are created with `createRenderPipelineAsync` during `applyResources`, never inside `render`. Readback uses `copyTextureToBuffer` and `mapAsync`. Device loss during `init` answers `init-failed` with the loss message.

- [ ] **Step 4: Run tests and typecheck.** Expected: PASS (GPU test with the variable set).

- [ ] **Step 5: Commit.** `git commit -m "feat(standard): engine-exec-poof WebGPU backend passes the probe" -- standard/packages/engine-exec-poof standard/packages/engine-trial/test/poofGpu.test.ts`

---

### Task 8: `engine-exec-playcanvas`

**Files:**
- Create: `standard/packages/engine-exec-playcanvas/package.json` (browser-safe; depends on `@pof-std/engine-render3d` and `"playcanvas": "2.25.0"`), `src/index.ts`, `src/pcExecutor.ts`, `src/pcShim.ts`
- Modify: `standard/packages/engine-trial/harness/registry.ts` (add `playcanvas`)
- Test: `standard/packages/engine-exec-playcanvas/test/shim.test.ts`, `test/init.test.ts`, `standard/packages/engine-trial/test/playcanvas.test.ts`

**Interfaces:**
- Consumes: Task 3's interface, Task 5's `runMatrix`.
- Produces: `export function createPlayCanvasExecutor(): Executor` (`info.executor === 'playcanvas'`, `info.features` includes `'playcanvas@2.25.0'`).
- Produces: `export const SHIM_CALLS: readonly { name: string; why: string; risk: string }[]` from `pcShim.ts`, the complete list of PlayCanvas internals this executor touches. It may be empty.

- [ ] **Step 1: Write the failing tests**

```ts
// shim.test.ts
it('only pcShim.ts touches PlayCanvas internals', () => {
  /* read every file under src/ except pcShim.ts; none may contain a property access starting with "._" on a PlayCanvas object, nor any of: '.impl', '.wgpu', 'setReleaseSourceAfterUpload', 'initFromGpuDevice', '.passEncoder' */
});
it('every shim call is listed with a reason and a risk', () => { for (const c of SHIM_CALLS) { expect(c.why.length).toBeGreaterThan(10); expect(c.risk.length).toBeGreaterThan(10); } });
// init.test.ts: api-unavailable without a canvas, as in Task 6.
// playcanvas.test.ts
it('playcanvas on WebGL2 passes the probe in headless Chromium', async () => {
  const r = await runMatrix({ browsers: ['chromium-swiftshader'], apis: ['webgl2'], executors: ['playcanvas'] });
  expect(r.cells[0]).toMatchObject({ status: 'pass', failures: [] });
  expect(r.cells[0].stats!.drawCalls).toBeLessThanOrEqual(8);
}, 120_000);
it('playcanvas on WebGPU passes the probe in installed Chrome', async () => { /* POF_TRIAL_GPU=1, chrome-gpu, webgpu */ }, 180_000);
```

- [ ] **Step 2: Run and see them fail.**

- [ ] **Step 3: Implement.** Use PlayCanvas's graphics device, mesh instances with hardware instancing, an unlit material and its own render-pass facilities; do not create a PlayCanvas application loop, entity hierarchy or animation component, and do not let it own time. Poof calls `render` when it wants a frame. Entity ids and depth are captured through a second pass that this executor drives. `resourceBytes.cpu` must count the CPU copies PlayCanvas retains for vertex and index buffers (their `byteLength`), because that number is what the trial later compares.

- [ ] **Step 4: Run tests and typecheck.** Expected: PASS. The Task 4 boundary rule confirms no other package imports `playcanvas`.

- [ ] **Step 5: Commit.** `git commit -m "feat(standard): engine-exec-playcanvas passes the probe behind a pinned shim" -- standard/packages/engine-exec-playcanvas standard/packages/engine-trial/harness/registry.ts standard/packages/engine-trial/test/playcanvas.test.ts`

---

### Task 9: The Rust kernel and `engine-exec-wgpu`

**Files:**
- Create: `standard/kernels/poof-kernel/Cargo.toml`, `src/lib.rs`, `src/codec.rs`, `src/world.rs`, `src/render.rs`, `build.mjs`, `tests/codec.rs`
- Create: `standard/packages/engine-exec-wgpu/package.json` (browser-safe, depends on `@pof-std/engine-render3d`), `src/index.ts`
- Modify: `standard/packages/engine-trial/harness/registry.ts` (add `wgpu`), `standard/packages/engine-trial/src/server.ts` (serve `standard/kernels/poof-kernel/pkg/` at `/kernel/`), `package.json` (root script `"trial:kernel": "node standard/kernels/poof-kernel/build.mjs"`)
- Test: `standard/kernels/poof-kernel/tests/codec.rs`, `standard/packages/engine-trial/test/wgpu.test.ts`

**Interfaces:**
- Consumes: the three binary layouts and the fixtures from Tasks 2 and 3.
- Produces, from the crate through wasm-bindgen:

```rust
#[wasm_bindgen] pub struct Kernel;
#[wasm_bindgen] impl Kernel {
    pub async fn create(canvas: JsValue, api: String, width: u32, height: u32) -> Result<Kernel, JsValue>; // Err value is the string "api-unavailable: <detail>" or "init-failed: <detail>"
    pub fn info(&self) -> String;                                         // JSON of ExecutorInfo
    pub fn apply_resources(&mut self, bytes: &[u8]) -> Result<u32, JsValue>;  // Ok(seq)
    pub fn apply_world(&mut self, bytes: &[u8]) -> Result<u32, JsValue>;      // Ok(revision); Err is "<reason>:<index>"
    pub fn render(&mut self, frame: &[u8]) -> bool;
    pub async fn capture(&mut self, frame: &[u8]) -> Result<js_sys::Uint8Array, JsValue>; // colour (w*h*4), then ids (w*h*4, u32 LE), then depth (w*h*4, f32 LE)
    pub fn stats(&self) -> String;                                        // JSON of ExecutorStats
}
```

- Produces: `export function createWgpuExecutor(o: { glueUrl: string; wasmUrl: string }): Executor`, which encodes with `encodeResources`, `encodeBatch` and `encodeFrame` and so exercises the real boundary cost.
- Produces: `standard/kernels/poof-kernel/pkg/size.json` as `{ "rawBytes": number, "brotliBytes": number }`, read by the CLI into `ProbeReport.kernel`.

- [ ] **Step 1: Write the failing tests**

```rust
// tests/codec.rs  (native `cargo test`, no browser)
#[test] fn decodes_the_typescript_fixtures() {
    let w = decode_world(include_bytes!("../../../packages/engine-render3d/test/fixtures/probe-world.bin")).unwrap();
    assert_eq!(w.revision, 1); assert_eq!(w.create_handles.len(), 104);
    let r = decode_resources(include_bytes!("../../../packages/engine-render3d/test/fixtures/probe-resources.bin")).unwrap();
    assert_eq!(r.seq, 1);
    assert!(decode_frame(include_bytes!("../../../packages/engine-render3d/test/fixtures/probe-frame.bin")).is_ok());
}
#[test] fn refuses_truncated_and_corrupt_buffers_without_panicking() {
    assert!(decode_world(&[1, 2, 3]).is_err());
    let mut b = include_bytes!("../../../packages/engine-render3d/test/fixtures/probe-world.bin").to_vec(); b.truncate(b.len() - 4);
    assert!(decode_world(&b).is_err());
}
#[test] fn world_refuses_a_revision_gap_and_stays_unchanged() { /* same rule as Task 2 */ }
```

```ts
// wgpu.test.ts  (skipped with a printed reason when pkg/ is missing; GPU case needs POF_TRIAL_GPU=1)
it('the kernel on WebGPU passes the probe in installed Chrome', async () => {
  const r = await runMatrix({ browsers: ['chrome-gpu'], apis: ['webgpu'], executors: ['wgpu'], headed: true });
  expect(r.cells[0]).toMatchObject({ status: 'pass', failures: [] });
}, 180_000);
it('the kernel on WebGL2 either passes or is recorded with its reason', async () => {
  const r = await runMatrix({ browsers: ['chrome-gpu'], apis: ['webgl2'], executors: ['wgpu'], headed: true });
  expect(['pass', 'unsupported', 'fail']).toContain(r.cells[0].status);
  if (r.cells[0].status !== 'pass') expect(r.cells[0].detail.length).toBeGreaterThan(0);
}, 180_000);
```

- [ ] **Step 2: Run and see them fail.** Run: `cargo test --manifest-path standard/kernels/poof-kernel/Cargo.toml`.

- [ ] **Step 3: Implement the crate.** `crate-type = ["cdylib", "rlib"]`. Pin `wasm-bindgen` to the CLI version recorded in Task 1. Pin `wgpu` to its newest release that builds for `wasm32-unknown-unknown` with its WebGL feature; check wgpu's current documentation for the feature names and for whether one build can choose WebGPU or WebGL2 at run time, and write the version and that answer at the top of `Cargo.toml`. If one build cannot do both, `build.mjs` produces two artifacts (`pkg/webgpu/`, `pkg/webgl/`) and the loader picks by `api`. Use `opt-level = "z"`, `lto = true`, `panic = "abort"` for release, and no `unwrap` on any value that comes from a decoded buffer. No Bevy.

- [ ] **Step 4: Implement `build.mjs` and the loader.** `build.mjs` runs `cargo build --release --target wasm32-unknown-unknown`, then `wasm-bindgen --target web --out-dir pkg`, then writes `size.json` using `node:zlib` Brotli at quality 11.

- [ ] **Step 5: Build and run.** Run: `npm run trial:kernel`, then `cargo test --manifest-path standard/kernels/poof-kernel/Cargo.toml`, then `POF_TRIAL_GPU=1 npx vitest run --config standard/vitest.config.ts packages/engine-trial/test/wgpu.test.ts`.
Expected: the native tests pass; the WebGPU cell passes; the WebGL2 cell passes or carries a reason.

- [ ] **Step 6: Commit.** `git add standard/kernels/poof-kernel standard/packages/engine-exec-wgpu` then `git commit -m "feat(standard): Rust/wgpu kernel and engine-exec-wgpu pass the probe on WebGPU" -- standard/kernels/poof-kernel standard/packages/engine-exec-wgpu standard/packages/engine-trial package.json` . Confirm `git show --stat HEAD` contains no file under `target/` or `pkg/`.

---

### Task 10: Environment probes inside the sandboxed frame

**Files:**
- Create: `standard/packages/engine-trial/harness/env.ts`, `harness/envWorker.ts`
- Modify: `standard/packages/engine-trial/harness/frame.ts`, `src/server.ts`, `src/matrix.ts`, `src/report.ts`
- Test: `standard/packages/engine-trial/test/env.test.ts`

**Interfaces:**
- Produces:

```ts
export type Availability = 'yes' | 'no' | { error: string };
export interface EnvProbe {
  browser: BrowserId; browserVersion: string; isolation: 'none' | 'document-isolation-policy';
  origin: string;                       // must be 'null'
  crossOriginIsolated: boolean; sharedArrayBuffer: Availability;
  indexedDb: Availability; blobWorker: Availability;
  offscreenWebgl2InWorker: Availability; offscreenWebgpuInWorker: Availability;
  webgl2: { renderer: string; parallelShaderCompile: boolean } | 'no';
  webgpu: { vendor: string; architecture: string; features: string[] } | 'no';
}
export function runEnvProbes(o?: { browsers?: BrowserId[] }): Promise<EnvProbe[]>;   // two per browser: isolation 'none' and 'document-isolation-policy'
```

`ProbeReport.env` becomes `EnvProbe[]`. For the second variant the server adds `Document-Isolation-Policy: isolate-and-credentialless` to `frame.html`; the sandbox stays exactly `allow-scripts`.

- [ ] **Step 1: Write the failing test**

```ts
it('reports the sandboxed frame honestly in headless Chromium', async () => {
  const [plain, isolated] = await runEnvProbes({ browsers: ['chromium-swiftshader'] });
  expect(plain.origin).toBe('null'); expect(isolated.origin).toBe('null');
  expect(plain.crossOriginIsolated).toBe(false);
  expect(plain.indexedDb).not.toBe('yes');              // the stage 1 finding: storage is denied in the opaque frame
  expect(isolated.sharedArrayBuffer).toBeDefined();     // recorded for the report, not asserted either way: this is one of the things the trial is finding out
}, 120_000);
```

- [ ] **Step 2: Run and see it fail.**

- [ ] **Step 3: Implement.** Each probe catches its own error and stores the message; one failing probe never hides the others. `toMarkdown` gains an environment table.

- [ ] **Step 4: Run tests and typecheck.** Expected: PASS.

- [ ] **Step 5: Commit.** `git commit -m "feat(standard): environment probes for the sandboxed frame (storage, workers, shared memory)" -- standard/packages/engine-trial`

---

### Task 11: Run the matrix, record the evidence, update the docs

**Files:**
- Create: `standard/trials/evidence/phase1a-probe.json`, `standard/trials/evidence/phase1a-probe.md`
- Modify: `docs/architecture/standard.md` (packages table: the six new packages and the kernel crate; a short "3D executor trial" section pointing at the spec), `standard/README.md` (packages table), `.claude/fleet-memory.md` (append at most two lines)

**Interfaces:**
- Consumes: `npm run trial:probe`, `npm run trial:kernel`.

- [ ] **Step 1: Build the kernel and run the whole matrix on the real GPU**

Run: `npm run trial:kernel` then `npm run trial:probe -- --headed`
Expected: 3 browsers × the APIs each offers × 3 executors, plus the CPU reference. Exit 0 means `phaseCheck` passed: no cell is `fail` or `not-built`, and every `unsupported` cell names its reason.

- [ ] **Step 2: Read the report before trusting it**

Open `standard/trials/evidence/phase1a-probe.md`. Confirm by eye that the browser versions and GPU string are real, that at least one cell per executor is `pass`, and that the kernel sizes are present. A report with zero `pass` cells for an executor is a failed phase even if the exit code says otherwise.

- [ ] **Step 3: If a cell fails, fix once, then record**

Per the spec: one fix round per failing executor. Executors 1 and 2 must pass on WebGL2 and WebGPU. Executor 3 must pass on WebGPU; a WebGL2 failure there is recorded as a finding and does not block.

- [ ] **Step 4: Run the full gate**

Run: `npm run check:standard`
Expected: PASS. GPU-only tests print their skip reason.

- [ ] **Step 5: Update the docs and fleet memory, commit**

`git add standard/trials/evidence docs/architecture/standard.md standard/README.md` then `git commit -m "docs(standard): 3D executor trial phase 1a evidence and package map" -- standard/trials/evidence docs/architecture/standard.md standard/README.md`, then `git commit --only .claude/fleet-memory.md -m "chore(fleet-memory): 3d trial phase 1a"`.

**Phase 1a is done when** the committed report shows every executor drawing and reading back the probe scene in every browser and API this PC offers, with each unsupported combination written down. Phase 1 as a whole also needs plan 1b's check: one playable content profile above 4 GiB after deduplication.
