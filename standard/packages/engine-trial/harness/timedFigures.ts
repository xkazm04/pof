/**
 * The arithmetic of the timed traversal's figures (`worldTimed.ts`): percentiles of a per-frame figure, and the share
 * of frame intervals by how many display refreshes they lasted. Pure and side-effect free, so Node tests import it.
 */
import type { Measured } from '../src/phase2.ts';

/** Nearest-rank percentiles and the maximum of one per-frame figure, in milliseconds; `unmeasured` with no sample. */
export interface Percentiles { p50: Measured<number>; p95: Measured<number>; p99: Measured<number>; max: Measured<number> }

/** The share of intervals that lasted one, two, and three or more refresh intervals, over `intervals` intervals. */
export interface IntervalShare { one: number; two: number; threeOrMore: number; intervals: number }

/** The value at quantile `q` of sorted `v` (nearest rank). */
export const quantile = (v: readonly number[], q: number): number => v[Math.min(v.length - 1, Math.max(0, Math.ceil(q * v.length) - 1))];

/** Nearest-rank percentiles and the maximum of `v`; every entry `unmeasured` when `v` is empty. */
export function percentilesOf(v: readonly number[]): Percentiles {
  if (v.length === 0) return { p50: 'unmeasured', p95: 'unmeasured', p99: 'unmeasured', max: 'unmeasured' };
  const s = [...v].sort((a, b) => a - b);
  return { p50: quantile(s, 0.5), p95: quantile(s, 0.95), p99: quantile(s, 0.99), max: s[s.length - 1] };
}

/**
 * The share of `intervals` that lasted one, two, and three or more refresh intervals: each interval over `refreshMs`,
 * rounded to the nearest whole number (anything below 1.5 refreshes counts as one). `unmeasured` without intervals or
 * without a refresh interval above 0: a share is never guessed from an assumed 60 Hz.
 */
export function intervalShares(intervals: readonly number[], refreshMs: Measured<number>): Measured<IntervalShare> {
  if (intervals.length === 0 || refreshMs === 'unmeasured' || !(refreshMs > 0)) return 'unmeasured';
  let one = 0;
  let two = 0;
  let more = 0;
  for (const ms of intervals) {
    const n = Math.round(ms / refreshMs);
    if (n <= 1) one++;
    else if (n === 2) two++;
    else more++;
  }
  const k = intervals.length;
  return { one: one / k, two: two / k, threeOrMore: more / k, intervals: k };
}
