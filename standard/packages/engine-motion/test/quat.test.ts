import { describe, expect, it } from 'vitest';
import {
  affineCompose,
  affineInvert,
  affineMultiply,
  affineTransformPoint,
  quatFromAxisAngle,
  quatFromTo,
  quatMultiply,
  quatNormalize,
  quatRotate,
  quatSlerp,
  swingTwist,
  type Quat,
  type Vec3,
} from '../src/index.ts';

const DEG = Math.PI / 180;
const close = (a: readonly number[], b: readonly number[], eps = 1e-9): void => {
  expect(a.length).toBe(b.length);
  a.forEach((v, i) => expect(Math.abs(v - b[i]), `[${i}] ${v} vs ${b[i]}`).toBeLessThan(eps));
};
/** Two quaternions name the same rotation when they are equal or opposite. */
const sameRotation = (a: Quat, b: Quat, eps = 1e-9): void => {
  const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  expect(1 - Math.abs(d)).toBeLessThan(eps);
};
const neg = (q: Quat): Quat => [-q[0], -q[1], -q[2], -q[3]];

describe('quaternions', () => {
  it('rotate vectors right-handed, [x, y, z, w], and compose with the right factor applied first', () => {
    const yaw = quatFromAxisAngle([0, 1, 0], 90 * DEG);
    const pitch = quatFromAxisAngle([1, 0, 0], 90 * DEG);
    close(quatRotate(yaw, [0, 0, 1]), [1, 0, 0]);
    close(quatRotate(pitch, [0, 1, 0]), [0, 0, 1]);
    // (yaw * pitch) v = yaw (pitch v): +Y goes to +Z, then to +X.
    close(quatRotate(quatMultiply(yaw, pitch), [0, 1, 0]), [1, 0, 0]);
    close(quatMultiply(yaw, [0, 0, 0, 1]), yaw);
  });

  it('normalise to unit length, and a zero quaternion to the identity instead of NaN', () => {
    const n = quatNormalize([1, 2, 3, 4]);
    expect(Math.hypot(...n)).toBeCloseTo(1, 12);
    expect(quatNormalize([0, 0, 0, 0])).toEqual([0, 0, 0, 1]);
  });

  it('slerp along the short arc: endpoints, the halfway angle, and through the hemisphere flip', () => {
    const a: Quat = [0, 0, 0, 1];
    const b = quatFromAxisAngle([0, 1, 0], 90 * DEG);
    close(quatSlerp(a, b, 0), a);
    close(quatSlerp(a, b, 1), b);
    sameRotation(quatSlerp(a, b, 0.5), quatFromAxisAngle([0, 1, 0], 45 * DEG));
    // The same target written in the other hemisphere still turns 45 degrees halfway, not 135.
    sameRotation(quatSlerp(a, neg(b), 0.5), quatFromAxisAngle([0, 1, 0], 45 * DEG));
  });

  it('slerp between q and -q stays on q throughout: no spin', () => {
    const q = quatNormalize([0.3, -0.5, 0.2, 0.7]);
    for (let t = 0; t <= 1; t += 0.125) sameRotation(quatSlerp(q, neg(q), t), q, 1e-12);
  });

  it('quatFromTo takes one direction to another by the shortest rotation, and opposite directions by a half turn', () => {
    const q = quatFromTo([0, -1, 0], [1, -1, 0]);
    close(quatRotate(q, [0, -1, 0]), [Math.SQRT1_2, -Math.SQRT1_2, 0], 1e-12);
    sameRotation(q, quatFromAxisAngle([0, 0, 1], 45 * DEG));
    for (const a of [[1, 0, 0], [0, 1, 0], [0.3, -0.4, 0.866]] as Vec3[]) {
      const flip = quatFromTo(a, [-a[0], -a[1], -a[2]]);
      for (const v of flip) expect(Number.isFinite(v)).toBe(true);
      close(quatRotate(flip, a), [-a[0], -a[1], -a[2]], 1e-9);
    }
    expect(() => quatFromTo([0, 0, 0], [1, 0, 0])).toThrow(RangeError);
  });

  it('slerp between nearly equal rotations stays finite and unit length', () => {
    const a = quatFromAxisAngle([0, 0, 1], 10 * DEG);
    const b = quatFromAxisAngle([0, 0, 1], 10 * DEG + 1e-9);
    const s = quatSlerp(a, b, 0.5);
    for (const v of s) expect(Number.isFinite(v)).toBe(true);
    expect(Math.hypot(...s)).toBeCloseTo(1, 12);
  });
});

describe('swing-twist decomposition', () => {
  const axis: Vec3 = [0, -1, 0];

  it('splits a rotation into a swing perpendicular to the axis and a twist about it, swing * twist = q', () => {
    const q = quatMultiply(quatFromAxisAngle([1, 0, 0], 40 * DEG), quatFromAxisAngle(axis, 25 * DEG));
    const { swing, twist } = swingTwist(q, axis);
    close(quatMultiply(swing, twist), q, 1e-12);
    // The twist's vector part lies along the axis; the swing has no part about it.
    expect(Math.abs(twist[0]) + Math.abs(twist[2])).toBeLessThan(1e-12);
    expect(Math.abs(swing[0] * axis[0] + swing[1] * axis[1] + swing[2] * axis[2])).toBeLessThan(1e-12);
    sameRotation(twist, quatFromAxisAngle(axis, 25 * DEG));
  });

  it('gives an identity swing for a pure twist and an identity twist for a pure swing', () => {
    const pureTwist = quatFromAxisAngle(axis, 70 * DEG);
    sameRotation(swingTwist(pureTwist, axis).swing, [0, 0, 0, 1]);
    const pureSwing = quatFromAxisAngle([0, 0, 1], 70 * DEG);
    sameRotation(swingTwist(pureSwing, axis).twist, [0, 0, 0, 1]);
  });

  it('refuses a zero-length or non-finite axis by name instead of returning NaN', () => {
    const q = quatFromAxisAngle([1, 0, 0], 30 * DEG);
    expect(() => swingTwist(q, [0, 0, 0])).toThrow(/swingTwist: the axis .* has no direction/);
    expect(() => swingTwist(q, [Number.NaN, 1, 0])).toThrow(RangeError);
  });

  it('stays finite for a half-turn swing, where the twist is undefined, and returns no twist', () => {
    const half = quatFromAxisAngle([1, 0, 0], 180 * DEG);
    const { swing, twist } = swingTwist(half, axis);
    for (const v of [...swing, ...twist]) expect(Number.isFinite(v)).toBe(true);
    expect(twist).toEqual([0, 0, 0, 1]);
    sameRotation(swing, half);
  });
});

describe('4x3 affine matrices', () => {
  it('are 12 floats: the rotation in column-major order, then the translation', () => {
    const m = new Float64Array(12);
    affineCompose(m, 0, [0, 0, 0, 1], [1, 2, 3]);
    expect([...m]).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 2, 3]);
    affineCompose(m, 0, quatFromAxisAngle([0, 0, 1], 90 * DEG), [0, 0, 0]);
    // The first column is the image of +X: +Y.
    close([...m.subarray(0, 3)], [0, 1, 0]);
  });

  it('transform a point as rotate then translate, multiply as composition, and invert', () => {
    const q = quatNormalize([0.2, 0.4, -0.1, 0.9]);
    const a = new Float64Array(12);
    const b = new Float64Array(12);
    const ab = new Float64Array(12);
    affineCompose(a, 0, q, [0.5, -1, 2]);
    affineCompose(b, 0, quatFromAxisAngle([0, 1, 0], 30 * DEG), [0, 0.3, 0]);
    const p: Vec3 = [0.1, 0.2, 0.3];
    const r = quatRotate(q, p);
    close(affineTransformPoint(a, 0, p), [r[0] + 0.5, r[1] - 1, r[2] + 2], 1e-12);
    affineMultiply(ab, 0, a, 0, b, 0);
    close(affineTransformPoint(ab, 0, p), affineTransformPoint(a, 0, affineTransformPoint(b, 0, p)), 1e-12);
    const inv = new Float64Array(12);
    affineInvert(inv, 0, a, 0);
    affineMultiply(ab, 0, a, 0, inv, 0);
    close([...ab], [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 1e-12);
  });

  it('read and write at offsets inside packed arrays', () => {
    const packed = new Float32Array(36);
    affineCompose(packed, 12, [0, 0, 0, 1], [4, 5, 6]);
    affineCompose(packed, 24, [0, 0, 0, 1], [1, 1, 1]);
    affineMultiply(packed, 0, packed, 12, packed, 24);
    expect([...packed.subarray(9, 12)]).toEqual([5, 6, 7]);
    expect(affineTransformPoint(packed, 12, [0, 0, 0])).toEqual([4, 5, 6]);
  });
});
