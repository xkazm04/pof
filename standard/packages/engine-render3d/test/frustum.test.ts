/** The camera helpers (perspective, lookTo, multiply) and the conservative sphere-in-frustum test. */
import { describe, expect, it } from 'vitest';
import { identity, lookTo, multiply, ortho, perspective, sphereInFrustum, translateScale } from '../src/index.ts';

/** clip = m * (x, y, z, 1), then the divide: [ndcX, ndcY, depth]. */
function project(m: Float32Array, x: number, y: number, z: number): [number, number, number] {
  const c = [0, 1, 2, 3].map((r) => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]);
  return [c[0] / c[3], c[1] / c[3], c[2] / c[3]];
}

describe('perspective, lookTo and multiply', () => {
  it('perspective is right-handed, looks down -Z and maps near to depth 0 and far to depth 1', () => {
    const p = perspective(Math.PI / 2, 2, 1, 100);
    expect(project(p, 0, 0, -1)[2]).toBeCloseTo(0, 6);
    expect(project(p, 0, 0, -100)[2]).toBeCloseTo(1, 6);
    expect(project(p, 0, 0, -10)[2]).toBeGreaterThan(0.9);
    // A 90 degree vertical field: at distance d the top edge is y = d; aspect 2 puts the right edge at x = 2d.
    expect(project(p, 0, 5, -5)[1]).toBeCloseTo(1, 6);
    expect(project(p, 10, 0, -5)[0]).toBeCloseTo(1, 6);
  });

  it('lookTo returns the view matrix: the eye goes to the origin and forward to -Z', () => {
    const v = lookTo([3, 4, 5], [1, 0, 0], [0, 1, 0]);
    expect(project(v, 3, 4, 5).map((n) => n + 0)).toEqual([0, 0, 0]);
    const ahead = project(v, 13, 4, 5);
    expect(ahead[0]).toBeCloseTo(0, 6);
    expect(ahead[1]).toBeCloseTo(0, 6);
    expect(ahead[2]).toBeCloseTo(-10, 6);
    const up = project(v, 3, 6, 5);
    expect(up[1]).toBeCloseTo(2, 6);
    const right = project(v, 3, 4, 7); // looking along +X with +Y up, +Z is to the right
    expect(right[0]).toBeCloseTo(2, 6);
  });

  it('multiply(a, b) is a * b, column-major', () => {
    const a = translateScale(1, 0, 0, 1);
    const b = translateScale(0, 2, 0, 3);
    expect(Array.from(multiply(identity(), b))).toEqual(Array.from(b));
    const m = multiply(a, b); // scale by 3, move by (0, 2, 0), then by (1, 0, 0)
    expect([m[0], m[12], m[13]]).toEqual([3, 1, 2]);
    expect(project(m, 1, 1, 0)).toEqual([4, 5, 0]);
  });
});

describe('sphereInFrustum', () => {
  const vp = multiply(perspective(Math.PI / 2, 1, 1, 100), lookTo([0, 0, 0], [0, 0, -1], [0, 1, 0]));

  it('answers true for a sphere inside and false for one wholly outside each plane', () => {
    expect(sphereInFrustum(vp, 0, 0, -10, 1)).toBe(true);
    expect(sphereInFrustum(vp, 0, 0, 5, 1)).toBe(false); // behind the eye
    expect(sphereInFrustum(vp, 0, 0, -0.2, 0.5)).toBe(false); // wholly in front of the near plane
    expect(sphereInFrustum(vp, 0, 0, -102, 1)).toBe(false); // beyond far
    expect(sphereInFrustum(vp, -30, 0, -10, 1)).toBe(false); // left
    expect(sphereInFrustum(vp, 30, 0, -10, 1)).toBe(false); // right
    expect(sphereInFrustum(vp, 0, -30, -10, 1)).toBe(false); // below
    expect(sphereInFrustum(vp, 0, 30, -10, 1)).toBe(false); // above
  });

  it('answers true for a sphere straddling each plane', () => {
    expect(sphereInFrustum(vp, 0, 0, -0.5, 0.6)).toBe(true); // near
    expect(sphereInFrustum(vp, 0, 0, -100.5, 1)).toBe(true); // far
    // The side planes pass through the eye at 45 degrees: at z = -10 the edge is |x| = 10 (or |y| = 10).
    expect(sphereInFrustum(vp, -10.5, 0, -10, 1)).toBe(true);
    expect(sphereInFrustum(vp, 10.5, 0, -10, 1)).toBe(true);
    expect(sphereInFrustum(vp, 0, -10.5, -10, 1)).toBe(true);
    expect(sphereInFrustum(vp, 0, 10.5, -10, 1)).toBe(true);
  });

  it('is conservative: a sphere exactly touching a plane is kept; one just past it by a clear margin is not', () => {
    // A centre at x = 20, z = -10 is 10 / sqrt(2) from the right plane x = -z.
    expect(sphereInFrustum(vp, 20, 0, -10, 10 * Math.SQRT1_2)).toBe(true);
    expect(sphereInFrustum(vp, 20, 0, -10, 10 * Math.SQRT1_2 - 0.01)).toBe(false);
    expect(sphereInFrustum(vp, 0, 0, -1 + 0.5, 0.5)).toBe(true); // touching near from in front
  });

  it('works with an orthographic projection and a moved camera', () => {
    const o = multiply(ortho(-2, 2, -2, 2, 1, 11), lookTo([100, 0, 0], [0, 0, -1], [0, 1, 0]));
    expect(sphereInFrustum(o, 100, 0, -5, 0.1)).toBe(true);
    expect(sphereInFrustum(o, 0, 0, -5, 0.1)).toBe(false);
    expect(sphereInFrustum(o, 102.05, 0, -5, 0.1)).toBe(true);
    expect(sphereInFrustum(o, 102.2, 0, -5, 0.1)).toBe(false);
  });
});
