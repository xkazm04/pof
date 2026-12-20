/** The settled-route exit check of `mode=route` (ruling R32), decided in the page: pure, so tested here. */
import { describe, expect, it } from 'vitest';
import { routeExitCheck, within2Pct } from '../harness/routeCheck.ts';

const full = { status: 'pass', poses: 101, fullPoses: 101, highWater: [1000, 1000], refused: [0, 0], reconciled: [true, true, true, true] };

describe('routeExitCheck', () => {
  it('a complete two-pass run with an equal high-water mark, no refusal and every pose reconciled passes', () => {
    expect(routeExitCheck(full)).toEqual({ complete: true, twoPasses: true, highWaterWithin2Pct: true, refusedAtCeiling: 0, reconciled: true, pass: true });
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

  it('a first pass that held nothing measures no leak: a high-water mark of 0 leaves the 2 % rule unmeasured, never within', () => {
    // 0 * 100 <= 0 * 102 is true, so a run whose executor held nothing would otherwise pass the leak check.
    expect(within2Pct(0, 0)).toBe(true);
    expect(routeExitCheck({ ...full, highWater: [0, 0] })).toMatchObject({ highWaterWithin2Pct: 'unmeasured', pass: false });
    expect(routeExitCheck({ ...full, highWater: [0, 5000] })).toMatchObject({ highWaterWithin2Pct: 'unmeasured', pass: false });
  });

  it('a refusal at the ceiling in any pass fails, summed over the passes', () => {
    expect(routeExitCheck({ ...full, refused: [0, 2] })).toMatchObject({ refusedAtCeiling: 2, pass: false });
  });

  it('one pose whose ledger did not reconcile with the executor fails the exit check; so does a run with no reconciled pose', () => {
    expect(routeExitCheck({ ...full, reconciled: [true, true, false, true] })).toMatchObject({ reconciled: false, pass: false });
    expect(routeExitCheck({ ...full, reconciled: [] })).toMatchObject({ reconciled: false, pass: false });
  });

  it('a limited run or a single pass is never an exit-check pass, whatever its status', () => {
    expect(routeExitCheck({ ...full, poses: 5 })).toMatchObject({ complete: false, pass: false });
    expect(routeExitCheck({ ...full, highWater: [1000], refused: [0] }))
      .toEqual({ complete: true, twoPasses: false, highWaterWithin2Pct: 'unmeasured', refusedAtCeiling: 0, reconciled: true, pass: false });
  });

  it('an executor with no GPU entries leaves the 2 % rule unmeasured and the run is no exit-check pass; a failed status never passes', () => {
    expect(routeExitCheck({ ...full, highWater: ['unmeasured', 'unmeasured'] })).toMatchObject({ highWaterWithin2Pct: 'unmeasured', pass: false });
    expect(routeExitCheck({ ...full, status: 'fail' })).toMatchObject({ complete: true, twoPasses: true, highWaterWithin2Pct: true, pass: false });
  });
});
