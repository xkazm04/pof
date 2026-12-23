/** The relief pictures' crop of a baked cell (rocksLook.ts). */
import { describe, expect, it } from 'vitest';
import { CROP, cropIn } from '../src/rocksLook.ts';

describe('cropIn', () => {
  // A 32 m cell at 64 texels a metre with a gutter of 8, its corner at -64, 96.
  const per = 64, texels = 2048, gutter = 8, min: [number, number] = [-64, 96];
  const N = texels + 2 * gutter;

  it('centres the crop on the point where the cell holds it whole', () => {
    expect(cropIn([-50, 110], min, per, texels, gutter)).toEqual({ col: 12 * per + gutter, row: 12 * per + gutter, side: CROP * per, at: [-50, 110] });
  });

  it('moves a crop that would leave the cell to the nearest place inside it, and says where its middle is', () => {
    for (const p of [[-64, 96], [-32, 128], [-33, 97], [-64.9, 129], [-50, 127.5]] as [number, number][]) {
      const c = cropIn(p, min, per, texels, gutter);
      for (const v of [c.col, c.row]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v + c.side).toBeLessThanOrEqual(N);
      }
      expect(c.at[0]).toBeCloseTo(min[0] + (c.col - gutter + c.side / 2) / per, 1);
      expect(c.at[1]).toBeCloseTo(min[1] + (c.row - gutter + c.side / 2) / per, 1);
      expect(Math.hypot(c.at[0] - p[0], c.at[1] - p[1])).toBeLessThan(CROP);
    }
  });
});
