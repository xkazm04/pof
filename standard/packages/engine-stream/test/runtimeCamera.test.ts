/** What the runtime does the moment its camera changes, or cannot be used. */
import { describe, expect, it } from 'vitest';
import { createDecodeService, createMemoryLedger, createWorldRuntime, fakeCodec, recordingExecutor, shardLoader, type ChunkSource } from '../src/index.ts';
import { CPU_RETENTION, instantChunks, POLICY, poseAt, rig, synthetic } from './runtimeWorld.ts';

/** The synthetic world over a network where one download can hang: `hold` makes the next one wait for `release`. */
async function slowNetwork() {
  const sw = await synthetic();
  const inner = instantChunks(sw.blobs);
  let hang = false;
  let release = (): void => undefined;
  let asked = 0;
  const chunks: ChunkSource = {
    async get(sha256, range) {
      asked++;
      if (hang) {
        hang = false;
        await new Promise<void>((r) => { release = r; });
      }
      return inner.get(sha256, range);
    },
  };
  const { runtime } = await rig(sw, { chunks });
  runtime.setCamera(poseAt(sw, 1, 1));
  await runtime.settle();
  return { sw, runtime, asked: () => asked, hold: () => { hang = true; }, release: () => release() };
}
/** Enough turns of the event loop for everything that can go on to have gone on. */
const turns = async (n = 20): Promise<void> => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };

describe('a camera set while everything is being released', () => {
  it('ends the release at once, saying so, and the world for the camera loads', async () => {
    const sw = await synthetic();
    const { runtime } = await rig(sw, { deterministic: true });
    runtime.setCamera(poseAt(sw, 4, 4));
    await runtime.settle();
    const from = (await runtime.tick()).tick;
    const release = runtime.releaseAll().then(() => 'released', (e: unknown) => String(e));
    runtime.setCamera(poseAt(sw, 2, 2));
    expect(await release).toBe('Error: releaseAll: a camera was set before everything was released, so the world is wanted again');
    expect((await runtime.tick()).tick - from).toBeLessThan(5);
    expect((await runtime.settle()).settled).toBe(true);
  });
});

describe('a shard that will not load', () => {
  it('is asked for again after 2, 4, 8, 16 and then every 32 steps, as a resource is, and loads when it can', async () => {
    const sw = await synthetic();
    const real = shardLoader(sw.shards);
    const executor = recordingExecutor();
    await executor.init({ api: 'cpu', width: 16, height: 16 });
    let step = 0;
    let missing = true;
    const asked: number[] = [];
    const runtime = createWorldRuntime({
      world: sw.world, catalog: sw.catalog, chunks: instantChunks(sw.blobs), decode: createDecodeService(fakeCodec()), executor, target: 'bc7', policy: POLICY,
      ledger: createMemoryLedger({ ceilingBytes: 1 << 30, headroomBytes: 0 }), retention: CPU_RETENTION, wait: (all) => Promise.all(all),
      shards: {
        load(x, z) {
          if (x !== 1 || z !== 2) return real.load(x, z);
          asked.push(step);
          return missing ? Promise.reject(new Error('missing')) : real.load(x, z);
        },
      },
    });
    runtime.setCamera(poseAt(sw, 4, 4));
    for (; step < 100; step++) await runtime.tick();
    const gaps = asked.slice(1).map((s, i) => s - asked[i]);
    expect(gaps).toEqual([2, 4, 8, 16, 32, 32]);
    missing = false;
    await runtime.settle();
    expect(runtime.stats().failures.shards).toBe(7);
  });
});

describe('a step that waits on a slow download', () => {
  it('goes on when the camera moves, and asks for the new place at once', async () => {
    const w = await slowNetwork();
    w.hold();
    w.runtime.setCamera(poseAt(w.sw, 3, 3));
    // Steps until one waits: everything else the place needs has arrived, and the last download hangs.
    let done = 0;
    let waiting = w.runtime.tick().then(() => { done++; });
    for (let n = 0; n < 60; n++) {
      await turns();
      if (done === n) break;
      waiting = w.runtime.tick().then(() => { done++; });
    }
    const [before, asked] = [done, w.asked()];
    w.runtime.setCamera(poseAt(w.sw, 6, 6));
    await turns();
    expect(done).toBe(before + 1);
    expect(w.asked()).toBeGreaterThan(asked);
    w.release();
    await waiting;
    await w.runtime.settle();
  });

  it('gives up the downloads of the place left behind when they hold every place, and loads the new one', async () => {
    const sw = await synthetic();
    const inner = instantChunks(sw.blobs);
    let hang = false;
    let given = 0;
    const chunks: ChunkSource = {
      get(sha256, range, signal) {
        if (!hang) return inner.get(sha256, range);
        return new Promise((_, reject) => signal?.addEventListener('abort', () => { given++; reject(new Error('given up')); }));
      },
    };
    const { runtime } = await rig(sw, { chunks });
    runtime.setCamera(poseAt(sw, 1, 1));
    await runtime.settle();
    hang = true;
    runtime.setCamera(poseAt(sw, 3, 3));
    const waiting = runtime.tick().then(() => runtime.tick());
    await turns();
    // Eight downloads hang, as many as run at once; then the camera moves on, and the network answers again.
    hang = false;
    runtime.setCamera(poseAt(sw, 6, 6));
    await waiting;
    const settled = await Promise.race([runtime.settle(), turns(200)]);
    expect(settled?.settled).toBe(true);
    expect(given).toBeGreaterThan(0);
    // Given up is not failed: nothing is counted against the resource, and nothing is left reserved for it.
    expect(runtime.stats().failures).toMatchObject({ shards: 0, batch: 0, world: 0 });
    expect(runtime.stats().handles.live).toBeGreaterThan(0);
  });

  it('goes on when everything is released, so releaseAll does not sit behind a download nobody wants', async () => {
    const w = await slowNetwork();
    w.hold();
    w.runtime.setCamera(poseAt(w.sw, 3, 3));
    let done = 0;
    for (let n = 0; n < 60 && done === n; n++) {
      void w.runtime.tick().then(() => { done++; });
      await turns();
    }
    let released = false;
    const all = w.runtime.releaseAll().then(() => { released = true; });
    await turns(60);
    expect(w.runtime.wanted().size).toBe(0);
    w.release();
    await all;
    expect(released).toBe(true);
  });
});

describe('a camera that is not a place', () => {
  it('is refused by name, and the world loaded for the last good camera stays wanted and drawn', async () => {
    const sw = await synthetic();
    const { runtime } = await rig(sw, { deterministic: true });
    runtime.setCamera(poseAt(sw, 4, 4));
    await runtime.settle();
    const wanted = runtime.wanted().size;
    const live = runtime.stats().handles.live;
    expect(() => runtime.setCamera(poseAt(sw, 4, 4, { x: NaN }))).toThrow(/^setCamera: x NaN must be a finite number$/);
    expect(() => runtime.setCamera(poseAt(sw, 4, 4, { far: Infinity }))).toThrow(/setCamera: far Infinity/);
    await runtime.tick();
    expect(runtime.wanted().size).toBe(wanted);
    expect(runtime.stats().handles.live).toBe(live);
  });
});
