/** The settled-route exit check of `mode=route` (ruling R32), decided in the page: pure, so tested here. */
import { describe, expect, it } from 'vitest';
import { routeExitCheck, within2Pct } from '../harness/routeCheck.ts';

const full = { status: 'pass', poses: 101, fullPoses: 101, highWater: [1000, 1000], refused: [0, 0] };

describe('routeExitCheck', () => {
  it('a complete two-pass run with an equal high-water mark and no refusal passes', () => {
    expect(routeExitCheck(full)).toEqual({ complete: true, twoPasses: true, highWaterWithin2Pct: true, refusedAtCeiling: 0, pass: true });
  });

  it('the 2 % rule: exactly 2 % above pass 1 passes, one byte more fails, every later pass is compared with pass 1', () => {
    expect(within2Pct(1000, 1020)).toBe(true);
    expect(within2Pct(1000, 1021)).toBe(false);
    expect(within2Pct(254_723_892, Math.floor(254_723_892 * 1.02))).toBe(true);
    expect(routeExitCheck({ ...full, highWater: [1000, 1020] }).pass).toBe(true);
    expect(routeExitCheck({ ...full, highWater: [1000, 1021] })).toMatchObject({ highWaterWithin2Pct: false, pass: false });
    // Pass 3 is compared with pass 1, not with pass 2.
    expect(routeExitCheck({ ...full, highWater: [1000, 1020, 1030], refused: [0, 0, 0] })).toMatchObject({ highWaterWithin2Pct: false, pass: false });
  });

  it('a refusal at the ceiling in any pass fails, summed over the passes', () => {
    expect(routeExitCheck({ ...full, refused: [0, 2] })).toMatchObject({ refusedAtCeiling: 2, pass: false });
  });

  it('a limited run or a single pass is never an exit-check pass, whatever its status', () => {
    expect(routeExitCheck({ ...full, poses: 5 })).toMatchObject({ complete: false, pass: false });
    expect(routeExitCheck({ ...full, highWater: [1000], refused: [0] })).toEqual({ complete: true, twoPasses: false, highWaterWithin2Pct: 'unmeasured', refusedAtCeiling: 0, pass: false });
  });

  it('an executor with no GPU entries leaves the 2 % rule unmeasured and the run is no exit-check pass; a failed status never passes', () => {
    expect(routeExitCheck({ ...full, highWater: ['unmeasured', 'unmeasured'] })).toMatchObject({ highWaterWithin2Pct: 'unmeasured', pass: false });
    expect(routeExitCheck({ ...full, status: 'fail' })).toMatchObject({ complete: true, twoPasses: true, highWaterWithin2Pct: true, pass: false });
  });
});
