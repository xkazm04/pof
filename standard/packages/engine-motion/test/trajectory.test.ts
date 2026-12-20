import { describe, expect, it } from 'vitest';
import { fitTrajectory } from '../src/trajectory.ts';

describe('offline contact fitting', () => {
  it('carries velocity through unconstrained keys and preserves its input', () => {
    const seed = Array.from({ length: 41 }, () => [0, 0]);
    const result = fitTrajectory({
      seed, acceleration: [0.2, 0.1], jerk: [0.1, 0.3],
      errors: (t, [a, b]) => t === 0 || t === 40 ? [a + b - t, a - b - 2] : [],
    }, 24);
    result.forEach(([x, y], i) => {
      expect(x).toBeCloseTo(i / 2 + 1, 3);
      expect(y).toBeCloseTo(i / 2 - 1, 3);
    });
    expect(seed.every(([x, y]) => x === 0 && y === 0)).toBe(true);
  });

  it('holds a nonlinear contact while smoothing both sides of the plant', () => {
    const seed = Array.from({ length: 15 }, (_, i) => [1 + i * 0.25]);
    const problem = {
      seed, speed: [1], acceleration: [0.1],
      errors: (t: number, [x]: readonly number[]) => t >= 4 && t <= 9 ? [100 * (x * x - 4)] : [x - seed[t][0]],
    };
    const result = fitTrajectory(problem, 12);
    expect(fitTrajectory(problem, 12)).toEqual(result);
    for (let t = 4; t <= 9; t++) expect(result[t][0]).toBeCloseTo(2, 3);
    expect(result[10][0]).toBeLessThan(2.2);
  });

  it('refuses invalid channel shapes and unstable residual counts', () => {
    const basic = { seed: [[0]], acceleration: [1], errors: () => [1] };
    expect(() => fitTrajectory({ ...basic, acceleration: [] }, 1)).toThrow(/tolerance/);
    expect(() => fitTrajectory({ ...basic, errors: (_, [v]) => v === 0 ? [] : [v] }, 1)).toThrow(/residual/);
  });
});
