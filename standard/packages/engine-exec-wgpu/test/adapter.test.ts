/**
 * The adapter's own rules, against a fake kernel module (no wasm, no GPU): the boundary handshake at init, the
 * lifecycle, the resource-batch refusals it answers with the shared ledger before anything is encoded (so their order
 * is every executor's), and how a refusal from the kernel reaches the caller. The kernel itself is proven in a real
 * browser by `engine-trial/test/wgpu.test.ts` and `wgpuWorld.test.ts`.
 */
import { afterEach, describe, expect, it } from 'vitest';
import {
  BATCH_MAGIC, BOUNDARY_VERSION, BUSY_DETAIL, DESTROYED_IN_INIT, FRAME_MAGIC, INITIALISING, NOT_INITIALISED, RESOURCES_MAGIC, UNSUPPORTED_LAYOUT, buildBoundary3Scene, buildConformanceScene, buildSkinScene, decodeResources, emptyBatch,
  flatMaterial, frameViolation, zeroTextures,
} from '@pof-std/engine-render3d';
import type { FrameRequest } from '@pof-std/engine-render3d';
import { createWgpuExecutor } from '../src/index.ts';

interface Fake {
  boundary?: string;
  created: unknown[][];
  applied: Uint8Array[];
  seq: number;
  /** force_loss calls. */
  losses?: number;
  /** When set, apply_resources rejects with this message. */
  reject?: string;
  /** When set, apply_resources waits for this promise before it settles. */
  hold?: Promise<void>;
  /** When set, info() answers this JSON instead of a complete one. */
  info?: string;
  /** Kernels released. */
  released?: number;
  /** Extra keys of the stats JSON. */
  stats?: Record<string, unknown>;
  /** Kernel methods that trap: each throws a `WebAssembly.RuntimeError`, as an aborted instance does. */
  trap?: string[];
}

declare global {
  var __poofFakeKernel: Fake | undefined;
}

/** A module that stands in for `pkg/poof_kernel.js`, reading its behaviour from `globalThis.__poofFakeKernel`. */
const GLUE = `data:text/javascript,${encodeURIComponent(`
const fake = () => globalThis.__poofFakeKernel;
export default async () => ({ memory: { buffer: new ArrayBuffer(65536 * 17) } });
export const boundary = fake().boundary === undefined ? undefined : () => fake().boundary;
export const Kernel = {
  create: async (...args) => {
    fake().created.push(args);
    let freed = false;
    // As wasm-bindgen does: a method on a freed handle throws, and a trap is a WebAssembly.RuntimeError.
    const on = (name, f) => (...a) => {
      if (freed) throw new Error('null pointer passed to rust');
      if ((fake().trap ?? []).includes(name)) throw new WebAssembly.RuntimeError('unreachable');
      return f(...a);
    };
    return {
      info: on('info', () => fake().info ?? JSON.stringify({ executor: 'wgpu', api: args[1], adapter: 'fake', features: [], textureTargets: ['rgba8'], maxTextureSize: 8192 })),
      apply_resources: on('apply_resources', async (bytes) => { fake().applied.push(bytes); if (fake().hold) await fake().hold; if (fake().reject !== undefined) throw fake().reject; return ++fake().seq; }),
      apply_world: on('apply_world', () => 1),
      render: on('render', () => true),
      capture: on('capture', async () => new Uint8Array(0)),
      stats: on('stats', () => JSON.stringify({ drawCalls: 0, triangles: 0, instances: 0, skippedInstances: 0, ignoredHandles: 0, resourceBytes: { meshGpu: 0 }, appliedRevision: 0, appliedResourceSeq: fake().seq, ...(fake().stats ?? {}) })),
      is_lost: on('is_lost', () => (fake().losses ?? 0) > 0),
      force_loss: on('force_loss', () => { fake().losses = (fake().losses ?? 0) + 1; }),
      release: on('release', () => { fake().released = (fake().released ?? 0) + 1; }),
      free: on('free', () => { freed = true; }),
    };
  },
};
`)}`;

const CURRENT = JSON.stringify({ version: BOUNDARY_VERSION, batchMagic: BATCH_MAGIC, resourcesMagic: RESOURCES_MAGIC, frameMagic: FRAME_MAGIC });
let n = 0;
/** A fresh module URL per executor, so each test's `boundary` export is read anew. */
const executor = () => createWgpuExecutor({ glueUrl: `${GLUE}%2F%2F${n++}`, wasmUrl: 'unused.wasm' });
const INIT = { api: 'webgpu', width: 64, height: 64 } as const;

describe('engine-exec-wgpu adapter', () => {
  afterEach(() => {
    globalThis.__poofFakeKernel = undefined;
  });

  it('refuses a kernel built for another boundary, naming its version, this adapter\'s version and the command to rebuild', async () => {
    for (const [boundary, version] of [
      [JSON.stringify({ version: 0, batchMagic: BATCH_MAGIC, resourcesMagic: RESOURCES_MAGIC, frameMagic: FRAME_MAGIC }), '0'],
      [undefined, 'unknown'],
      ['not json', 'unknown'],
    ] as const) {
      globalThis.__poofFakeKernel = { boundary, created: [], applied: [], seq: 0 };
      expect(await executor().init(INIT)).toEqual({
        ok: false, reason: 'init-failed', detail: `kernel was built for boundary version ${version}, this adapter speaks boundary version ${BOUNDARY_VERSION}; rebuild with npm run trial:kernel`,
      });
      expect(globalThis.__poofFakeKernel.created).toEqual([]); // no kernel was created
    }
    globalThis.__poofFakeKernel = {
      boundary: JSON.stringify({ version: BOUNDARY_VERSION, batchMagic: 1, resourcesMagic: RESOURCES_MAGIC, frameMagic: FRAME_MAGIC }),
      created: [], applied: [], seq: 0,
    };
    expect(await executor().init(INIT)).toEqual({
      ok: false, reason: 'init-failed',
      detail: `kernel was built for boundary version ${BOUNDARY_VERSION} (its format magics differ), this adapter speaks boundary version ${BOUNDARY_VERSION}; rebuild with npm run trial:kernel`,
    });
  });

  it('a second init while the first has not settled is refused and makes no kernel; a destroy before it settles ends it and frees the kernel it made', async () => {
    globalThis.__poofFakeKernel = { boundary: CURRENT, created: [], applied: [], seq: 0 };
    const ex = executor();
    const first = ex.init(INIT);
    expect(await ex.init(INIT)).toEqual({ ok: false, reason: 'init-failed', detail: INITIALISING });
    expect((await first).ok).toBe(true);
    expect(globalThis.__poofFakeKernel.created).toHaveLength(1);
    ex.destroy();
    expect(globalThis.__poofFakeKernel.released).toBe(1);
    const unconfigured: string[] = [];
    const canvas = { getContext: (kind: string) => ({ unconfigure: () => unconfigured.push(kind) }) } as unknown as HTMLCanvasElement;
    const pending = ex.init({ ...INIT, canvas });
    while (globalThis.__poofFakeKernel.created.length < 2) await Promise.resolve();
    ex.destroy(); // the kernel is being created: nobody else can free it
    expect(await pending).toEqual({ ok: false, reason: 'init-failed', detail: DESTROYED_IN_INIT });
    expect(globalThis.__poofFakeKernel.released).toBe(2);
    expect(unconfigured).toEqual(['webgpu']);
    expect(() => ex.stats()).toThrow(NOT_INITIALISED);
    expect((await ex.init(INIT)).ok).toBe(true);
    ex.destroy();
  });

  it('init refuses a presentSamples other than 1 or 4, naming it, before the kernel is loaded', async () => {
    globalThis.__poofFakeKernel = { boundary: CURRENT, created: [], applied: [], seq: 0 };
    expect(await executor().init({ ...INIT, presentSamples: 8 as 4 })).toEqual({ ok: false, reason: 'init-failed', detail: 'presentSamples must be 1 or 4, not 8' });
    expect(globalThis.__poofFakeKernel.created).toEqual([]);
  });

  it('passes the capacity to the kernel, keeps one init per life, and fails every call uninitialised', async () => {
    globalThis.__poofFakeKernel = { boundary: CURRENT, created: [], applied: [], seq: 0 };
    const ex = executor();
    const s = buildConformanceScene(zeroTextures('rgba8'));
    expect(() => ex.stats()).toThrow(NOT_INITIALISED);
    expect(() => ex.isLost()).toThrow(NOT_INITIALISED);
    expect(() => ex.render(s.frame)).toThrow(NOT_INITIALISED);
    expect(() => ex.applyWorld(s.world)).toThrow(NOT_INITIALISED);
    expect(() => ex.forceLoss()).toThrow(NOT_INITIALISED);
    await expect(ex.applyResources(s.resources)).rejects.toThrow(NOT_INITIALISED);
    await expect(ex.capture(s.frame)).rejects.toThrow(NOT_INITIALISED);
    expect(await ex.init({ ...INIT, capacity: 9 })).toMatchObject({ ok: true });
    expect(globalThis.__poofFakeKernel.created[0].slice(1)).toEqual(['webgpu', 64, 64, 9, 0]); // no instance limit given
    expect(await ex.init(INIT)).toEqual({ ok: false, reason: 'init-failed', detail: 'already initialised' });
    expect(ex.stats().resourceBytes).toEqual({ meshGpu: 0, wasmMemory: 65536 * 17 });
    ex.destroy();
    ex.destroy();
    expect(() => ex.stats()).toThrow(NOT_INITIALISED);
    expect((await ex.init(INIT)).ok).toBe(true);
    expect(globalThis.__poofFakeKernel.created[1][4]).toBe(16384); // the default capacity
  });

  it('destroy unconfigures the WebGPU canvas context the kernel presented to, and leaves a WebGL2 canvas alone', async () => {
    globalThis.__poofFakeKernel = { boundary: CURRENT, created: [], applied: [], seq: 0 };
    const asked: string[] = [];
    let unconfigured = 0;
    const canvas = { getContext: (kind: string) => (asked.push(kind), kind === 'webgpu' ? { unconfigure: () => unconfigured++ } : null) };
    const gpu = executor();
    expect((await gpu.init({ ...INIT, canvas: canvas as unknown as HTMLCanvasElement })).ok).toBe(true);
    gpu.destroy();
    gpu.destroy();
    expect(unconfigured).toBe(1);
    const gl = executor();
    expect((await gl.init({ ...INIT, api: 'webgl2', canvas: canvas as unknown as HTMLCanvasElement })).ok).toBe(true);
    gl.destroy();
    expect(asked).toEqual(['webgpu']);
  });

  it('refuses with the shared ledger in its order before encoding: seq-gap, then the first of failed and unknown-id, and an unsupported target', async () => {
    globalThis.__poofFakeKernel = { boundary: CURRENT, created: [], applied: [], seq: 0 };
    const ex = executor();
    expect((await ex.init(INIT)).ok).toBe(true);
    const s = buildConformanceScene(zeroTextures('rgba8'));
    expect(await ex.applyResources(s.badColour)).toEqual({ ok: false, reason: 'seq-gap', detail: 'expected seq 1, got 3' });
    expect(await ex.applyResources({ ...s.badColour, seq: 1 })).toEqual({
      ok: false, reason: 'failed', detail: 'command 0: baseColor must be four integers in 0..255',
    });
    // The carried gap of phase 1a: a release of an unknown id before a batch the encoding cannot carry is unknown-id.
    expect(await ex.applyResources(s.refusalOrder.releaseFirst)).toEqual({ ok: false, reason: 'unknown-id', detail: 'release of mesh 77, which is not held' });
    expect(await ex.applyResources(s.refusalOrder.invalidFirst)).toMatchObject({ ok: false, reason: 'failed', detail: expect.stringMatching(/^command 0: baseColor/) });
    // The fake lists rgba8 only, so a bc7 texture breaks a rule in command order (R28).
    const u = s.refusalOrder.unsupported('bc7');
    expect(await ex.applyResources(u.targetFirst)).toEqual({ ok: false, reason: 'failed', detail: 'command 0: texture target bc7 is not supported by this executor' });
    expect(await ex.applyResources(u.releaseFirst)).toMatchObject({ ok: false, reason: 'unknown-id' });
    // The side limit is the kernel's maxTextureSize (8192 in the fake).
    const huge = { op: 'createTexture' as const, id: 1, target: 'rgba8' as const, srgb: false, width: 8193, height: 1, levels: [new Uint8Array(8193 * 4)] };
    expect(await ex.applyResources({ seq: 1, commands: [huge] })).toEqual({ ok: false, reason: 'failed', detail: 'command 0: texture sides must be at most maxTextureSize 8192' });
    expect(globalThis.__poofFakeKernel.applied).toEqual([]); // nothing reached the kernel
    expect(ex.stats().appliedResourceSeq).toBe(0);
    const bad = emptyBatch(1);
    bad.create.handles = Uint32Array.of(1);
    expect(ex.applyWorld(bad)).toEqual({ ok: false, refusal: { reason: 'malformed', index: 0 } });
    ex.destroy();
  });

  it('tracks the held ids of each kind across accepted batches only, and a kernel refusal is failed with the kernel\'s reason', async () => {
    globalThis.__poofFakeKernel = { boundary: CURRENT, created: [], applied: [], seq: 0 };
    const ex = executor();
    expect((await ex.init(INIT)).ok).toBe(true);
    const s = buildConformanceScene(zeroTextures('rgba8'));
    const fake = globalThis.__poofFakeKernel;
    // A batch the kernel refuses changes nothing: the seq stays, and what it created is not held.
    fake.reject = 'failed: a GPU error while creating the batch\'s objects: out of memory';
    expect(await ex.applyResources(s.resources)).toEqual({ ok: false, reason: 'failed', detail: 'a GPU error while creating the batch\'s objects: out of memory' });
    fake.reject = 'something the kernel never says';
    expect(await ex.applyResources(s.resources)).toEqual({ ok: false, reason: 'failed', detail: 'something the kernel never says' });
    expect(await ex.applyResources({ seq: 1, commands: [{ op: 'release', kind: 'mesh', id: 1 }] })).toMatchObject({ ok: false, reason: 'unknown-id' });
    fake.reject = undefined;
    expect(await ex.applyResources(s.resources)).toEqual({ ok: true, seq: 1 });
    // Now mesh 1 and materials 1 and 2 are held: releasing them reaches the kernel, releasing them twice does not.
    const release = (seq: number, kind: 'mesh' | 'material' | 'texture', id: number) => ({ seq, commands: [{ op: 'release' as const, kind, id }] });
    expect(await ex.applyResources(release(2, 'material', 2))).toEqual({ ok: true, seq: 2 });
    expect(await ex.applyResources(release(3, 'material', 2))).toEqual({ ok: false, reason: 'unknown-id', detail: 'release of material 2, which is not held' });
    expect(await ex.applyResources(release(3, 'texture', 1))).toMatchObject({ ok: false, reason: 'unknown-id' });
    expect(fake.applied).toHaveLength(4); // the two refused by the kernel, then seq 1 and seq 2
    // After destroy and init the ledger starts again from seq 0 with nothing held.
    ex.destroy();
    fake.seq = 0;
    expect((await ex.init(INIT)).ok).toBe(true);
    expect(await ex.applyResources(release(1, 'mesh', 1))).toMatchObject({ ok: false, reason: 'unknown-id' });
    ex.destroy();
  });

  it('answers failed naming the loss once the kernel is lost, before the ledger, and sends nothing', async () => {
    globalThis.__poofFakeKernel = { boundary: CURRENT, created: [], applied: [], seq: 0 };
    const ex = executor();
    expect((await ex.init(INIT)).ok).toBe(true);
    ex.forceLoss();
    const s = buildConformanceScene(zeroTextures('rgba8'));
    expect(await ex.applyResources({ ...s.resources, seq: 9 })).toMatchObject({ ok: false, reason: 'failed', detail: expect.stringMatching(/lost/) });
    expect(globalThis.__poofFakeKernel.applied).toEqual([]);
    ex.destroy();
  });

  it('hands the kernel PRS2 bytes, answers busy itself to an overlapping batch, and passes forceLoss to the kernel', async () => {
    globalThis.__poofFakeKernel = { boundary: CURRENT, created: [], applied: [], seq: 0 };
    const ex = executor();
    const init = await ex.init(INIT);
    expect(init).toMatchObject({ ok: true, info: { textureTargets: ['rgba8'], maxTextureSize: 8192 } });
    const s = buildConformanceScene(zeroTextures('rgba8'));
    const first = ex.applyResources(s.resources);
    expect(await ex.applyResources({ seq: 2, commands: [flatMaterial(9, [1, 2, 3, 255])] })).toEqual({ ok: false, reason: 'busy', detail: BUSY_DETAIL });
    expect(await first).toEqual({ ok: true, seq: 1 });
    expect(globalThis.__poofFakeKernel.applied).toHaveLength(1); // the busy batch never reached the kernel
    const sent = globalThis.__poofFakeKernel.applied[0];
    const decoded = decodeResources(sent.buffer.slice(sent.byteOffset, sent.byteOffset + sent.byteLength) as ArrayBuffer);
    expect(decoded.ok && decoded.value.commands.map((c) => c.op)).toEqual(['createMesh', 'createMaterial', 'createMaterial']);
    expect(ex.isLost()).toBe(false);
    ex.forceLoss();
    expect(globalThis.__poofFakeKernel.losses).toBe(1);
    expect(ex.isLost()).toBe(true);
    ex.destroy();
  });

  it('passes the kernel\'s two batch figures through as typed stats entries, and an instance limit through to create', async () => {
    globalThis.__poofFakeKernel = { boundary: CURRENT, created: [], applied: [], seq: 0, stats: { lastBatchCopyBytes: 408, lastBatchStagedBytes: 0 } };
    const ex = createWgpuExecutor({ glueUrl: `${GLUE}%2F%2F${n++}`, wasmUrl: 'unused.wasm', maxInstanceBytes: 7200 });
    expect((await ex.init(INIT)).ok).toBe(true);
    expect(globalThis.__poofFakeKernel.created[0][5]).toBe(7200);
    expect(ex.stats()).toMatchObject({ lastBatchCopyBytes: 408, lastBatchStagedBytes: 0 });
    expect('features' in ex.stats()).toBe(false);
    // A kernel that reports neither: both entries are omitted, never zeroed.
    globalThis.__poofFakeKernel.stats = { lastBatchCopyBytes: 'x' };
    expect('lastBatchCopyBytes' in ex.stats() || 'lastBatchStagedBytes' in ex.stats()).toBe(false);
    ex.destroy();
  });

  it('a batch still pending when destroy and init run answers failed naming the destroy, and never reaches the new life\'s ledger', async () => {
    let release = (): void => {};
    globalThis.__poofFakeKernel = { boundary: CURRENT, created: [], applied: [], seq: 0, hold: new Promise<void>((r) => { release = r; }) };
    const ex = executor();
    expect((await ex.init(INIT)).ok).toBe(true);
    const s = buildConformanceScene(zeroTextures('rgba8'));
    const pending = ex.applyResources(s.resources);
    await new Promise((r) => setTimeout(r, 0)); // the batch has reached the kernel
    expect(globalThis.__poofFakeKernel.applied).toHaveLength(1);
    ex.destroy();
    expect((await ex.init(INIT)).ok).toBe(true);
    release();
    expect(await pending).toMatchObject({ ok: false, reason: 'failed', detail: expect.stringMatching(/destroyed/) });
    globalThis.__poofFakeKernel.hold = undefined;
    // The new life starts at seq 0 with nothing held: seq 1 is accepted, and mesh 1 (the old batch's) is not held.
    expect(await ex.applyResources({ seq: 1, commands: [{ op: 'release', kind: 'mesh', id: 1 }] })).toMatchObject({ ok: false, reason: 'unknown-id' });
    expect(await ex.applyResources({ seq: 1, commands: [flatMaterial(3, [1, 2, 3, 255])] })).toMatchObject({ ok: true });
    ex.destroy();
  });

  it('a destroy in the same turn as applyResources answers failed naming the destroy, never a rejection, and sends nothing', async () => {
    globalThis.__poofFakeKernel = { boundary: CURRENT, created: [], applied: [], seq: 0 };
    const ex = executor();
    expect((await ex.init(INIT)).ok).toBe(true);
    const s = buildConformanceScene(zeroTextures('rgba8'));
    // The kernel handle is freed before the batch's first microtask: no kernel method may be called on it.
    const pending = ex.applyResources(s.resources);
    ex.destroy();
    expect(await pending).toMatchObject({ ok: false, reason: 'failed', detail: expect.stringMatching(/destroyed/) });
    expect(globalThis.__poofFakeKernel.applied).toEqual([]);
  });

  it('busy belongs to a life: a batch of an ended life that settles late does not open the next life to an overlapping batch', async () => {
    let releaseFirst = (): void => {};
    let releaseSecond = (): void => {};
    const fake: Fake = { boundary: CURRENT, created: [], applied: [], seq: 0, hold: new Promise<void>((r) => { releaseFirst = r; }) };
    globalThis.__poofFakeKernel = fake;
    const ex = executor();
    expect((await ex.init(INIT)).ok).toBe(true);
    const s = buildConformanceScene(zeroTextures('rgba8'));
    const old = ex.applyResources(s.resources);
    await new Promise((r) => setTimeout(r, 0)); // the old life's batch is in the kernel
    ex.destroy();
    expect((await ex.init(INIT)).ok).toBe(true);
    fake.hold = new Promise<void>((r) => { releaseSecond = r; });
    const current = ex.applyResources(s.resources);
    await new Promise((r) => setTimeout(r, 0)); // the new life's batch is in the kernel
    releaseFirst();
    expect(await old).toMatchObject({ ok: false, reason: 'failed', detail: expect.stringMatching(/destroyed/) });
    // The new life's batch has not settled: a second one is busy, whatever the old life's batch did when it settled.
    expect(await ex.applyResources({ seq: 2, commands: [flatMaterial(9, [1, 2, 3, 255])] })).toEqual({ ok: false, reason: 'busy', detail: BUSY_DETAIL });
    releaseSecond();
    expect(await current).toMatchObject({ ok: true });
    ex.destroy();
  });

  it('a kernel trap is reported as the kernel aborted, every later call says so, destroy does not throw, and the page\'s next init is refused', async () => {
    const fake: Fake = { boundary: CURRENT, created: [], applied: [], seq: 0, trap: ['apply_resources'] };
    globalThis.__poofFakeKernel = fake;
    const glueUrl = `${GLUE}%2F%2F${n++}`;
    const ex = createWgpuExecutor({ glueUrl, wasmUrl: 'unused.wasm' });
    expect((await ex.init(INIT)).ok).toBe(true);
    const s = buildConformanceScene(zeroTextures('rgba8'));
    const aborted = /^the kernel aborted \(unreachable\)/;
    expect(await ex.applyResources(s.resources)).toEqual({ ok: false, reason: 'failed', detail: expect.stringMatching(aborted) });
    // The instance is gone: nothing more is asked of it, and each call says why in its own way.
    fake.trap = ['apply_resources', 'apply_world', 'render', 'capture', 'stats', 'is_lost', 'force_loss', 'release', 'free'];
    expect(await ex.applyResources(s.resources)).toEqual({ ok: false, reason: 'failed', detail: expect.stringMatching(aborted) });
    expect(ex.isLost()).toBe(true);
    expect(ex.render(s.frame)).toEqual({ drawn: false });
    expect(ex.stats()).toMatchObject({ appliedResourceSeq: 0, lastRenderError: { frame: s.frame.frame, message: expect.stringMatching(aborted) } });
    await expect(ex.capture(s.frame)).rejects.toThrow(/^capture failed: the kernel aborted/);
    expect(() => ex.applyWorld(s.world)).toThrow(aborted);
    expect(() => ex.forceLoss()).not.toThrow();
    expect(() => ex.destroy()).not.toThrow();
    expect(() => ex.stats()).toThrow(NOT_INITIALISED);
    // The glue module and its WebAssembly instance are one per page: another executor on it cannot start.
    const next = createWgpuExecutor({ glueUrl, wasmUrl: 'unused.wasm' });
    expect(await next.init(INIT)).toEqual({ ok: false, reason: 'init-failed', detail: expect.stringMatching(aborted) });
    expect(fake.created).toHaveLength(1);
  });

  it('a viewport side the frame encoding cannot carry is refused by the viewport rule: drawn false with viewport in the error, capture rejects, nothing reaches the kernel', async () => {
    const fake: Fake = { boundary: CURRENT, created: [], applied: [], seq: 0, trap: ['render', 'capture'] };
    globalThis.__poofFakeKernel = fake;
    const ex = executor();
    expect((await ex.init(INIT)).ok).toBe(true);
    const s = buildConformanceScene(zeroTextures('rgba8'));
    // The fake kernel traps on render and capture, so an answer here proves the frame was refused before it was sent.
    for (const [i, viewport] of [{ width: 64.5, height: 64 }, { width: 64, height: 2 ** 32 + 64 }, { width: Number.NaN, height: 64 }, { width: -1, height: 64 }].entries()) {
      const f = { ...s.frame, frame: 40 + i, viewport };
      expect(ex.render(f)).toEqual({ drawn: false });
      // The words the other executors use: `viewport WxH is outside 1..maxTextureSize`.
      expect(ex.stats().lastRenderError).toEqual({ frame: 40 + i, message: `viewport ${viewport.width}x${viewport.height} is outside 1..8192` });
      await expect(ex.capture(f)).rejects.toThrow(`capture failed: viewport ${viewport.width}x${viewport.height} is outside 1..8192`);
    }
    expect(ex.isLost()).toBe(false);
    // The next render that is sent clears it: the kernel's own stats answer again.
    fake.trap = [];
    expect(ex.render(s.frame)).toEqual({ drawn: true });
    expect('lastRenderError' in ex.stats()).toBe(false);
    // A side of 0, or above the kernel's limit, is refused here too, by the same shared rule (the fake would draw it).
    expect(ex.render({ ...s.frame, frame: 50, viewport: { width: 0, height: 64 } })).toEqual({ drawn: false });
    expect(ex.stats().lastRenderError).toEqual({ frame: 50, message: 'viewport 0x64 is outside 1..8192' });
    expect(ex.render({ ...s.frame, frame: 51, viewport: { width: 64, height: 8193 } })).toEqual({ drawn: false });
  });

  it('applies the shared frame rules before a frame is sent: a frame frameViolation refuses never reaches the kernel', async () => {
    const fake: Fake = { boundary: CURRENT, created: [], applied: [], seq: 0, trap: ['render', 'capture'] };
    globalThis.__poofFakeKernel = fake;
    const ex = executor();
    expect((await ex.init(INIT)).ok).toBe(true);
    const s = buildConformanceScene(zeroTextures('rgba8'));
    const lit = buildBoundary3Scene().diffuse.views[0].frame;
    const broken: [FrameRequest, string][] = [
      // The look check: a frame built for another definition of the look is refused, never drawn with a default.
      [{ ...lit, lighting: { ...lit.lighting!, lookHash: (lit.lighting!.lookHash ^ 1) >>> 0 } }, 'look \'realistic-v1\' is not the definition'],
      [{ ...lit, lighting: { ...lit.lighting!, sunDirection: [0, 0, 2] } }, 'lighting.sunDirection must be a unit vector'],
      [{ ...s.frame, tick: 1.5 }, 'tick must be an integer in 0..4294967295'],
      [{ ...s.frame, alpha: 1.5 }, 'alpha must be a finite number in 0..1'],
      [{ ...s.frame, view: new Float32Array(16).fill(Number.NaN) }, 'view must be 16 finite numbers'],
    ];
    // The fake kernel traps on render and capture, so an answer here proves the frame was refused before it was sent.
    for (const [i, [f, why]] of broken.entries()) {
      const expected = frameViolation(f, { maxTextureSize: 8192 })!;
      expect(expected, why).toContain(why);
      expect(ex.render({ ...f, frame: 60 + i }), why).toEqual({ drawn: false });
      expect(ex.stats().lastRenderError, why).toEqual({ frame: 60 + i, message: expected });
      await expect(ex.capture({ ...f, frame: 60 + i })).rejects.toThrow(`capture failed: ${expected}`);
    }
    expect(ex.isLost()).toBe(false);
    fake.trap = [];
    // A frame the rules accept is sent, lit or not; the kernel's own stats answer again.
    expect(ex.render(lit)).toEqual({ drawn: true });
    expect('lastRenderError' in ex.stats()).toBe(false);
  });

  it('reports the anisotropy the kernel applies, 1 when the kernel names none', async () => {
    globalThis.__poofFakeKernel = { boundary: CURRENT, created: [], applied: [], seq: 0 };
    expect(await executor().init(INIT)).toMatchObject({ ok: true, info: { maxAnisotropy: 1 } });
    globalThis.__poofFakeKernel = {
      boundary: CURRENT, created: [], applied: [], seq: 0,
      info: JSON.stringify({ executor: 'wgpu', api: 'webgl2', adapter: 'fake', features: [], textureTargets: ['rgba8'], maxTextureSize: 8192, maxAnisotropy: 16 }),
    };
    expect(await executor().init(INIT)).toMatchObject({ ok: true, info: { maxAnisotropy: 16 } });
  });

  it('reports no skinning whatever the kernel says, has no applyPoses, and refuses a skin1 mesh by name before anything reaches the kernel', async () => {
    globalThis.__poofFakeKernel = {
      boundary: CURRENT, created: [], applied: [], seq: 0,
      info: JSON.stringify({ executor: 'wgpu', api: 'webgpu', adapter: 'fake', features: [], textureTargets: ['rgba8'], maxTextureSize: 8192, capabilities: { skinning: true } }),
    };
    const ex = executor();
    const r = await ex.init(INIT);
    expect(r.ok && r.info.capabilities).toEqual({ skinning: false });
    expect(ex.applyPoses).toBeUndefined();
    const { skinned, plain, index } = buildSkinScene().unsupported;
    expect(await ex.applyResources(skinned)).toEqual({
      ok: false, reason: 'failed', detail: `command ${index}: ${UNSUPPORTED_LAYOUT}: this executor does not draw skin1 meshes (capabilities.skinning is false)`,
    });
    // The kernel's own decoder would answer bad-layout for code 3; it is never asked.
    expect(globalThis.__poofFakeKernel.applied).toEqual([]);
    expect(await ex.applyResources(plain)).toEqual({ ok: true, seq: 1 });
    expect(globalThis.__poofFakeKernel.applied).toHaveLength(1);
    ex.destroy();
  });

  it('a trap in render or in destroy is caught the same way', async () => {
    const fake: Fake = { boundary: CURRENT, created: [], applied: [], seq: 0, trap: ['render'] };
    globalThis.__poofFakeKernel = fake;
    const ex = executor();
    expect((await ex.init(INIT)).ok).toBe(true);
    const s = buildConformanceScene(zeroTextures('rgba8'));
    expect(ex.render(s.frame)).toEqual({ drawn: false });
    expect(ex.stats().lastRenderError).toEqual({ frame: s.frame.frame, message: expect.stringMatching(/^the kernel aborted \(unreachable\)/) });
    ex.destroy();
    const other = executor();
    fake.trap = ['release'];
    expect((await other.init(INIT)).ok).toBe(true);
    expect(() => other.destroy()).not.toThrow();
    expect(() => other.stats()).toThrow(NOT_INITIALISED);
  });

  it('a kernel whose info lacks the boundary-2 fields is refused at init with the rebuild hint and released', async () => {
    globalThis.__poofFakeKernel = {
      boundary: CURRENT, created: [], applied: [], seq: 0, info: JSON.stringify({ executor: 'wgpu', api: 'webgpu', adapter: 'fake', features: [] }),
    };
    const ex = executor();
    let unconfigured = 0;
    const canvas = { getContext: () => ({ unconfigure: () => unconfigured++ }) } as unknown as HTMLCanvasElement;
    expect(await ex.init({ ...INIT, canvas })).toMatchObject({ ok: false, reason: 'init-failed', detail: expect.stringMatching(/textureTargets.*rebuild with npm run trial:kernel/) });
    expect(globalThis.__poofFakeKernel.released).toBe(1);
    expect(unconfigured).toBe(1); // the kernel had configured it on a device that is now destroyed
    expect(() => ex.stats()).toThrow(NOT_INITIALISED); // no half-initialised kernel
    globalThis.__poofFakeKernel.info = 'not json';
    expect(await ex.init(INIT)).toMatchObject({ ok: false, reason: 'init-failed' });
    globalThis.__poofFakeKernel.info = undefined;
    expect((await ex.init(INIT)).ok).toBe(true);
    ex.destroy();
  });
});
