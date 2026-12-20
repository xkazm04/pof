/**
 * The solvers: the analytic two-bone solve of an arm or a leg, the look distributed over eyes, head, neck and chest,
 * the reach check before an action, and the joint limits.
 *
 * Every solver is a pure function over poses: it returns a new pose and never changes its input. Targets, poles and
 * results are in the world, the space `Pose.root` places the character in (with the root at the origin and unturned,
 * the character's object space). A solver that cannot do what it was asked returns the closest pose inside the joint
 * limits with a `Diagnostic` that says by how much and why (round 12, section 5.3: an agent needs "the right palm
 * falls short by 8.4 cm", not a silent stretch).
 *
 * The joint limits are the rig's anatomical ranges (`rig.ts`), read in its angle order: twist, then flex, then abduct.
 * That order is singular at flex +-90 for the pelvis, the upper arms and the thighs, inside their ranges: there only
 * abduct minus twist (at +90) or abduct plus twist (at -90) is defined, so a reading of the angles can put a rotation
 * that lies inside the limits outside them (`anatomicalAngles` gives `(90, 170, 0)` for the arm's `(90, 140, -30)`).
 * Clamping such a reading channel by channel would turn the joint by 20 degrees. `clampJoint` therefore never clamps
 * a reading: a rotation is inside when either of its two readings is inside, and otherwise it is replaced by the
 * nearest rotation the limits allow, found by a bounded least-squares search over the three angles that measures the
 * error as an angle between rotations, never between angle triples. Near the singularity the search slides along the
 * line of equivalent splits (abduct and twist trading against each other) at no cost, so a rotation that some split
 * represents inside the limits comes back unchanged. See `clampJoint` for why the result cannot jump.
 */
import type { Pose } from './pose.ts';
import { quatConjugate, quatFromAxisAngle, quatMultiply, quatNormalize, quatRotate, type Quat, type Vec3 } from './quat.ts';
import {
  anatomicalAngles,
  anatomicalRotation,
  HUMANOID_RIG,
  JOINT_AXES,
  JOINT_INDEX,
  JOINT_NAMES,
  localRotation,
  type AnatomicalAngles,
  type Attachment,
  type JointAxis,
  type JointLimits,
  type JointName,
  type RigInstance,
  type SocketName,
} from './rig.ts';

/**
 * What a solver reports when it could not do what it was asked. `measured` and `bound` are in metres or degrees, as
 * `detail` names them; the report is raised when `measured` passes `bound`. `tick` is filled in by the motion state
 * when the solve ran inside a performance.
 */
export interface Diagnostic {
  readonly code: string;
  readonly tick?: number;
  readonly measured: number;
  readonly bound: number;
  readonly detail: string;
  readonly remedy?: string;
}

/** An arm's target lies beyond the arm's straight length: `measured` is the shortfall in metres, `bound` 0. */
export const GRIP_UNREACHABLE = 'GRIP_UNREACHABLE';
/** A leg's target lies beyond the leg's straight length: `measured` is the shortfall in metres, `bound` 0. */
export const CONTACT_UNREACHABLE = 'CONTACT_UNREACHABLE';
/** The target lies on the chain's first joint, where no direction is defined: `measured` is the distance in metres. */
export const REACH_DEGENERATE = 'REACH_DEGENERATE';
/** The limits kept the chain from its target: `measured` is the residual in metres, `bound` the reach tolerance. */
export const JOINT_LIMIT = 'JOINT_LIMIT';

/** A target is hit when the chain's end lies within this distance of it (metres). */
export const REACH_TOLERANCE = 0.001;
/** A target nearer than this to the chain's first joint gives `REACH_DEGENERATE` (metres). */
export const DEGENERATE_DISTANCE = 0.001;

/** The four limb chains: the first joint, the twist joint along the first bone (arms only), the hinge, the end. */
export type Chain = 'arm.l' | 'arm.r' | 'leg.l' | 'leg.r';
export interface ChainJoints {
  readonly upper: JointName;
  readonly twist?: JointName;
  readonly middle: JointName;
  readonly end: JointName;
}
export const CHAINS: Readonly<Record<Chain, ChainJoints>> = Object.freeze({
  'arm.l': Object.freeze({ upper: 'upperarm.l', twist: 'upperarm.twist.l', middle: 'forearm.l', end: 'hand.l' }),
  'arm.r': Object.freeze({ upper: 'upperarm.r', twist: 'upperarm.twist.r', middle: 'forearm.r', end: 'hand.r' }),
  'leg.l': Object.freeze({ upper: 'thigh.l', middle: 'shin.l', end: 'foot.l' }),
  'leg.r': Object.freeze({ upper: 'thigh.r', middle: 'shin.r', end: 'foot.r' }),
});

const DEG = Math.PI / 180;
const JOINTS = JOINT_NAMES.length;
const PARENT_INDEX: Int32Array = Int32Array.from(HUMANOID_RIG.joints, (j) => (j.parent === null ? -1 : JOINT_INDEX[j.parent]));

const sub = (a: Readonly<Vec3>, b: Readonly<Vec3>): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Readonly<Vec3>, b: Readonly<Vec3>): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (v: Readonly<Vec3>, k: number): Vec3 => [v[0] * k, v[1] * k, v[2] * k];
const dot = (a: Readonly<Vec3>, b: Readonly<Vec3>): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Readonly<Vec3>, b: Readonly<Vec3>): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (v: Readonly<Vec3>): number => Math.hypot(v[0], v[1], v[2]);
const dist = (a: Readonly<Vec3>, b: Readonly<Vec3>): number => len(sub(a, b));
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
/** The component of `v` perpendicular to the unit vector `n`. */
const perp = (v: Readonly<Vec3>, n: Readonly<Vec3>): Vec3 => sub(v, scale(n, dot(v, n)));
function unit(v: Readonly<Vec3>): Vec3 {
  const l = len(v);
  return [v[0] / l, v[1] / l, v[2] / l];
}

function checkVec(v: Readonly<Vec3>, what: string, fn: string): void {
  if (v.length !== 3 || !v.every(Number.isFinite)) throw new RangeError(`${fn}: the ${what} [${v.join(', ')}] must be three finite numbers`);
}

/** Every joint's place in the world: positions (3 floats per joint) and rotations (4 per joint), in rig order. */
export interface WorldJoints {
  readonly positions: Float64Array;
  readonly rotations: Float64Array;
}

/**
 * Forward kinematics in the world, in float64: each joint's rotation is its parent's times its local rotation, its
 * position its parent's plus the parent's rotation applied to its rest translation; the root is `pose.root`.
 */
export function worldJoints(pose: Pose, r: RigInstance): WorldJoints {
  if (pose.local.length !== JOINTS * 4) throw new RangeError(`worldJoints: local holds ${pose.local.length} floats, not 4 for each of the rig's ${JOINTS} joints`);
  const P = new Float64Array(JOINTS * 3);
  const Q = new Float64Array(JOINTS * 4);
  P.set(pose.root.position, 0);
  Q.set(quatNormalize(pose.root.rotation), 0);
  for (let i = 1; i < JOINTS; i++) {
    const p = PARENT_INDEX[i];
    const qp: Quat = [Q[p * 4], Q[p * 4 + 1], Q[p * 4 + 2], Q[p * 4 + 3]];
    const o = i * 12;
    const t = quatRotate(qp, [r.restLocal[o + 9], r.restLocal[o + 10], r.restLocal[o + 11]]);
    P[i * 3] = P[p * 3] + t[0];
    P[i * 3 + 1] = P[p * 3 + 1] + t[1];
    P[i * 3 + 2] = P[p * 3 + 2] + t[2];
    const l = pose.local;
    Q.set(quatNormalize(quatMultiply(qp, [l[i * 4], l[i * 4 + 1], l[i * 4 + 2], l[i * 4 + 3]])), i * 4);
  }
  return { positions: P, rotations: Q };
}

/** A joint's world position. */
export function jointPosition(w: WorldJoints, joint: JointName): Vec3 {
  const o = JOINT_INDEX[joint] * 3;
  return [w.positions[o], w.positions[o + 1], w.positions[o + 2]];
}

/** A joint's world rotation. */
export function jointRotation(w: WorldJoints, joint: JointName): Quat {
  const o = JOINT_INDEX[joint] * 4;
  return [w.rotations[o], w.rotations[o + 1], w.rotations[o + 2], w.rotations[o + 3]];
}

/** Where a socket or landmark is in the world: its offset through its joint's world transform. */
export function attachmentPosition(w: WorldJoints, a: Attachment): Vec3 {
  return add(jointPosition(w, a.joint), quatRotate(jointRotation(w, a.joint), a.offset));
}

const parentRotation = (w: WorldJoints, joint: JointName): Quat => {
  const p = PARENT_INDEX[JOINT_INDEX[joint]];
  return [w.rotations[p * 4], w.rotations[p * 4 + 1], w.rotations[p * 4 + 2], w.rotations[p * 4 + 3]];
};

const neutralOf = (r: RigInstance, joint: JointName): Quat => {
  const o = JOINT_INDEX[joint] * 4;
  return [r.neutralLocal[o], r.neutralLocal[o + 1], r.neutralLocal[o + 2], r.neutralLocal[o + 3]];
};

const localOf = (pose: Pose, joint: JointName): Quat => {
  const o = JOINT_INDEX[joint] * 4;
  return [pose.local[o], pose.local[o + 1], pose.local[o + 2], pose.local[o + 3]];
};

const setLocal = (pose: Pose, joint: JointName, q: Readonly<Quat>): void => {
  pose.local.set(quatNormalize(q), JOINT_INDEX[joint] * 4);
};

const copyPose = (p: Pose): Pose => ({ root: { position: [...p.root.position] as Vec3, rotation: [...p.root.rotation] as Quat }, local: p.local.slice() });

/** The distance between two joints in the rest skeleton (a bone's length when one is the other's descendant along it). */
function restDistance(r: RigInstance, a: JointName, b: JointName): number {
  const oa = JOINT_INDEX[a] * 12;
  const ob = JOINT_INDEX[b] * 12;
  return Math.hypot(r.restWorld[ob + 9] - r.restWorld[oa + 9], r.restWorld[ob + 10] - r.restWorld[oa + 10], r.restWorld[ob + 11] - r.restWorld[oa + 11]);
}

const signedAxis = (c: JointAxis): Vec3 => scale(c.axis, c.sign);

/** A rotation as a quaternion from the orthonormal, right-handed basis it carries the frame axes to (columns x, y, z). */
function quatFromBasis(x: Vec3, y: Vec3, z: Vec3): Quat {
  const m00 = x[0], m10 = x[1], m20 = x[2];
  const m01 = y[0], m11 = y[1], m21 = y[2];
  const m02 = z[0], m12 = z[1], m22 = z[2];
  const tr = m00 + m11 + m22;
  let q: Quat;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4];
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    q = [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    q = [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s];
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    q = [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s];
  }
  return quatNormalize(q);
}

/** The angle in radians between two rotations. */
function angleBetween(a: Readonly<Quat>, b: Readonly<Quat>): number {
  const d = Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]));
  return 2 * Math.acos(d);
}

// ---------------------------------------------------------------------------------------------------------------
// Joint limits.

/** One channel of a limit violation: the angle read (degrees) and the bound it passed. */
export interface LimitChannel {
  readonly channel: 'flex' | 'abduct' | 'twist';
  readonly measured: number;
  readonly bound: number;
}

/**
 * A joint that lay outside its limits: `excess` is the angle in degrees it was turned through to come inside, and
 * `channels` the angles of its reading (the reading nearer the limits, as `anatomicalAngles` picks it) that lay
 * outside, each with the bound it passed. Near the singular flex of the pelvis, upper arms and thighs the reading's
 * split between abduct and twist is arbitrary, so trust `excess` there; the channels only point at the direction.
 */
export interface LimitViolation {
  readonly joint: JointName;
  readonly excess: number;
  readonly channels: readonly LimitChannel[];
}

/** A rotation is inside when a reading lies within its limits to this many degrees (float32 poses carry ~1e-4). */
const INSIDE_TOLERANCE = 0.01;
/** A searched rotation within this angle (radians, about 0.0006 degrees) of the input is the input. */
const SAME_ROTATION = 1e-5;
const CHANNELS = ['flex', 'abduct', 'twist'] as const;

const rangesOf = (l: JointLimits): readonly (readonly [number, number])[] => [l.flex, l.abduct, l.twist];

function insideRanges(a: AnatomicalAngles, l: JointLimits, tol: number): boolean {
  const ranges = rangesOf(l);
  return a.every((v, k) => v >= ranges[k][0] - tol && v <= ranges[k][1] + tol);
}

const wrap = (d: number): number => {
  const w = ((((d + 180) % 360) + 360) % 360) - 180;
  return w === -180 ? 180 : w;
};

/** The other reading of the same rotation: `(+-180 - flex, abduct + 180, twist + 180)`. */
const dualReading = (a: AnatomicalAngles): AnatomicalAngles => [wrap((a[0] >= 0 ? 180 : -180) - a[0]), wrap(a[1] + 180), wrap(a[2] + 180)];

const clampToBox = (a: readonly number[], l: JointLimits): [number, number, number] => {
  const ranges = rangesOf(l);
  return [clamp(a[0], ranges[0][0], ranges[0][1]), clamp(a[1], ranges[1][0], ranges[1][1]), clamp(a[2], ranges[2][0], ranges[2][1])];
};

/** The rotation vector (axis times angle, radians) taking `a` to `b`: the log of conj(a) b, on the short arc. */
function rotationVector(a: Readonly<Quat>, b: Readonly<Quat>): Vec3 {
  let d = quatMultiply(quatConjugate(a), b);
  if (d[3] < 0) d = [-d[0], -d[1], -d[2], -d[3]];
  const s = Math.hypot(d[0], d[1], d[2]);
  if (s < 1e-12) return [2 * d[0], 2 * d[1], 2 * d[2]];
  const k = (2 * Math.atan2(s, d[3])) / s;
  return [d[0] * k, d[1] * k, d[2] * k];
}

/** Solves the 3x3 system `A x = b` by Gaussian elimination with partial pivoting (A is positive definite here). */
function solve3(A: number[][], b: number[]): number[] {
  const m = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < 3; c++) {
    let piv = c;
    for (let i = c + 1; i < 3; i++) if (Math.abs(m[i][c]) > Math.abs(m[piv][c])) piv = i;
    [m[c], m[piv]] = [m[piv], m[c]];
    const d = m[c][c];
    if (Math.abs(d) < 1e-300) return [0, 0, 0];
    for (let i = c + 1; i < 3; i++) {
      const f = m[i][c] / d;
      for (let k = c; k < 4; k++) m[i][k] -= f * m[c][k];
    }
  }
  const x = [0, 0, 0];
  for (let i = 2; i >= 0; i--) {
    let s = m[i][3];
    for (let k = i + 1; k < 3; k++) s -= m[i][k] * x[k];
    x[i] = s / m[i][i];
  }
  return x;
}

/**
 * The angles inside the box `l` whose rotation is nearest to `target` (an anatomical rotation, in the joint's neutral
 * frame), from `start`: a bounded Levenberg-Marquardt search on the rotation vector between the two, with the angles
 * in radians. A channel resting on a bound whose step points outward is held for that step (an active set), so the
 * others keep moving; at the singular flex, where abduct and twist turn about one axis, the damped step moves both
 * together and the active set lets one carry on when the other stops at its bound.
 */
function searchBox(joint: JointName, target: Readonly<Quat>, start: readonly number[], l: JointLimits): { angles: [number, number, number]; error: number } {
  const ranges = rangesOf(l).map(([lo, hi]) => [lo * DEG, hi * DEG] as const);
  const box = (p: number[]): number[] => p.map((v, k) => clamp(v, ranges[k][0], ranges[k][1]));
  const rot = (p: readonly number[]): Quat => anatomicalRotation(joint, [p[0] / DEG, p[1] / DEG, p[2] / DEG]);
  const residual = (p: readonly number[]): Vec3 => rotationVector(rot(p), target);
  let p = box(start.map((v) => v * DEG));
  let r = residual(p);
  let e = dot(r, r);
  let lambda = 1e-3;
  for (let iter = 0; iter < 200 && e > 1e-22; iter++) {
    const h = 1e-7;
    const J: Vec3[] = [0, 1, 2].map((k) => {
      const q = p.slice();
      q[k] += h;
      return scale(sub(residual(q), r), 1 / h);
    });
    // Normal equations: (J^T J + lambda (diag + I)) step = -J^T r.
    const JtJ = [0, 1, 2].map((i) => [0, 1, 2].map((k) => dot(J[i], J[k])));
    const g = [0, 1, 2].map((i) => dot(J[i], r));
    const held = [false, false, false];
    let step = [0, 0, 0];
    for (let pass = 0; pass < 3; pass++) {
      const A = JtJ.map((row, i) => row.map((v, k) => (held[i] || held[k] ? (i === k ? 1 : 0) : v + (i === k ? lambda * (v + 1) : 0))));
      step = solve3(A, g.map((v, i) => (held[i] ? 0 : -v)));
      let changed = false;
      for (let k = 0; k < 3; k++) {
        if (held[k]) continue;
        const atLo = p[k] <= ranges[k][0] + 1e-12 && step[k] < 0;
        const atHi = p[k] >= ranges[k][1] - 1e-12 && step[k] > 0;
        if (atLo || atHi) {
          held[k] = true;
          changed = true;
        }
      }
      if (!changed) break;
    }
    const next = box(p.map((v, k) => v + step[k]));
    const rn = residual(next);
    const en = dot(rn, rn);
    if (en < e) {
      const moved = Math.hypot(next[0] - p[0], next[1] - p[1], next[2] - p[2]);
      p = next;
      r = rn;
      e = en;
      lambda = Math.max(1e-9, lambda / 3);
      // Steps below 1e-10 rad (6e-9 degrees) no longer change a float32 pose.
      if (moved < 1e-10) break;
    } else {
      lambda *= 4;
      if (lambda > 1e10) break;
    }
  }
  return { angles: [p[0] / DEG, p[1] / DEG, p[2] / DEG], error: Math.sqrt(e) };
}

/** The result of clamping one joint: its local rotation, its angles inside the limits, and what was outside. */
export interface ClampedJoint {
  readonly local: Quat;
  readonly angles: [number, number, number];
  /** Degrees turned to come inside; 0 when the rotation was inside and `local` is the input. */
  readonly excess: number;
  readonly channels: readonly LimitChannel[];
}

/**
 * One joint's local rotation brought inside its limits (`limits`, the rig's when omitted).
 *
 * Inside: when either reading of the rotation (the two angle triples that name it) lies within the limits, or when the
 * search below finds angles within the limits that give the rotation to within 0.0006 degrees (the singular case,
 * where no reading need be inside), the input comes back unchanged with `excess` 0.
 *
 * Outside: the rotation becomes the nearest one the limits allow, measured as the angle between rotations: the search
 * starts from each reading clamped to the box and from the box's centre and keeps the best. Why it cannot jump: the
 * nearest point P(q) of a set S to q moves q by exactly the distance d(q, S), and d is continuous (1-Lipschitz), so
 * a rotation inside never moves, and one just outside moves by just that little, whatever its angle reading does at
 * the singularity. A path that stays inside or near the limits therefore comes out continuous; P can switch between
 * two equally near points only for rotations far outside, where it moves by at least half the switch. The search is
 * local, so "nearest" holds for rotations near the limits (the starts cover the box); it is tested by a scan on a
 * hinge and by sweeps across the singular flex of the pelvis, upper arm and thigh.
 */
export function clampJoint(r: RigInstance, joint: JointName, local: Readonly<Quat>, limits?: JointLimits): ClampedJoint {
  const l = limits ?? HUMANOID_RIG.joints[JOINT_INDEX[joint]].limits;
  const input: Quat = [local[0], local[1], local[2], local[3]];
  const reading = anatomicalAngles(r, joint, input);
  const dual = dualReading(reading);
  if (insideRanges(reading, l, INSIDE_TOLERANCE)) return { local: input, angles: clampToBox(reading, l), excess: 0, channels: [] };
  if (insideRanges(dual, l, INSIDE_TOLERANCE)) return { local: input, angles: clampToBox(dual, l), excess: 0, channels: [] };
  const target = quatMultiply(quatConjugate(neutralOf(r, joint)), quatNormalize(input));
  const ranges = rangesOf(l);
  const starts = [clampToBox(reading, l), clampToBox(dual, l), ranges.map(([lo, hi]) => (lo + hi) / 2)];
  let best = searchBox(joint, target, starts[0], l);
  for (const s of starts.slice(1)) {
    const found = searchBox(joint, target, s, l);
    if (found.error < best.error) best = found;
  }
  if (best.error < SAME_ROTATION) return { local: input, angles: best.angles, excess: 0, channels: [] };
  const out = localRotation(r, joint, best.angles);
  const channels: LimitChannel[] = [];
  CHANNELS.forEach((channel, k) => {
    const v = reading[k];
    if (v < ranges[k][0] - INSIDE_TOLERANCE) channels.push({ channel, measured: v, bound: ranges[k][0] });
    else if (v > ranges[k][1] + INSIDE_TOLERANCE) channels.push({ channel, measured: v, bound: ranges[k][1] });
  });
  return { local: out, angles: best.angles, excess: angleBetween(input, out) / DEG, channels };
}

/**
 * Every joint of the pose brought inside its limits (`clampJoint`), with a violation per joint that was outside.
 * Joints inside keep their bytes. The root's slot is the identity by the pose's rule and is left alone.
 */
export function clampLimits(pose: Pose, r: RigInstance): { pose: Pose; violations: LimitViolation[] } {
  const out = copyPose(pose);
  const violations: LimitViolation[] = [];
  for (let i = 1; i < JOINTS; i++) {
    const joint = JOINT_NAMES[i];
    const c = clampJoint(r, joint, localOf(pose, joint));
    if (c.excess > 0) {
      setLocal(out, joint, c.local);
      violations.push({ joint, excess: c.excess, channels: c.channels });
    }
  }
  return { pose: out, violations };
}

// ---------------------------------------------------------------------------------------------------------------
// The two-bone solve.

/** The upper joint's limits for the solve: an arm's twist range is its own plus its twist joint's (the humerus's whole rotation). */
function upperLimits(c: ChainJoints): JointLimits {
  const own = HUMANOID_RIG.joints[JOINT_INDEX[c.upper]].limits;
  if (!c.twist) return own;
  const t = HUMANOID_RIG.joints[JOINT_INDEX[c.twist]].limits.twist;
  return { flex: own.flex, abduct: own.abduct, twist: [own.twist[0] + t[0], own.twist[1] + t[1]] };
}

/** Splits the humerus's whole twist between the upper arm and its twist joint in proportion to their ranges. */
function splitTwist(c: ChainJoints, total: number): [number, number] {
  const a = HUMANOID_RIG.joints[JOINT_INDEX[c.upper]].limits.twist;
  const b = HUMANOID_RIG.joints[JOINT_INDEX[c.twist!]].limits.twist;
  const share = total >= 0 ? (a[1] + b[1] > 0 ? a[1] / (a[1] + b[1]) : 0.5) : (a[0] + b[0] < 0 ? a[0] / (a[0] + b[0]) : 0.5);
  const up = clamp(total * share, a[0], a[1]);
  return [up, clamp(total - up, b[0], b[1])];
}

const describeChain = (chain: Chain): string => `${chain.endsWith('.l') ? 'left' : 'right'} ${chain.startsWith('arm') ? 'wrist' : 'ankle'}`;
const cm = (m: number): string => `${(m * 100).toFixed(1)} cm`;

/**
 * Solves an arm (`upperarm`, `forearm`, to the wrist) or a leg (`thigh`, `shin`, to the ankle) so the chain's end
 * reaches `target`, bending the middle joint toward `pole`: the elbow or the knee lies on the pole's side of the line
 * from the first joint to the target. Analytic, in the plane of the pole: the law of cosines gives the hinge's flex
 * (inside its 0..150 range, so it never inverts or hyperextends), the elbow's place follows from the pole, and one
 * rotation of the first joint carries the bent chain onto it with the hinge's axis normal to that plane. Then the
 * limits: the first joint is brought inside them (`clampJoint`; an arm's twist uses the humerus's whole range and is
 * split between `upperarm` and `upperarm.twist`), and if that moved it the hinge is re-bent toward the target within
 * its range.
 *
 * Returns the pose (the chain's first joint, its twist joint and its hinge changed; the end joint keeps its local
 * rotation, so it follows the forearm or shin), the residual (metres from the chain's end to the target) and, when
 * the target was not hit:
 * - `GRIP_UNREACHABLE` / `CONTACT_UNREACHABLE` beyond the straight limb: the closest pose is the straight limb pointing
 *   at the target, `measured` the shortfall;
 * - `JOINT_LIMIT` when the limits kept the chain from a target within its length;
 * - `REACH_DEGENERATE` for a target within 1 mm of the first joint: no direction is defined, and the input pose comes
 *   back unchanged.
 * A pole on the line to the target falls back to the elbow's current side, then to the hinge's current axis.
 */
export function solveTwoBone(pose: Pose, r: RigInstance, chain: Chain, target: Vec3, pole: Vec3): { pose: Pose; residual: number; diagnostic?: Diagnostic } {
  checkVec(target, 'target', 'solveTwoBone');
  checkVec(pole, 'pole', 'solveTwoBone');
  const c = CHAINS[chain];
  if (!c) throw new RangeError(`solveTwoBone: no chain '${chain}'`);
  const w0 = worldJoints(pose, r);
  const S = jointPosition(w0, c.upper);
  const u = restDistance(r, c.upper, c.middle);
  const f = restDistance(r, c.middle, c.end);
  const toT = sub(target, S);
  const d = len(toT);
  if (d < DEGENERATE_DISTANCE) {
    return {
      pose: copyPose(pose),
      residual: dist(jointPosition(w0, c.end), target),
      diagnostic: {
        code: REACH_DEGENERATE,
        measured: d,
        bound: DEGENERATE_DISTANCE,
        detail: `the target lies ${(d * 1000).toFixed(2)} mm from ${c.upper}, closer than ${DEGENERATE_DISTANCE * 1000} mm: no direction to reach in; the pose is unchanged`,
        remedy: `give a target away from ${c.upper}`,
      },
    };
  }
  const n = scale(toT, 1 / d);
  const middleAxes = JOINT_AXES[c.middle];
  const hingeLocal = quatRotate(neutralOf(r, c.middle), signedAxis(middleAxes.flex));
  // The side the middle joint goes to: the pole's, else the elbow's current side, else from the hinge's current axis.
  let side = perp(sub(pole, S), n);
  if (len(side) < 1e-6) side = perp(sub(jointPosition(w0, c.middle), S), n);
  if (len(side) < 1e-6) side = perp(cross(n, quatRotate(parentRotation(w0, c.middle), hingeLocal)), n);
  if (len(side) < 1e-9) side = perp(Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1], n);
  side = unit(side);

  const flexRange = HUMANOID_RIG.joints[JOINT_INDEX[c.middle]].limits.flex;
  const minFlex = flexRange[0] * DEG;
  const maxFlex = flexRange[1] * DEG;
  // With the hinge flexed by theta the chain spans sqrt(u^2 + f^2 + 2 u f cos theta).
  const span = (theta: number): number => Math.sqrt(u * u + f * f + 2 * u * f * Math.cos(theta));
  const reach = span(minFlex);
  const fold = span(maxFlex);
  const dc = clamp(d, fold, reach);
  const theta = clamp(Math.acos(clamp((dc * dc - u * u - f * f) / (2 * u * f), -1, 1)), minFlex, maxFlex);
  // The middle joint's place: along n by a, toward the pole's side by h.
  const a = (u * u - f * f + dc * dc) / (2 * dc);
  const h = Math.sqrt(Math.max(0, u * u - a * a));
  const elbow = add(add(S, scale(n, a)), scale(side, h));
  // The hinge axis turns the upper bone toward the lower one: positive flex about it moves the bone away from the pole's side.
  const axis = unit(cross(side, n));

  const out = copyPose(pose);
  setLocal(out, c.middle, localRotation(r, c.middle, [theta / DEG, 0, 0]));
  if (c.twist) setLocal(out, c.twist, localRotation(r, c.twist, [0, 0, 0]));
  const w1 = worldJoints(out, r);
  // Carry the current bent chain onto the wanted one: the upper bone onto S -> elbow, the hinge axis onto `axis`.
  const xc = unit(sub(jointPosition(w1, c.middle), S));
  const yc = unit(perp(quatRotate(parentRotation(w1, c.middle), hingeLocal), xc));
  const xd = unit(sub(elbow, S));
  const yd = unit(perp(axis, xd));
  const turn = quatMultiply(quatFromBasis(xd, yd, cross(xd, yd)), quatConjugate(quatFromBasis(xc, yc, cross(xc, yc))));
  const upperWorld = quatMultiply(turn, jointRotation(w1, c.upper));
  const upperLocal = quatMultiply(quatConjugate(parentRotation(w1, c.upper)), upperWorld);

  // The limits.
  const limited = clampJoint(r, c.upper, upperLocal, upperLimits(c));
  if (c.twist) {
    const [up, tw] = splitTwist(c, limited.angles[2]);
    setLocal(out, c.upper, limited.excess > 0 ? localRotation(r, c.upper, [limited.angles[0], limited.angles[1], up]) : quatMultiply(limited.local, quatConjugate(anatomicalRotation(c.upper, [0, 0, limited.angles[2] - up]))));
    setLocal(out, c.twist, localRotation(r, c.twist, [0, 0, tw]));
  } else {
    setLocal(out, c.upper, limited.local);
  }
  if (limited.excess > 0) {
    // The first joint moved: bend the hinge within its range to bring the end nearest the target.
    const w2 = worldJoints(out, r);
    const B = jointPosition(w2, c.middle);
    const hinge = unit(quatRotate(parentRotation(w2, c.middle), hingeLocal));
    const bone = unit(sub(B, S));
    const v = perp(sub(target, B), hinge);
    if (len(v) > 1e-9) {
      const phi = Math.atan2(dot(cross(bone, v), hinge), dot(bone, v));
      const endAt = (t: number): Vec3 => add(B, scale(quatRotate(quatFromAxisAngle(hinge, t), bone), f));
      let best = clamp(phi, minFlex, maxFlex);
      if (phi < minFlex || phi > maxFlex) best = dist(endAt(minFlex), target) <= dist(endAt(maxFlex), target) ? minFlex : maxFlex;
      setLocal(out, c.middle, localRotation(r, c.middle, [best / DEG, 0, 0]));
    }
  }
  const residual = dist(jointPosition(worldJoints(out, r), c.end), target);
  const limitNote = limited.excess > 0 ? `; ${c.upper} stopped at its limits (${limited.channels.map((k) => `${k.channel} ${k.measured.toFixed(1)} past ${k.bound}`).join(', ') || `${limited.excess.toFixed(1)} degrees`})` : '';
  if (d > reach + 1e-9) {
    const short = d - reach;
    return {
      pose: out,
      residual,
      diagnostic: {
        code: chain.startsWith('arm') ? GRIP_UNREACHABLE : CONTACT_UNREACHABLE,
        measured: short,
        bound: 0,
        detail: `the ${describeChain(chain)} falls short by ${cm(short)}: the target is ${cm(d)} from ${c.upper} and the straight limb reaches ${cm(reach)}${limitNote}`,
        remedy: chain.startsWith('arm')
          ? `bring ${c.upper} ${cm(short)} closer to the target (step in, bend the knees or the torso) before this reach`
          : `bring ${c.upper} ${cm(short)} closer to the target (lower or move the pelvis, or move the foot's target)`,
      },
    };
  }
  if (residual > REACH_TOLERANCE) {
    const folded = d < fold - 1e-9 ? `; the target is ${cm(d)} from ${c.upper}, inside the ${cm(fold)} the fully bent ${c.middle} allows` : '';
    return {
      pose: out,
      residual,
      diagnostic: {
        code: JOINT_LIMIT,
        measured: residual,
        bound: REACH_TOLERANCE,
        detail: `the ${describeChain(chain)} stops ${cm(residual)} from the target${limitNote}${folded}`,
        remedy: 'turn the body toward the target, or give a target the limb can reach inside its joint ranges',
      },
    };
  }
  return { pose: out, residual };
}

// ---------------------------------------------------------------------------------------------------------------
// The reach check.

/** The grip sockets and the arm each belongs to. */
const GRIP_CHAINS: Partial<Record<SocketName, Chain>> = { 'grip.l': 'arm.l', 'grip.r': 'arm.r' };

/**
 * Whether a socket can reach a target from where the body stands now, before an action starts (round 12, section
 * 5.3). For a grip, the arm's longest reach is the straight arm plus the grip's distance from the wrist (the wrist
 * turned to line the grip up), measured from the shoulder joint; `shortfall` is how far the target lies beyond it
 * (0 when within), and `reachable` is true when the shortfall is 0. A socket no limb chain carries (a shoulder, the
 * abdomen, the gaze) reaches only where it is: `shortfall` is its distance to the target, reachable within 1 mm.
 */
export function checkReach(pose: Pose, r: RigInstance, socket: SocketName, target: Vec3): { reachable: boolean; shortfall: number } {
  checkVec(target, 'target', 'checkReach');
  const a = r.sockets[socket];
  if (!a) throw new RangeError(`checkReach: no socket '${socket}'`);
  const w = worldJoints(pose, r);
  const chain = GRIP_CHAINS[socket];
  if (!chain) {
    const gap = dist(attachmentPosition(w, a), target);
    return { reachable: gap <= REACH_TOLERANCE, shortfall: gap };
  }
  const c = CHAINS[chain];
  const reach = restDistance(r, c.upper, c.middle) + restDistance(r, c.middle, c.end) + len(a.offset);
  const shortfall = Math.max(0, dist(jointPosition(w, c.upper), target) - reach);
  return { reachable: shortfall === 0, shortfall };
}

// ---------------------------------------------------------------------------------------------------------------
// The look.

/** How much of a look each region aims to take; only the proportions matter. */
export interface LookWeights {
  readonly eyes: number;
  readonly head: number;
  readonly neck: number;
  readonly chest: number;
}

/**
 * The eyes turn at most this far in the head in a look (degrees; design, the plan's cap): well inside the eyes' 45
 * degree range, so a large look turns the head rather than straining the eyes.
 */
export const EYES_CAP = 30;
/** The head turns at most this far on the chest in a look (degrees; design, the plan's cap), inside the neck and head's 60. */
export const HEAD_CAP = 45;

const limitsOf = (joint: JointName): JointLimits => HUMANOID_RIG.joints[JOINT_INDEX[joint]].limits;

/**
 * Splits one axis of a look, `total` degrees, between the eyes, the head on the chest (neck plus head) and the chest:
 * the eyes and the head group take their weights' shares within their ranges, the chest takes the rest within its
 * range, and whatever the chest could not take goes back to the head group, then the eyes, while they have room.
 * Returns [eyes, head group, chest]; what nobody can take is not taken (the look falls short).
 */
function splitAxis(total: number, w: LookWeights, eyes: readonly [number, number], group: readonly [number, number], chest: readonly [number, number]): [number, number, number] {
  const sum = w.eyes + w.head + w.neck + w.chest;
  let e = clamp((total * w.eyes) / sum, eyes[0], eyes[1]);
  let g = clamp((total * (w.head + w.neck)) / sum, group[0], group[1]);
  const c = clamp(total - e - g, chest[0], chest[1]);
  let left = total - e - g - c;
  const g2 = clamp(g + left, group[0], group[1]);
  left -= g2 - g;
  g = g2;
  const e2 = clamp(e + left, eyes[0], eyes[1]);
  e = e2;
  return [e, g, c];
}

/** Splits the head group's share between the neck and the head by their weights (equally when both are 0), each in its range. */
function splitGroup(share: number, w: LookWeights, neck: readonly [number, number], head: readonly [number, number]): [number, number] {
  const k = w.head + w.neck > 0 ? w.head / (w.head + w.neck) : 0.5;
  let hd = clamp(share * k, head[0], head[1]);
  const nk = clamp(share - hd, neck[0], neck[1]);
  hd = clamp(share - nk, head[0], head[1]);
  return [nk, hd];
}

/** Yaw (toward +X, the figure's left) and pitch (down) in degrees of a direction in a frame that faces +Z. */
function yawPitch(v: Readonly<Vec3>): [number, number] {
  return [Math.atan2(v[0], v[2]) / DEG, Math.atan2(-v[1], Math.hypot(v[0], v[2])) / DEG];
}

/**
 * Turns the eyes, head, neck and chest so the eyes look at `target` (a world point), sharing the turn as people do:
 * the eyes take at most `EYES_CAP` (30 degrees) in the head, the head at most `HEAD_CAP` (45) on the chest, and the
 * chest the rest within its own limits. The neck sits between the head and the chest: the head group's share (its
 * weight is `head + neck`) is split between the neck and head joints by their weights, each within its limits, as
 * the cervical spine's rotation is shared by its lower and upper joints (the rig splits the 60 degrees evenly).
 *
 * The turn is measured from where the head now faces, in the frame of the joint below the chest (spine2), and added
 * to the chest, neck and head's current flex (pitch) and twist (yaw); their lean is kept, as is the rest of the pose.
 * Then the eyes are aimed at the target exactly from where they are (each eye on its own, so they converge), within
 * the 30 degree cap and their limits. Each weight is a finite number of at least 0; they must not all be 0.
 */
export function distributeLook(pose: Pose, r: RigInstance, target: Vec3, weights: LookWeights): Pose {
  checkVec(target, 'target', 'distributeLook');
  const ws = [weights.eyes, weights.head, weights.neck, weights.chest];
  if (!ws.every((v) => Number.isFinite(v) && v >= 0) || ws.reduce((s, v) => s + v, 0) <= 0) {
    throw new RangeError(`distributeLook: the weights [${ws.join(', ')}] must be finite, at least 0 and not all 0`);
  }
  const out = copyPose(pose);
  const w0 = worldJoints(pose, r);
  const from = attachmentPosition(w0, r.sockets.gaze);
  const toTarget = sub(target, from);
  if (len(toTarget) > 1e-6) {
    const below = quatConjugate(jointRotation(w0, 'spine2'));
    const [ty, tp] = yawPitch(quatRotate(below, toTarget));
    const [hy, hp] = yawPitch(quatRotate(below, quatRotate(jointRotation(w0, 'head'), [0, 0, 1])));
    const yaw = wrap(ty - hy);
    const pitch = tp - hp;
    const cur = {
      chest: anatomicalAngles(r, 'chest', localOf(pose, 'chest')),
      neck: anatomicalAngles(r, 'neck', localOf(pose, 'neck')),
      head: anatomicalAngles(r, 'head', localOf(pose, 'head')),
    };
    // Each region's room for more turn, per channel k (0 flex = pitch, 2 twist = yaw), as deltas from where it is.
    const room = (joint: 'chest' | 'neck' | 'head', k: 0 | 2): [number, number] => {
      const range = k === 0 ? limitsOf(joint).flex : limitsOf(joint).twist;
      return [Math.min(0, range[0] - cur[joint][k]), Math.max(0, range[1] - cur[joint][k])];
    };
    const groupRoom = (k: 0 | 2): [number, number] => {
      const now = cur.neck[k] + cur.head[k];
      const [n0, n1] = room('neck', k);
      const [h0, h1] = room('head', k);
      return [Math.min(0, Math.max(n0 + h0, -HEAD_CAP - now)), Math.max(0, Math.min(n1 + h1, HEAD_CAP - now))];
    };
    const eyeRange: [number, number] = [-EYES_CAP, EYES_CAP];
    const [, gy, cy] = splitAxis(yaw, weights, eyeRange, groupRoom(2), room('chest', 2));
    const [, gp, cp] = splitAxis(pitch, weights, eyeRange, groupRoom(0), room('chest', 0));
    const [ny, hdy] = splitGroup(gy, weights, room('neck', 2), room('head', 2));
    const [np, hdp] = splitGroup(gp, weights, room('neck', 0), room('head', 0));
    const apply = (joint: 'chest' | 'neck' | 'head', dp: number, dy: number): void => {
      const a = cur[joint];
      setLocal(out, joint, localRotation(r, joint, [a[0] + dp, a[1], a[2] + dy]));
    };
    apply('chest', cp, cy);
    apply('neck', np, ny);
    apply('head', hdp, hdy);
  }
  // The eyes, aimed exactly from where the turned head put them.
  const w1 = worldJoints(out, r);
  for (const eye of ['eye.l', 'eye.r'] as const) {
    const toEye = sub(target, jointPosition(w1, eye));
    if (len(toEye) < 1e-6) continue;
    const frame = quatMultiply(parentRotation(w1, eye), neutralOf(r, eye));
    let v = unit(quatRotate(quatConjugate(frame), toEye));
    const angle = Math.acos(clamp(v[2], -1, 1));
    if (angle > EYES_CAP * DEG) {
      const ax = cross([0, 0, 1], v);
      const axis: Vec3 = len(ax) > 1e-9 ? unit(ax) : [0, 1, 0];
      v = quatRotate(quatFromAxisAngle(axis, EYES_CAP * DEG), [0, 0, 1]);
    }
    const [yaw, pitch] = yawPitch(v);
    const l = limitsOf(eye);
    setLocal(out, eye, localRotation(r, eye, [clamp(pitch, l.flex[0], l.flex[1]), clamp(yaw, l.abduct[0], l.abduct[1]), 0]));
  }
  return out;
}
