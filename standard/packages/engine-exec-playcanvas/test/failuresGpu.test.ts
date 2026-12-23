/**
 * What a failed batch or frame leaves behind on WebGPU, on a device that is a fake: every call answers, nothing is
 * drawn, and a test says which buffer has no memory. PlayCanvas itself runs for real on top of it, in its development
 * build, whose own error scopes catch the error first. The WebGL2 half is `failures.test.ts`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildProbeScene } from '@pof-std/engine-render3d';
import { createPlayCanvasExecutor } from '../src/index.ts';

const LIMITS = { maxTextureDimension2D: 8192, maxTextureDimension3D: 2048, maxTextureArrayLayers: 256, maxBufferSize: 268435456, maxColorAttachments: 8, maxStorageBufferBindingSize: 134217728,
  maxUniformBufferBindingSize: 65536, minUniformBufferOffsetAlignment: 256, maxComputeInvocationsPerWorkgroup: 256, maxTextureDimension1D: 8192 };

const VERTEX = 32;

/** `own` with every member it lacks answered by a value that can itself be called and read. */
function anything<T extends object>(own: T): T & Record<string, unknown> {
  return new Proxy(own, {
    get: (t, k) => (k in t ? Reflect.get(t, k) : typeof k !== 'string' || k === 'then' ? undefined : anything(() => anything({}))),
  }) as T & Record<string, unknown>;
}

function fakeGpu() {
  const scopes: { filter: string; error?: string }[] = [];
  const vertexBuffers = new Set<object>();
  let failing = false;
  /** An allocation the device has no memory for: the innermost out-of-memory scope catches it, as WebGPU does. */
  const allocate = (): void => {
    if (!failing) return;
    failing = false;
    const scope = scopes.findLast((s) => s.filter === 'out-of-memory');
    if (scope) scope.error ??= 'out of memory';
  };
  const device = anything({
    limits: LIMITS, features: new Set<string>(), label: '', lost: new Promise(() => {}),
    pushErrorScope: (filter: string) => void scopes.push({ filter }),
    popErrorScope: () => {
      const e = scopes.pop()?.error;
      return Promise.resolve(e === undefined ? null : { message: e });
    },
    createBuffer: (d: { size: number; usage: number }) => {
      const b: object = anything({ size: d.size, usage: d.usage, destroy: () => void vertexBuffers.delete(b), getMappedRange: () => new ArrayBuffer(d.size), mapAsync: async () => undefined });
      if (d.usage & VERTEX) vertexBuffers.add(b);
      allocate();
      return b;
    },
    addEventListener: () => {}, removeEventListener: () => {}, destroy: () => {},
  });
  const adapter = { info: { vendor: 'fake' }, features: new Set<string>(), limits: LIMITS, requestDevice: async () => device };
  const context = anything({ configure: () => {}, unconfigure: () => {}, getCurrentTexture: () => anything({ width: 256, height: 256, format: 'bgra8unorm', label: '' }) });
  /** The next buffer has no memory. */
  const failNext = (): void => {
    failing = true;
  };
  return { failNext, vertexBuffers, context, gpu: { requestAdapter: async () => adapter, getPreferredCanvasFormat: () => 'bgra8unorm', wgslLanguageFeatures: new Set<string>() } };
}

const settled = (): Promise<unknown> => new Promise((r) => setTimeout(r, 0));

async function started(f = fakeGpu(), batch: 'built' | 'refused' = 'built') {
  vi.stubGlobal('navigator', { gpu: f.gpu, userAgent: 'fake' });
  for (const [name, bits] of [['GPUTextureUsage', { COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16 }],
    ['GPUBufferUsage', { MAP_READ: 1, MAP_WRITE: 2, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX, UNIFORM: 64, STORAGE: 128, INDIRECT: 256, QUERY_RESOLVE: 512 }],
    ['GPUShaderStage', { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 }], ['GPUMapMode', { READ: 1, WRITE: 2 }], ['GPUColorWrite', { RED: 1, GREEN: 2, BLUE: 4, ALPHA: 8, ALL: 15 }]] as const) vi.stubGlobal(name, bits);
  const canvas = {
    width: 256, height: 256, style: {}, getContext: () => f.context, getBoundingClientRect: () => ({ width: 256, height: 256 }), addEventListener: () => {}, removeEventListener: () => {},
  } as unknown as HTMLCanvasElement;
  const ex = createPlayCanvasExecutor();
  expect(await ex.init({ api: 'webgpu', width: 256, height: 256, canvas })).toMatchObject({ ok: true, info: { api: 'webgpu' } });
  const s = buildProbeScene();
  if (batch === 'refused') {
    f.failNext();
    expect(await ex.applyResources(s.resources)).toMatchObject({ ok: false, reason: 'failed', detail: 'a GPU error while PlayCanvas built the batch: out of memory' });
  }
  expect(await ex.applyResources(s.resources)).toMatchObject({ ok: true });
  expect(ex.applyWorld(s.world)).toMatchObject({ ok: true });
  return { f, ex, frame: s.frame, bytes: () => { const b = ex.stats().resourceBytes; return [b.instanceGpu, b.captureTargetsGpu]; } };
}

/** How many vertex buffers the probe scene holds once a frame is drawn, when nothing ever failed. */
async function heldWhenNothingFails(): Promise<number> {
  const { f, ex, frame } = await started();
  ex.render({ ...frame, frame: 1 });
  const n = f.vertexBuffers.size;
  ex.destroy();
  return n;
}

describe('a failure on WebGPU', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('a batch the device has no memory for is refused and gives back what it made, and the same batch is built when there is', async () => {
    const held = await heldWhenNothingFails();
    const { f, ex, frame } = await started(fakeGpu(), 'refused');
    expect(ex.render({ ...frame, frame: 1 })).toEqual({ drawn: true });
    expect(f.vertexBuffers.size).toBe(held); // PlayCanvas frees them with the next frame it submits
    ex.destroy();
  });

  it('a render out of memory says so under its frame number, gives its instance buffers back, and the next one draws', async () => {
    const held = await heldWhenNothingFails();
    const { f, ex, frame, bytes } = await started();
    f.failNext();
    expect(ex.render({ ...frame, frame: 1 })).toEqual({ drawn: true }); // WebGPU answers later
    await settled();
    expect(ex.stats().lastRenderError).toEqual({ frame: 1, message: 'render: out of memory' });
    expect(bytes()[0]).toBe(0);
    expect(ex.render({ ...frame, frame: 2 })).toEqual({ drawn: true });
    await settled();
    expect(ex.stats().lastRenderError).toBeUndefined();
    expect(bytes()[0]).toBeGreaterThan(0);
    expect(f.vertexBuffers.size).toBe(held); // destroyed, not only forgotten
    ex.destroy();
  });

  it('a capture out of memory gives its targets back, and the next one is taken', async () => {
    const { f, ex, frame, bytes } = await started();
    f.failNext();
    await expect(ex.capture(frame)).rejects.toThrow('capture failed: out of memory');
    expect(bytes()).toEqual([0, 0]);
    expect(await ex.capture(frame)).toMatchObject({ width: 256, height: 256 });
    expect(bytes()[1]).toBeGreaterThan(0);
    ex.destroy();
  });
});
