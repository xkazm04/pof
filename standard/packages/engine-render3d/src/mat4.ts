/** Column-major 4x4 matrices as Float32Array(16). Right-handed, Y up; the camera looks down -Z. */

export function identity(): Float32Array {
  const m = new Float32Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}

/**
 * Orthographic projection that maps view-space z = -near to depth 0 and z = -far to depth 1 (not -1..1).
 * x and y map to -1..1 clip space.
 */
export function ortho(left: number, right: number, bottom: number, top: number, near: number, far: number): Float32Array {
  const m = new Float32Array(16);
  m[0] = 2 / (right - left);
  m[5] = 2 / (top - bottom);
  m[10] = -1 / (far - near);
  m[12] = -(right + left) / (right - left);
  m[13] = -(top + bottom) / (top - bottom);
  m[14] = -near / (far - near);
  m[15] = 1;
  return m;
}

/** A uniform scale by `s` followed by a translation by (x, y, z). */
export function translateScale(x: number, y: number, z: number, s: number): Float32Array {
  const m = new Float32Array(16);
  m[0] = m[5] = m[10] = s;
  m[12] = x;
  m[13] = y;
  m[14] = z;
  m[15] = 1;
  return m;
}
