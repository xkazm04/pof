/**
 * The stream runtime against the CPU reference and the independent coverage verifier: the committed mini world with
 * real blobs and the real Basis codec, and the synthetic world walked edge to edge with the fake codec.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { parseCatalog, parseCatalogShard, parseWorld, type Catalog, type CatalogShard, type World } from '@pof-std/contracts';
import { createCpuExecutor } from '@pof-std/engine-exec-cpu';
import type { Executor } from '@pof-std/engine-render3d';
import {
  createDecodeService, createMemoryLedger, createTextureCodec, createWorldRuntime, fakeCodec, memoryChunks, shardLoader, syntheticWorld,
  type CameraPose, type DecodeService, type WorldRuntime,
} from '@pof-std/engine-stream';
import { LEVELS_V1, type LevelPolicy } from '@pof-std/engine-world';
import { verifyCoverage, type CoverageProblem } from '../src/coverage.ts';

const nodeRequire = createRequire(import.meta.url);
const CPU_RETENTION = { gpu: false, meshCpu: true, textureCpu: true };
const VIEW = { width: 48, height: 48 };

const MINI = fileURLToPath(new URL('../../engine-world/test/fixtures/mini-world/', import.meta.url));
const json = (rel: string): unknown => JSON.parse(readFileSync(join(MINI, rel), 'utf8'));
function ok<T>(r: { ok: true; value: T } | { ok: false; issues: unknown }): T {
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.value;
}
const mini = (() => {
  const world = ok(parseWorld(json('world.json')));
  const catalog = ok(parseCatalog(json(world.catalog.path)));
  const shards = catalog.shards.map((s) => ok(parseCatalogShard(json(s.path))));
  const blobs = new Map<string, Uint8Array>();
  for (const dir of readdirSync(join(MINI, 'blobs'))) {
    for (const name of readdirSync(join(MINI, 'blobs', dir))) blobs.set(name, new Uint8Array(readFileSync(join(MINI, 'blobs', dir, name))));
  }
  return { world, catalog, shards, blobs };
})();

const radii = (r: number): LevelPolicy => ({ ...LEVELS_V1, id: `radii-${r}`, detailRadiusCells: r, cellRadiusShards: r, coarseRadiusShards: r });

interface Rig { runtime: WorldRuntime; executor: Executor }
async function rig(w: { world: World; catalog: Catalog; shards: CatalogShard[]; blobs: Map<string, Uint8Array> }, policy: LevelPolicy, decode: DecodeService, limits: { capacity?: number; terrainReserve?: number } = {}): Promise<Rig> {
  const executor = createCpuExecutor();
  const init = await executor.init({ api: 'cpu', width: VIEW.width, height: VIEW.height, ...(limits.capacity === undefined ? {} : { capacity: limits.capacity }) });
  if (!init.ok) throw new Error(init.detail);
  const runtime = createWorldRuntime({
    world: w.world, catalog: w.catalog, shards: shardLoader(w.shards), chunks: memoryChunks(w.blobs), decode, executor, target: 'bc7', policy,
    ledger: createMemoryLedger({ ceilingBytes: 256 << 20, headroomBytes: 0 }), retention: CPU_RETENTION, ...limits,
  });
  return { runtime, executor };
}

/** verifyCoverage of the current frame, drawn by the CPU reference so its counts are the executor's own. */
function coverage(r: Rig, w: { world: World; catalog: Catalog; shards: CatalogShard[] }, policy: LevelPolicy, culled: boolean): CoverageProblem[] {
  const frame = r.runtime.frame(VIEW, { cull: culled });
  expect(r.executor.render(frame).drawn).toBe(true);
  const s = r.executor.stats();
  return verifyCoverage({
    world: w.world, catalog: w.catalog, shards: w.shards, trace: r.runtime.trace(), frame, culled,
    radii: { detailCells: policy.detailRadiusCells, cellShards: policy.cellRadiusShards, coarseShards: policy.coarseRadiusShards },
    stats: { instances: s.instances, skippedInstances: s.skippedInstances, ignoredHandles: s.ignoredHandles },
  });
}

describe('the mini world through the CPU reference, real blobs and the real codec', () => {
  let decode: DecodeService;
  beforeAll(async () => {
    const script = readFileSync(nodeRequire.resolve('three/examples/jsm/libs/basis/basis_transcoder.js'), 'utf8');
    const wasm = readFileSync(nodeRequire.resolve('three/examples/jsm/libs/basis/basis_transcoder.wasm'));
    decode = createDecodeService(await createTextureCodec({ basisScript: script, basisWasm: new Uint8Array(wasm.buffer, wasm.byteOffset, wasm.byteLength) }, { nodeRequire }));
  });
  const spawn = (): CameraPose => ({ x: mini.world.spawn.x, y: mini.world.spawn.y + 6, z: mini.world.spawn.z, yaw: mini.world.spawn.yaw, pitch: -0.3, fovY: 1, near: 0.1, far: 500 });
  const overhead: CameraPose = { x: 32, y: 60, z: 32, yaw: 0, pitch: -Math.PI / 2, fovY: 0.6, near: 0.5, far: 500 };

  for (const r of [0, 1]) {
    it(`settles under radii (${r}, ${r}, ${r}) and coverage finds nothing, culled or not`, async () => {
      const policy = radii(r);
      const t = await rig(mini, policy, decode);
      for (const pose of [spawn(), overhead, { ...overhead, x: 50, z: 10 }]) {
        t.runtime.setCamera(pose);
        expect((await t.runtime.settle()).settled).toBe(true);
        expect(coverage(t, mini, policy, false)).toEqual([]);
        expect(coverage(t, mini, policy, true)).toEqual([]);
        expect(t.runtime.stats().reconcile.equal).toBe(true);
      }
    });
  }

  it('the capture of the settled mini world from above has no background pixel', async () => {
    const t = await rig(mini, radii(1), decode);
    t.runtime.setCamera(overhead);
    await t.runtime.settle();
    const c = await t.executor.capture(t.runtime.frame({ width: 64, height: 64 }));
    expect(c.entityIds.length).toBe(64 * 64);
    expect(c.entityIds.filter((e) => e === 0).length).toBe(0);
  });
});

describe('the synthetic world walked edge to edge through the CPU reference', () => {
  it('every settled frame passes verifyCoverage and the books reconcile', async () => {
    const sw = await syntheticWorld({ cells: 8, shardCells: 2 });
    const policy: LevelPolicy = { ...LEVELS_V1, id: 'radii-1-1-2', detailRadiusCells: 1, cellRadiusShards: 1, coarseRadiusShards: 2 };
    const t = await rig(sw, policy, createDecodeService(fakeCodec()));
    for (let x = 0; x < 8; x++) {
      t.runtime.setCamera({ x: x * 16 + 8, y: 30, z: 3 * 16 + 8, yaw: Math.PI / 2, pitch: -0.4, fovY: 1, near: 0.5, far: 1000 });
      expect((await t.runtime.settle()).settled).toBe(true);
      expect(coverage(t, sw, policy, false), `camera cell (${x}, 3)`).toEqual([]);
      expect(coverage(t, sw, policy, true), `camera cell (${x}, 3), culled`).toEqual([]);
      expect(t.runtime.stats().reconcile.equal).toBe(true);
    }
  });
});

describe('handles run out by whole groups', () => {
  it('with a small capacity the far cells wait for handles, and every frame on the way passes coverage', async () => {
    const sw = await syntheticWorld({ cells: 8, shardCells: 2 });
    const policy: LevelPolicy = { ...LEVELS_V1, id: 'radii-1-1-2', detailRadiusCells: 1, cellRadiusShards: 1, coarseRadiusShards: 2 };
    const capacity = 120;
    const t = await rig(sw, policy, createDecodeService(fakeCodec()), { capacity, terrainReserve: 40 });
    t.runtime.setCamera({ x: 3 * 16 + 8, y: 30, z: 3 * 16 + 8, yaw: 0, pitch: -0.4, fovY: 1, near: 0.5, far: 1000 });
    let waitingSeen = false;
    let covered = false;
    for (let i = 0; i < 400; i++) {
      const r = await t.runtime.tick();
      if (r.problems.some((p) => p.includes('waiting for handles'))) waitingSeen = true;
      // A cold start has holes until the first terrain arrives; from the first frame that covers every cell on, every
      // frame must pass.
      const problems = coverage(t, sw, policy, false);
      covered ||= problems.length === 0;
      if (covered) expect(problems, `tick ${r.tick}`).toEqual([]);
      expect(r.settled).toBe(false);
      if (r.pending === 0 && r.batches === 0 && waitingSeen) break;
    }
    expect(waitingSeen).toBe(true);
    expect(covered).toBe(true);
    const instances = t.runtime.trace().instances;
    expect(instances.length).toBeLessThanOrEqual(capacity);
    // Terrain first, nearest placements first: the detail ring is drawn whole, far cells wait.
    const cells = new Set(instances.flatMap((i) => (i.kind === 'placement' ? [`${i.cellX},${i.cellZ}`] : [])));
    for (let z = 2; z <= 4; z++) for (let x = 2; x <= 4; x++) expect(cells.has(`${x},${z}`), `cell (${x}, ${z})`).toBe(true);
    expect(cells.has('7,7')).toBe(false);
    expect(coverage(t, sw, policy, true)).toEqual([]);
  });
});

describe('a step works on the camera it read at its start', () => {
  it('after a setCamera inside applyResources, trace and frame still describe the old cell and pass coverage', async () => {
    const sw = await syntheticWorld({ cells: 8, shardCells: 2 });
    const policy: LevelPolicy = { ...LEVELS_V1, id: 'radii-1-1-2', detailRadiusCells: 1, cellRadiusShards: 1, coarseRadiusShards: 2 };
    const t = await rig(sw, policy, createDecodeService(fakeCodec()));
    const pose = (x: number, z: number): CameraPose => ({ x: x * 16 + 8, y: 30, z: z * 16 + 8, yaw: Math.PI / 2, pitch: -0.4, fovY: 1, near: 0.5, far: 1000 });
    t.runtime.setCamera(pose(2, 3));
    await t.runtime.settle();
    const apply = t.executor.applyResources.bind(t.executor);
    let armed = true;
    t.executor.applyResources = (b) => {
      if (armed) {
        armed = false;
        t.runtime.setCamera(pose(7, 0));
      }
      return apply(b);
    };
    t.runtime.setCamera(pose(3, 3));
    let settledAfter = true;
    for (let i = 0; i < 200 && armed; i++) settledAfter = (await t.runtime.tick()).settled;
    expect(armed).toBe(false);
    expect(settledAfter).toBe(false);
    expect(t.runtime.trace().cameraCell).toEqual({ x: 3, z: 3 });
    expect(coverage(t, sw, policy, false)).toEqual([]);
    expect(coverage(t, sw, policy, true)).toEqual([]);
    expect((await t.runtime.settle()).settled).toBe(true);
    expect(t.runtime.trace().cameraCell).toEqual({ x: 7, z: 0 });
    expect(coverage(t, sw, policy, false)).toEqual([]);
  });
});

describe('a root-layer placement through the CPU reference (ledger R19)', () => {
  it('is drawn at every camera and the verifier requires it: the walk passes, and a trace without it fails', async () => {
    const sw = await syntheticWorld({ cells: 8, shardCells: 2 });
    const catalog = structuredClone(sw.catalog);
    catalog.resources.push(sw.shards[0].resources[4], sw.shards[0].resources[2]);
    catalog.materials.push({ kind: 'water', baseColor: 3, normalSpace: 'none', vertexColor: 'tint', alpha: 'opaque', wrap: 'repeat', uvScale: [1, 1], uvOffset: [0, 0] });
    catalog.root.placements = [{ entity: 300_000, mesh: 2, lod: 0, materials: [1, 1], t: [64, -0.03, 64], r: [0, 0, 0, 1], s: 10 }];
    const w = { ...sw, catalog };
    const policy: LevelPolicy = { ...LEVELS_V1, id: 'radii-1-1-2', detailRadiusCells: 1, cellRadiusShards: 1, coarseRadiusShards: 2 };
    const t = await rig(w, policy, createDecodeService(fakeCodec()));
    for (const x of [0, 4, 7]) {
      t.runtime.setCamera({ x: x * 16 + 8, y: 30, z: 3 * 16 + 8, yaw: Math.PI / 2, pitch: -0.4, fovY: 1, near: 0.5, far: 1000 });
      expect((await t.runtime.settle()).settled).toBe(true);
      expect(t.runtime.trace().instances.filter((i) => i.kind === 'root-placement')).toHaveLength(2);
      expect(coverage(t, w, policy, false), `camera cell (${x}, 3)`).toEqual([]);
      expect(coverage(t, w, policy, true), `camera cell (${x}, 3), culled`).toEqual([]);
    }
    const frame = t.runtime.frame(VIEW, { cull: false });
    const trace = t.runtime.trace();
    const hidden = { ...trace, instances: trace.instances.filter((i) => i.kind !== 'root-placement') };
    const problems = verifyCoverage({
      world: w.world, catalog: w.catalog, shards: w.shards, trace: hidden, frame, culled: true,
      radii: { detailCells: 1, cellShards: 1, coarseShards: 2 }, stats: { instances: frame.draw!.handles.length, skippedInstances: 0, ignoredHandles: 0 },
    });
    expect(problems.map((p) => p.detail)).toContain('root placement entity 300000 is required and has no instance');
  });
});
