import { decodePhf1, encodePhf1, heightfieldTriangles, type Heightfield } from '@pof-std/engine-world';
import { describe, expect, it } from 'vitest';
import { cellHeightfield } from '../src/terrain.ts';
import { createWorldFn } from '../src/worldFn.ts';
import { FOUR, KM } from './testRecipes.ts';

const fn = createWorldFn(FOUR);
const cells = FOUR.grid.cellsX;
const fields: Heightfield[][] = [];
for (let z = 0; z < cells; z++) {
  fields.push([]);
  for (let x = 0; x < cells; x++) fields[z].push(cellHeightfield(fn, FOUR, x, z));
}
const at = (h: Heightfield, ix: number, iz: number): number => h.heights[iz * h.samples + ix];

describe('cellHeightfield', () => {
  it('has cellSize / heightSpacing + 1 samples per side and the grid global range', () => {
    const h = fields[0][0];
    expect(h.samples).toBe(FOUR.grid.cellSize / FOUR.heightSpacing + 1);
    expect(h.samples).toBe(65);
    expect(h.heights.length).toBe(65 * 65);
    expect(h.spacing).toBe(FOUR.heightSpacing);
    expect([h.heightMin, h.heightMax]).toEqual([FOUR.grid.heightMin, FOUR.grid.heightMax]);
  });

  it('shares bit-identical edges between every pair of neighbouring cells', () => {
    const n = 65;
    for (let z = 0; z < cells; z++) {
      for (let x = 0; x < cells; x++) {
        const h = fields[z][x];
        if (x + 1 < cells) {
          const right = fields[z][x + 1];
          for (let i = 0; i < n; i++) expect(at(h, n - 1, i)).toBe(at(right, 0, i));
        }
        if (z + 1 < cells) {
          const up = fields[z + 1][x];
          for (let i = 0; i < n; i++) expect(at(h, i, n - 1)).toBe(at(up, i, 0));
        }
      }
    }
  });

  it('agrees on an interior corner from all four cells', () => {
    const n = 65;
    const values = [at(fields[1][1], n - 1, n - 1), at(fields[1][2], 0, n - 1), at(fields[2][1], n - 1, 0), at(fields[2][2], 0, 0)];
    expect(new Set(values).size).toBe(1);
  });

  it('gives a stride of 4 the same numbers a stride of 1 has at those lattice points', () => {
    const h = fields[1][2];
    const used = new Set(heightfieldTriangles(h.samples, 4));
    for (const i of used) {
      expect((i % h.samples) % 4).toBe(0);
      expect(Math.floor(i / h.samples) % 4).toBe(0);
    }
    // A recipe sampled four times as coarsely lands on the same world coordinates, so the same values.
    const coarse = cellHeightfield(fn, { ...FOUR, heightSpacing: 2 }, 2, 1);
    expect(coarse.samples).toBe(17);
    for (let iz = 0; iz < 17; iz++) {
      for (let ix = 0; ix < 17; ix++) expect(at(coarse, ix, iz)).toBe(at(h, ix * 4, iz * 4));
    }
  });

  it('round-trips exactly through PHF1', () => {
    const h = fields[3][0];
    const back = decodePhf1(encodePhf1(h));
    expect(back).toEqual({ ok: true, value: h });
  });

  it('quantises the 1 km world inside the u16 range and matches the world function', () => {
    const km = createWorldFn(KM);
    const h = cellHeightfield(km, KM, 16, 16);
    const span = KM.grid.heightMax - KM.grid.heightMin;
    const x = KM.grid.originX + 16 * 32 + 10 * 0.5;
    const z = KM.grid.originZ + 16 * 32 + 7 * 0.5;
    const metres = KM.grid.heightMin + (span * at(h, 10, 7)) / 65535;
    expect(Math.abs(metres - km.height(x, z))).toBeLessThanOrEqual(span / 65535);
  });

  it('refuses a cell outside the grid', () => {
    expect(() => cellHeightfield(fn, FOUR, 4, 0)).toThrow(RangeError);
  });
});
