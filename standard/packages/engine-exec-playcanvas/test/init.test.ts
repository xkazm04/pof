/**
 * The init paths that need no GPU: node has no DOM, no canvas, no WebGL2 and no WebGPU, so each of these must
 * answer `api-unavailable` with a detail naming what is missing, and none may throw. The drawing itself is proven
 * in a real browser by `engine-trial/test/playcanvas.test.ts`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildProbeScene } from '@pof-std/engine-render3d';
import { createPlayCanvasExecutor } from '../src/index.ts';

type FakeCanvas = HTMLCanvasElement;
const canvasWith = (getContext: () => unknown): FakeCanvas => ({ width: 256, height: 256, getContext }) as unknown as FakeCanvas;

describe('engine-exec-playcanvas init without a GPU', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('answers api-unavailable without a canvas, for both apis, and never throws', async () => {
    for (const api of ['webgl2', 'webgpu'] as const) {
      const r = await createPlayCanvasExecutor().init({ api, width: 256, height: 256 });
      expect(r).toMatchObject({ ok: false, reason: 'api-unavailable' });
      expect(!r.ok && r.detail).toMatch(/canvas/);
    }
  });

  it('answers api-unavailable for an api it does not draw, naming the api', async () => {
    const r = await createPlayCanvasExecutor().init({ api: 'cpu', width: 256, height: 256, canvas: canvasWith(() => null) });
    expect(r).toMatchObject({ ok: false, reason: 'api-unavailable' });
    expect(!r.ok && r.detail).toContain('cpu');
  });

  it('answers api-unavailable when the canvas gives no WebGL2 context', async () => {
    const r = await createPlayCanvasExecutor().init({ api: 'webgl2', width: 256, height: 256, canvas: canvasWith(() => null) });
    expect(r).toMatchObject({ ok: false, reason: 'api-unavailable' });
    expect(!r.ok && r.detail).toMatch(/WebGL2 context/);
  });

  it('answers api-unavailable when asking for the WebGL2 context throws', async () => {
    const canvas = canvasWith(() => {
      throw new Error('context creation exploded');
    });
    const r = await createPlayCanvasExecutor().init({ api: 'webgl2', width: 256, height: 256, canvas });
    expect(r).toMatchObject({ ok: false, reason: 'api-unavailable' });
    expect(!r.ok && r.detail).toMatch(/context creation exploded/);
  });

  it('answers api-unavailable for webgpu when navigator.gpu is missing', async () => {
    vi.stubGlobal('navigator', {});
    const r = await createPlayCanvasExecutor().init({ api: 'webgpu', width: 256, height: 256, canvas: canvasWith(() => null) });
    expect(r).toMatchObject({ ok: false, reason: 'api-unavailable' });
    expect(!r.ok && r.detail).toMatch(/navigator\.gpu/);
  });

  it('answers api-unavailable for webgpu when no adapter is offered', async () => {
    vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => null } });
    const r = await createPlayCanvasExecutor().init({ api: 'webgpu', width: 256, height: 256, canvas: canvasWith(() => null) });
    expect(r).toMatchObject({ ok: false, reason: 'api-unavailable' });
    expect(!r.ok && r.detail).toMatch(/adapter/);
  });

  it('answers init-failed for a non-positive size, before touching any context', async () => {
    const getContext = vi.fn(() => null);
    const r = await createPlayCanvasExecutor().init({ api: 'webgl2', width: 0, height: 256, canvas: canvasWith(getContext) });
    expect(r).toMatchObject({ ok: false, reason: 'init-failed' });
    expect(getContext).not.toHaveBeenCalled();
  });

  it('before a successful init: world batches apply, resources and capture refuse, stats are of nothing', async () => {
    const exec = createPlayCanvasExecutor();
    const scene = buildProbeScene();
    expect(exec.applyWorld(scene.world)).toEqual({ ok: true, revision: 1 });
    const res = await exec.applyResources(scene.resources);
    expect(res).toMatchObject({ ok: false, reason: 'failed' });
    await expect(exec.capture(scene.frame)).rejects.toThrow(/init/);
    expect(exec.render(scene.frame)).toEqual({ drawn: false });
    expect(exec.stats()).toMatchObject({ drawCalls: 0, instances: 0, appliedRevision: 1, appliedResourceSeq: 0 });
    // No device, so no PlayCanvas GPU total to read: gpu is omitted, never zeroed.
    expect(exec.stats().resourceBytes).toEqual({ meshCpu: 0 });
    exec.destroy();
  });
});
