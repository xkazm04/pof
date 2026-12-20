/** The shadow plan of `planDraw`: what the frame's caster list draws into the shadow map, by the same shared rules as the colour plan. */
import { describe, expect, it } from 'vitest';
import { LOOKS, lookHash } from '@pof-std/engine-materials';
import {
  ROW_PART, createRenderWorld, defaultLights, defaultTints, emptyBatch, identity, ortho, planDraw, type FrameRequest, type FrameShadow, type MaterialPresence,
} from '../src/index.ts';

/** Six rows: handles 1..6, entities 10..60, meshes 1, 1, 1, 2, 1, 9 (never held), materials 1, 2, 3, 1, 7 (never held), 1, parts 0, 0, 1, 0, 0, 0. */
function world() {
  const w = createRenderWorld(8);
  const b = emptyBatch(1);
  b.create = {
    handles: Uint32Array.of(1, 2, 3, 4, 5, 6), entityIds: Uint32Array.of(10, 20, 30, 40, 50, 60), meshes: Uint32Array.of(1, 1, 1, 2, 1, 9),
    materials: Uint32Array.of(1, 2, 3, 1, 7, 1), parts: Uint32Array.of(0, 0, 1, 0, 0, 0), boundsRadii: new Float32Array(6), transforms: new Float32Array(96),
    tints: defaultTints(6), lights: defaultLights(6),
  };
  expect(w.apply(b).ok).toBe(true);
  return w;
}

/** Mesh 1 has three LODs and two parts, mesh 2 one LOD and one part. */
const meshOf = (id: number) => (id === 1 ? { mesh: 'one', lods: 3, parts: 2 } : id === 2 ? { mesh: 'two', lods: 1, parts: 1 } : undefined);
/** Materials 1 and 2 are opaque, 3 is masked with its base colour held; 2 names a texture that is not held. */
const materialOf = (id: number): MaterialPresence<string> | undefined => {
  if (id === 1) return { material: 'opaque-1', ready: true };
  if (id === 2) return { material: 'opaque-2', ready: false };
  if (id === 3) return { material: 'masked-3', ready: true, masked: true, baseColorReady: true };
  return undefined;
};

const lit: FrameRequest = {
  frame: 1, tick: 1, alpha: 0, view: identity(), projection: identity(), viewport: { width: 1, height: 1 }, resetHistory: false,
  lighting: {
    look: 'realistic-v1', lookHash: lookHash(LOOKS['realistic-v1']), sunDirection: [0, 1, 0], sunRadiance: [1, 1, 1], skyZenith: [0, 0, 0],
    skyHorizon: [0, 0, 0], ground: [0, 0, 0], fogDensity: 0, fogHeightFalloff: 0, exposure: 1,
  },
};
const shadowOf = (handles: number[], lods: number[], parts: number[]): FrameShadow => ({
  viewProjection: ortho(-1, 1, -1, 1, 0, 1), mapSize: 64, texelWorld: 1 / 32, depthBias: 0, normalBias: 0, fadeStart: 0.5,
  draw: { handles: Uint32Array.from(handles), lods: Uint8Array.from(lods), parts: Uint16Array.from(parts) },
});
const entities = (w: ReturnType<typeof world>, rows: number[]): number[] => rows.map((r) => w.view().entityIds[r]);

describe('planDraw: the shadow plan', () => {
  it('is absent when the frame carries no shadow block', () => {
    const w = world();
    expect(planDraw(w.view(), lit, meshOf, materialOf).shadow).toBeUndefined();
    expect('shadow' in planDraw(w.view(), lit, meshOf, materialOf)).toBe(false);
  });

  it('draws exactly the caster list, whatever the colour list is: a caster the colour pass does not draw still casts', () => {
    const w = world();
    const f: FrameRequest = { ...lit, draw: { handles: Uint32Array.of(1), lods: Uint8Array.of(0) }, shadow: shadowOf([4, 1], [0, 0], [ROW_PART, ROW_PART]) };
    const p = planDraw(w.view(), f, meshOf, materialOf);
    expect(p.groups.map((g) => entities(w, g.rows))).toEqual([[10]]);
    expect(p.shadow!.groups.map((g) => [g.mesh, entities(w, g.rows)])).toEqual([['two', [40]], ['one', [10]]]);
    expect(p.shadow).toMatchObject({ instances: 2, skipped: 0, ignored: 0 });
    // And the other way round: a colour row that is not listed casts nothing.
    const none = planDraw(w.view(), { ...lit, shadow: shadowOf([], [], []) }, meshOf, materialOf);
    expect(none.instances).toBe(3); // rows 1, 3 and 4: the colour pass skips 2 (not ready), 5 (no material) and 6 (no mesh)
    expect(none.shadow).toEqual({ groups: [], instances: 0, skipped: 0, ignored: 0 });
  });

  it('groups opaque casters by mesh, LOD and part alone, with no material: two opaque materials are one group', () => {
    const w = world();
    const p = planDraw(w.view(), { ...lit, shadow: shadowOf([1, 2], [0, 0], [ROW_PART, ROW_PART]) }, meshOf, materialOf);
    expect(p.shadow!.groups).toEqual([{ mesh: 'one', lod: 0, part: 0, masked: false, materialId: 0, first: 0, rows: [0, 1] }]);
    expect('material' in p.shadow!.groups[0]).toBe(false);
  });

  it('casts an opaque row whose material is not ready: an opaque caster needs no texture', () => {
    const w = world();
    const p = planDraw(w.view(), { ...lit, shadow: shadowOf([2], [0], [ROW_PART]) }, meshOf, materialOf);
    expect(p.skipped).toBe(3); // the colour pass skips it, with rows 5 and 6
    expect(p.shadow).toMatchObject({ instances: 1, skipped: 0 });
  });

  it('gives a masked caster its own group with its material, apart from the opaque group of the same mesh, LOD and part', () => {
    const w = world();
    const p = planDraw(w.view(), { ...lit, shadow: shadowOf([3, 1], [0, 0], [0, ROW_PART]) }, meshOf, materialOf);
    expect(p.shadow!.groups).toEqual([
      { mesh: 'one', lod: 0, part: 0, masked: true, material: 'masked-3', materialId: 3, first: 0, rows: [2] },
      { mesh: 'one', lod: 0, part: 0, masked: false, materialId: 0, first: 1, rows: [0] },
    ]);
  });

  it('draws the part the list names instead of the row\'s own, and the row\'s own for 0xffff', () => {
    const w = world();
    const p = planDraw(w.view(), { ...lit, shadow: shadowOf([1, 1, 3], [0, 0, 0], [1, ROW_PART, ROW_PART]) }, meshOf, materialOf);
    expect(p.shadow!.groups.map((g) => [g.part, g.masked, entities(w, g.rows)])).toEqual([[1, false, [10]], [1, true, [30]], [0, false, [10]]]);
    expect(p.shadow!.instances).toBe(3); // a handle listed twice casts twice
  });

  it('takes each caster\'s LOD from the list and draws the last LOD for one past it', () => {
    const w = world();
    const p = planDraw(w.view(), { ...lit, shadow: shadowOf([1, 2, 4], [1, 9, 5], [ROW_PART, ROW_PART, ROW_PART]) }, meshOf, materialOf);
    expect(p.shadow!.groups.map((g) => [g.mesh, g.lod, entities(w, g.rows)])).toEqual([['one', 1, [10]], ['one', 2, [20]], ['two', 0, [40]]]);
  });

  it('skips and counts a caster it cannot draw: no mesh, no material (its coverage is unknown), a part the mesh lacks, a masked material without its base colour', () => {
    const w = world();
    const noBase = (id: number): MaterialPresence<string> | undefined => (id === 3 ? { material: 'masked-3', ready: false, masked: true, baseColorReady: false } : materialOf(id));
    const p = planDraw(w.view(), { ...lit, shadow: shadowOf([6, 5, 1, 4, 3, 1], [0, 0, 0, 0, 0, 0], [ROW_PART, ROW_PART, 2, 1, ROW_PART, ROW_PART]) }, meshOf, noBase);
    expect(p.shadow!.groups.map((g) => entities(w, g.rows))).toEqual([[10]]);
    expect(p.shadow).toMatchObject({ instances: 1, skipped: 5, ignored: 0 });
  });

  it('ignores and counts a listed handle that is not live, apart from the colour list\'s own count', () => {
    const w = world();
    const f: FrameRequest = { ...lit, draw: { handles: Uint32Array.of(1, 99), lods: new Uint8Array(2) }, shadow: shadowOf([77, 1, 88, 99], [0, 0, 0, 0], [ROW_PART, ROW_PART, 0, 1]) };
    const p = planDraw(w.view(), f, meshOf, materialOf);
    expect(p).toMatchObject({ instances: 1, ignored: 1 });
    expect(p.shadow).toMatchObject({ instances: 1, skipped: 0, ignored: 3 });
  });

  it('skips and counts, in the colour plan, a row whose material needs a vertex tangent on a mesh whose layout has none; the row still casts', () => {
    const w = world();
    const flatMesh = (id: number) => (id === 1 ? { mesh: 'one', lods: 3, parts: 2, tangents: false } : meshOf(id));
    const tangentMaterial = (id: number): MaterialPresence<string> | undefined => (id === 1 ? { material: 'tangent-1', ready: true, needsTangent: true } : materialOf(id));
    // Rows 1 and 6 use material 1; row 6's mesh is absent, row 1's is mesh 1 (no tangents), row 4's is mesh 2 (it has them).
    const p = planDraw(w.view(), { ...lit, shadow: shadowOf([1], [0], [ROW_PART]) }, flatMesh, tangentMaterial);
    expect(p.groups.flatMap((g) => entities(w, g.rows))).toEqual([30, 40]);
    expect(p.skipped).toBe(4); // rows 1 (no tangent), 2 (not ready), 5 (no material), 6 (no mesh)
    expect(p.shadow).toMatchObject({ instances: 1, skipped: 0 });
    // With tangents, or without the need, the row draws.
    expect(planDraw(w.view(), lit, meshOf, tangentMaterial).instances).toBe(3);
    expect(planDraw(w.view(), lit, flatMesh, materialOf).instances).toBe(3);
  });

  it('refuses a caster list whose arrays differ in length, in the frame encoder\'s words', () => {
    const w = world();
    const s = shadowOf([1, 2], [0, 0], [ROW_PART, ROW_PART]);
    const f: FrameRequest = { ...lit, shadow: { ...s, draw: { ...s.draw, parts: new Uint16Array(1) } } };
    expect(() => planDraw(w.view(), f, meshOf, materialOf)).toThrow(new RangeError('shadow caster list handles, lods and parts disagree'));
  });
});
