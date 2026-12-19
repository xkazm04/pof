/** The binder through the runtime: deterministic ids and handles, one instance per slot, refusal of a split placement. */
import { describe, expect, it } from 'vitest';
import type { CatalogShard, Placement } from '@pof-std/contracts';
import type { InstanceRecord } from '../src/index.ts';
import { poseAt, rig, synthetic } from './runtimeWorld.ts';

type PlacementRecord = Extract<InstanceRecord, { kind: 'placement' }>;
const placements = (records: readonly InstanceRecord[]): PlacementRecord[] => records.filter((r): r is PlacementRecord => r.kind === 'placement');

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
