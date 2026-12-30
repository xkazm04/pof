/**
 * Fix round 1 of Task 9a: steps never interleave, handles run out by whole groups, and a texture is replaced by level
 * under its own id.
 */
import { describe, expect, it } from 'vitest';
import { levelBytes, materialTime } from '@pof-std/engine-render3d';
import type { Catalog } from '@pof-std/contracts';
import type { Levels } from '@pof-std/engine-world';
import { createBinder, type InstanceRecord } from '../src/index.ts';
import { POLICY, idOfKey, poseAt, rig, rootedWorld, synthetic, type Rig } from './runtimeWorld.ts';

describe('frame timing', () => {
  const viewport = { width: 32, height: 32 };

  it('starts at tick zero and advances when an empty step completes', async () => {
    const world = await synthetic();
    const { runtime } = await rig(world);
    const initial = runtime.frame(viewport);
    expect(initial.tick).toBe(0);
    expect(materialTime(initial.tick, initial.alpha)).toBe(0);

    const completed = await runtime.tick();
    const frame = runtime.frame(viewport);
    expect(completed.tick).toBe(1);
    expect(frame.tick).toBe(1);
    expect(materialTime(frame.tick, frame.alpha)).toBe(materialTime(1, 0));
  });

  it('keeps the last completed tick and material time during an upload and advances after it', async () => {
    const world = await rootedWorld();
    const { runtime, executor } = await rig(world, { deterministic: true });
    runtime.setCamera(poseAt(world, 0, 0));
    let completed = await runtime.settle();
    runtime.setLighting({ look: 'realistic-v1' });

    const applyResources = executor.applyResources.bind(executor);
    const duringUpload: ReturnType<typeof runtime.frame>[] = [];
    executor.applyResources = async (batch) => {
      duringUpload.push(runtime.frame(viewport));
      await Promise.resolve();
      duringUpload.push(runtime.frame(viewport));
      return applyResources(batch);
    };

    runtime.setCamera(poseAt(world, 7, 7));
    for (let i = 0; i < 100; i++) {
      const next = await runtime.tick();
      if (duringUpload.length > 0) {
        for (const frame of duringUpload) {
          expect(frame.tick).toBe(completed.tick);
          expect(materialTime(frame.tick, frame.alpha)).toBe(materialTime(completed.tick, 0));
        }
        const frame = runtime.frame(viewport);
        expect(next.tick).toBe(completed.tick + 1);
        expect(frame.tick).toBe(next.tick);
        expect(materialTime(frame.tick, frame.alpha)).toBe(materialTime(next.tick, 0));
        return;
      }
      completed = next;
    }
    expect(duringUpload, 'moving across the world should upload resources').not.toHaveLength(0);
  });
});

describe('steps are serialised', () => {
  it('releaseAll while settle is running resolves with nothing held and no busy batch', async () => {
    const sw = await synthetic();
    const { runtime, ledger, executor } = await rig(sw);
    runtime.setCamera(poseAt(sw, 4, 4));
    const settling = runtime.settle(400).then(() => 'settled', (e: unknown) => String(e));
    for (let i = 0; i < 5; i++) await runtime.tick();
    await runtime.releaseAll();
    expect(runtime.stats().failures.batch).toBe(0);
    expect(ledger.live()).toEqual([]);
    const held = executor.held();
    expect([held.meshes.size, held.textures.size, held.materials.size, executor.view().count]).toEqual([0, 0, 0, 0]);
    expect(runtime.stats().reconcile.equal).toBe(true);
    // Overtaken by releaseAll, that settle resolves settled with no camera, as soon as a step finds nothing held.
    expect(await settling).toBe('settled');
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
    expect(b.runtime.stats().failures.batch).toBe(0);
  });

  it('a step that rejects does not stop later steps', async () => {
    const sw = await synthetic();
    // A wait that rejects once: the step awaiting it rejects (a throw from an executor is now a counted refusal, so
    // this is how a step still rejects), and the steps queued behind it run.
    let rejects = 1;
    const { runtime } = await rig(sw, { wait: (all) => (rejects-- > 0 ? Promise.reject(new Error('the wait broke')) : Promise.race(all)) });
    runtime.setCamera(poseAt(sw, 1, 1));
    const results = await Promise.allSettled(Array.from({ length: 40 }, () => runtime.tick()));
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
    expect(results.at(-1)!.status).toBe('fulfilled');
    expect((await runtime.settle()).settled).toBe(true);
    expect(runtime.stats().reconcile.equal).toBe(true);
  });

  // Changed by Task 9b (ruling 2): a resource batch that throws is a refusal, counted and paced, so the step no longer
  // rejects. What the test guards is unchanged: one failing step does not stop the steps queued behind it.
  it('a step whose resource batch throws does not stop later steps', async () => {
    const sw = await synthetic();
    const { runtime, executor } = await rig(sw);
    const apply = executor.applyResources.bind(executor);
    let throws = 1;
    executor.applyResources = (b) => (throws-- > 0 ? Promise.reject(new Error('the device went away')) : apply(b));
    runtime.setCamera(poseAt(sw, 1, 1));
    // Fired together: the one that meets the throw counts it, the ones queued behind it still run.
    const results = await Promise.allSettled(Array.from({ length: 40 }, () => runtime.tick()));
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(0);
    expect(runtime.stats().failures.batch).toBe(1);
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

describe('a step works on the camera it read at its start', () => {
  it('a setCamera inside applyResources takes effect at the next step, and that step is not settled', async () => {
    const sw = await synthetic();
    let armed = false;
    let fired = false;
    const box: { runtime?: Rig['runtime'] } = {};
    const { runtime } = await rig(sw, {
      onApply: () => {
        if (!armed) return;
        armed = false;
        fired = true;
        box.runtime!.setCamera(poseAt(sw, 7, 7));
      },
    });
    box.runtime = runtime;
    runtime.setCamera(poseAt(sw, 2, 2));
    await runtime.settle();
    runtime.setCamera(poseAt(sw, 3, 2));
    armed = true;
    let report: Awaited<ReturnType<typeof runtime.tick>> | undefined;
    for (let i = 0; i < 200 && !fired; i++) report = await runtime.tick();
    expect(fired).toBe(true);
    expect(report!.settled).toBe(false);
    expect(runtime.trace().cameraCell).toEqual({ x: 3, z: 2 });
    expect(runtime.trace().settled).toBe(false);
    const r = await runtime.settle();
    expect(r.settled).toBe(true);
    expect(runtime.trace().cameraCell).toEqual({ x: 7, z: 7 });
  });

  it('settle never resolves settled for a camera that is no longer current', async () => {
    const sw = await synthetic();
    // A reference run counts the batches a settle at (1, 6) takes; the same deterministic run then moves the camera
    // inside the last of them, the step that would otherwise report settled for (1, 6).
    const reference = await rig(sw, { deterministic: true });
    reference.runtime.setCamera(poseAt(sw, 1, 6));
    await reference.runtime.settle();
    const last = reference.executor.accepted.resources.length;
    let applies = 0;
    const box: { runtime?: Rig['runtime'] } = {};
    const { runtime } = await rig(sw, {
      deterministic: true,
      onApply: () => {
        if (++applies === last) box.runtime!.setCamera(poseAt(sw, 6, 1));
      },
    });
    box.runtime = runtime;
    runtime.setCamera(poseAt(sw, 1, 6));
    const r = await runtime.settle();
    expect(applies).toBeGreaterThan(last);
    expect(r.settled).toBe(true);
    expect(runtime.trace().cameraCell).toEqual({ x: 6, z: 1 });
  });
});

describe('the R20 tick limit', () => {
  it('a cold-start settle grows its limit as the wanted set appears', { timeout: 30_000 }, async () => {
    // A one-cell world whose root layer names 240 tiny textures (through placements nothing draws): the wanted set is
    // above 2000 / 8, and a ceiling of one byte lets nothing load, so each of the thousands of ticks does little work.
    const sw = await synthetic(1, 1);
    const catalog: Catalog = structuredClone(sw.catalog);
    const meshIndex = catalog.resources.push(sw.shards[0].resources[4]) - 1;
    const hex = (k: number): string => k.toString(16).padStart(64, '0');
    for (let k = 0; k < 120; k++) {
      const pair = [0, 1].map((j) => {
        const sha = hex(1000 + 2 * k + j);
        const index = catalog.resources.push({
          kind: 'texture', sha256: sha, bytes: 16, codecVersion: 1, codec: 'ktx2-uastc', width: 4, height: 4, supercompression: 'none',
          channels: 'rgb', transfer: 'srgb', role: 'baseColor', gutter: 0, levels: [{ offset: 0, bytes: 16, sha256: sha }],
        }) - 1;
        return catalog.materials.push({ baseColor: index, normalSpace: 'none', vertexColor: 'none', alpha: 'opaque', wrap: 'clamp', uvScale: [1, 1], uvOffset: [0, 0] }) - 1;
      });
      catalog.root.placements.push({ entity: 300_000 + k, mesh: meshIndex, lod: 0, materials: pair, t: [0, 0, 0], r: [0, 0, 0, 1], s: 1 });
    }
    const { runtime } = await rig({ ...sw, catalog }, { ceilingBytes: 1 });
    runtime.setCamera(poseAt(sw, 0, 0));
    // When settle is called nothing is wanted yet (the limit would be 2000); it must grow once the wanted set appears.
    expect(runtime.wanted().size).toBe(0);
    const err = await runtime.settle().then(() => undefined, (e: unknown) => String(e));
    const limit = Number(/after (\d+) ticks/.exec(err ?? '')?.[1]);
    expect(runtime.wanted().size).toBeGreaterThan(2000 / 8);
    expect(limit).toBe(2000 + 8 * runtime.wanted().size);
    // An explicit limit is honoured as given.
    await expect(runtime.settle(25)).rejects.toThrow('after 25 ticks');
  });
});

describe('handle reserve and destroy-only groups', () => {
  it('terrainReserve must be a non-negative integer below the capacity', async () => {
    const sw = await synthetic();
    for (const terrainReserve of [40, 41, -1, 2.5]) {
      await expect(rig(sw, { capacity: 40, terrainReserve })).rejects.toThrow(RangeError);
    }
    await expect(rig(sw, { capacity: 40, terrainReserve: 39 })).resolves.toBeDefined();
    await expect(rig(sw, { capacity: 40 })).resolves.toBeDefined(); // the default shrinks to a quarter
  });

  // Changed by Task 9b (ruling 3): destroyed handles are freed at commit, so an aborted plan leaks none. The creates
  // therefore get fresh slots instead of the destroyed ones; the room the destroys make in the same batch is unchanged.
  it('a group that only destroys frees its handles for a nearer group in the same batch', async () => {
    const sw = await synthetic();
    const binder = createBinder({ world: sw.world, catalog: sw.catalog, policy: POLICY, capacity: 4, terrainReserve: 0 });
    for (const s of sw.shards) binder.bindShard(s);
    const n = sw.world.grid.cellsX;
    const levels = (coarse: [number, number][]): Levels => ({
      shards: Array.from({ length: 16 }, () => 'root' as const), detail: Array.from({ length: n * n }, () => false),
      placements: Array.from({ length: n * n }, (_, c) => (coarse.some(([x, z]) => z * n + x === c) ? 'coarse' : 'none')),
    });
    const first = binder.plan(binder.desired(levels([[6, 6]]), false, { x: 2, z: 2 }), 1, () => 1);
    expect([first.waiting, first.batch?.create.handles.length]).toEqual([0, 4]);
    first.commit();
    // Far cell (6, 6) goes, near cell (2, 2) comes: four handles in use, four wanted, a capacity of four.
    const second = binder.plan(binder.desired(levels([[2, 2]]), false, { x: 2, z: 2 }), 2, () => 1);
    expect(second.waiting).toBe(0);
    expect([second.batch?.create.handles.length, second.batch?.destroy.handles.length]).toEqual([4, 4]);
    expect(Array.from(second.batch!.create.handles).some((h) => second.batch!.destroy.handles.includes(h))).toBe(false);
    expect(binder.handlesLive()).toBe(8); // until the commit, the destroyed handles are still live
    second.commit();
    expect(binder.handlesLive()).toBe(4);
    expect(binder.live().every((l) => l.record.kind === 'placement' && l.record.cellX === 2 && l.record.cellZ === 2)).toBe(true);
  });

  it('an aborted plan gives back exactly the handles it took', async () => {
    const sw = await synthetic();
    const binder = createBinder({ world: sw.world, catalog: sw.catalog, policy: POLICY, capacity: 4, terrainReserve: 0 });
    for (const s of sw.shards) binder.bindShard(s);
    const n = sw.world.grid.cellsX;
    const levels = (cell: number): Levels => ({
      shards: Array.from({ length: 16 }, () => 'root' as const), detail: Array.from({ length: n * n }, () => false),
      placements: Array.from({ length: n * n }, (_, c) => (c === cell ? 'coarse' : 'none')),
    });
    const first = binder.plan(binder.desired(levels(6 * n + 6), false, { x: 2, z: 2 }), 1, () => 1);
    first.commit();
    const before = binder.live().map((l) => l.handle);
    const second = binder.plan(binder.desired(levels(2 * n + 2), false, { x: 2, z: 2 }), 2, () => 1);
    expect([second.batch?.create.handles.length, second.batch?.destroy.handles.length]).toEqual([4, 4]);
    second.abort();
    expect(binder.handlesLive()).toBe(binder.live().length);
    expect(binder.live().map((l) => l.handle)).toEqual(before);
    expect(() => second.commit()).toThrow();
  });
});
