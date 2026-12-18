/**
 * The init paths that need no GPU: node has no DOM, no canvas and no WebGL2, so every one of these must answer
 * `api-unavailable` with a detail naming what is missing (an exception is `init-failed`), and none may throw. The drawing itself is proven in a
 * real browser by `engine-trial/test/poofGl.test.ts`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NOT_INITIALISED, buildProbeScene, probeDestroyStep } from '@pof-std/engine-render3d';
import { createPoofExecutor } from '../src/index.ts';

type FakeCanvas = HTMLCanvasElement;
const canvasWith = (getContext: () => unknown): FakeCanvas => ({ width: 256, height: 256, getContext }) as unknown as FakeCanvas;

describe('engine-exec-poof init without a GPU', () => {
  it('answers api-unavailable without a canvas and never throws', async () => {
    const r = await createPoofExecutor().init({ api: 'webgl2', width: 256, height: 256 });
    expect(r).toMatchObject({ ok: false, reason: 'api-unavailable' });
    expect(!r.ok && r.detail).toMatch(/canvas/);
  });

  it('answers api-unavailable when the canvas gives no WebGL2 context', async () => {
    const r = await createPoofExecutor().init({ api: 'webgl2', width: 256, height: 256, canvas: canvasWith(() => null) });
    expect(r).toMatchObject({ ok: false, reason: 'api-unavailable' });
    expect(!r.ok && r.detail).toMatch(/WebGL2 context/);
  });

  it('answers init-failed, not api-unavailable, when asking for the context throws', async () => {
    const canvas = canvasWith(() => {
      throw new Error('context creation exploded');
    });
    const r = await createPoofExecutor().init({ api: 'webgl2', width: 256, height: 256, canvas });
    expect(r).toMatchObject({ ok: false, reason: 'init-failed' });
    expect(!r.ok && r.detail).toMatch(/context creation exploded/);
  });

  it('answers api-unavailable for an api it does not draw, naming the api', async () => {
    const r = await createPoofExecutor().init({ api: 'cpu', width: 256, height: 256 });
    expect(r).toMatchObject({ ok: false, reason: 'api-unavailable' });
    expect(!r.ok && r.detail).toContain('cpu');
  });

  it('after a context loss: isLost, capture rejects, applyResources fails, render draws nothing, the world and stats still answer', async () => {
    // A minimal fake WebGL2 context: UPPER_CASE names are distinct constants, every call succeeds, readPixels
    // writes nothing (as on a lost context). It only needs to carry init through to a held context.
    let lost = false;
    const constants = new Map<string, number>();
    const constant = (name: string): number => {
      if (!constants.has(name)) constants.set(name, 0x1000 + constants.size);
      return constants.get(name)!;
    };
    const methods: Record<string, (...a: unknown[]) => unknown> = {
      isContextLost: () => lost,
      checkFramebufferStatus: () => constant('FRAMEBUFFER_COMPLETE'),
      getParameter: () => 8,
      getExtension: () => null,
      getShaderInfoLog: () => '',
      getError: () => constant('NO_ERROR'),
      getProgramInfoLog: () => '',
    };
    const fake: object = new Proxy({ canvas: { width: 256, height: 256 } }, {
      get(target, name) {
        if (typeof name !== 'string') return undefined;
        if (name in target) return (target as Record<string, unknown>)[name];
        if (/^[A-Z0-9_]+$/.test(name)) return constant(name);
        return methods[name] ?? (() => ({}));
      },
    });
    const ex = createPoofExecutor();
    const s = buildProbeScene();
    const canvas = canvasWith(() => fake);
    expect(await ex.init({ api: 'webgl2', width: 256, height: 256, canvas })).toMatchObject({ ok: true });
    expect((await ex.applyResources(s.resources)).ok).toBe(true);
    ex.applyWorld(s.world);
    expect(ex.render({ ...s.frame, viewport: { width: 128, height: 64 } })).toEqual({ drawn: true });
    expect([canvas.width, canvas.height]).toEqual([128, 64]); // render resized the canvas to the viewport
    expect(ex.stats().resourceBytes).toMatchObject({ presentTargetsGpu: 128 * 64 * 4, captureTargetsGpu: 0 });
    expect(ex.isLost()).toBe(false);
    lost = true;
    expect(ex.isLost()).toBe(true);
    await expect(ex.capture(s.frame)).rejects.toThrow(/context is lost/);
    expect(ex.render(s.frame)).toEqual({ drawn: false });
    expect(ex.stats().lastRenderError).toMatch(/lost/);
    expect(await ex.applyResources({ seq: 2, commands: [] })).toEqual({ ok: false, reason: 'failed', detail: 'the WebGL2 context is lost' });
    expect(ex.applyWorld(probeDestroyStep(s).world)).toEqual({ ok: true, revision: 2 });
    lost = false; // a context the browser restores does not make the executor un-lost
    expect(ex.isLost()).toBe(true);
    ex.destroy();
  });

  it('before a successful init and after destroy every method but init and destroy fails with executor is not initialised', async () => {
    const ex = createPoofExecutor();
    const s = buildProbeScene();
    const check = async () => {
      for (const call of [() => ex.applyWorld(s.world), () => ex.render(s.frame), () => ex.stats(), () => ex.isLost()]) {
        expect(call).toThrow(NOT_INITIALISED);
      }
      await expect(ex.applyResources(s.resources)).rejects.toThrow(NOT_INITIALISED);
      await expect(ex.capture(s.frame)).rejects.toThrow(NOT_INITIALISED);
    };
    ex.destroy();
    await check();
    expect((await ex.init({ api: 'webgl2', width: 256, height: 256 })).ok).toBe(false); // no canvas: still uninitialised
    await check();
  });
});

/**
 * WebGPU without a GPU: `navigator.gpu` is stubbed per test and restored afterwards. The fake device is an object
 * whose every method succeeds and returns another such object, never thenable, with `lost` under the test's
 * control. It cannot draw, so these tests prove the paths around drawing: init answers, loss handling and the
 * counting in `stats()`. The drawing itself is proven on a real GPU by `engine-trial/test/poofGpu.test.ts`.
 */
type Anything = Record<string, unknown>;
function anything(own: Anything = {}): Anything {
  return new Proxy(own, {
    get(t, name) {
      if (typeof name !== 'string' || name === 'then') return undefined;
      if (name in t) return t[name];
      return () => anything();
    },
  });
}

interface FakeGpu {
  device: Anything;
  lose(message: string): void;
  calls: { pipelinesAsync: number; pipelinesSync: number };
}

function fakeDevice(o: { pipeline?: Promise<unknown>; mapAsync?: () => Promise<void> } = {}): FakeGpu {
  let lose!: (info: { reason: string; message: string }) => void;
  const lost = new Promise<{ reason: string; message: string }>((r) => (lose = r));
  const calls = { pipelinesAsync: 0, pipelinesSync: 0 };
  const device = anything({
    lost,
    queue: anything(),
    createRenderPipelineAsync: () => {
      calls.pipelinesAsync++;
      return o.pipeline ?? Promise.resolve(anything());
    },
    createRenderPipeline: () => {
      calls.pipelinesSync++;
      return anything();
    },
    createBuffer: (d: { size: number }) =>
      anything({ size: d.size, mapAsync: o.mapAsync ?? (async () => {}), getMappedRange: () => new ArrayBuffer(d.size) }),
    popErrorScope: async () => null,
  });
  return { device, calls, lose: (message) => lose({ reason: 'unknown', message }) };
}

const gpuWith = (requestAdapter: () => Promise<unknown>) => ({ gpu: { requestAdapter } });
const adapterFor = (device: Anything | (() => Promise<Anything>)) => ({
  info: { vendor: 'fake', architecture: 'test', device: '', description: 'Fake GPU' },
  features: new Set<string>(),
  requestDevice: typeof device === 'function' ? device : async () => device,
});
/** A canvas whose webgpu context accepts everything (an `anything()` object). */
const gpuCanvas = (): FakeCanvas => canvasWith(() => anything());
const WEBGPU = { api: 'webgpu', width: 256, height: 256 } as const;
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('engine-exec-poof WebGPU without a GPU', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('answers api-unavailable when navigator.gpu is missing or returns no adapter', async () => {
    vi.stubGlobal('navigator', {});
    const none = await createPoofExecutor().init(WEBGPU);
    expect(none).toMatchObject({ ok: false, reason: 'api-unavailable' });
    expect(!none.ok && none.detail).toMatch(/navigator\.gpu/);

    vi.stubGlobal('navigator', gpuWith(async () => null));
    const noAdapter = await createPoofExecutor().init(WEBGPU);
    expect(noAdapter).toMatchObject({ ok: false, reason: 'api-unavailable' });
    expect(!noAdapter.ok && noAdapter.detail).toMatch(/adapter/);

    vi.stubGlobal('navigator', gpuWith(async () => {
      throw new Error('adapter request exploded');
    }));
    const threw = await createPoofExecutor().init(WEBGPU);
    expect(threw).toMatchObject({ ok: false, reason: 'init-failed' }); // an exception is not an absent api
    expect(!threw.ok && threw.detail).toMatch(/adapter request exploded/);
  });

  it('answers init-failed when the device cannot be created', async () => {
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(async () => {
      throw new Error('device request refused');
    })));
    const r = await createPoofExecutor().init(WEBGPU);
    expect(r).toMatchObject({ ok: false, reason: 'init-failed' });
    expect(!r.ok && r.detail).toMatch(/device request refused/);
  });

  it('answers init-failed with the loss message when the device is lost during init, and does not hang', async () => {
    const fake = fakeDevice({ pipeline: new Promise(() => {}) }); // pipeline creation never settles
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device)));
    const pending = createPoofExecutor().init(WEBGPU);
    await tick();
    fake.lose('driver reset during init');
    const r = await pending;
    expect(r).toMatchObject({ ok: false, reason: 'init-failed' });
    expect(!r.ok && r.detail).toMatch(/driver reset during init/);
  });

  it('reports the adapter, creates its two pipelines (capture, present) asynchronously at init, and none per frame', async () => {
    const fake = fakeDevice();
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device)));
    const ex = createPoofExecutor();
    const r = await ex.init({ ...WEBGPU, canvas: gpuCanvas() });
    expect(r).toMatchObject({ ok: true, info: { executor: 'poof', api: 'webgpu', adapter: 'Fake GPU' } });
    const s = buildProbeScene();
    expect(await ex.applyResources(s.resources)).toEqual({ ok: true, seq: 1 });
    ex.applyWorld(s.world);
    for (let i = 0; i < 3; i++) expect(ex.render(s.frame)).toEqual({ drawn: true });
    await ex.capture(s.frame);
    expect(fake.calls).toEqual({ pipelinesAsync: 2, pipelinesSync: 0 });
    expect(await ex.init(WEBGPU)).toEqual({ ok: false, reason: 'init-failed', detail: 'already initialised' });
    ex.destroy();
  });

  it('counts what it drew: grouped by mesh and material, skipping instances without resources, ignoring dead handles', async () => {
    const fake = fakeDevice();
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device)));
    const ex = createPoofExecutor();
    expect(await ex.init({ ...WEBGPU, canvas: gpuCanvas() })).toMatchObject({ ok: true });
    const s = buildProbeScene();
    await ex.applyResources(s.resources);
    ex.applyWorld(s.world);
    expect(ex.render(s.frame)).toEqual({ drawn: true });
    expect(ex.stats()).toMatchObject({ drawCalls: 4, instances: 104, triangles: 208, skippedInstances: 0, appliedResourceSeq: 1 });

    // A gap and an unknown release are refused and change nothing.
    expect(await ex.applyResources({ seq: 3, commands: [] })).toMatchObject({ ok: false, reason: 'seq-gap' });
    const refused = await ex.applyResources({
      seq: 2, commands: [{ op: 'release', kind: 'material', id: 4 }, { op: 'release', kind: 'mesh', id: 99 }],
    });
    expect(refused).toMatchObject({ ok: false, reason: 'unknown-id' });
    ex.render(s.frame);
    expect(ex.stats()).toMatchObject({ drawCalls: 4, instances: 104, skippedInstances: 0, appliedResourceSeq: 1 });

    // Without material 4, entity 104 is skipped and counted.
    expect(await ex.applyResources({ seq: 2, commands: [{ op: 'release', kind: 'material', id: 4 }] })).toEqual({ ok: true, seq: 2 });
    ex.render(s.frame);
    expect(ex.stats()).toMatchObject({ drawCalls: 3, instances: 103, triangles: 206, skippedInstances: 1 });

    // A destroyed handle still in the draw list is ignored, not counted; without a list every live instance draws.
    ex.applyWorld(probeDestroyStep(s).world);
    ex.render(s.frame);
    // Entity 101 was material 1's only instance, so its group (and draw call) goes too.
    expect(ex.stats()).toMatchObject({ drawCalls: 2, instances: 102, triangles: 204, skippedInstances: 1, appliedRevision: 2 });
    // A list naming a strict subset draws only that subset (handles 2..11: 102, 104 without material, 103, 1000..1006);
    // without a list the same world draws every live instance.
    const subset = s.frame.draw!.handles.slice(1, 11);
    ex.render({ ...s.frame, draw: { handles: subset, lods: new Uint8Array(subset.length) } });
    expect(ex.stats()).toMatchObject({ drawCalls: 2, instances: 9, skippedInstances: 1 });
    ex.render({ ...s.frame, draw: undefined });
    expect(ex.stats()).toMatchObject({ drawCalls: 2, instances: 102, skippedInstances: 1 });
    expect(ex.stats().resourceBytes).toEqual({
      meshGpu: 48 + 24, meshCpu: 0, instanceGpu: 128 * 72, instanceCpu: 128 * 72, worldCpu: 16384 * 84,
      presentTargetsGpu: 256 * 256 * 4, captureTargetsGpu: 0, // no capture yet: its targets do not exist
    });
    ex.destroy();
  });

  it('after a device loss: isLost, capture rejects, applyResources fails, render draws nothing, world and stats answer', async () => {
    const fake = fakeDevice();
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device)));
    const ex = createPoofExecutor();
    expect(await ex.init({ ...WEBGPU, canvas: gpuCanvas() })).toMatchObject({ ok: true });
    const s = buildProbeScene();
    await ex.applyResources(s.resources);
    ex.applyWorld(s.world);
    expect(ex.isLost()).toBe(false);
    fake.lose('device removed');
    await tick();
    expect(ex.isLost()).toBe(true);
    await expect(ex.capture(s.frame)).rejects.toThrow(/device is lost: device removed/);
    expect(await ex.applyResources({ seq: 2, commands: [] })).toMatchObject({ ok: false, reason: 'failed', detail: expect.stringMatching(/lost: device removed/) });
    expect(ex.render(s.frame)).toEqual({ drawn: false });
    expect(ex.stats()).toMatchObject({ appliedResourceSeq: 1, lastRenderError: expect.stringMatching(/lost/) });
    expect(ex.applyWorld(probeDestroyStep(s).world)).toEqual({ ok: true, revision: 2 });
    ex.destroy();
  });

  it('render without a canvas answers drawn: false and says why', async () => {
    const fake = fakeDevice();
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device)));
    const ex = createPoofExecutor();
    expect(await ex.init(WEBGPU)).toMatchObject({ ok: true });
    expect(ex.render(buildProbeScene().frame)).toEqual({ drawn: false });
    expect(ex.stats().lastRenderError).toMatch(/no canvas/);
    ex.destroy();
  });

  it('a GPU error while creating a batch fails it and changes nothing', async () => {
    const fake = fakeDevice();
    let scopes = 0;
    fake.device.popErrorScope = async () => (++scopes === 3 ? { message: 'out of memory' } : null); // init pops one
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device)));
    const ex = createPoofExecutor();
    expect(await ex.init(WEBGPU)).toMatchObject({ ok: true });
    const s = buildProbeScene();
    expect(await ex.applyResources(s.resources)).toEqual({
      ok: false, reason: 'failed', detail: "a GPU error while creating the batch's buffers: out of memory",
    });
    expect(ex.stats()).toMatchObject({ appliedResourceSeq: 0, resourceBytes: { meshGpu: 0 } });
    expect(await ex.applyResources(s.resources)).toEqual({ ok: true, seq: 1 });
    ex.destroy();
  });

  it('a capture waiting on readback rejects when the device is lost instead of hanging', async () => {
    const fake = fakeDevice({ mapAsync: () => new Promise(() => {}) }); // the readback never maps
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device)));
    const ex = createPoofExecutor();
    expect(await ex.init(WEBGPU)).toMatchObject({ ok: true });
    const s = buildProbeScene();
    await ex.applyResources(s.resources);
    ex.applyWorld(s.world);
    const pending = ex.capture(s.frame);
    await tick();
    fake.lose('lost while mapping');
    await expect(pending).rejects.toThrow(/lost while mapping/);
    ex.destroy();
  });
});
