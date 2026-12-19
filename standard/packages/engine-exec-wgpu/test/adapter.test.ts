/**
 * The adapter's own rules, against a fake kernel module (no wasm, no GPU): the boundary handshake at init, the
 * lifecycle, and the refusals it answers itself because the encoding cannot carry the input. The kernel itself is
 * proven in a real browser by `engine-trial/test/wgpu.test.ts`.
 */
import { afterEach, describe, expect, it } from 'vitest';
import {
  BATCH_MAGIC, BOUNDARY_VERSION, BUSY_DETAIL, FRAME_MAGIC, NOT_INITIALISED, RESOURCES_MAGIC, buildConformanceScene, decodeResources, emptyBatch,
  flatMaterial, zeroTextures,
} from '@pof-std/engine-render3d';
import { createWgpuExecutor } from '../src/index.ts';

interface Fake {
  boundary?: string;
  created: unknown[][];
  applied: Uint8Array[];
  seq: number;
  /** force_loss calls. */
  losses?: number;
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
    return {
      info: () => JSON.stringify({ executor: 'wgpu', api: args[1], adapter: 'fake', features: [], textureTargets: ['rgba8'], maxTextureSize: 8192 }),
      apply_resources: async (bytes) => { fake().applied.push(bytes); return ++fake().seq; },
      apply_world: () => 1,
      render: () => true,
      capture: async () => new Uint8Array(0),
      stats: () => JSON.stringify({ drawCalls: 0, triangles: 0, instances: 0, skippedInstances: 0, ignoredHandles: 0, resourceBytes: { meshGpu: 0 }, appliedRevision: 0, appliedResourceSeq: fake().seq }),
      is_lost: () => (fake().losses ?? 0) > 0,
      force_loss: () => { fake().losses = (fake().losses ?? 0) + 1; },
      release: () => {},
      free: () => {},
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

  it('refuses a kernel built for another boundary, naming its version and the command to rebuild', async () => {
    for (const [boundary, version] of [
      [JSON.stringify({ version: 0, batchMagic: BATCH_MAGIC, resourcesMagic: RESOURCES_MAGIC, frameMagic: FRAME_MAGIC }), '0'],
      [undefined, 'unknown'],
      ['not json', 'unknown'],
    ] as const) {
      globalThis.__poofFakeKernel = { boundary, created: [], applied: [], seq: 0 };
      expect(await executor().init(INIT)).toEqual({
        ok: false, reason: 'init-failed', detail: `kernel was built for boundary version ${version}; rebuild with npm run trial:kernel`,
      });
      expect(globalThis.__poofFakeKernel.created).toEqual([]); // no kernel was created
    }
    globalThis.__poofFakeKernel = {
      boundary: JSON.stringify({ version: BOUNDARY_VERSION, batchMagic: 1, resourcesMagic: RESOURCES_MAGIC, frameMagic: FRAME_MAGIC }),
      created: [], applied: [], seq: 0,
    };
    expect(await executor().init(INIT)).toMatchObject({ ok: false, reason: 'init-failed', detail: expect.stringMatching(/magics differ/) });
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
    expect(globalThis.__poofFakeKernel.created[0].slice(1)).toEqual(['webgpu', 64, 64, 9]);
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

  it('answers what the encoding cannot carry itself: a bad colour is failed (a seq gap first), a malformed world is malformed', async () => {
    globalThis.__poofFakeKernel = { boundary: CURRENT, created: [], applied: [], seq: 1 };
    const ex = executor();
    expect((await ex.init(INIT)).ok).toBe(true);
    const s = buildConformanceScene(zeroTextures('rgba8'));
    expect(await ex.applyResources(s.badColour)).toMatchObject({ ok: false, reason: 'seq-gap' }); // seq 3, applied 1
    expect(await ex.applyResources({ ...s.badColour, seq: 2 })).toEqual({
      ok: false, reason: 'failed', detail: 'command 0: baseColor must be four integers in 0..255',
    });
    expect(globalThis.__poofFakeKernel.applied).toEqual([]); // nothing reached the kernel
    const bad = emptyBatch(1);
    bad.create.handles = Uint32Array.of(1);
    expect(ex.applyWorld(bad)).toEqual({ ok: false, refusal: { reason: 'malformed', index: 0 } });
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
});
