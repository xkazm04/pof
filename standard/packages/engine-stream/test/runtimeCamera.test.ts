/** What the runtime does the moment its camera changes, or cannot be used. */
import { describe, expect, it } from 'vitest';
import { poseAt, rig, synthetic } from './runtimeWorld.ts';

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
