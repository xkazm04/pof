/**
 * The init paths that need no GPU: node has no DOM, no canvas, no WebGL2 and no WebGPU, so each of these must
 * answer `api-unavailable` with a detail naming what is missing (an exception is `init-failed`), and none may throw. The drawing itself is proven
 * in a real browser by `engine-trial/test/playcanvas.test.ts` and `engine-trial/test/playcanvasWorld.test.ts`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DESTROYED_IN_INIT, INITIALISING, NOT_INITIALISED, buildProbeScene } from '@pof-std/engine-render3d';
import { RELEASE_SOURCES_FEATURE, createPlayCanvasExecutor } from '../src/index.ts';
import { featuresOf } from '../src/pcExecutor.ts';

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

  it('answers init-failed, not api-unavailable, when asking for the WebGL2 context throws', async () => {
    const canvas = canvasWith(() => {
      throw new Error('context creation exploded');
    });
    const r = await createPlayCanvasExecutor().init({ api: 'webgl2', width: 256, height: 256, canvas });
    expect(r).toMatchObject({ ok: false, reason: 'init-failed' });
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

  it('a second init while the first has not settled is refused; a destroy before it settles ends it, and no PlayCanvas device is made', async () => {
    let settle = (_: unknown): void => {};
    let asked = 0;
    vi.stubGlobal('navigator', { gpu: { requestAdapter: () => (asked++, new Promise((r) => (settle = r))) } });
    const exec = createPlayCanvasExecutor();
    const init = { api: 'webgpu', width: 256, height: 256, canvas: canvasWith(() => null) } as const;
    const first = exec.init(init);
    const waited = new Promise((r) => setTimeout(() => r('still waiting'), 0));
    expect(await Promise.race([exec.init(init), waited])).toEqual({ ok: false, reason: 'init-failed', detail: INITIALISING });
    expect(asked).toBe(1);
    exec.destroy();
    settle({ info: {}, features: new Set() });
    expect(await first).toEqual({ ok: false, reason: 'init-failed', detail: DESTROYED_IN_INIT });
    expect(() => exec.stats()).toThrow(NOT_INITIALISED);
    const next = exec.init(init); // the next life may start
    settle(null);
    expect(await next).toMatchObject({ ok: false, reason: 'api-unavailable' });
  });

  it('answers init-failed for a presentSamples other than 1 or 4, naming it, before touching any context', async () => {
    const getContext = vi.fn(() => null);
    const r = await createPlayCanvasExecutor().init({ api: 'webgl2', width: 256, height: 256, canvas: canvasWith(getContext), presentSamples: 8 as 4 });
    expect(r).toEqual({ ok: false, reason: 'init-failed', detail: 'presentSamples must be 1 or 4, not 8' });
    expect(getContext).not.toHaveBeenCalled();
  });

  it('answers init-failed for a non-positive size, before touching any context', async () => {
    const getContext = vi.fn(() => null);
    const r = await createPlayCanvasExecutor().init({ api: 'webgl2', width: 0, height: 256, canvas: canvasWith(getContext) });
    expect(r).toMatchObject({ ok: false, reason: 'init-failed' });
    expect(getContext).not.toHaveBeenCalled();
  });

  it('answers init-failed for webgpu when requestAdapter throws: an exception is not an absent api', async () => {
    vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => { throw new Error('adapter request exploded'); } } });
    const r = await createPlayCanvasExecutor().init({ api: 'webgpu', width: 256, height: 256, canvas: canvasWith(() => null) });
    expect(r).toMatchObject({ ok: false, reason: 'init-failed' });
    expect(!r.ok && r.detail).toMatch(/adapter request exploded/);
  });

  it('before a successful init and after destroy every method but init and destroy fails with executor is not initialised', async () => {
    const exec = createPlayCanvasExecutor();
    const scene = buildProbeScene();
    const check = async () => {
      for (const call of [() => exec.applyWorld(scene.world), () => exec.render(scene.frame), () => exec.stats(), () => exec.isLost()]) {
        expect(call).toThrow(NOT_INITIALISED);
      }
      await expect(exec.applyResources(scene.resources)).rejects.toThrow(NOT_INITIALISED);
      await expect(exec.capture(scene.frame)).rejects.toThrow(NOT_INITIALISED);
    };
    exec.destroy(); // safe before init
    await check();
    expect((await exec.init({ api: 'webgl2', width: 256, height: 256 })).ok).toBe(false); // no canvas: still uninitialised
    await check();
    exec.destroy();
  });

  it('init refuses a PlayCanvas of another version before it touches anything, with init-failed naming both versions', async () => {
    const getContext = vi.fn(() => null);
    const exec = createPlayCanvasExecutor({ loadedVersion: '2.25.1' });
    const r = await exec.init({ api: 'webgl2', width: 256, height: 256, canvas: canvasWith(getContext) });
    expect(r).toEqual({ ok: false, reason: 'init-failed', detail: expect.stringMatching(/pinned to playcanvas 2\.25\.0.*2\.25\.1/) });
    expect(getContext).not.toHaveBeenCalled();
    expect(() => exec.stats()).toThrow(NOT_INITIALISED);
  });

  it('reports boundary-2 drawing, never boundary-v1-drawing, and release-sources only in that configuration', async () => {
    expect(featuresOf()).not.toContain('boundary-v1-drawing');
    // Version 3's lit drawing is Task 13's: until then it says so.
    expect(featuresOf()).toContain('boundary-v2-drawing');
    expect(featuresOf()).toEqual(expect.arrayContaining(['unlit-textured', 'back-face-cull', 'playcanvas@2.25.0']));
    expect(featuresOf()).not.toContain(RELEASE_SOURCES_FEATURE);
    expect(featuresOf({ releaseSources: false })).not.toContain(RELEASE_SOURCES_FEATURE);
    expect(featuresOf({ releaseSources: true })).toContain('release-sources');
    // The configured executor keeps the same init paths.
    const r = await createPlayCanvasExecutor({ releaseSources: true }).init({ api: 'webgl2', width: 256, height: 256 });
    expect(r).toMatchObject({ ok: false, reason: 'api-unavailable' });
  });
});
