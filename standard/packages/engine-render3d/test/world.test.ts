import { describe, expect, it } from 'vitest';
import { createRenderWorld, defaultLights, defaultTints, emptyBatch, type WorldChangeBatch } from '../src/index.ts';

const create = (rev: number, hs: number[]): WorldChangeBatch => {
  const b = emptyBatch(rev);
  b.create = {
    handles: Uint32Array.from(hs),
    entityIds: Uint32Array.from(hs, (h) => h * 10),
    meshes: Uint32Array.from(hs, () => 1),
    materials: Uint32Array.from(hs, () => 2),
    parts: Uint32Array.from(hs, (h) => h + 10),
    boundsRadii: Float32Array.from(hs, () => 1),
    transforms: Float32Array.from(hs.flatMap((h) => Array.from({ length: 16 }, (_, i) => h + i / 100))),
    tints: Uint8Array.from(hs.flatMap((h) => [h, h + 1, h + 2, h + 3])),
    lights: Uint8Array.from(hs.flatMap((h) => [100 + h, 200 + h])),
  };
  return b;
};
const live = (w: ReturnType<typeof createRenderWorld>) => Array.from(w.view().handles.subarray(0, w.view().count));

describe('render world', () => {
  it('applies creates, transforms and destroys and keeps rows dense', () => {
    const w = createRenderWorld(8);
    expect(w.apply(create(1, [1, 2, 3]))).toEqual({ ok: true, revision: 1 });
    const t = emptyBatch(2);
    t.transform = { handles: Uint32Array.of(3), transforms: new Float32Array(16).fill(9) };
    t.destroy = { handles: Uint32Array.of(2) };
    expect(w.apply(t).ok).toBe(true);
    const v = w.view();
    expect(v.count).toBe(2);
    expect(live(w).sort()).toEqual([1, 3]);
    const row = live(w).indexOf(3);
    expect(v.entityIds[row]).toBe(30); // the moved row carries its own data
    expect(Array.from(v.transforms.subarray(row * 16, row * 16 + 16))).toEqual(new Array(16).fill(9));
    expect(w.revision()).toBe(2);
  });
  it('refuses a revision gap or a repeated revision and changes nothing', () => {
    const w = createRenderWorld(4);
    w.apply(create(1, [1]));
    const gap = { ok: false, refusal: { reason: 'revision-gap', index: 0 } };
    expect(w.apply(create(3, [2]))).toEqual(gap);
    expect(w.apply(create(1, [2]))).toEqual(gap);
    expect(w.revision()).toBe(1);
    expect(w.view().count).toBe(1);
  });
  it('refuses a whole batch when one entry is bad', () => {
    const w = createRenderWorld(4);
    w.apply(create(1, [1]));
    const b = create(2, [2]);
    b.transform = { handles: Uint32Array.of(1, 99), transforms: new Float32Array(32) };
    expect(w.apply(b)).toEqual({ ok: false, refusal: { reason: 'stale-handle', index: 1 } });
    expect(w.view().count).toBe(1);
    expect(w.revision()).toBe(1);
  });
  it('refuses a duplicate create and a create beyond capacity', () => {
    const w = createRenderWorld(2);
    w.apply(create(1, [1]));
    expect(w.apply(create(2, [2, 1]))).toEqual({ ok: false, refusal: { reason: 'duplicate-handle', index: 1 } });
    expect(w.apply(create(2, [2, 3]))).toEqual({ ok: false, refusal: { reason: 'capacity', index: 1 } });
    expect(w.view().count).toBe(1);
  });
  it('refuses a destroy of a handle that is not live', () => {
    const w = createRenderWorld(2);
    const b = emptyBatch(1);
    b.destroy = { handles: Uint32Array.of(5) };
    expect(w.apply(b)).toEqual({ ok: false, refusal: { reason: 'stale-handle', index: 0 } });
  });

  it('swaps at capacity: a batch may destroy one and create one', () => {
    const w = createRenderWorld(2);
    w.apply(create(1, [1, 2]));
    const b = create(2, [3]);
    b.destroy = { handles: Uint32Array.of(1) };
    expect(w.apply(b)).toEqual({ ok: true, revision: 2 });
    expect(w.view().count).toBe(2);
    expect(live(w).sort()).toEqual([2, 3]);
  });
  it('lets a transform name a handle created in the same batch', () => {
    const w = createRenderWorld(2);
    const b = create(1, [4]);
    b.transform = { handles: Uint32Array.of(4), transforms: new Float32Array(16).fill(7) };
    expect(w.apply(b).ok).toBe(true);
    expect(Array.from(w.view().transforms.subarray(0, 16))).toEqual(new Array(16).fill(7));
  });
  it('refuses a transform of a handle destroyed in the same batch and changes nothing', () => {
    const w = createRenderWorld(2);
    w.apply(create(1, [1]));
    const b = emptyBatch(2);
    b.destroy = { handles: Uint32Array.of(1) };
    b.transform = { handles: Uint32Array.of(1), transforms: new Float32Array(16) };
    expect(w.apply(b)).toEqual({ ok: false, refusal: { reason: 'stale-handle', index: 0 } });
    expect(live(w)).toEqual([1]);
    expect(w.revision()).toBe(1);
  });
  it('refuses a create of a handle destroyed in the same batch and changes nothing', () => {
    const w = createRenderWorld(2);
    w.apply(create(1, [1]));
    const b = create(2, [1]);
    b.destroy = { handles: Uint32Array.of(1) };
    expect(w.apply(b)).toEqual({ ok: false, refusal: { reason: 'duplicate-handle', index: 0 } });
    expect(live(w)).toEqual([1]);
    expect(w.revision()).toBe(1);
  });
  it('refuses a create naming handle 0 as stale-handle and changes nothing', () => {
    const w = createRenderWorld(4);
    w.apply(create(1, [1]));
    expect(w.apply(create(2, [2, 0]))).toEqual({ ok: false, refusal: { reason: 'stale-handle', index: 1 } });
    expect(live(w)).toEqual([1]);
    expect(w.revision()).toBe(1);
  });
  it('refuses a handle destroyed twice in one batch and changes nothing', () => {
    const w = createRenderWorld(4);
    w.apply(create(1, [1, 2]));
    const b = emptyBatch(2);
    b.destroy = { handles: Uint32Array.of(1, 1) };
    expect(w.apply(b)).toEqual({ ok: false, refusal: { reason: 'stale-handle', index: 1 } });
    expect(live(w)).toEqual([1, 2]);
    expect(w.revision()).toBe(1);
  });
  it('refuses a duplicate create inside one batch and changes nothing', () => {
    const w = createRenderWorld(4);
    w.apply(create(1, [1]));
    expect(w.apply(create(2, [3, 3]))).toEqual({ ok: false, refusal: { reason: 'duplicate-handle', index: 1 } });
    expect(live(w)).toEqual([1]);
    expect(w.revision()).toBe(1);
  });
  it('refuses arrays that disagree with the handle counts as malformed, before the revision, and writes no partial row', () => {
    const w = createRenderWorld(4);
    w.apply(create(1, [1]));
    const short = create(2, [2, 3]);
    short.create.meshes = Uint32Array.of(1);
    expect(w.apply(short)).toEqual({ ok: false, refusal: { reason: 'malformed', index: 0 } });
    const gapAndShort = create(9, [2]);
    gapAndShort.create.transforms = new Float32Array(15);
    expect(w.apply(gapAndShort)).toEqual({ ok: false, refusal: { reason: 'malformed', index: 0 } });
    const t = emptyBatch(2);
    t.transform = { handles: Uint32Array.of(1), transforms: new Float32Array(32) };
    expect(w.apply(t)).toEqual({ ok: false, refusal: { reason: 'malformed', index: 0 } });
    for (const field of ['entityIds', 'materials', 'parts', 'boundsRadii'] as const) {
      const b = create(2, [2]);
      (b.create[field] as Uint32Array | Float32Array) = field === 'boundsRadii' ? new Float32Array(2) : new Uint32Array(0);
      expect(w.apply(b)).toEqual({ ok: false, refusal: { reason: 'malformed', index: 0 } });
    }
    expect(live(w)).toEqual([1]);
    expect(w.view().meshes[1]).toBe(0);
    expect(w.revision()).toBe(1);
  });
  it('keeps each row\'s part with the row when a destroy moves the last row into its place', () => {
    const w = createRenderWorld(4);
    w.apply(create(1, [1, 2, 5]));
    const d = emptyBatch(2);
    d.destroy = { handles: Uint32Array.of(1) };
    w.apply(d);
    const v = w.view();
    expect(Array.from(v.handles.subarray(0, 2))).toEqual([5, 2]);
    expect(Array.from(v.parts.subarray(0, 2))).toEqual([15, 12]);
  });
  it('stores each row\'s tint and light sample, and keeps them with the row when a destroy moves the last row into its place', () => {
    const w = createRenderWorld(4);
    w.apply(create(1, [1, 2, 5]));
    const v = w.view();
    expect(Array.from(v.tints.subarray(0, 12))).toEqual([1, 2, 3, 4, 2, 3, 4, 5, 5, 6, 7, 8]);
    expect(Array.from(v.lights.subarray(0, 6))).toEqual([101, 201, 102, 202, 105, 205]);
    const d = emptyBatch(2);
    d.destroy = { handles: Uint32Array.of(1) };
    w.apply(d);
    expect(Array.from(v.handles.subarray(0, 2))).toEqual([5, 2]);
    expect(Array.from(v.tints.subarray(0, 8))).toEqual([5, 6, 7, 8, 2, 3, 4, 5]);
    expect(Array.from(v.lights.subarray(0, 4))).toEqual([105, 205, 102, 202]);
  });
  it('setAttributes changes the tint and light sample of live rows and nothing else, after the batch\'s creates', () => {
    const w = createRenderWorld(4);
    w.apply(create(1, [1, 2]));
    const b = create(2, [3]);
    b.setAttributes = { handles: Uint32Array.of(2, 3), tints: Uint8Array.of(9, 8, 7, 6, 90, 80, 70, 60), lights: Uint8Array.of(11, 12, 13, 14) };
    expect(w.apply(b)).toEqual({ ok: true, revision: 2 });
    const v = w.view();
    expect(Array.from(v.tints.subarray(0, 12))).toEqual([1, 2, 3, 4, 9, 8, 7, 6, 90, 80, 70, 60]);
    expect(Array.from(v.lights.subarray(0, 6))).toEqual([101, 201, 11, 12, 13, 14]);
    expect(Array.from(v.entityIds.subarray(0, 3))).toEqual([10, 20, 30]);
    expect(Array.from(v.parts.subarray(0, 3))).toEqual([11, 12, 13]);
  });
  it('refuses setAttributes on a handle that is not live, or that the same batch destroys, as stale-handle with its index, and changes nothing', () => {
    const w = createRenderWorld(4);
    w.apply(create(1, [1, 2]));
    const unknown = emptyBatch(2);
    unknown.setAttributes = { handles: Uint32Array.of(1, 77), tints: defaultTints(2), lights: defaultLights(2) };
    expect(w.apply(unknown)).toEqual({ ok: false, refusal: { reason: 'stale-handle', index: 1 } });
    const destroyed = emptyBatch(2);
    destroyed.destroy = { handles: Uint32Array.of(2) };
    destroyed.setAttributes = { handles: Uint32Array.of(2), tints: defaultTints(1), lights: defaultLights(1) };
    expect(w.apply(destroyed)).toEqual({ ok: false, refusal: { reason: 'stale-handle', index: 0 } });
    expect(w.revision()).toBe(1);
    expect(live(w)).toEqual([1, 2]);
    expect(Array.from(w.view().tints.subarray(0, 8))).toEqual([1, 2, 3, 4, 2, 3, 4, 5]);
  });
  it('refuses tints, lights and attribute arrays that disagree with their handle counts as malformed', () => {
    const w = createRenderWorld(4);
    w.apply(create(1, [1]));
    const edits: ((b: WorldChangeBatch) => void)[] = [
      (b) => { b.create.tints = new Uint8Array(7); },
      (b) => { b.create.lights = new Uint8Array(4); },
      (b) => { b.setAttributes = { handles: Uint32Array.of(1), tints: new Uint8Array(8), lights: defaultLights(1) }; },
      (b) => { b.setAttributes = { handles: Uint32Array.of(1), tints: defaultTints(1), lights: new Uint8Array(1) }; },
    ];
    for (const edit of edits) {
      const b = create(2, [2]);
      edit(b);
      expect(w.apply(b)).toEqual({ ok: false, refusal: { reason: 'malformed', index: 0 } });
    }
    expect(live(w)).toEqual([1]);
  });
  it('answers malformed for a batch that lacks a section, whichever it is, and never throws', () => {
    const w = createRenderWorld(4);
    w.apply(create(1, [1]));
    for (const section of ['create', 'transform', 'setAttributes', 'destroy'] as const) {
      const b = create(2, [2]) as unknown as Record<string, unknown>;
      delete b[section];
      let answer: unknown;
      expect(() => { answer = w.apply(b as unknown as WorldChangeBatch); }, section).not.toThrow();
      expect(answer, section).toEqual({ ok: false, refusal: { reason: 'malformed', index: 0 } });
    }
    expect(() => w.apply(null as unknown as WorldChangeBatch)).not.toThrow();
    expect(w.revision()).toBe(1);
  });
  it('reports the bytes of its row arrays, sized by capacity', () => {
    expect(createRenderWorld(10).byteLength()).toBe(10 * (6 * 4 + 64 + 4 + 2));
  });
});
