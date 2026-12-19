/**
 * Fix round 1 of Task 9a: steps never interleave, handles run out by whole groups, and a texture is replaced by level
 * under its own id.
 */
import { describe, expect, it } from 'vitest';
import { levelBytes } from '@pof-std/engine-render3d';
import type { InstanceRecord } from '../src/index.ts';
import { idOfKey, poseAt, rig, synthetic } from './runtimeWorld.ts';

describe('steps are serialised', () => {
  it('releaseAll while settle is running resolves with nothing held and no busy batch', async () => {
    const sw = await synthetic();
    const { runtime, ledger, executor } = await rig(sw);
    runtime.setCamera(poseAt(sw, 4, 4));
    const settling = runtime.settle(400).then(() => 'settled', (e: unknown) => String(e));
    for (let i = 0; i < 5; i++) await runtime.tick();
    await runtime.releaseAll();
    expect(runtime.stats().failures.batches).toBe(0);
    expect(ledger.live()).toEqual([]);
    const held = executor.held();
    expect([held.meshes.size, held.textures.size, held.materials.size, executor.view().count]).toEqual([0, 0, 0, 0]);
    expect(runtime.stats().reconcile.equal).toBe(true);
    expect(await settling).toContain('not settled'); // the camera is gone, so that settle can only run out
  });

  it('ten ticks fired without awaiting end in the same state as ten awaited ones', async () => {
    const sw = await synthetic();
    const a = await rig(sw, { deterministic: true });
    const b = await rig(sw, { deterministic: true });
    a.runtime.setCamera(poseAt(sw, 2, 2));
    b.runtime.setCamera(poseAt(sw, 2, 2));
    for (let i = 0; i < 10; i++) await a.runtime.tick();
    const reports = await Promise.all(Array.from({ length: 10 }, () => b.runtime.tick()));
    expect(reports.map((r) => r.tick)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(b.runtime.trace()).toEqual(a.runtime.trace());
    expect(b.executor.accepted).toEqual(a.executor.accepted);
    expect(b.runtime.stats().failures.batches).toBe(0);
  });

  it('a step that rejects does not stop later steps', async () => {
    const sw = await synthetic();
    const { runtime, executor } = await rig(sw);
    // An executor that throws (instead of refusing) once: the step that called it rejects.
    const apply = executor.applyResources.bind(executor);
    let throws = 1;
    executor.applyResources = (b) => (throws-- > 0 ? Promise.reject(new Error('the device went away')) : apply(b));
    runtime.setCamera(poseAt(sw, 1, 1));
    // Fired together: the one that meets the throw rejects, the ones queued behind it still run.
    const results = await Promise.allSettled(Array.from({ length: 40 }, () => runtime.tick()));
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
    expect(results.at(-1)!.status).toBe('fulfilled');
    expect((await runtime.settle()).settled).toBe(true);
    expect(runtime.stats().reconcile.equal).toBe(true);
  });
});

describe('handles run out by whole groups', () => {
  it('a capacity too small for the wanted instances makes settle reject naming the handle shortage', async () => {
    const sw = await synthetic();
    const { runtime } = await rig(sw, { capacity: 40, terrainReserve: 20 });
    runtime.setCamera(poseAt(sw, 3, 3));
    const problems: string[] = [];
    for (let i = 0; i < 200; i++) problems.push(...(await runtime.tick()).problems);
    expect(problems.some((p) => /instance groups are waiting for handles/.test(p))).toBe(true);
    await expect(runtime.settle(50)).rejects.toThrow(/instance groups waiting for handles/);
    // What is drawn is whole: every live placement has both slots.
    const slots = new Map<string, number>();
    for (const i of runtime.trace().instances) if (i.kind === 'placement') slots.set(`${i.cellX},${i.cellZ},${i.entity}`, (slots.get(`${i.cellX},${i.cellZ},${i.entity}`) ?? 0) + 1);
    expect([...slots.values()].every((n) => n === 2)).toBe(true);
    expect(runtime.trace().instances.length).toBeLessThanOrEqual(40);
  });
});

type PlacementRecord = Extract<InstanceRecord, { kind: 'placement' }>;

describe('a texture replaced by level', () => {
  it('keeps its boundary id, serves the coarse level until the fine one is usable, and books one reservation', async () => {
    const sw = await synthetic();
    const { runtime, ledger } = await rig(sw);
    const shard = sw.shards.find((s) => s.x === 3 && s.z === 3)!;
    const cell = shard.cells.find((c) => c.x === 7 && c.z === 7)!;
    const placement = cell.coarse.placements[0];
    const sha = shard.resources[shard.materials[placement.materials[0]].baseColor!].sha256;
    const textureOf = () => runtime.trace().resources.find((r) => r.kind === 'texture' && r.sha256 === sha);
    const drawn = () => runtime.trace().instances.filter((i): i is PlacementRecord => i.kind === 'placement' && i.cellX === 7 && i.cellZ === 7 && i.entity === placement.entity);

    runtime.setCamera(poseAt(sw, 5, 5));
    await runtime.settle();
    const before = textureOf()!;
    expect(before.baseLevel).toBe(1); // 512 capped at 256 for a coarse placement
    expect(drawn()).toHaveLength(2);
    const repeated = ledger.counters().repeatedAdmissionBytes;

    runtime.setCamera(poseAt(sw, 6, 6));
    let sawReplacement = false;
    for (let i = 0; i < 2000; i++) {
      const r = await runtime.tick();
      const t = textureOf();
      expect(t?.id).toBe(before.id);
      expect(drawn()).toHaveLength(2); // usable throughout: the old level keeps serving
      if (runtime.wanted().get(sha)?.baseLevel === 0 && t?.baseLevel === 1) sawReplacement = true; // wanted finer: not satisfied yet
      if (r.settled) break;
    }
    expect(sawReplacement).toBe(true);
    expect(textureOf()).toMatchObject({ id: before.id, baseLevel: 0 });
    expect(ledger.live().filter((l) => idOfKey(l.key) === sha)).toHaveLength(1);
    let replaced = 0;
    for (let k = 1; k <= 9; k++) replaced += levelBytes('bc7', 512, 512, k);
    expect(ledger.counters().repeatedAdmissionBytes - repeated).toBe(replaced);
    expect(runtime.stats().reconcile.equal).toBe(true);
  });
});
