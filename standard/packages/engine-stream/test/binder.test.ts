/** The binder through the runtime: deterministic ids and handles, one instance per slot, refusal of a split placement. */
import { describe, expect, it } from 'vitest';
import type { CatalogShard, Placement } from '@pof-std/contracts';
import { createBinder, placementTransform, type InstanceRecord } from '../src/index.ts';
import { POLICY, poseAt, rig, synthetic } from './runtimeWorld.ts';

type PlacementRecord = Extract<InstanceRecord, { kind: 'placement' }>;
const placements = (records: readonly InstanceRecord[]): PlacementRecord[] => records.filter((r): r is PlacementRecord => r.kind === 'placement');

describe('placementTransform', () => {
  /** `m * (p, 1)` for a column-major 4x4. */
  const apply = (m: Float32Array, p: readonly number[]): number[] => [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
  const close = (got: number[], want: number[]): void => got.forEach((v, i) => expect(v).toBeCloseTo(want[i], 5));
  const H = Math.SQRT1_2;

  it('is translate(t) * rotate(r) * scale(s): a point is scaled, then rotated, then moved to a non-zero origin', () => {
    // A quarter turn about +y (quaternion x, y, z, w) carries +x to -z and +z to +x.
    const m = placementTransform([10, 20, 30], [0, H, 0, H], 2);
    // (1, 2, 3) scaled by 2 is (2, 4, 6); turned it is (6, 4, -2); moved it is (16, 24, 28).
    close(apply(m, [1, 2, 3]), [16, 24, 28]);
    // The local origin lands on the translation, whatever the rotation and scale: the order is not rotate-about-the-world-origin.
    close(apply(m, [0, 0, 0]), [10, 20, 30]);
    // Column-major: the first column is the image of +x (times the scale), the last the translation; the bottom row is 0 0 0 1.
    close([m[0], m[1], m[2]], [0, 0, -2]);
    close([m[8], m[9], m[10]], [2, 0, 0]);
    expect([m[3], m[7], m[11], m[15]]).toEqual([0, 0, 0, 1]);
  });

  it('a rotation about a slanted axis: a third of a turn about (1, 1, 1) carries x to y, y to z and z to x', () => {
    const m = placementTransform([10, 20, 30], [0.5, 0.5, 0.5, 0.5], 2);
    // (1, 2, 3) scaled is (2, 4, 6); cycled it is (6, 2, 4); moved it is (16, 22, 34).
    close(apply(m, [1, 2, 3]), [16, 22, 34]);
    // Each axis keeps the scale as its length, and the three stay at right angles (no shear from a transposed term).
    const col = (c: number): number[] => [m[c * 4], m[c * 4 + 1], m[c * 4 + 2]];
    for (const c of [0, 1, 2]) expect(Math.hypot(...col(c))).toBeCloseTo(2, 5);
    const dot = (a: number[], b: number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    expect(dot(col(0), col(1))).toBeCloseTo(0, 5);
    expect(dot(col(1), col(2))).toBeCloseTo(0, 5);
    // Right-handed: x cross y is z (a mirrored matrix would flip every triangle's facing).
    const [a, b, c] = [col(0), col(1), col(2)];
    close([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], c.map((v) => v * 2));
  });

  it('the identity quaternion with scale 1 is a pure translation', () => {
    expect(Array.from(placementTransform([1, 2, 3], [0, 0, 0, 1], 1))).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 2, 3, 1]);
  });
});

describe('the binder reads the revision 2 fields', () => {
  it('a material kind, family and cutoff, a placement tint and light, through the readers with their defaults; ids are unchanged', async () => {
    const sw = await synthetic();
    const plain = createBinder({ world: sw.world, catalog: sw.catalog, policy: POLICY, capacity: 4096 });
    const shards: CatalogShard[] = structuredClone(sw.shards);
    const s = shards[0];
    const cell = s.cells.find((c) => c.x === 0 && c.z === 0)!;
    const [a, b] = [cell.detail.placements[0], cell.coarse.placements[0]];
    for (const p of [a, b]) {
      p.tint = [10, 20, 30, 255];
      p.light = { sun: 40, sky: 200 };
    }
    // Material 2 serves slot 1 of the first placement; it becomes water with a family and a mask.
    s.materials[2] = { ...s.materials[2], kind: 'water', family: 'stone', alpha: 'mask', alphaCutoff: 0.25 };
    const read = createBinder({ world: sw.world, catalog: sw.catalog, policy: POLICY, capacity: 4096 });
    const before = plain.bindShard(sw.shards[0]).bound.cells.get(0)!;
    const after = read.bindShard(s).bound.cells.get(0)!;
    expect(before.placements[0]).toMatchObject({ tint: [255, 255, 255, 255], light: { sun: 255, sky: 255 } });
    expect(before.placements[0].materials[0]).toMatchObject({ kind: 'standard', family: undefined, alphaCutoff: undefined });
    expect(after.placements[0]).toMatchObject({ tint: [10, 20, 30, 255], light: { sun: 40, sky: 200 } });
    expect(after.placements[0].materials[1]).toMatchObject({ kind: 'water', family: 'stone', alphaCutoff: 0.25 });
    // Boundary version 2 has no place for them: the material key, and so every boundary id, stays as it was.
    expect(after.placements[0].materials.map((m) => m.key)).toEqual(before.placements[0].materials.map((m) => m.key));
  });
});

describe('the binder', () => {
  it('allocates the same ids and handles, and sends the same batches, for the same world twice', async () => {
    const sw = await synthetic();
    const run = async () => {
      const r = await rig(sw, { deterministic: true });
      for (const [x, z] of [[1, 1], [2, 1], [6, 6]]) {
        r.runtime.setCamera(poseAt(sw, x, z));
        await r.runtime.settle();
      }
      return { accepted: r.executor.accepted, trace: r.runtime.trace() };
    };
    const a = await run();
    const b = await run();
    expect(a.accepted.resources.length).toBeGreaterThan(3);
    expect(a.accepted.world.length).toBeGreaterThan(2);
    expect(b.accepted.resources).toEqual(a.accepted.resources);
    expect(b.accepted.world).toEqual(a.accepted.world);
    expect(b.trace).toEqual(a.trace);
  });

  it('makes one instance per placement slot, each carrying the placement entity id', async () => {
    const sw = await synthetic();
    const { runtime, executor } = await rig(sw);
    runtime.setCamera(poseAt(sw, 1, 1));
    await runtime.settle();
    const records = placements(runtime.trace().instances);
    const groups = new Map<string, PlacementRecord[]>();
    for (const p of records) groups.set(`${p.cellX},${p.cellZ},${p.entity}`, [...(groups.get(`${p.cellX},${p.cellZ},${p.entity}`) ?? []), p]);
    expect(groups.size).toBeGreaterThan(10);
    for (const g of groups.values()) {
      expect(g.map((p) => p.slot).sort()).toEqual([0, 1]);
      expect(g.every((p) => p.slots === 2 && p.lods === 2 && p.part === p.slot)).toBe(true);
    }
    // The world rows carry the same entity ids as the trace.
    const view = executor.view();
    const entityOf = new Map<number, number>();
    for (let r = 0; r < view.count; r++) entityOf.set(view.handles[r], view.entityIds[r]);
    for (const p of records) expect(entityOf.get(p.handle)).toBe(p.entity);
    // The room of cell (1, 1) is drawn in the detail ring: one placement, two slots.
    expect(records.filter((p) => p.cellX === 1 && p.cellZ === 1 && p.entity === (1 * 8 + 1) * 8 + 4)).toHaveLength(2);
  });

  it('skips a placement whose coarse and detail entries disagree and reports it once', async () => {
    const sw = await synthetic();
    const shards: CatalogShard[] = structuredClone(sw.shards);
    const cell = shards[0].cells.find((c) => c.x === 1 && c.z === 0)!;
    const victim: Placement = cell.detail.placements[0];
    victim.t = [victim.t[0] + 1, victim.t[1], victim.t[2]];
    const { runtime } = await rig(sw, { shards });
    runtime.setCamera(poseAt(sw, 1, 1));
    const problems: string[] = [];
    for (let i = 0; i < 400; i++) {
      const r = await runtime.tick();
      problems.push(...r.problems);
      if (r.settled) break;
    }
    const about = problems.filter((p) => p.includes(`entity ${victim.entity} `));
    expect(about).toHaveLength(1);
    expect(about[0]).toContain('transform');
    expect(runtime.trace().instances.some((i) => i.entity === victim.entity)).toBe(false);
    // The rest of the cell is drawn.
    expect(placements(runtime.trace().instances).some((p) => p.cellX === 1 && p.cellZ === 0)).toBe(true);
  });
});
