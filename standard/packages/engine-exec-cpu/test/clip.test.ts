/** `clipTriangle`: the near-plane clip (z >= 0 in clip space) done before the perspective divide. */
import { describe, expect, it } from 'vitest';
import { clipTriangle } from '../src/clip.ts';

/** Three (x, y, z, w) vertices. */
const tri = (...v: [number, number, number, number][]): Float64Array => Float64Array.from(v.flat());
const vertex = (out: ArrayLike<number>, t: number, k: number): number[] => Array.from({ length: 4 }, (_, c) => out[t * 12 + k * 4 + c]);

describe('clipTriangle', () => {
  it('keeps a triangle in front of the near plane unchanged', () => {
    const t = tri([0, 0, 0.2, 1], [1, 0, 0.5, 1], [0, 1, 0.3, 1]);
    const out = new Float64Array(24);
    expect(clipTriangle(t, out)).toBe(1);
    expect(Array.from(out.subarray(0, 12))).toEqual(Array.from(t));
  });

  it('drops a triangle behind it', () => {
    expect(clipTriangle(tri([0, 0, -0.2, 1], [1, 0, -0.5, 1], [0, 1, -0.1, 1]), new Float64Array(24))).toBe(0);
  });

  it('a vertex exactly on the plane is in front of it', () => {
    expect(clipTriangle(tri([0, 0, 0, 1], [1, 0, 0, 1], [0, 1, 0, 1]), new Float64Array(24))).toBe(1);
  });

  it('one vertex behind gives two triangles whose new vertices lie on z = 0 and keep the winding', () => {
    // v2 is behind: z = -1 against 1 at v0 and v1. The edges cross z = 0 half way.
    const t = tri([0, 0, 1, 1], [4, 0, 1, 1], [0, 4, -1, 1]);
    const out = new Float64Array(24);
    expect(clipTriangle(t, out)).toBe(2);
    const pts = [0, 1].flatMap((i) => [0, 1, 2].map((k) => vertex(out, i, k)));
    for (const p of pts) expect(p[2]).toBeGreaterThanOrEqual(0);
    const onPlane = pts.filter((p) => p[2] === 0);
    expect(onPlane.length).toBeGreaterThan(0);
    expect(onPlane.map((p) => [p[0], p[1], p[3]]).sort()).toEqual(expect.arrayContaining([[2, 2, 1], [0, 2, 1]]));
    // Same screen orientation as the input, whichever way it ran: the signed area of each piece is positive.
    for (const i of [0, 1]) {
      const [a, b, c] = [0, 1, 2].map((k) => vertex(out, i, k));
      expect((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])).toBeGreaterThan(0);
    }
  });

  it('two vertices behind give one triangle', () => {
    const t = tri([0, 0, 1, 1], [4, 0, -1, 1], [0, 4, -1, 1]);
    const out = new Float64Array(24);
    expect(clipTriangle(t, out)).toBe(1);
    const p = [0, 1, 2].map((k) => vertex(out, 0, k));
    expect(p[0]).toEqual([0, 0, 1, 1]);
    expect(p[1]).toEqual([2, 0, 0, 1]);
    expect(p[2]).toEqual([0, 2, 0, 1]);
  });

  it('interpolates w with the position, linearly in clip space', () => {
    const t = tri([0, 0, 1, 2], [0, 0, -1, 4], [3, 0, 1, 2]);
    const out = new Float64Array(24);
    expect(clipTriangle(t, out)).toBe(2);
    const w = [0, 1].flatMap((i) => [0, 1, 2].map((k) => vertex(out, i, k))).filter((p) => p[2] === 0).map((p) => p[3]);
    expect(w.every((x) => x === 3)).toBe(true);
  });
});
