/**
 * Quaternion and transform maths for the rig and the pose core.
 *
 * Quaternions are `[x, y, z, w]`, unit length, right-handed. `quatMultiply(a, b)` applies `b` first, then `a`.
 * A rigid transform is a 4x3 affine matrix of 12 floats: the 3x3 rotation in column-major order (the images of +X,
 * +Y and +Z), then the translation. The affine functions read and write at an offset, so a whole skeleton's
 * transforms can live in one packed array; each computes into locals before writing, so `out` may alias an input.
 */

export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];
/** A packed array of 4x3 affine matrices, 12 floats each. */
export type AffineArray = Float32Array | Float64Array | number[];

export const QUAT_IDENTITY: Readonly<Quat> = Object.freeze([0, 0, 0, 1]);

export function quatMultiply(a: Readonly<Quat>, b: Readonly<Quat>): Quat {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

/** Unit length; a zero (or non-finite length) quaternion becomes the identity rather than NaN. */
export function quatNormalize(q: Readonly<Quat>): Quat {
  const len = Math.hypot(q[0], q[1], q[2], q[3]);
  if (!(len > 0) || !Number.isFinite(len)) return [0, 0, 0, 1];
  return [q[0] / len, q[1] / len, q[2] / len, q[3] / len];
}

export function quatConjugate(q: Readonly<Quat>): Quat {
  return [-q[0], -q[1], -q[2], q[3]];
}

/** The rotation by `radians` about `axis` (normalised here). */
export function quatFromAxisAngle(axis: Readonly<Vec3>, radians: number): Quat {
  const len = Math.hypot(axis[0], axis[1], axis[2]);
  if (!(len > 0)) return [0, 0, 0, 1];
  const s = Math.sin(radians / 2) / len;
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(radians / 2)];
}

/**
 * The shortest rotation taking direction `a` to direction `b` (both normalised here). Opposite directions have no
 * unique shortest rotation; a half turn about an axis perpendicular to `a` is returned.
 */
export function quatFromTo(a: Readonly<Vec3>, b: Readonly<Vec3>): Quat {
  const la = Math.hypot(a[0], a[1], a[2]);
  const lb = Math.hypot(b[0], b[1], b[2]);
  if (!(la > 0) || !(lb > 0)) throw new RangeError('quatFromTo: a direction has zero length');
  const ax = a[0] / la, ay = a[1] / la, az = a[2] / la;
  const bx = b[0] / lb, by = b[1] / lb, bz = b[2] / lb;
  const d = ax * bx + ay * by + az * bz;
  if (d < -1 + 1e-12) {
    // Perpendicular to a: cross with whichever frame axis a is least aligned with.
    const p: Vec3 = Math.abs(ax) < 0.9 ? [0, az, -ay] : [-az, 0, ax];
    return quatFromAxisAngle(p, Math.PI);
  }
  return quatNormalize([ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx, 1 + d]);
}

export function quatRotate(q: Readonly<Quat>, v: Readonly<Vec3>): Vec3 {
  const [x, y, z, w] = q;
  // v + 2w(u x v) + 2u x (u x v), with u the vector part.
  const cx = y * v[2] - z * v[1];
  const cy = z * v[0] - x * v[2];
  const cz = x * v[1] - y * v[0];
  return [
    v[0] + 2 * (w * cx + y * cz - z * cy),
    v[1] + 2 * (w * cy + z * cx - x * cz),
    v[2] + 2 * (w * cz + x * cy - y * cx),
  ];
}

/**
 * Spherical interpolation on the short arc. `q` and `-q` are the same rotation, so when the two lie in opposite
 * hemispheres (dot < 0) `b` is negated first; otherwise interpolating to `-q` would spin the long way round.
 * Nearly equal inputs fall back to a normalised linear blend, where the slerp formula divides by almost zero.
 */
export function quatSlerp(a: Readonly<Quat>, b: Readonly<Quat>, t: number): Quat {
  let dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const sign = dot < 0 ? -1 : 1;
  dot *= sign;
  let wa: number;
  let wb: number;
  if (dot > 0.9995) {
    wa = 1 - t;
    wb = t;
  } else {
    const theta = Math.acos(dot);
    const s = Math.sin(theta);
    wa = Math.sin((1 - t) * theta) / s;
    wb = Math.sin(t * theta) / s;
  }
  wb *= sign;
  return quatNormalize([a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb, a[2] * wa + b[2] * wb, a[3] * wa + b[3] * wb]);
}

/**
 * Splits `q` into `swing * twist`: `twist` turns about `axis`, `swing` turns about an axis perpendicular to it.
 * The twist is the projection of `q`'s vector part onto the axis, renormalised. A half-turn swing projects to zero,
 * where the twist is undefined; it is then the identity and the swing is all of `q`. The twist is kept in the
 * `w >= 0` hemisphere, so its angle lies in -180..180 degrees. A zero-length (or non-finite) axis names no twist at
 * all and is a caller's mistake, so it throws rather than returning NaN or a guessed split.
 */
export function swingTwist(q: Readonly<Quat>, axis: Readonly<Vec3>): { swing: Quat; twist: Quat } {
  const len = Math.hypot(axis[0], axis[1], axis[2]);
  if (!(len > 0) || !Number.isFinite(len)) throw new RangeError(`swingTwist: the axis [${axis.join(', ')}] has no direction`);
  const ax = axis[0] / len;
  const ay = axis[1] / len;
  const az = axis[2] / len;
  const d = q[0] * ax + q[1] * ay + q[2] * az;
  const p: Quat = [ax * d, ay * d, az * d, q[3]];
  const n = Math.hypot(p[0], p[1], p[2], p[3]);
  if (n < 1e-12) return { swing: [q[0], q[1], q[2], q[3]], twist: [0, 0, 0, 1] };
  const s = p[3] < 0 ? -1 / n : 1 / n;
  const twist: Quat = [p[0] * s, p[1] * s, p[2] * s, p[3] * s];
  return { swing: quatMultiply(q, quatConjugate(twist)), twist };
}

/** Writes the affine of rotation `q` then translation `t` at `out[o..o+12)`. */
export function affineCompose(out: AffineArray, o: number, q: Readonly<Quat>, t: Readonly<Vec3>): void {
  const [x, y, z, w] = q;
  const xx = x * x, yy = y * y, zz = z * z;
  const xy = x * y, xz = x * z, yz = y * z;
  const wx = w * x, wy = w * y, wz = w * z;
  out[o] = 1 - 2 * (yy + zz);
  out[o + 1] = 2 * (xy + wz);
  out[o + 2] = 2 * (xz - wy);
  out[o + 3] = 2 * (xy - wz);
  out[o + 4] = 1 - 2 * (xx + zz);
  out[o + 5] = 2 * (yz + wx);
  out[o + 6] = 2 * (xz + wy);
  out[o + 7] = 2 * (yz - wx);
  out[o + 8] = 1 - 2 * (xx + yy);
  out[o + 9] = t[0];
  out[o + 10] = t[1];
  out[o + 11] = t[2];
}

/**
 * `out = a * b`: the transform that applies `b`, then `a`. It allocates nothing (the pose core calls it for every
 * joint every tick): both inputs are read into locals before the first write, so `out` may alias either.
 */
export function affineMultiply(out: AffineArray, o: number, a: ArrayLike<number>, ao: number, b: ArrayLike<number>, bo: number): void {
  const a0 = a[ao], a1 = a[ao + 1], a2 = a[ao + 2];
  const a3 = a[ao + 3], a4 = a[ao + 4], a5 = a[ao + 5];
  const a6 = a[ao + 6], a7 = a[ao + 7], a8 = a[ao + 8];
  const a9 = a[ao + 9], a10 = a[ao + 10], a11 = a[ao + 11];
  const b0 = b[bo], b1 = b[bo + 1], b2 = b[bo + 2];
  const b3 = b[bo + 3], b4 = b[bo + 4], b5 = b[bo + 5];
  const b6 = b[bo + 6], b7 = b[bo + 7], b8 = b[bo + 8];
  const b9 = b[bo + 9], b10 = b[bo + 10], b11 = b[bo + 11];
  out[o] = a0 * b0 + a3 * b1 + a6 * b2;
  out[o + 1] = a1 * b0 + a4 * b1 + a7 * b2;
  out[o + 2] = a2 * b0 + a5 * b1 + a8 * b2;
  out[o + 3] = a0 * b3 + a3 * b4 + a6 * b5;
  out[o + 4] = a1 * b3 + a4 * b4 + a7 * b5;
  out[o + 5] = a2 * b3 + a5 * b4 + a8 * b5;
  out[o + 6] = a0 * b6 + a3 * b7 + a6 * b8;
  out[o + 7] = a1 * b6 + a4 * b7 + a7 * b8;
  out[o + 8] = a2 * b6 + a5 * b7 + a8 * b8;
  out[o + 9] = a0 * b9 + a3 * b10 + a6 * b11 + a9;
  out[o + 10] = a1 * b9 + a4 * b10 + a7 * b11 + a10;
  out[o + 11] = a2 * b9 + a5 * b10 + a8 * b11 + a11;
}

/** `out = a^-1` for an affine with an invertible 3x3 part (a rigid transform in practice). */
export function affineInvert(out: AffineArray, o: number, a: ArrayLike<number>, ao: number): void {
  const m0 = a[ao], m1 = a[ao + 1], m2 = a[ao + 2];
  const m3 = a[ao + 3], m4 = a[ao + 4], m5 = a[ao + 5];
  const m6 = a[ao + 6], m7 = a[ao + 7], m8 = a[ao + 8];
  const tx = a[ao + 9], ty = a[ao + 10], tz = a[ao + 11];
  // Cofactors of the column-major 3x3 [m0 m3 m6; m1 m4 m7; m2 m5 m8].
  const c0 = m4 * m8 - m7 * m5;
  const c1 = m7 * m2 - m1 * m8;
  const c2 = m1 * m5 - m4 * m2;
  const det = m0 * c0 + m3 * c1 + m6 * c2;
  const id = 1 / det;
  const i0 = c0 * id, i1 = c1 * id, i2 = c2 * id;
  const i3 = (m6 * m5 - m3 * m8) * id;
  const i4 = (m0 * m8 - m6 * m2) * id;
  const i5 = (m3 * m2 - m0 * m5) * id;
  const i6 = (m3 * m7 - m6 * m4) * id;
  const i7 = (m6 * m1 - m0 * m7) * id;
  const i8 = (m0 * m4 - m3 * m1) * id;
  out[o] = i0; out[o + 1] = i1; out[o + 2] = i2;
  out[o + 3] = i3; out[o + 4] = i4; out[o + 5] = i5;
  out[o + 6] = i6; out[o + 7] = i7; out[o + 8] = i8;
  out[o + 9] = -(i0 * tx + i3 * ty + i6 * tz);
  out[o + 10] = -(i1 * tx + i4 * ty + i7 * tz);
  out[o + 11] = -(i2 * tx + i5 * ty + i8 * tz);
}

export function affineTransformPoint(a: ArrayLike<number>, ao: number, p: Readonly<Vec3>): Vec3 {
  return [
    a[ao] * p[0] + a[ao + 3] * p[1] + a[ao + 6] * p[2] + a[ao + 9],
    a[ao + 1] * p[0] + a[ao + 4] * p[1] + a[ao + 7] * p[2] + a[ao + 10],
    a[ao + 2] * p[0] + a[ao + 5] * p[1] + a[ao + 8] * p[2] + a[ao + 11],
  ];
}
