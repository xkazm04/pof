/** The runtime on the synthetic world with the recording executor and the fake codec: the settled path. */
import { describe, expect, it } from 'vitest';
import { baseLevelFor, wantedResources } from '@pof-std/engine-world';
import type { CatalogShard, TextureResource } from '@pof-std/contracts';
import {
  bootstrapResources, createDecodeService, createMemoryLedger, createWorldRuntime, fakeCodec, memoryChunks, recordingExecutor, shardLoader, type ChunkSource, type Retention,
} from '../src/index.ts';
import { POLICY, idOfKey, poseAt, rig, synthetic } from './runtimeWorld.ts';

const ids = (keys: Iterable<string>): string[] => [...keys].sort();
const liveIds = (keys: { key: string }[]): string[] => ids(keys.map((l) => idOfKey(l.key)));

describe('the wanted set', () => {
  it('textures and meshes equal wantedResources for a centre, an edge and a corner camera', async () => {
    const sw = await synthetic();
    const { runtime } = await rig(sw);
    const loaded = new Map(sw.shards.map((s) => [`${s.x},${s.z}`, s]));
    for (const [x, z] of [[4, 4], [0, 4], [7, 0]]) {
      runtime.setCamera(poseAt(sw, x, z));
      await runtime.settle();
      const expected = wantedResources(sw.world, sw.catalog, { get: (sx, sz) => loaded.get(`${sx},${sz}`) }, { x, z }, POLICY, true);
      const want = [...expected.resources].filter(([, w]) => w.descriptor.kind !== 'heightfield');
      const mine = [...runtime.wanted()].filter(([, w]) => w.kind !== 'terrain');
      expect(ids(mine.map(([id]) => id)), `camera (${x}, ${z})`).toEqual(ids(want.map(([sha]) => sha)));
      for (const [sha, w] of want) expect(runtime.wanted().get(sha)?.baseLevel).toBe(w.baseLevel);
    }
  });

  it('priorities are class rank times 1,000,000 plus the Chebyshev cell distance, the lowest class winning', async () => {
    const sw = await synthetic();
    const { runtime } = await rig(sw);
    runtime.setCamera(poseAt(sw, 4, 4));
    await runtime.settle();
    const w = runtime.wanted();
    const shard = (x: number, z: number) => sw.shards.find((s) => s.x === Math.floor(x / 2) && s.z === Math.floor(z / 2))!;
    const cellMap = (x: number, z: number, layer: 'coarse' | 'detail'): string => {
      const s = shard(x, z);
      const c = s.cells.find((e) => e.x === x && e.z === z)!;
      return s.resources[s.materials[c[layer].terrain!.material].baseColor!].sha256;
    };
    const terrainOf = (prefix: string): number => [...w].find(([id]) => id.startsWith(prefix))![1].priority;
    expect(w.get(sw.catalog.resources[1].sha256)!.priority).toBe(0); // the root map
    expect(terrainOf(sw.catalog.resources[0].sha256)).toBe(0); // the root terrain
    expect(w.get(cellMap(4, 4, 'detail'))!.priority).toBe(4_000_000); // detail at the camera cell
    expect(w.get(cellMap(5, 3, 'detail'))!.priority).toBe(4_000_001);
    expect(w.get(cellMap(2, 4, 'coarse'))!.priority).toBe(2_000_002); // cell coarse terrain, two cells away
    expect(w.get(cellMap(4, 4, 'coarse'))!.priority).toBe(2_000_000);
    // The asset maps are wanted by coarse placements at distance 0 and by detail: coarse placements win.
    expect(w.get(sw.shards[0].resources[2].sha256)!.priority).toBe(3_000_000);
    const s = shard(0, 0);
    expect(terrainOf(s.resources[0].sha256)).toBe(1_000_000 + 3); // shard (0, 0) coarse terrain: cells 0..1, camera at 4
  });
});

describe('settling', () => {
  it('settles the synthetic world: everything wanted is held, the books reconcile, the ledger stays under its ceiling', async () => {
    const sw = await synthetic();
    const ceiling = 64 << 20;
    const { runtime, ledger } = await rig(sw, { ceilingBytes: ceiling });
    runtime.setCamera(poseAt(sw, 2, 5));
    const r = await runtime.settle();
    expect(r.settled).toBe(true);
    expect(r.pending).toBe(0);
    expect(liveIds(ledger.live())).toEqual(ids(runtime.wanted().keys()));
    expect(ledger.live().every((l) => l.settled)).toBe(true);
    const s = runtime.stats();
    expect(s.reconcile.equal).toBe(true);
    expect(s.reconcile.ledger).toBeGreaterThan(0);
    expect(ledger.peak()).toBeLessThanOrEqual(ceiling);
    expect(s.resident.instances).toBe(runtime.trace().instances.length);
    expect(s.fallbackCells).toBe(0);
    expect(runtime.trace().settled).toBe(true);
  });

  it('a ceiling just above the settled peak still settles, refusing along the way; one below it rejects naming what is pending', async () => {
    const sw = await synthetic();
    const walk = [[0, 3], [3, 3], [7, 3]];
    // Unconstrained: the largest settled total and the largest single reservation.
    const free = await rig(sw);
    let settledPeak = 0;
    let onePeak = 0;
    for (const [x, z] of walk) {
      free.runtime.setCamera(poseAt(sw, x, z));
      for (let i = 0; i < 2000; i++) {
        const r = await free.runtime.tick();
        for (const l of free.ledger.live()) if (!l.settled) onePeak = Math.max(onePeak, l.reserved);
        if (r.settled) break;
      }
      settledPeak = Math.max(settledPeak, free.ledger.total());
    }
    const tight = await rig(sw, { ceilingBytes: settledPeak + onePeak + 1024 });
    for (const [x, z] of walk) {
      tight.runtime.setCamera(poseAt(sw, x, z));
      expect((await tight.runtime.settle()).settled).toBe(true);
      expect(tight.runtime.stats().reconcile.equal).toBe(true);
    }
    expect(tight.ledger.counters().refusedAtCeiling).toBeGreaterThan(0);
    expect(tight.ledger.peak()).toBeLessThanOrEqual(settledPeak + onePeak + 1024);

    const starved = await rig(sw, { ceilingBytes: Math.floor(settledPeak / 2) });
    starved.runtime.setCamera(poseAt(sw, 3, 3));
    await expect(starved.runtime.settle(300)).rejects.toThrow(/pending/);
  });

  it('walking edge to edge holds exactly the wanted resources after each settle, and a second traversal does not raise the peak', async () => {
    const sw = await synthetic();
    const { runtime, ledger } = await rig(sw, { deterministic: true });
    const traverse = async (): Promise<void> => {
      for (let x = 0; x < 8; x++) {
        runtime.setCamera(poseAt(sw, x, 2));
        await runtime.settle();
        expect(liveIds(ledger.live()), `camera (${x}, 2)`).toEqual(ids(runtime.wanted().keys()));
        expect(runtime.stats().reconcile.equal).toBe(true);
      }
      runtime.setCamera(poseAt(sw, 0, 2));
      await runtime.settle();
    };
    await traverse();
    const peak = ledger.peak();
    const admitted = ledger.counters().firstAdmissionBytes;
    await traverse();
    expect(ledger.peak()).toBe(peak);
    expect(ledger.counters().firstAdmissionBytes).toBe(admitted);
    expect(ledger.counters().repeatedAdmissionBytes).toBeGreaterThan(0);
  });

  it('releaseAll leaves no live reservation and the executor holds nothing', async () => {
    const sw = await synthetic();
    const { runtime, ledger, executor } = await rig(sw);
    runtime.setCamera(poseAt(sw, 5, 5));
    await runtime.settle();
    expect(executor.view().count).toBeGreaterThan(0);
    await runtime.releaseAll();
    expect(ledger.live()).toEqual([]);
    expect(ledger.total()).toBe(0);
    const held = executor.held();
    expect([held.meshes.size, held.textures.size, held.materials.size, executor.view().count]).toEqual([0, 0, 0, 0]);
    expect(runtime.trace().resources).toEqual([]);
    expect(runtime.trace().instances).toEqual([]);
    // It can start again.
    runtime.setCamera(poseAt(sw, 1, 1));
    expect((await runtime.settle()).settled).toBe(true);
  });

  // Changed by Task 9b: failures are counted by kind, and a fetch that never delivered wastes nothing (ruling 4: the
  // compressed bytes are held when they arrive, no longer when the fetch starts).
  it('a failed request is counted, never thrown, and retried on a later tick', async () => {
    const sw = await synthetic();
    const inner = memoryChunks(sw.blobs);
    const root = sw.catalog.resources[1].sha256;
    let failures = 0;
    const flaky: ChunkSource = {
      get(sha256, range) {
        if (sha256 === root && failures < 2) {
          failures++;
          return Promise.reject(new Error('missing: not yet'));
        }
        return inner.get(sha256, range);
      },
    };
    const { runtime, ledger } = await rig(sw, { chunks: flaky });
    runtime.setCamera(poseAt(sw, 4, 4));
    expect((await runtime.settle()).settled).toBe(true);
    expect(runtime.stats().failures).toMatchObject({ fetch: 2, decode: 0 });
    expect(ledger.counters().wastedBytes).toBe(0);
    expect(runtime.stats().reconcile.equal).toBe(true);
  });
});

describe('the reconcile with wrap variants (R29 follow-up)', () => {
  /**
   * The recording executor's bytes moved to the entries of a GPU executor, plus `V` bytes of wrap variants counted in
   * `textureGpu` and `textureVariantGpu` (and in `textureCpu` when sources are kept), as PlayCanvas reports a texture
   * held under two wraps. The ledger knows nothing of variants.
   */
  async function variantRig(retention: Retention, V: number | undefined) {
    const sw = await synthetic();
    const inner = recordingExecutor();
    const init = await inner.init({ api: 'cpu', width: 16, height: 16 });
    if (!init.ok) throw new Error(init.detail);
    const executor: typeof inner = {
      ...inner,
      stats() {
        const s = inner.stats();
        const mesh = s.resourceBytes.meshCpu ?? 0;
        const tex = s.resourceBytes.textureCpu ?? 0;
        return {
          ...s,
          resourceBytes: {
            meshGpu: mesh, textureGpu: tex + (V ?? 0), ...(V === undefined ? {} : { textureVariantGpu: V }), meshCpu: retention.meshCpu ? mesh : 0, textureCpu: retention.textureCpu ? tex + (V ?? 0) : 0,
          },
        };
      },
    };
    const runtime = createWorldRuntime({
      world: sw.world, catalog: sw.catalog, shards: shardLoader(sw.shards), chunks: memoryChunks(sw.blobs), decode: createDecodeService(fakeCodec()),
      executor, target: 'bc7', policy: POLICY, ledger: createMemoryLedger({ ceilingBytes: 1 << 30, headroomBytes: 0 }), retention,
    });
    runtime.setCamera(poseAt(sw, 4, 4));
    await runtime.settle();
    return runtime;
  }

  it('the executor side is textureGpu minus textureVariantGpu, so it reconciles equal and still shows the variant bytes', async () => {
    const r = (await variantRig({ gpu: true, meshCpu: false, textureCpu: false }, 4096)).stats().reconcile;
    expect(r.equal).toBe(true);
    expect(r.variantGpu).toBe(4096);
    expect(r.executor).toBe(r.ledger);
  });

  it('with texture sources kept, the variant copy in textureCpu is left out the same way', async () => {
    const r = (await variantRig({ gpu: true, meshCpu: true, textureCpu: true }, 1000)).stats().reconcile;
    expect([r.equal, r.variantGpu]).toEqual([true, 1000]);
  });

  it('an executor that omits textureVariantGpu leaves variantGpu out (never 0 for absent); one that reports 0 shows 0', async () => {
    const r = (await variantRig({ gpu: true, meshCpu: false, textureCpu: false }, undefined)).stats().reconcile;
    expect(r.equal).toBe(true);
    expect('variantGpu' in r).toBe(false);
    const z = (await variantRig({ gpu: true, meshCpu: false, textureCpu: false }, 0)).stats().reconcile;
    expect([z.equal, z.variantGpu]).toEqual([true, 0]);
  });
});

describe('bootstrapResources', () => {
  it('lists the root (terrain maps capped at 260 texels) and the spawn cell coarse layer (asset maps capped at 256) only', async () => {
    const sw = await synthetic();
    const spawnShard: CatalogShard = sw.shards.find((s) => s.x === 0 && s.z === 0)!;
    const spawn = spawnShard.cells.find((c) => c.x === 0 && c.z === 0)!;
    const { resources, bytes } = bootstrapResources(sw.world, sw.catalog, spawnShard, true);
    const rootTex = sw.catalog.resources[1] as TextureResource;
    const r = spawnShard.resources;
    const coarseTerrain = r[spawn.coarse.terrain!.heightfield];
    const coarseMap = r[spawnShard.materials[spawn.coarse.terrain!.material].baseColor!] as TextureResource;
    const assets = [r[2], r[3]] as TextureResource[];
    const expected = new Map<string, number>([
      [sw.catalog.resources[0].sha256, 0], [rootTex.sha256, baseLevelFor(rootTex, 260, true)],
      [coarseTerrain.sha256, 0], [coarseMap.sha256, 0], [r[4].sha256, 0],
      ...assets.map((a): [string, number] => [a.sha256, baseLevelFor(a, 256, true)]),
    ]);
    expect(new Map([...resources].map(([sha, w]) => [sha, w.baseLevel]))).toEqual(expected);
    expect(resources.get(rootTex.sha256)!.baseLevel).toBe(1);
    expect(resources.get(assets[0].sha256)!.baseLevel).toBe(1);
    // The sim heightfield is the coarse terrain's blob here; the detail layer is not listed.
    expect(spawn.sim.heightfield).toBe(spawn.coarse.terrain!.heightfield);
    expect(resources.has(r[spawnShard.materials[spawn.detail.terrain!.material].baseColor!].sha256)).toBe(false);
    expect(bytes).toBeGreaterThan(0);
  });
});
