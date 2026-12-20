/**
 * The one number a `water` material's mesh and every shader share (phase 3, Task 5 ruling 3): a water vertex's
 * colour alpha is its depth over this range, clamped to 0..1.
 */
import { describe, expect, it } from 'vitest';
import { WATER_DEPTH_RANGE_METRES } from '../src/index.ts';

describe('WATER_DEPTH_RANGE_METRES', () => {
  it('is 4 m', () => {
    expect(WATER_DEPTH_RANGE_METRES).toBe(4);
  });
});
