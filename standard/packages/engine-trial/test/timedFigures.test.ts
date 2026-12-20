/** The arithmetic of the timed traversal's figures (`harness/timedFigures.ts`): pure, so tested here. */
import { describe, expect, it } from 'vitest';
import { intervalShares, percentilesOf } from '../harness/timedFigures.ts';

describe('percentilesOf', () => {
  it('answers nearest-rank percentiles and the maximum, whatever the order', () => {
    const v = Array.from({ length: 100 }, (_, i) => 100 - i); // 100 down to 1
    expect(percentilesOf(v)).toEqual({ p50: 50, p95: 95, p99: 99, max: 100 });
    expect(percentilesOf([7])).toEqual({ p50: 7, p95: 7, p99: 7, max: 7 });
  });

  it('with no sample every entry is unmeasured, never 0', () => {
    expect(percentilesOf([])).toEqual({ p50: 'unmeasured', p95: 'unmeasured', p99: 'unmeasured', max: 'unmeasured' });
  });
});

describe('intervalShares', () => {
  it('sorts intervals by how many refreshes they lasted: one, two, three or more', () => {
    // At 60 Hz: 16.6 and 16.9 are one refresh (the difference is timer rounding), 33.4 two, 50.1 and 66.9 three or more.
    const s = intervalShares([16.6, 16.9, 16.7, 16.7, 33.4, 33.3, 50.1, 66.9], 16.67);
    expect(s).toEqual({ one: 0.5, two: 0.25, threeOrMore: 0.25, intervals: 8 });
  });

  it('uses the measured refresh interval, so a 120 Hz display is not read as 60 Hz', () => {
    expect(intervalShares([8.3, 8.4, 16.7, 16.6], 8.33)).toEqual({ one: 0.5, two: 0.5, threeOrMore: 0, intervals: 4 });
  });

  it('an interval shorter than one refresh counts as one; without intervals or a refresh interval the share is unmeasured', () => {
    expect(intervalShares([4, 16.7], 16.67)).toEqual({ one: 1, two: 0, threeOrMore: 0, intervals: 2 });
    expect(intervalShares([], 16.67)).toBe('unmeasured');
    expect(intervalShares([16.7], 'unmeasured')).toBe('unmeasured');
    expect(intervalShares([16.7], 0)).toBe('unmeasured');
  });
});
