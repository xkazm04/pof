import { describe, expect, it } from 'vitest';
import type { Occluder } from '../src/bake.ts';
import { createOccluderIndex } from '../src/occluderIndex.ts';
import { rng } from '../src/rng.ts';

const brute = (boxes: Occluder[], x0: number, x1: number, z0: number, z1: number): number[] =>
  boxes.flatMap((b, i) => (b.max[0] >= x0 && b.min[0] <= x1 && b.max[2] >= z0 && b.min[2] <= z1 ? [i] : []));

const box = (x0: number, z0: number, x1: number, z1: number): Occluder => ({ min: [x0, 0, z0], max: [x1, 5, z1] });

describe('createOccluderIndex', () => {
  it('returns exactly the boxes a brute-force filter finds, for random boxes and rectangles', () => {
    const r = rng(77);
    const boxes: Occluder[] = [];
    for (let i = 0; i < 600; i++) {
      const cx = -300 + r() * 600;
      const cz = -300 + r() * 600;
      const kind = r();
      // Small, larger than a grid cell (up to 120 m), and degenerate (a point or a zero-width wall).
      const hx = kind < 0.6 ? r() * 3 : kind < 0.8 ? 10 + r() * 50 : 0;
      const hz = kind < 0.6 ? r() * 3 : kind < 0.8 ? 10 + r() * 50 : kind < 0.9 ? 0 : r() * 8;
      boxes.push(box(cx - hx, cz - hz, cx + hx, cz + hz));
    }
    const index = createOccluderIndex(boxes, 16);
    const out = new Int32Array(boxes.length);
    for (let q = 0; q < 400; q++) {
      // Rectangles inside, across and beyond the boxes' extent, including degenerate ones.
      const x0 = -400 + r() * 800;
      const z0 = -400 + r() * 800;
      const x1 = x0 + (q % 7 === 0 ? 0 : r() * 120);
      const z1 = z0 + (q % 11 === 0 ? 0 : r() * 120);
      const n = index.query(x0, x1, z0, z1, out);
      expect(Array.from(out.subarray(0, n)).sort((a, b) => a - b)).toEqual(brute(boxes, x0, x1, z0, z1));
    }
  });

  it('finds a box touching the rectangle edge exactly, and not a box far away', () => {
    const boxes = [box(10, 10, 12, 12), box(500, 500, 501, 501), box(-3, -3, -3, -3)];
    const index = createOccluderIndex(boxes, 16);
    const out = new Int32Array(boxes.length);
    expect(Array.from(out.subarray(0, index.query(0, 10, 0, 10, out)))).toEqual([0]);
    expect(Array.from(out.subarray(0, index.query(-3, -3, -3, -3, out)))).toEqual([2]);
    expect(index.query(0, 9.999, 0, 50, out)).toBe(0);
    // Far outside the indexed extent, clamped to an edge cell, still exact.
    expect(index.query(2000, 3000, 2000, 3000, out)).toBe(0);
    expect(Array.from(out.subarray(0, index.query(400, 3000, 400, 3000, out)))).toEqual([1]);
  });

  it('answers 0 for no boxes and refuses a non-positive cell size', () => {
    expect(createOccluderIndex([], 16).query(0, 1, 0, 1, new Int32Array(0))).toBe(0);
    expect(() => createOccluderIndex([], 0)).toThrow(RangeError);
  });
});
