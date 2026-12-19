/**
 * The culling test every executor may use: whether a bounding sphere can touch the view frustum. It must never drop a
 * visible instance, so it is conservative: a sphere that touches a plane, or misses it by less than the slack below,
 * is kept. A sphere it keeps may still be wholly outside near a frustum corner; that only costs a draw.
 */

/** Relative and absolute slack added to every plane test, so float rounding of the matrix can only keep more. */
const SLACK_RELATIVE = 1e-5;
const SLACK_ABSOLUTE = 1e-6;

/**
 * `viewProjection` is column-major, with clip depth 0..1 (the boundary's projections). The six planes come from its
 * rows (Gribb and Hartmann): with row i = (m[i], m[4 + i], m[8 + i], m[12 + i]), left = r3 + r0, right = r3 - r0,
 * bottom = r3 + r1, top = r3 - r1, near = r2, far = r3 - r2. Answers false only when the sphere is wholly outside one
 * of them.
 */
export function sphereInFrustum(viewProjection: Float32Array, x: number, y: number, z: number, radius: number): boolean {
  const m = viewProjection;
  const row = (i: number): [number, number, number, number] => [m[i], m[4 + i], m[8 + i], m[12 + i]];
  const [r0, r1, r2, r3] = [row(0), row(1), row(2), row(3)];
  const planes = [
    r3.map((v, k) => v + r0[k]), r3.map((v, k) => v - r0[k]),
    r3.map((v, k) => v + r1[k]), r3.map((v, k) => v - r1[k]),
    r2, r3.map((v, k) => v - r2[k]),
  ];
  for (const [a, b, c, d] of planes) {
    const length = Math.hypot(a, b, c);
    if (length === 0) continue; // a degenerate plane bounds nothing
    const distance = (a * x + b * y + c * z + d) / length;
    if (distance < -radius - SLACK_RELATIVE * (Math.abs(radius) + Math.abs(d / length)) - SLACK_ABSOLUTE) return false;
  }
  return true;
}
