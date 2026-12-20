/** What a frame draws, as every executor decides it: rows, grouping by (mesh, LOD, part, material), skip and ignore counting. */
import { describe, expect, it } from 'vitest';
import {
  buildProbeScene, createRenderWorld, defaultLights, defaultTints, emptyBatch, encodeFrame, identity, planDraw, probeDestroyStep, rowsToDraw, type FrameRequest, type Rgba,
} from '../src/index.ts';

const COLORS = new Map<number, Rgba>([[1, [255, 0, 0, 255]], [2, [0, 255, 0, 255]], [3, [0, 0, 255, 255]], [4, [255, 255, 255, 255]]]);
const meshOf = (id: number) => (id === 1 ? { mesh: 'quad', lods: 1, parts: 1 } : undefined);
const materialOf = (id: number) => {
  const c = COLORS.get(id);
  return c === undefined ? undefined : { material: c, ready: true };
};

function probeWorld() {
  const s = buildProbeScene();
  const world = createRenderWorld(256);
  expect(world.apply(s.world).ok).toBe(true);
  return { s, world };
}

const withList = (f: FrameRequest, handles: number[], lods?: number[]): FrameRequest =>
  ({ ...f, draw: { handles: Uint32Array.from(handles), lods: lods ? Uint8Array.from(lods) : new Uint8Array(handles.length) } });

const summary = <M, T>(p: ReturnType<typeof planDraw<M, T>>) =>
  p.groups.map((g) => ({ mesh: g.mesh, lod: g.lod, part: g.part, materialId: g.materialId, first: g.first, count: g.rows.length }));

describe('planDraw on the probe scene', () => {
  it('groups by mesh, LOD, part and material in first-seen order: 4 groups, 104 instances', () => {
    const { s, world } = probeWorld();
    const p = planDraw(world.view(), s.frame, meshOf, materialOf);
    expect(summary(p)).toEqual([
      { mesh: 'quad', lod: 0, part: 0, materialId: 1, first: 0, count: 1 },
      { mesh: 'quad', lod: 0, part: 0, materialId: 2, first: 1, count: 101 },
      { mesh: 'quad', lod: 0, part: 0, materialId: 4, first: 102, count: 1 },
      { mesh: 'quad', lod: 0, part: 0, materialId: 3, first: 103, count: 1 },
    ]);
    expect(p.groups[0].material).toEqual([255, 0, 0, 255]);
    expect(p).toMatchObject({ instances: 104, skipped: 0, ignored: 0 });
  });

  it('after the destroy step: 3 groups, and the destroyed handle still in the list is ignored and counted', () => {
    const { s, world } = probeWorld();
    expect(world.apply(probeDestroyStep(s).world).ok).toBe(true);
    const p = planDraw(world.view(), s.frame, meshOf, materialOf);
    expect(summary(p).map((g) => [g.materialId, g.first, g.count])).toEqual([[2, 0, 101], [4, 101, 1], [3, 102, 1]]);
    expect(p).toMatchObject({ instances: 103, skipped: 0, ignored: 1 });
  });

  it('a list naming a strict subset draws exactly that subset, in list order; no list draws every live row and ignores none', () => {
    const { s, world } = probeWorld();
    const v = world.view();
    const h = s.frame.draw!.handles;
    const rows = rowsToDraw(v, withList(s.frame, [h[3], h[0], 99_999]));
    expect(Array.from(rows, (r) => v.entityIds[r])).toEqual([103, 101]); // 99_999 is not live: ignored
    expect(planDraw(v, withList(s.frame, [h[3], h[0], 99_999]), meshOf, materialOf)).toMatchObject({ instances: 2, skipped: 0, ignored: 1 });
    expect(rowsToDraw(v, { ...s.frame, draw: undefined })).toHaveLength(104);
    expect(planDraw(v, { ...s.frame, draw: undefined }, meshOf, materialOf)).toMatchObject({ instances: 104, ignored: 0 });
  });

  it('skips and counts a row whose mesh or material is absent, or whose material is not ready (a texture it names is absent)', () => {
    const { s, world } = probeWorld();
    const noMaterial4 = planDraw(world.view(), s.frame, meshOf, (id) => (id === 4 ? undefined : materialOf(id)));
    expect(noMaterial4).toMatchObject({ instances: 103, skipped: 1, ignored: 0 });
    expect(noMaterial4.groups).toHaveLength(3);
    const notReady = planDraw(world.view(), s.frame, meshOf, (id) => ({ material: COLORS.get(id)!, ready: id !== 2 }));
    expect(notReady).toMatchObject({ instances: 3, skipped: 101 });
    expect(planDraw(world.view(), s.frame, () => undefined, materialOf)).toMatchObject({ groups: [], instances: 0, skipped: 104 });
  });
});

describe('planDraw with LODs and parts', () => {
  /** Five rows of mesh 1 (3 LODs, 2 parts): parts 0, 1, 0, 2, 1; materials 1, 1, 2, 1, 1. */
  function world() {
    const w = createRenderWorld(8);
    const b = emptyBatch(1);
    b.create = {
      handles: Uint32Array.of(1, 2, 3, 4, 5), entityIds: Uint32Array.of(10, 20, 30, 40, 50), meshes: Uint32Array.of(1, 1, 1, 1, 1),
      materials: Uint32Array.of(1, 1, 2, 1, 1), parts: Uint32Array.of(0, 1, 0, 2, 1), boundsRadii: new Float32Array(5),
      transforms: new Float32Array(80), tints: defaultTints(5), lights: defaultLights(5),
    };
    expect(w.apply(b).ok).toBe(true);
    return w;
  }
  const f: FrameRequest = { frame: 1, tick: 1, alpha: 0, view: identity(), projection: identity(), viewport: { width: 1, height: 1 }, resetHistory: false };
  const mesh = (id: number) => (id === 1 ? { mesh: 'm', lods: 3, parts: 2 } : undefined);

  it('takes each row\'s LOD from the list, draws the last LOD for one past it, and skips a part the mesh does not have', () => {
    const w = world();
    const p = planDraw(w.view(), withList(f, [1, 2, 3, 4, 5], [1, 1, 1, 0, 9]), mesh, materialOf);
    expect(p.groups.map((g) => [g.lod, g.part, g.materialId, g.first, g.rows.map((r) => w.view().entityIds[r])])).toEqual([
      [1, 0, 1, 0, [10]],
      [1, 0, 2, 1, [30]],
      [1, 1, 1, 2, [20]],
      [2, 1, 1, 3, [50]], // LOD 9 of a three-LOD mesh draws LOD 2
    ]);
    expect(p).toMatchObject({ instances: 4, skipped: 1, ignored: 0 }); // entity 40 names part 2 of a two-part mesh
  });

  it('refuses a locked list whose handles and LODs differ in length, in the frame encoder\'s words, instead of drawing at a made-up LOD', () => {
    const w = world();
    const short: FrameRequest = { ...f, draw: { handles: Uint32Array.of(1, 2, 3), lods: Uint8Array.of(1) } };
    expect(() => planDraw(w.view(), short, mesh, materialOf)).toThrow(new RangeError('draw list handles and lods disagree'));
    expect(() => rowsToDraw(w.view(), short)).toThrow(RangeError);
    // The same list through the encoder a kernel is fed: the same refusal.
    expect(() => encodeFrame(short)).toThrow('draw list handles and lods disagree');
  });

  it('draws LOD 0 for every row when the frame has no list', () => {
    const w = world();
    const p = planDraw(w.view(), f, mesh, materialOf);
    expect(p.groups.every((g) => g.lod === 0)).toBe(true);
    expect(summary(p).map((g) => [g.part, g.materialId, g.count])).toEqual([[0, 1, 1], [0, 2, 1], [1, 1, 2]]);
  });
});
