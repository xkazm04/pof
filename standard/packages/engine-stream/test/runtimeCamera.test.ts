/** What the runtime does the moment its camera changes, or cannot be used. */
import { describe, expect, it } from 'vitest';
import type { ChunkSource } from '../src/index.ts';
import { instantChunks, poseAt, rig, synthetic } from './runtimeWorld.ts';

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
