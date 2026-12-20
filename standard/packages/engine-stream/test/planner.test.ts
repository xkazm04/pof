/** The frame planner: camera matrices, per-placement culling, a stable order, and the LOD rule. */
import { describe, expect, it } from 'vitest';
import { multiply } from '@pof-std/engine-render3d';
import { cameraMatrices, planFrame, type CameraPose, type Drawable, type InstanceRecord } from '../src/index.ts';
import { poseAt, rig, synthetic } from './runtimeWorld.ts';

const AT_ORIGIN: CameraPose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fovY: Math.PI / 2, near: 0.1, far: 1000 };
const VIEWPORT = { width: 100, height: 100 };

/** Clip-space position of a world point. */
function clip(c: CameraPose, p: [number, number, number]): number[] {
  const { viewProjection } = cameraMatrices(c, VIEWPORT);
  const m = viewProjection;
  return [0, 1, 2, 3].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
}

const drawable = (handle: number, centre: [number, number, number], radius: number, group: string, cullable = true, lod = 0): Drawable => ({
  handle, lod, centre, radius, cullGroup: group, cullable,
});

describe('camera matrices', () => {
  it('yaw 0 looks toward +z, positive yaw turns toward +x, positive pitch looks up', () => {
    const ahead = clip(AT_ORIGIN, [0, 0, 10]);
    expect(ahead[3]).toBeGreaterThan(0);
    expect(Math.abs(ahead[0] / ahead[3])).toBeLessThan(1e-6);
    const turned = clip({ ...AT_ORIGIN, yaw: Math.PI / 2 }, [10, 0, 0]);
    expect(turned[3]).toBeGreaterThan(0);
    expect(Math.abs(turned[0] / turned[3])).toBeLessThan(1e-6);
    const up = clip({ ...AT_ORIGIN, pitch: 0.3 }, [0, 0, 10]);
    expect(up[1] / up[3]).toBeLessThan(0); // looking up, a point straight ahead falls below the centre
    const down = clip({ ...AT_ORIGIN, pitch: -Math.PI / 2 }, [0, -10, 0.001]);
    expect(down[3]).toBeGreaterThan(0);
    expect(Math.abs(down[0] / down[3])).toBeLessThan(1e-3);
  });

  it('the projection is perspective(fovY, width / height, near, far) and view times projection is their product', () => {
    const { view, projection, viewProjection } = cameraMatrices(AT_ORIGIN, { width: 200, height: 100 });
    expect(projection[0]).toBeCloseTo(projection[5] / 2, 6);
    expect(Array.from(viewProjection)).toEqual(Array.from(multiply(projection, view)));
  });
});

describe('planFrame', () => {
  const list = [
    drawable(1, [0, 0, -50], 1, 'root', false), // behind the camera, never culled
    drawable(2, [0, 0, 20], 1, 'terrain-a'),
    drawable(3, [0, 0, -20], 1, 'terrain-b'), // behind: culled
    // A placement whose sphere straddles the right frustum plane (x = z at 90 degrees): listed whole.
    drawable(4, [21, 0, 20], 2, 'p1'),
    drawable(5, [21, 0, 20], 2, 'p1'),
    // A placement well outside to the right: culled whole.
    drawable(6, [80, 0, 20], 2, 'p2'),
    drawable(7, [80, 0, 20], 2, 'p2'),
  ];

  it('culls by bounding sphere per placement and keeps the rest in the given order', () => {
    const f = planFrame(list, AT_ORIGIN, VIEWPORT, { frame: 3, tick: 9 });
    expect(Array.from(f.draw!.handles)).toEqual([1, 2, 4, 5]);
    expect([f.frame, f.tick, f.alpha, f.resetHistory]).toEqual([3, 9, 0, false]);
    expect(f.viewport).toEqual(VIEWPORT);
  });

  it('lists everything with cull: false, and passes LODs and the debug role through', () => {
    const f = planFrame(list.map((d, i) => ({ ...d, lod: i % 3 })), AT_ORIGIN, VIEWPORT, { frame: 0, tick: 0, cull: false, debugRole: 'normal' });
    expect(Array.from(f.draw!.handles)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(Array.from(f.draw!.lods)).toEqual([0, 1, 2, 0, 1, 2, 0]);
    expect(f.debugOutput).toEqual({ kind: 'role', role: 'normal' });
  });
});

type PlacementRecord = Extract<InstanceRecord, { kind: 'placement' }>;

describe('the runtime frame', () => {
  it('orders terrain by level then position, then placements by cell, entity and slot', async () => {
    const sw = await synthetic();
    const { runtime } = await rig(sw);
    runtime.setCamera(poseAt(sw, 3, 3));
    await runtime.settle();
    const byHandle = new Map(runtime.trace().instances.map((i) => [i.handle, i]));
    const f = runtime.frame({ width: 16, height: 16 }, { cull: false });
    const listed = Array.from(f.draw!.handles, (h) => byHandle.get(h)!);
    expect(listed).toHaveLength(byHandle.size);
    const rank = { root: 0, shard: 1, 'cell-coarse': 2, 'cell-detail': 3 } as const;
    const key = (i: InstanceRecord): number[] => i.kind === 'terrain' ? [0, rank[i.level], i.z, i.x] : i.kind === 'placement' ? [1, i.cellZ, i.cellX, i.entity, i.slot] : [2, i.entity, i.slot];
    const keys = listed.map(key);
    const sorted = [...keys].sort((a, b) => a.reduce((d, v, k) => d || v - (b[k] ?? -1), 0));
    expect(keys).toEqual(sorted);
    // The same camera gives the same list.
    expect(Array.from(runtime.frame({ width: 16, height: 16 }, { cull: false }).draw!.handles)).toEqual(Array.from(f.draw!.handles));
  });

  it('chooses LOD 0 in the detail ring and the coarse entry LOD outside it', async () => {
    const sw = await synthetic();
    const { runtime } = await rig(sw);
    runtime.setCamera(poseAt(sw, 3, 3));
    await runtime.settle();
    const f = runtime.frame({ width: 16, height: 16 }, { cull: false });
    const lodOf = new Map(Array.from(f.draw!.handles, (h, i) => [h, f.draw!.lods[i]]));
    const records = runtime.trace().instances.filter((i): i is PlacementRecord => i.kind === 'placement');
    let ring = 0;
    let outside = 0;
    for (const p of records) {
      const inRing = Math.max(Math.abs(p.cellX - 3), Math.abs(p.cellZ - 3)) <= 1;
      expect(lodOf.get(p.handle), `cell (${p.cellX}, ${p.cellZ})`).toBe(inRing ? 0 : 1);
      if (inRing) ring++;
      else outside++;
    }
    expect(ring).toBe(9 * 4);
    expect(outside).toBeGreaterThan(ring);
    for (const t of runtime.trace().instances) if (t.kind === 'terrain') expect(lodOf.get(t.handle)).toBe(0);
  });

  it('culling on lists fewer instances and every placement whole', async () => {
    const sw = await synthetic();
    const { runtime } = await rig(sw);
    runtime.setCamera(poseAt(sw, 3, 3, { pitch: -0.2, fovY: 0.6 }));
    await runtime.settle();
    const all = runtime.frame({ width: 16, height: 16 }, { cull: false }).draw!.handles.length;
    const culled = runtime.frame({ width: 16, height: 16 }).draw!;
    expect(culled.handles.length).toBeLessThan(all);
    const listed = new Set(culled.handles);
    const groups = new Map<string, boolean[]>();
    for (const p of runtime.trace().instances) {
      if (p.kind !== 'placement') continue;
      const k = `${p.cellX},${p.cellZ},${p.entity}`;
      groups.set(k, [...(groups.get(k) ?? []), listed.has(p.handle)]);
    }
    for (const g of groups.values()) expect(new Set(g).size).toBe(1);
    expect(runtime.stats().submitted.instances).toBe(culled.handles.length);
  });
});
