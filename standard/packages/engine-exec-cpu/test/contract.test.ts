/**
 * The executor contract on the CPU reference: the lifecycle and loss rules of `Executor`, the shared draw order and
 * the tie rules (float32 depth, top-left fill), and `failed` meaning nothing changed.
 */
import { describe, expect, it } from 'vitest';
import {
  NOT_INITIALISED, buildProbeScene, emptyBatch, identity, ortho, translateScale, type FrameRequest, type WorldChangeBatch,
} from '@pof-std/engine-render3d';
import { createCpuExecutor } from '../src/index.ts';
import { createTarget, drawTriangle } from '../src/raster.ts';

const INIT = { api: 'cpu', width: 16, height: 16 } as const;

describe('cpu executor lifecycle', () => {
  it('before init and after destroy every method but init and destroy fails with executor is not initialised', async () => {
    const ex = createCpuExecutor();
    const s = buildProbeScene();
    const syncs = [() => ex.stats(), () => ex.isLost(), () => ex.applyWorld(s.world), () => ex.render(s.frame)];
    for (const call of syncs) expect(call).toThrow(NOT_INITIALISED);
    await expect(ex.applyResources(s.resources)).rejects.toThrow(NOT_INITIALISED);
    await expect(ex.capture(s.frame)).rejects.toThrow(NOT_INITIALISED);
    ex.destroy(); // safe before init
    expect((await ex.init(INIT)).ok).toBe(true);
    expect(ex.isLost()).toBe(false);
    ex.destroy();
    ex.destroy(); // and twice
    for (const call of syncs) expect(call).toThrow(NOT_INITIALISED);
    await expect(ex.capture(s.frame)).rejects.toThrow(NOT_INITIALISED);
  });

  it('a second init answers already initialised and changes nothing; after destroy init starts from 0', async () => {
    const ex = createCpuExecutor();
    const s = buildProbeScene();
    expect((await ex.init({ api: 'cpu', width: 256, height: 256 })).ok).toBe(true);
    await ex.applyResources(s.resources);
    ex.applyWorld(s.world);
    expect(await ex.init({ api: 'cpu', width: 8, height: 8 })).toEqual({ ok: false, reason: 'init-failed', detail: 'already initialised' });
    expect(ex.stats()).toMatchObject({ appliedRevision: 1, appliedResourceSeq: 1 });
    ex.destroy();
    expect((await ex.init(INIT)).ok).toBe(true);
    expect(ex.stats()).toMatchObject({ appliedRevision: 0, appliedResourceSeq: 0, instances: 0 });
    expect(ex.applyWorld(s.world)).toEqual({ ok: true, revision: 1 }); // the world is fresh, so revision 1 applies again
  });

  it('honours ExecutorInit.capacity', async () => {
    const ex = createCpuExecutor();
    expect((await ex.init({ ...INIT, capacity: 2 })).ok).toBe(true);
    const b = emptyBatch(1);
    b.create = {
      handles: Uint32Array.of(1, 2, 3), entityIds: new Uint32Array(3), meshes: new Uint32Array(3), materials: new Uint32Array(3),
      boundsRadii: new Float32Array(3), transforms: new Float32Array(48),
    };
    expect(ex.applyWorld(b)).toEqual({ ok: false, refusal: { reason: 'capacity', index: 2 } });
  });

  it('render draws into its own buffer with no canvas, answers drawn, and capture builds its target on first use', async () => {
    const ex = createCpuExecutor();
    const s = buildProbeScene();
    await ex.init({ api: 'cpu', width: 256, height: 256 });
    await ex.applyResources(s.resources);
    ex.applyWorld(s.world);
    expect(ex.render(s.frame)).toEqual({ drawn: true });
    expect(ex.stats()).toMatchObject({ instances: 104, triangles: 208, drawCalls: 4 });
    expect('lastRenderError' in ex.stats()).toBe(false);
    expect(ex.stats().resourceBytes).toEqual({ meshCpu: 48 + 24, worldCpu: 16384 * 84 });
  });

  it('a refused batch, failed included, changes nothing and the same seq is still next', async () => {
    const ex = createCpuExecutor();
    const s = buildProbeScene();
    await ex.init({ api: 'cpu', width: 256, height: 256 });
    await ex.applyResources(s.resources);
    ex.applyWorld(s.world);
    const before = await ex.capture(s.frame);
    const bytes = ex.stats().resourceBytes;
    const bad = await ex.applyResources({
      seq: 2,
      commands: [
        { op: 'release', kind: 'material', id: 1 },
        { op: 'createMesh', id: 1, positions: new Float32Array(9), indices: Uint32Array.of(0, 1, 3) },
      ],
    });
    expect(bad).toEqual({ ok: false, reason: 'failed', detail: 'command 1: index 3 at 2 is not below the vertex count 3' });
    expect(ex.stats()).toMatchObject({ appliedResourceSeq: 1, resourceBytes: bytes });
    expect(await ex.capture(s.frame)).toEqual(before);
    expect(await ex.applyResources({ seq: 2, commands: [] })).toEqual({ ok: true, seq: 2 });
  });
});

describe('cpu executor tie rules', () => {
  it('draws in the plan group order: at equal depth the instance of the first group wins, not the first row', async () => {
    const ex = createCpuExecutor();
    await ex.init(INIT);
    const quad = { positions: new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), indices: Uint32Array.of(0, 1, 2, 0, 2, 3) };
    await ex.applyResources({
      seq: 1,
      commands: [
        { op: 'createMesh', id: 1, ...quad }, { op: 'createMesh', id: 2, ...quad },
        { op: 'createMaterial', id: 1, baseColor: [255, 0, 0, 255] }, { op: 'createMaterial', id: 2, baseColor: [0, 0, 255, 255] },
      ],
    });
    // Rows: A (mesh 1, far left), B (mesh 2), C (mesh 1). B and C cover the same pixels at the same depth.
    // Groups: (mesh 1: A, C), then (mesh 2: B). C is drawn before B, so C wins although B is the earlier row.
    const w: WorldChangeBatch = emptyBatch(1);
    w.create = {
      handles: Uint32Array.of(1, 2, 3), entityIds: Uint32Array.of(10, 20, 30), meshes: Uint32Array.of(1, 2, 1), materials: Uint32Array.of(1, 2, 1),
      boundsRadii: new Float32Array(3), transforms: Float32Array.from([...translateScale(-6, 6, -5, 2), ...translateScale(2, 0, -5, 4), ...translateScale(2, 0, -5, 4)]),
    };
    expect(ex.applyWorld(w).ok).toBe(true);
    const f: FrameRequest = {
      frame: 1, tick: 1, alpha: 0, view: identity(), projection: ortho(-8, 8, -8, 8, 1, 11), viewport: { width: 16, height: 16 }, resetHistory: false,
    };
    const c = await ex.capture(f);
    expect(c.entityIds[8 * 16 + 10]).toBe(30);
    expect(ex.stats().drawCalls).toBe(2);
  });

  it('a pixel centre exactly on a shared edge belongs to one triangle whatever the draw order (top-left rule)', () => {
    // A 4x4 square split along its diagonal, which runs through the pixel centres (0.5, 0.5) .. (3.5, 3.5).
    const ids = (order: 'upper-first' | 'lower-first'): number[] => {
      const t = createTarget(4, 4, true);
      const upper = () => drawTriangle(t, 0, 0, 0.5, 4, 0, 0.5, 4, 4, 0.5, [255, 0, 0, 255], 1);
      const lower = () => drawTriangle(t, 0, 0, 0.5, 4, 4, 0.5, 0, 4, 0.5, [0, 255, 0, 255], 2);
      if (order === 'upper-first') { upper(); lower(); } else { lower(); upper(); }
      return Array.from(t.entityIds!);
    };
    const a = ids('upper-first');
    expect(ids('lower-first')).toEqual(a);
    expect(a.every((id) => id === 1 || id === 2)).toBe(true); // every pixel covered once, no gap
    expect([0, 5, 10, 15].map((p) => a[p])).toEqual([1, 1, 1, 1]); // the diagonal is the upper triangle's left edge
  });

  it('stores depth as float32: a later triangle nearer only below float32 precision does not win', () => {
    const t = createTarget(2, 2, true);
    drawTriangle(t, 0, 0, 0.5, 2, 0, 0.5, 0, 2, 0.5, [255, 0, 0, 255], 1);
    drawTriangle(t, 0, 0, 0.5 - 1e-12, 2, 0, 0.5 - 1e-12, 0, 2, 0.5 - 1e-12, [0, 255, 0, 255], 2);
    expect(t.entityIds![0]).toBe(1);
    drawTriangle(t, 0, 0, 0.25, 2, 0, 0.25, 0, 2, 0.25, [0, 0, 255, 255], 3);
    expect(t.entityIds![0]).toBe(3);
    expect(t.depth[0]).toBe(0.25);
  });
});
