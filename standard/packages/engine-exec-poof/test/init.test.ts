/**
 * The init paths that need no GPU: node has no DOM, no canvas and no WebGL2, so every one of these must answer
 * `api-unavailable` with a detail naming what is missing, and none may throw. The drawing itself is proven in a
 * real browser by `engine-trial/test/poofGl.test.ts`.
 */
import { describe, expect, it } from 'vitest';
import { buildProbeScene } from '@pof-std/engine-render3d';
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

  it('answers api-unavailable when asking for the context throws', async () => {
    const canvas = canvasWith(() => {
      throw new Error('context creation exploded');
    });
    const r = await createPoofExecutor().init({ api: 'webgl2', width: 256, height: 256, canvas });
    expect(r).toMatchObject({ ok: false, reason: 'api-unavailable' });
    expect(!r.ok && r.detail).toMatch(/context creation exploded/);
  });

  it('answers api-unavailable for an api it does not draw yet, naming the api', async () => {
    for (const api of ['webgpu', 'cpu'] as const) {
      const r = await createPoofExecutor().init({ api, width: 256, height: 256 });
      expect(r).toMatchObject({ ok: false, reason: 'api-unavailable' });
      expect(!r.ok && r.detail).toContain(api);
    }
  });

  it('before a successful init it holds the world, draws nothing and refuses resources', async () => {
    const ex = createPoofExecutor();
    const s = buildProbeScene();
    expect(ex.applyWorld(s.world)).toEqual({ ok: true, revision: 1 });
    expect(await ex.applyResources(s.resources)).toMatchObject({ ok: false, reason: 'failed' });
    expect(ex.render(s.frame)).toEqual({ drawn: false });
    await expect(ex.capture(s.frame)).rejects.toThrow(/init/);
    expect(ex.stats()).toMatchObject({ drawCalls: 0, instances: 0, appliedRevision: 1, appliedResourceSeq: 0 });
    ex.destroy();
  });
});
