import { describe, expect, it } from 'vitest';
import { rng } from '../src/rng.ts';

const take = (r: () => number, n: number): number[] => Array.from({ length: n }, () => r());

describe('rng', () => {
  it('gives the same first values for the same seed across two calls', () => {
    expect(take(rng(1), 3)).toEqual(take(rng(1), 3));
  });

  it('gives independent sequences per stream', () => {
    expect(take(rng(1, 2), 3)).not.toEqual(take(rng(1, 3), 3));
    expect(take(rng(1), 3)).not.toEqual(take(rng(1, 0), 3));
    expect(take(rng(1), 3)).not.toEqual(take(rng(2), 3));
  });

  it('does not depend on what other generators drew', () => {
    const a = rng(5, 1);
    const first = take(a, 3);
    const b = rng(5, 2);
    take(b, 100);
    expect(take(rng(5, 1), 3)).toEqual(first);
  });

  it('draws values in [0, 1) with a plausible spread', () => {
    const values = take(rng(42, 7), 10_000);
    for (const v of values) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
    const mean = values.reduce((s, v) => s + v, 0) / values.length;
    expect(Math.abs(mean - 0.5)).toBeLessThan(0.02);
  });
});
