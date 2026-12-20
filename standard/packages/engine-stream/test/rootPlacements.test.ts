/**
 * Placements of the catalog's root layer (ledger R19): a revision 2 world places one river fallback mesh there, and the
 * runtime draws it whenever the root is resident, at its entry's lod, culled like any placement, whatever state the
 * shards are in.
 */
import { describe, expect, it } from 'vitest';
import type { InstanceRecord, SyntheticWorld } from '../src/index.ts';
import { poseAt, rig, synthetic } from './runtimeWorld.ts';

type RootRecord = Extract<InstanceRecord, { kind: 'root-placement' }>;
const roots = (records: readonly InstanceRecord[]): RootRecord[] => records.filter((r): r is RootRecord => r.kind === 'root-placement');
const ENTITY = 300_000;

/** The synthetic world with one two-slot water placement in its root layer at (64, 64), scale 10 (a bounding sphere of 22.5 m). */
export async function rootedWorld(): Promise<SyntheticWorld> {
  const sw = await synthetic();
  const catalog = structuredClone(sw.catalog);
  const shard = sw.shards[0];
  catalog.resources.push(shard.resources[4], shard.resources[2]);
  catalog.materials.push({ kind: 'water', baseColor: 3, normalSpace: 'none', vertexColor: 'tint', alpha: 'opaque', wrap: 'repeat', uvScale: [1, 1], uvOffset: [0, 0] });
  catalog.root.placements = [{ entity: ENTITY, mesh: 2, lod: 0, materials: [1, 1], t: [64, -0.03, 64], r: [0, 0, 0, 1], s: 10 }];
  return { ...sw, catalog };
}

describe('root-layer placements', () => {
  it('are live at every camera, one instance per slot at the entry lod, and the unculled frame lists them', async () => {
    const sw = await rootedWorld();
    const { runtime, executor } = await rig(sw, { deterministic: true });
    for (const [x, z] of [[0, 0], [4, 4], [7, 7], [0, 7]]) {
      runtime.setCamera(poseAt(sw, x, z));
      expect((await runtime.settle()).settled).toBe(true);
      const r = roots(runtime.trace().instances);
      expect(r.map((i) => [i.entity, i.slot, i.part, i.slots, i.lods])).toEqual([[ENTITY, 0, 0, 2, 2], [ENTITY, 1, 1, 2, 2]]);
      const f = runtime.frame({ width: 32, height: 32 }, { cull: false });
      const listed = new Map(Array.from(f.draw!.handles, (h, i) => [h, f.draw!.lods[i]]));
      for (const i of r) expect(listed.get(i.handle), `camera cell (${x}, ${z})`).toBe(0);
      // The row is the water material, in the open (its tint and light are the placement's, white and 255 here).
      const material = executor.held().materials.get(r[0].material)!;
      expect(material.kind).toBe('water');
    }
  });

  it('are culled like any placement: listed looking at them, not looking away', async () => {
    const sw = await rootedWorld();
    const { runtime } = await rig(sw, { deterministic: true });
    // From cell (4, 0), at z 8, looking +z the sphere about (64, 0, 64) is ahead; looking -z it is 56 m behind.
    runtime.setCamera(poseAt(sw, 4, 0, { pitch: -0.2 }));
    await runtime.settle();
    const handles = roots(runtime.trace().instances).map((i) => i.handle);
    expect(handles).toHaveLength(2);
    const ahead = runtime.frame({ width: 32, height: 32 });
    expect(handles.every((h) => ahead.draw!.handles.includes(h))).toBe(true);
    runtime.setCamera(poseAt(sw, 4, 0, { pitch: -0.2, yaw: Math.PI }));
    await runtime.settle();
    const behind = runtime.frame({ width: 32, height: 32 });
    expect(roots(runtime.trace().instances).some((i) => behind.draw!.handles.includes(i.handle))).toBe(false);
  });

  it('a world without root placements has none live', async () => {
    const plain = await synthetic();
    const { runtime } = await rig(plain, { deterministic: true });
    runtime.setCamera(poseAt(plain, 2, 2));
    await runtime.settle();
    expect(roots(runtime.trace().instances)).toEqual([]);
  });
});
