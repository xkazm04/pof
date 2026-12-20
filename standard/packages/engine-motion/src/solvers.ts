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
 * The joint limits are the rig's anatomical ranges (`rig.ts`). The rig's angle order (twist, then flex, then abduct)
 * is singular at flex +-90 for the pelvis, the upper arms and the thighs, inside their ranges: there only abduct minus
 * twist (at +90) or abduct plus twist (at -90) is defined, and a box of angle readings has two lobes that a clamp
 * jumps between. So those three joints are limited in swing-twist form, a swing cone about the hanging bone plus a
 * twist range about it, clamped radially (rig.ts `swingCone`, `clampSwing` here), which is continuous through flex
 * +-90. The other joints never reach flex +-90 inside their ranges and are clamped to the nearest rotation inside
 * their box of readings (see `clampJoint`).
 *
 * The two-bone solve bends the middle joint toward the pole, and lets it swivel about the line to the target when the
 * pole's own plane would put the first joint outside its limits: it takes the reaching swivel nearest the pole, round
 * the full circle (`findSwivel`). Only when no swivel reaches does it search for the closest pose inside the limits,
 * residual first (ruling R18): the swivel family scanned round the full circle, its best local minimum and a start on
 * the cone's edge refined by a local search over the limits, the winner settled by Newton steps; the pole only breaks
 * ties (residuals within 0.5 mm). Measured on the review's sweeps (test/solverSweeps.test.ts): the joints move by at
 * most 20 degrees per cm of target travel except at true ties, where the residual changes by at most 0.5 mm plus the
 * step; the leg swept forward and up over the hip at 0.95 of reach switches once, with the pole a little out four
 * times; the arm across at elevation 30 once; front to back twice; overhead once. Pole orbits: of 21, 20 switch once
 * and one (back-down at 0.5 of reach) twice, every switch a true tie, every target reached.
 */
import type { Pose } from './pose.ts';
import { quatConjugate, quatFromAxisAngle, quatFromTo, quatMultiply, quatNormalize, quatRotate, swingTwist, type Quat, type Vec3 } from './quat.ts';
import {
  anatomicalAngles,
  anatomicalRotation,
  HUMANOID_RIG,
  isSwingLimited,
  JOINT_AXES,
  JOINT_INDEX,
  JOINT_NAMES,
  localRotation,
  swingCone,
  swingFrame,
  swingLimit,
  swingTwistAngles,
  type AnatomicalAngles,
  type Attachment,
  type JointAxis,
  type JointLimits,
  type JointName,
  type RigInstance,
  type SocketName,
  type SwingCone,
  type SwingFrame,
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

/** An arm's target lies beyond the arm's straight length: `measured` is the shortfall in metres, `bound` the reach tolerance. */
export const GRIP_UNREACHABLE = 'GRIP_UNREACHABLE';
/** A leg's target lies beyond the leg's straight length: `measured` is the shortfall in metres, `bound` the reach tolerance. */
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

/**
 * One channel of a limit violation: the angle read (degrees) and the bound it passed. For the swing-limited joints
 * (pelvis, upper arms, thighs) the channels are `swing` (the swing from the hanging bone against the cone's limit at
 * its azimuth) and `twist` (about the bone, after the swing); for the others, the angle reading's channels.
 */
export interface LimitChannel {
  readonly channel: 'flex' | 'abduct' | 'twist' | 'swing';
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
function solveLinear(A: number[][], b: number[]): number[] {
  const n = b.length;
  const m = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(m[i][c]) > Math.abs(m[piv][c])) piv = i;
    [m[c], m[piv]] = [m[piv], m[c]];
    const d = m[c][c];
    if (Math.abs(d) < 1e-300) return new Array<number>(n).fill(0);
    for (let i = c + 1; i < n; i++) {
      const f = m[i][c] / d;
      for (let k = c; k <= n; k++) m[i][k] -= f * m[c][k];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let t = m[i][n];
    for (let k = i + 1; k < n; k++) t -= m[i][k] * x[k];
    x[i] = t / m[i][i];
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
      step = solveLinear(A, g.map((v, i) => (held[i] ? 0 : -v)));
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

/** The end of a twist range nearer to `t` around the circle (degrees); `t` itself when inside. */
function nearestTwist(t: number, range: readonly [number, number]): number {
  if (t >= range[0] && t <= range[1]) return t;
  const around = (a: number, b: number): number => {
    const d = Math.abs(a - b) % 360;
    return Math.min(d, 360 - d);
  };
  return around(t, range[0]) <= around(t, range[1]) ? range[0] : range[1];
}

/**
 * The swing-twist clamp of a swing-limited joint (the pelvis, the upper arms, the thighs). The anatomical rotation
 * splits into the shortest-arc swing of the bone from its hanging direction and a twist about the bone. A swing past
 * the cone's limit at its azimuth is shortened along its own azimuth (radially), and a twist outside its range goes
 * to the nearer end around the circle. Continuity: the swing's angle and azimuth and the twist are continuous in the
 * rotation everywhere except where the bone points straight back along its hanging direction (swing 180, which every
 * cone excludes by at least 30 degrees: the upper arm's widest side is 150) and where the twist is a half turn (at
 * least 90 degrees outside every range), and the cone's limit is continuous in the azimuth; near the hanging bone the
 * rotation is inside, so the undefined azimuth there never matters. So the clamp is continuous through flex +-90,
 * where the angle reading is not. It returns the radial, not the nearest, point of the cone; the difference is small
 * for the near-misses that matter and it never jumps.
 */
function clampSwing(r: RigInstance, joint: JointName, input: Quat, l: JointLimits): ClampedJoint {
  const core = clampSwingCore(r, joint, input, l);
  if (core.excess === 0) return { local: input, angles: anatomicalAngles(r, joint, input), excess: 0, channels: [] };
  return { local: core.local, angles: anatomicalAngles(r, joint, core.local), excess: core.excess, channels: core.channels };
}

/** What a swing-limited joint's clamp needs, built once per rig, limits object and joint (the solvers clamp thousands of times). */
interface SwingContext {
  readonly N: Quat;
  readonly conjN: Quat;
  readonly frame: SwingFrame;
  readonly cone: SwingCone;
  readonly limits: JointLimits;
}
const SWING_CONTEXTS = new WeakMap<RigInstance, WeakMap<JointLimits, Map<JointName, SwingContext>>>();

function swingContext(r: RigInstance, joint: JointName, l: JointLimits): SwingContext {
  let byLimits = SWING_CONTEXTS.get(r);
  if (!byLimits) {
    byLimits = new WeakMap();
    SWING_CONTEXTS.set(r, byLimits);
  }
  let byJoint = byLimits.get(l);
  if (!byJoint) {
    byJoint = new Map();
    byLimits.set(l, byJoint);
  }
  let ctx = byJoint.get(joint);
  if (!ctx) {
    const N = neutralOf(r, joint);
    ctx = { N, conjN: quatConjugate(N), frame: swingFrame(joint), cone: swingCone(l, joint), limits: l };
    byJoint.set(joint, ctx);
  }
  return ctx;
}

/**
 * `clampSwing` without the angle reading, for the solvers' inner loops: the clamped local rotation, the excess and the
 * channels. The swing-twist reading is done inline (the same arithmetic as rig.ts `swingTwistAngles`): the bone's
 * direction gives the swing and its azimuth, the rotation's vector part along the twist axis gives the twist.
 */
function clampSwingCore(r: RigInstance, joint: JointName, input: Quat, l: JointLimits, context?: SwingContext, lean = false): { local: Quat; excess: number; channels: LimitChannel[] } {
  const { N, conjN, frame: fr, cone } = context ?? swingContext(r, joint, l);
  const qa = quatNormalize(quatMultiply(conjN, input));
  const d = quatRotate(qa, fr.bone);
  const swingRad = Math.acos(clamp(dot(d, fr.bone), -1, 1));
  const swingDeg = swingRad / DEG;
  const azimuthDeg = swingDeg < 1e-9 ? 0 : Math.atan2(dot(d, fr.lateral), dot(d, fr.forward)) / DEG;
  const along = qa[0] * fr.twistAxis[0] + qa[1] * fr.twistAxis[1] + qa[2] * fr.twistAxis[2];
  let twistRad = 2 * Math.atan2(along, qa[3]);
  if (twistRad > Math.PI) twistRad -= 2 * Math.PI;
  else if (twistRad <= -Math.PI) twistRad += 2 * Math.PI;
  const twistDeg = twistRad / DEG;
  const limit = swingLimit(cone, azimuthDeg);
  const swingOut = swingDeg > limit + INSIDE_TOLERANCE;
  const twistOut = twistDeg < l.twist[0] - INSIDE_TOLERANCE || twistDeg > l.twist[1] + INSIDE_TOLERANCE;
  if (!swingOut && !twistOut) return { local: input, excess: 0, channels: [] };
  let swing: Quat;
  if (swingOut) {
    const sw = limit * DEG;
    const az = azimuthDeg * DEG;
    // About bone x side(az), a unit vector perpendicular to both, by the limit.
    const axis = cross(fr.bone, add(scale(fr.forward, Math.cos(az)), scale(fr.lateral, Math.sin(az))));
    swing = quatFromAxisAngle(axis, sw);
  } else {
    swing = quatMultiply(qa, quatConjugate(quatFromAxisAngle(fr.twistAxis, twistRad)));
  }
  const tw = nearestTwist(twistDeg, l.twist);
  const out = quatNormalize(quatMultiply(N, quatMultiply(swing, quatFromAxisAngle(fr.twistAxis, tw * DEG))));
  // Lean: the solvers' scans only ask whether the rotation was outside, so the excess is 1 and no channels are listed.
  if (lean) return { local: out, excess: 1, channels: [] };
  const channels: LimitChannel[] = [];
  if (swingOut) channels.push({ channel: 'swing', measured: swingDeg, bound: limit });
  if (twistOut) channels.push({ channel: 'twist', measured: twistDeg, bound: tw });
  return { local: out, excess: angleBetween(input, out) / DEG, channels };
}

/**
 * One joint's local rotation brought inside its limits (`limits`, the rig's when omitted).
 *
 * The pelvis, the upper arms and the thighs are limited in swing-twist form, a swing cone about the hanging bone plus
 * a twist range (rig.ts `swingCone`; `clampSwing` above), continuous through flex +-90 where their angle reading is
 * singular. `angles` is then the output's angle reading. The rest of this comment is about the other joints, whose
 * flex never reaches +-90 inside their ranges.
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
  if (isSwingLimited(joint)) return clampSwing(r, joint, input, l);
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

/**
 * The upper joint's limits for the solve: an arm's twist range is its own plus its twist joint's (the humerus's whole
 * rotation). Every bound is pulled in by the inside tolerance, so a solve that lands on a bound (the swivel search
 * bisects onto it) stores a float32 pose that still reads inside.
 */
function upperLimits(c: ChainJoints): JointLimits {
  const own = HUMANOID_RIG.joints[JOINT_INDEX[c.upper]].limits;
  const t = c.twist ? HUMANOID_RIG.joints[JOINT_INDEX[c.twist]].limits.twist : ([0, 0] as const);
  const e = INSIDE_TOLERANCE;
  return {
    flex: [own.flex[0] + e, own.flex[1] - e],
    abduct: [own.abduct[0] + e, own.abduct[1] - e],
    twist: [own.twist[0] + t[0] + e, own.twist[1] + t[1] - e],
  };
}

/** Splits the humerus's whole twist between the upper arm and its twist joint in proportion to their ranges. */
function splitTwist(c: ChainJoints, total: number): [number, number] {
  const a = HUMANOID_RIG.joints[JOINT_INDEX[c.upper]].limits.twist;
  const b = HUMANOID_RIG.joints[JOINT_INDEX[c.twist!]].limits.twist;
  const share = total >= 0 ? (a[1] + b[1] > 0 ? a[1] / (a[1] + b[1]) : 0.5) : (a[0] + b[0] < 0 ? a[0] / (a[0] + b[0]) : 0.5);
  const up = clamp(total * share, a[0], a[1]);
  return [up, clamp(total - up, b[0], b[1])];
}

/** The swivel search's scan step (radians); a feasible stretch narrower than this can be missed. */
const SWIVEL_STEP = 2 * DEG;
/** The closest-pose search's swivel scan, round the full circle (radians per sample). */
const FALLBACK_STEP = 1 * DEG;
/** Closest poses within this distance (metres) of the best are a tie, decided by the bend side nearest the pole. */
const TIE_DISTANCE = 0.0005;
/** Tie scores closer than this (metres) are equal: the short searches converge to a few micrometres, so closer than this it is the search, not the geometry, that separates them. */
const EXACT_TIE = 5e-5;
/** Swivel-family minima this far (metres) behind the family's best are not given the local search (see the fallback). */
const FAMILY_MARGIN = 0.03;
/** At most this many of the swivel family's minima go to the local search, the nearest first (the time budget). */
const FAMILY_SEARCHED = 1;
/** Levenberg-Marquardt steps per local search (checked against a brute-force search on the review's cases). */
const LOCAL_ITERATIONS = 14;
/** Levenberg-Marquardt steps for the winner's final search. */
const WINNER_ITERATIONS = 20;

/** Below this width (radians) a stretch of inside swivels is entered toward its centre rather than at its near edge. */
const SWIVEL_NARROW = 16 * DEG;

/**
 * The swivel (radians) relative to the pole, given `excessAt(psi)`, the degrees the clamp would turn the first joint at
 * swivel `psi` (0 inside its limits).
 *
 * The stretch of swivels inside the limits that holds the pole's own swivel (0), or else the first such stretch on
 * either side (scanned outward, the side whose near edge is nearer winning, the positive one on an exact tie), has its
 * edges refined by bisection. The swivel is the stretch's point nearest the pole (0 itself, or the near edge), except
 * in a narrow stretch: a stretch closes like a square root as the target moves (the excess has a smooth minimum
 * rising through 0), and its edge would race to the centre just before it closes. So below `SWIVEL_NARROW` (16
 * degrees) the swivel moves from that nearest point toward the centre in proportion to how narrow the stretch is,
 * (1 - w / 16 degrees) of the way for width w, which near the close is the centre minus w^2 / (2 x 16 degrees) toward
 * the pole: it moves smoothly and lands on the centre, the last swivel that reaches. Every swivel inside the stretch
 * reaches the target exactly. The price: in a stretch narrower than 16 degrees the middle joint sits off the pole, by
 * at most (w / 2)(1 - w / 16 degrees) for width w when the pole's swivel is inside it, which peaks at 2 degrees for
 * w = 8 degrees. A stretch at least 16 degrees wide round the pole (checked at 2 degree steps) costs one scan and
 * returns 0. The width was measured: 8 degrees left a hand-over of 16 degrees of joint per cm of target travel on a leg
 * swept up behind the hip, 16 degrees leaves 8.
 *
 * Returns null when no swivel on the circle reaches: `solveTwoBone` then searches for the closest pose inside
 * the limits.
 */
function findSwivel(excessAt: (psi: number) => number, sampleExcess: (k: number) => number, n: number): number | null {
  const bisect = (inside: number, outside: number): number => {
    let i = inside;
    let o = outside;
    for (let k = 0; k < 32; k++) {
      const mid = (i + o) / 2;
      if (excessAt(mid) === 0) i = mid;
      else o = mid;
    }
    return i;
  };
  const enter = (s: { near: number; far: number }, from: number = s.near): number => {
    const w = Math.abs(s.far - s.near);
    if (w >= SWIVEL_NARROW) return from;
    const centre = (s.near + s.far) / 2;
    return from + (centre - from) * (1 - w / SWIVEL_NARROW);
  };
  if (excessAt(0) === 0) {
    // The pole's own swivel is inside: measure the stretch round it, unless it is plainly wide.
    const reachOut = Math.ceil(SWIVEL_NARROW / SWIVEL_STEP);
    let wide = true;
    for (let k = 1; k <= reachOut && wide; k++) wide = excessAt(k * SWIVEL_STEP) === 0 && excessAt(-k * SWIVEL_STEP) === 0;
    if (wide) return 0;
    const side = (sign: 1 | -1): number => {
      const steps = Math.floor(Math.PI / SWIVEL_STEP + 1e-9);
      for (let k = 1; k <= steps; k++) if (excessAt(sign * k * SWIVEL_STEP) !== 0) return bisect(sign * (k - 1) * SWIVEL_STEP, sign * k * SWIVEL_STEP);
      return sign * Math.PI;
    };
    return enter({ near: side(-1), far: side(1) }, 0);
  }
  // The pole's own swivel is outside: the samples of the full circle (sample k at -pi + k step, the pole's own at n/2),
  // taken outward from the pole both ways and computed only when asked, until the first one inside; its stretch's
  // edges are bisected (the near edge, then the far one, found by going on outward) and the stretch entered. Where both
  // sides reach at the same step, the nearer bisected edge wins, the positive one on an exact tie. When nothing on the
  // circle is inside, every sample has been taken, and the closest-pose search reuses them.
  const k0 = n / 2;
  const idx = (k: number): number => ((k % n) + n) % n;
  for (let d = 1; d <= n / 2; d++) {
    let best: { near: number; far: number } | null = null;
    for (const sign of [1, -1] as const) {
      if (sampleExcess(idx(k0 + sign * d)) !== 0) continue;
      const near = bisect(sign * d * FALLBACK_STEP, sign * (d - 1) * FALLBACK_STEP);
      let m = d + 1;
      while (m < d + n && sampleExcess(idx(k0 + sign * m)) === 0) m++;
      const far = bisect(sign * (m - 1) * FALLBACK_STEP, sign * m * FALLBACK_STEP);
      if (best === null || Math.abs(near) < Math.abs(best.near) || (Math.abs(near) === Math.abs(best.near) && near > best.near)) best = { near, far };
    }
    if (best !== null) return enter(best);
  }
  return null;
}

const describeChain = (chain: Chain): string => `${chain.endsWith('.l') ? 'left' : 'right'} ${chain.startsWith('arm') ? 'wrist' : 'ankle'}`;
const cm = (m: number): string => `${(m * 100).toFixed(1)} cm`;

/**
 * Solves an arm (`upperarm`, `forearm`, to the wrist) or a leg (`thigh`, `shin`, to the ankle) so the chain's end
 * reaches `target`, bending the middle joint toward `pole`: within the limits the elbow or the knee lies on the pole's
 * side of the line from the first joint to the target, as near the pole as the limits allow. Analytic, in the plane of the pole: the law of cosines gives the hinge's flex
 * (inside its 0..150 range, so it never inverts or hyperextends), the elbow's place follows from the pole, and one
 * rotation of the first joint carries the bent chain onto it with the hinge's axis normal to that plane. Then the
 * limits (the first joint's swing cone and twist; an arm's twist uses the humerus's whole range and is split between
 * `upperarm` and `upperarm.twist`): when the pole's plane would put the first joint outside them, the middle joint
 * swivels about the line to the target to the reaching swivel nearest the pole, round the full circle (`findSwivel`;
 * a target the limb reaches only with the middle joint round the other side is reached there: the reach comes first).
 * Only when no swivel reaches does it search the limits for the closest pose, residual first: the end nearest the
 * target, first joint and hinge chosen together inside their limits, the pole breaking ties within 0.5 mm.
 *
 * Returns the pose (the chain's first joint, its twist joint and its hinge changed; the end joint keeps its local
 * rotation, so it follows the forearm or shin), the residual (metres from the chain's end to the target) and, when
 * the target was not hit:
 * - `GRIP_UNREACHABLE` / `CONTACT_UNREACHABLE` more than 1 mm beyond the straight limb: the closest pose is the
 *   straight limb pointing at the target, `measured` the shortfall;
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
  // The middle joint's place: along n by a, toward its side by h.
  const a = (u * u - f * f + dc * dc) / (2 * dc);
  const h = Math.sqrt(Math.max(0, u * u - a * a));

  const out = copyPose(pose);
  setLocal(out, c.middle, localRotation(r, c.middle, [theta / DEG, 0, 0]));
  if (c.twist) setLocal(out, c.twist, localRotation(r, c.twist, [0, 0, 0]));
  const w1 = worldJoints(out, r);
  const xc = unit(sub(jointPosition(w1, c.middle), S));
  const yc = unit(perp(quatRotate(parentRotation(w1, c.middle), hingeLocal), xc));
  const current = quatConjugate(quatFromBasis(xc, yc, cross(xc, yc)));
  const upperNow = jointRotation(w1, c.upper);
  const toParent = quatConjugate(parentRotation(w1, c.upper));
  /**
   * The first joint's local rotation with the middle joint swivelled by `psi` (radians) about the line to the target
   * from the pole's side: the bent chain carried so the upper bone runs to the middle joint and the hinge axis is
   * normal to the plane. Positive flex about that axis moves the lower bone away from the middle joint's side.
   */
  // side is perpendicular to n, so swivelling it by psi about n is side cos psi + (n x side) sin psi, and the hinge axis
  // it needs (sd x n) is perpendicular to the upper bone already (the bone lies in the plane of n and sd).
  const nxSide = cross(n, side);
  const upperFor = (psi: number): Quat => {
    const cs = Math.cos(psi);
    const sn = Math.sin(psi);
    const sd: Vec3 = [side[0] * cs + nxSide[0] * sn, side[1] * cs + nxSide[1] * sn, side[2] * cs + nxSide[2] * sn];
    const xd: Vec3 = [(n[0] * a + sd[0] * h) / u, (n[1] * a + sd[1] * h) / u, (n[2] * a + sd[2] * h) / u];
    const yd = cross(sd, n);
    const turn = quatFromBasis(xd, yd, cross(xd, yd));
    return quatNormalize(quatMultiply(quatMultiply(toParent, quatMultiply(turn, current)), upperNow));
  };

  // A cheap walk down the chain for a candidate first-joint rotation: the middle joint's place, its hinge axis and the
  // end's place with the hinge at `bend` (the twist joint at rest; the joints below keep their input rotations).
  const path: JointName[] = [];
  for (let j: JointName | null = c.end; j !== null && j !== c.upper; j = HUMANOID_RIG.joints[JOINT_INDEX[j]].parent) path.unshift(j);
  // The chain in closed form for this solve. Above the hinge: the joints from the first joint to the middle one (the
  // twist joint at rest), so the middle joint sits at S + W toMiddle and the hinge's frame is W times the fixed
  // rotations on the way (W the first joint's world rotation). Below the hinge: the joints from the middle one to the
  // end keep their input rotations, so the end sits at a fixed offset `below` in the middle joint's frame.
  const middleAt = path.indexOf(c.middle);
  let toMiddle: Vec3 = [0, 0, 0];
  let aboveRot: Quat = [0, 0, 0, 1];
  for (const j of path.slice(0, middleAt + 1)) {
    const o = JOINT_INDEX[j] * 12;
    toMiddle = add(toMiddle, quatRotate(aboveRot, [r.restLocal[o + 9], r.restLocal[o + 10], r.restLocal[o + 11]]));
    if (j !== c.middle) aboveRot = quatMultiply(aboveRot, j === c.twist ? localRotation(r, c.twist, [0, 0, 0]) : localOf(pose, j));
  }
  let below: Vec3 = [0, 0, 0];
  let belowRot: Quat = [0, 0, 0, 1];
  for (const j of path.slice(middleAt + 1)) {
    const o = JOINT_INDEX[j] * 12;
    below = add(below, quatRotate(belowRot, [r.restLocal[o + 9], r.restLocal[o + 10], r.restLocal[o + 11]]));
    belowRot = quatMultiply(belowRot, localOf(pose, j));
  }
  const middleNeutral = neutralOf(r, c.middle);
  const middleAxis = signedAxis(middleAxes.flex);
  const upperParent = parentRotation(w1, c.upper);
  const walk = (upperLocal: Readonly<Quat>, bend: number): { middle: Vec3; hinge: Vec3; end: Vec3 } => {
    const W = quatMultiply(upperParent, upperLocal);
    const middle = add(S, quatRotate(W, toMiddle));
    const Wa = quatMultiply(W, aboveRot);
    const hinge = unit(quatRotate(Wa, hingeLocal));
    const Wm = quatMultiply(Wa, quatMultiply(middleNeutral, quatFromAxisAngle(middleAxis, bend)));
    return { middle, hinge, end: add(middle, quatRotate(Wm, below)) };
  };
  /**
   * The hinge angle within its range that brings the end nearest the target, for a first-joint rotation. Outside the
   * range the nearer end is taken around the circle; the choice switches only in the middle of the excluded arc (the
   * target straight through the hyperextended side), where both ends are equally near.
   */
  const bendFor = (upperLocal: Readonly<Quat>): number => {
    const { middle: B, hinge } = walk(upperLocal, 0);
    const bone = unit(sub(B, S));
    const v = perp(sub(target, B), hinge);
    if (len(v) <= 1e-9) return theta;
    const phi = Math.atan2(dot(cross(bone, v), hinge), dot(bone, v));
    if (phi >= minFlex && phi <= maxFlex) return phi;
    const around = phi < minFlex ? phi + 2 * Math.PI : phi;
    return around < (maxFlex + minFlex + 2 * Math.PI) / 2 ? maxFlex : minFlex;
  };

  // The limits. The pole's own swivel first. When the first joint would leave its limits there: the swivel nearest the
  // pole that keeps it inside, searched outward round the full circle. Only when no swivel is inside: the closest pose
  // inside the limits (below).
  const region = upperLimits(c);
  const upperContext = swingContext(r, c.upper, region);
  // Lean clamp: `excess` is 0 inside and 1 outside (the searches only test for 0).
  const clampedAt = (psi: number): { local: Quat; excess: number } => clampSwingCore(r, c.upper, upperFor(psi), region, upperContext, true);
  const excessAt = (psi: number): number => clampedAt(psi).excess;
  const fr = swingFrame(c.upper);
  const N = neutralOf(r, c.upper);
  const cone = swingCone(region, c.upper);
  /** The first joint's local rotation for swing azimuth `x[0]`, swing `x[1]` and twist `x[2]` (radians). */
  // The swing toward azimuth a turns the bone about bone x side(a), a unit vector perpendicular to both, by the swing.
  const boneXForward = cross(fr.bone, fr.forward);
  const boneXLateral = cross(fr.bone, fr.lateral);
  const upperOf = (x: readonly number[]): Quat => {
    const ca = Math.cos(x[0]);
    const sa = Math.sin(x[0]);
    const hs = Math.sin(x[1] / 2);
    const sw: Quat = [
      (boneXForward[0] * ca + boneXLateral[0] * sa) * hs,
      (boneXForward[1] * ca + boneXLateral[1] * sa) * hs,
      (boneXForward[2] * ca + boneXLateral[2] * sa) * hs,
      Math.cos(x[1] / 2),
    ];
    return quatMultiply(N, quatMultiply(sw, quatFromAxisAngle(fr.twistAxis, x[2])));
  };
  // When no swivel reaches: the closest pose inside the limits (ruling R18: residual first). Global, then local:
  // - the swivel family (each swivel's analytic pose clamped into the limits, the hinge re-bent toward the target) is
  //   scanned round the full circle at 1 degree; it holds the analytic pose itself, so a target just past the edge of
  //   the limits starts from where the reaching solve left off;
  // - the scan's lowest local minimum (FAMILY_SEARCHED, within FAMILY_MARGIN; the time budget) is refined by golden
  //   section in the swivel, then by Levenberg-Marquardt on the end's offset over x = (swing azimuth, swing as a
  //   fraction of the cone's limit there, twist, hinge), every bound a box, from its own twist and from both twist
  //   bounds (the family's clamp can leave it on the ridge between two basins); this leaves the family for the true
  //   local minimum of the distance under the limits;
  // - one more start, fixed by the limits: the nearest of 24 points on the cone's edge (8 azimuths, the twist at each
  //   bound and the middle), for basins the family never comes near (an arm pressed overhead);
  // - the least distance wins, settled by a longer search and Newton steps; candidates within TIE_DISTANCE (0.5 mm) of
  //   it are a tie, which goes to the bend side (n x hinge axis, the side the middle joint bends toward) nearest the
  //   pole's side, and inside the winner the twist is chosen the same way (a straight limb's twist does not move the
  //   end). The pole is a tie-breaker only: no price, no hard side.
  // Checked against a brute-force search on the review's cases: equal within the 0.25 mm the twist tie may spend.
  const swingOf = (x: readonly number[]): number[] => [x[0], x[1] * swingLimit(cone, x[0] / DEG) * DEG, x[2]];
  /** The family's pose at swivel `psi`: clamped, the hinge re-bent toward the target, and its distance (one pass of `walk` and `bendFor`). */
  const familyAt = (psi: number): { q: Quat; bend: number; residual: number; excess: number } => {
    const clamped = clampedAt(psi);
    const q = clamped.local;
    const W = quatMultiply(upperParent, q);
    const middle = add(S, quatRotate(W, toMiddle));
    const Wa = quatMultiply(W, aboveRot);
    const hinge = unit(quatRotate(Wa, hingeLocal));
    const bone = unit(sub(middle, S));
    const v = perp(sub(target, middle), hinge);
    let bend = theta;
    if (len(v) > 1e-9) {
      const phi = Math.atan2(dot(cross(bone, v), hinge), dot(bone, v));
      if (phi >= minFlex && phi <= maxFlex) bend = phi;
      else bend = (phi < minFlex ? phi + 2 * Math.PI : phi) < (maxFlex + minFlex + 2 * Math.PI) / 2 ? maxFlex : minFlex;
    }
    const Wm = quatMultiply(Wa, quatMultiply(middleNeutral, quatFromAxisAngle(middleAxis, bend)));
    return { q, bend, residual: dist(add(middle, quatRotate(Wm, below)), target), excess: clamped.excess };
  };
  const BOUNDS: [number, number][] = [
    [-Infinity, Infinity],
    [0, 1],
    [region.twist[0] * DEG, region.twist[1] * DEG],
    [minFlex, maxFlex],
  ];
  const inside = (x: number[]): number[] => x.map((v, i) => clamp(v, BOUNDS[i][0], BOUNDS[i][1]));
  const offsetOf = (x: readonly number[]): Vec3 => {
    const W = quatMultiply(upperParent, upperOf(swingOf(x)));
    const middle = add(S, quatRotate(W, toMiddle));
    const Wm = quatMultiply(quatMultiply(W, aboveRot), quatMultiply(middleNeutral, quatFromAxisAngle(middleAxis, x[3])));
    return sub(add(middle, quatRotate(Wm, below)), target);
  };
  /** A local minimum of the end's distance inside the limits from `start`: Levenberg-Marquardt with a held active set. */
  const descend = (start: number[], iterations: number): { x: number[]; residual: number } => {
    let x = inside(start);
    let e = offsetOf(x);
    let f = dot(e, e);
    let lambda = 1e-3;
    for (let iter = 0; iter < iterations && f > 1e-14; iter++) {
      const h = 1e-7;
      const J = [0, 1, 2, 3].map((k) => {
        const y = x.slice();
        y[k] += h;
        return scale(sub(offsetOf(y), e), 1 / h);
      });
      const JtJ = J.map((a) => J.map((b) => dot(a, b)));
      const g = J.map((a) => dot(a, e));
      const held = [false, false, false, false];
      let step = [0, 0, 0, 0];
      for (let pass = 0; pass < 4; pass++) {
        const A = JtJ.map((row, i) => row.map((v, k) => (held[i] || held[k] ? (i === k ? 1 : 0) : v + (i === k ? lambda * (v + 1e-9) + 1e-12 : 0))));
        step = solveLinear(A, g.map((v, i) => (held[i] ? 0 : -v)));
        let changed = false;
        for (let k = 1; k < 4; k++) {
          if (held[k]) continue;
          if ((x[k] <= BOUNDS[k][0] + 1e-12 && step[k] < 0) || (x[k] >= BOUNDS[k][1] - 1e-12 && step[k] > 0)) {
            held[k] = true;
            changed = true;
          }
        }
        if (!changed) break;
      }
      const next = inside(x.map((v, k) => v + step[k]));
      const en = offsetOf(next);
      const fn = dot(en, en);
      if (fn < f) {
        const moved = Math.hypot(...next.map((v, k) => v - x[k]));
        x = next;
        e = en;
        f = fn;
        lambda = Math.max(1e-12, lambda / 4);
        if (moved < 1e-10) break;
      } else {
        lambda *= 4;
        if (lambda > 1e12) break;
      }
    }
    return { x, residual: Math.sqrt(f) };
  };
  /**
   * Newton steps on the squared distance from a local search's result: Gauss-Newton crawls where the distance stays
   * large and the valley couples azimuth and twist (measured: millimetres short of a brute-force search after 40
   * steps), Newton does not. Gradient and Hessian by central differences over the free variables (a variable on a bound
   * whose gradient pushes outward is held); each step is halved until it lowers the distance.
   */
  const polish = (from: { x: number[]; residual: number }): { x: number[]; residual: number } => {
    let x = from.x;
    let f = from.residual * from.residual;
    const sq = (y: readonly number[]): number => {
      const e = offsetOf(inside([...y]));
      return dot(e, e);
    };
    for (let it = 0; it < 4; it++) {
      const h = 1e-5;
      const shifted = (pairs: readonly (readonly [number, number])[]): number[] => x.map((v, i) => v + pairs.reduce((t, [k, d]) => t + (k === i ? d : 0), 0));
      const free = [0, 1, 2, 3].filter((k) => {
        const g0 = (sq(shifted([[k, h]])) - sq(shifted([[k, -h]]))) / (2 * h);
        return !((x[k] <= BOUNDS[k][0] + 1e-12 && g0 > 0) || (x[k] >= BOUNDS[k][1] - 1e-12 && g0 < 0));
      });
      if (free.length === 0) break;
      const grad = free.map((k) => (sq(shifted([[k, h]])) - sq(shifted([[k, -h]]))) / (2 * h));
      const hess = free.map((a) => free.map((b) => (sq(shifted([[a, h], [b, h]])) - sq(shifted([[a, h], [b, -h]])) - sq(shifted([[a, -h], [b, h]])) + sq(shifted([[a, -h], [b, -h]]))) / (4 * h * h)));
      const dir = solveLinear(hess.map((row, i) => row.map((v, j) => v + (i === j ? 1e-12 : 0))), grad.map((g) => -g));
      if (dir.some((v) => !Number.isFinite(v))) break;
      let t = 1;
      let improved = false;
      for (let k = 0; k < 10; k++) {
        const trial = inside(x.map((v, i) => v + (free.includes(i) ? t * dir[free.indexOf(i)] : 0)));
        const ft = sq(trial);
        if (ft < f) {
          x = trial;
          f = ft;
          improved = true;
          break;
        }
        t /= 2;
      }
      if (!improved) break;
    }
    return { x, residual: Math.sqrt(f) };
  };
  /** A pose of the family as a point x of the search. */
  const toX = (q: Readonly<Quat>, bend: number): number[] => {
    const st = swingTwistAngles(c.upper, quatMultiply(quatConjugate(N), q));
    const lim = swingLimit(cone, st.azimuth);
    return [st.azimuth * DEG, lim > 0 ? Math.min(1, st.swing / lim) : 0, st.twist * DEG, bend];
  };
  /** Which way a pose's bend side turns from the pole's side about the line to the target: positive counterclockwise. */
  const bendTurnOf = (x: readonly number[]): number => dot(cross(side, cross(n, walk(upperOf(swingOf(x)), x[3]).hinge)), n);
  /** The angle (radians) between a pose's bend side and the pole's side about the line to the target. */
  const bendSideOf = (x: readonly number[]): number => {
    const b = cross(n, walk(upperOf(swingOf(x)), x[3]).hinge);
    const bl = len(b);
    return bl > 1e-12 ? Math.acos(clamp(dot(b, side) / bl, -1, 1)) : 0;
  };
  // The full-circle scan of the swivel family, shared by the reaching search (its excess) and the closest-pose search
  // (its residual); computed only when the pole's own swivel is outside the limits.
  const samples = Math.round((2 * Math.PI) / FALLBACK_STEP);
  const familyCache: ({ excess: number; residual: number } | undefined)[] = new Array(samples);
  const sampleAt = (k: number): { excess: number; residual: number } => (familyCache[k] ??= familyAt(-Math.PI + k * FALLBACK_STEP));
  const reaching = findSwivel(excessAt, (k) => sampleAt(k).excess, samples);
  let upperFinal: Quat;
  let bendFinal = theta;
  if (reaching !== null) {
    upperFinal = clampedAt(reaching).local;
  } else {
    const psiAt = (k: number): number => -Math.PI + k * FALLBACK_STEP;
    const values = [...Array(samples).keys()].map((k) => sampleAt(k).residual);
    const candidates: { x: number[]; residual: number; psi: number }[] = [];
    const refinedPsi: { psi: number; residual: number }[] = [];
    const bestSample = Math.min(...values);
    // The scan's local minima within FAMILY_MARGIN of its best sample (a minimum further behind cannot win: neither the
    // golden section, within one step, nor the local search, millimetres as measured against a brute-force search,
    // moves it that far), the FAMILY_SEARCHED lowest of them.
    const sampleMinima: number[] = [];
    for (let k = 0; k < samples; k++) {
      const v = values[k];
      if (v > values[(k + 1) % samples] || v > values[(k + samples - 1) % samples]) continue;
      if (v <= bestSample + FAMILY_MARGIN) sampleMinima.push(k);
    }
    sampleMinima.sort((p, q) => values[p] - values[q]);
    for (const k of sampleMinima.slice(0, FAMILY_SEARCHED)) {
      // Golden section in the swivel within the bracket, then the local search over the limits.
      let lo = psiAt(k) - FALLBACK_STEP;
      let hi = psiAt(k) + FALLBACK_STEP;
      const gr = (Math.sqrt(5) - 1) / 2;
      let x1 = hi - gr * (hi - lo);
      let x2 = lo + gr * (hi - lo);
      let e1 = familyAt(x1).residual;
      let e2 = familyAt(x2).residual;
      for (let i = 0; i < 14; i++) {
        if (e1 <= e2) {
          hi = x2;
          x2 = x1;
          e2 = e1;
          x1 = hi - gr * (hi - lo);
          e1 = familyAt(x1).residual;
        } else {
          lo = x1;
          x1 = x2;
          e1 = e2;
          x2 = lo + gr * (hi - lo);
          e2 = familyAt(x2).residual;
        }
      }
      const psi = e1 <= e2 ? x1 : x2;
      refinedPsi.push({ psi, residual: Math.min(e1, e2) });
    }
    const bestFamily = Math.min(...refinedPsi.map((m) => m.residual));
    for (const m of refinedPsi) {
      const at = familyAt(m.psi);
      // The local search leaves the family by millimetres, not centimetres (measured against a brute-force search), so
      // minima more than FAMILY_MARGIN behind the family's best cannot win and are not searched.
      if (m.residual > bestFamily + FAMILY_MARGIN) continue;
      // The family clamps a far-out twist to the nearer bound, so its start can sit on the ridge between the basin at
      // each twist bound: search from the start's own twist and from both bounds.
      const x0 = toX(at.q, at.bend);
      const twists = [BOUNDS[2][0], BOUNDS[2][1]];
      if (x0[2] > BOUNDS[2][0] + 1e-6 && x0[2] < BOUNDS[2][1] - 1e-6) twists.unshift(x0[2]);
      for (const tw of twists) {
        const found = descend([x0[0], x0[1], tw, x0[3]], LOCAL_ITERATIONS);
        candidates.push({ ...found, psi: wrap(m.psi / DEG) * DEG });
      }
    }
    // One more start, fixed by the limits rather than by the family: an out-of-reach optimum rests on the cone's edge,
    // usually with the twist on a bound (as in every brute-force optimum measured), and pointing nearly straight up the
    // family's clamp is too sensitive to lead there. The cone's edge at 8 azimuths with each twist bound and the middle
    // of the twist range, the hinge at its best bend: the nearest of the 24 goes to the local search.
    let edge: { x: number[]; residual: number } | null = null;
    for (let i = 0; i < 8; i++) {
      for (const tw of [BOUNDS[2][0], (BOUNDS[2][0] + BOUNDS[2][1]) / 2, BOUNDS[2][1]]) {
        const x = [(i * Math.PI) / 4, 1, tw, 0];
        const q = upperOf(swingOf(x));
        x[3] = bendFor(q);
        const residual = dist(walk(q, x[3]).end, target);
        if (edge === null || residual < edge.residual) edge = { x, residual };
      }
    }
    const fromEdge = descend(edge!.x, LOCAL_ITERATIONS);
    candidates.push({ ...fromEdge, psi: Math.PI });
    const least = Math.min(...candidates.map((m) => m.residual));
    // The tie rule: among candidates within TIE_DISTANCE of the least distance, the least of distance plus
    // TIE_DISTANCE x (bend side's angle from the pole's / pi): a half turn of bend side weighs the whole window, so the
    // pole decides a real tie, while two candidates with the same side go to the nearer one. A score continuous in both
    // changes its choice only where two scores cross, where a choice made on the side alone would flicker with
    // differences of a hundredth of a degree.
    // Scores within EXACT_TIE (0.05 mm) are equal (mirror-image solutions of a symmetric reach differ only by how far each
    // search converged); an exact
    // tie goes to the bend side turned counterclockwise from the pole's side about the line to the target.
    let best: { x: number[]; residual: number; psi: number; side: number; score: number; turn: number } | null = null;
    for (const m of candidates) {
      if (m.residual > least + TIE_DISTANCE) continue;
      const sideAngle = bendSideOf(m.x);
      const score = m.residual + (TIE_DISTANCE * sideAngle) / Math.PI;
      const turn = bendTurnOf(m.x);
      if (best === null || score < best.score - EXACT_TIE || (Math.abs(score - best.score) <= EXACT_TIE && turn > best.turn)) best = { ...m, side: sideAngle, score, turn };
    }
    // The tie rule inside the winner: where the twist barely moves the end (a straight limb turns about its own line
    // and the end stays put), the local search stops at any twist, so neighbouring targets would land on twists far
    // apart. Scan the winner's twist over its range (2 degrees, then 0.25 round the pick) and keep, among the twists
    // within half the tie distance of the least distance, the one with the least tie score (as above).
    // The winner first gets a longer search (the short ones crawl along the cone's edge and stop millimetres short).
    const settled = polish(descend(best!.x, WINNER_ITERATIONS));
    const leastSettled = Math.min(least, settled.residual);
    let chosen = settled.x;
    let chosenScore = settled.residual + (TIE_DISTANCE * bendSideOf(chosen)) / Math.PI;
    let chosenTurn = bendTurnOf(chosen);
    const tryTwist = (tw: number): void => {
      const y = [chosen[0], chosen[1], clamp(tw, BOUNDS[2][0], BOUNDS[2][1]), chosen[3]];
      const residual = len(offsetOf(y));
      if (residual > leastSettled + TIE_DISTANCE / 2) return;
      const score = residual + (TIE_DISTANCE * bendSideOf(y)) / Math.PI;
      const turn = bendTurnOf(y);
      if (score < chosenScore - EXACT_TIE || (Math.abs(score - chosenScore) <= EXACT_TIE && turn > chosenTurn + 1e-9)) {
        chosen = y;
        chosenScore = score;
        chosenTurn = turn;
      }
    };
    // 2 degree steps over the range, then 0.25 degree steps round the pick.
    const twistSteps = Math.max(1, Math.round((BOUNDS[2][1] - BOUNDS[2][0]) / (2 * DEG)));
    for (let i = 0; i <= twistSteps; i++) tryTwist(BOUNDS[2][0] + ((BOUNDS[2][1] - BOUNDS[2][0]) * i) / twistSteps);
    const around = chosen[2];
    for (let i = -8; i <= 8; i++) tryTwist(around + i * 0.25 * DEG);
    upperFinal = upperOf(swingOf(chosen));
    bendFinal = chosen[3];
  }
  if (c.twist) {
    // The humerus's twist, after its swing, split between the upper arm and its twist joint (both turn about the bone).
    const st = swingTwist(quatMultiply(quatConjugate(N), upperFinal), fr.twistAxis);
    const total = (2 * Math.atan2(dot([st.twist[0], st.twist[1], st.twist[2]], fr.twistAxis), st.twist[3])) / DEG;
    const [up, tw] = splitTwist(c, total);
    setLocal(out, c.upper, quatMultiply(N, quatMultiply(st.swing, quatFromAxisAngle(fr.twistAxis, up * DEG))));
    setLocal(out, c.twist, localRotation(r, c.twist, [0, 0, tw]));
  } else {
    setLocal(out, c.upper, upperFinal);
  }
  setLocal(out, c.middle, localRotation(r, c.middle, [bendFinal / DEG, 0, 0]));
  const residual = dist(jointPosition(worldJoints(out, r), c.end), target);
  // What the final pose rests on: the first joint's swing on its cone, its twist on a bound, the hinge at an end.
  const resting: string[] = [];
  {
    const st = swingTwistAngles(c.upper, quatMultiply(quatConjugate(N), upperFinal));
    const lim = swingLimit(cone, st.azimuth);
    if (st.swing >= lim - 0.05) resting.push(`swing ${st.swing.toFixed(1)} on its cone (${lim.toFixed(1)} toward azimuth ${st.azimuth.toFixed(0)})`);
    if (st.twist <= region.twist[0] + 0.05 || st.twist >= region.twist[1] - 0.05) resting.push(`twist ${st.twist.toFixed(1)} on its bound`);
    if (bendFinal <= minFlex + 1e-6 || bendFinal >= maxFlex - 1e-6) resting.push(`${c.middle} at ${(bendFinal / DEG).toFixed(0)}`);
  }
  const limitNote = resting.length > 0 ? `; ${c.upper} rests on its limits (${resting.join(', ')})` : '';
  if (d - reach > REACH_TOLERANCE) {
    const short = d - reach;
    return {
      pose: out,
      residual,
      diagnostic: {
        code: chain.startsWith('arm') ? GRIP_UNREACHABLE : CONTACT_UNREACHABLE,
        measured: short,
        bound: REACH_TOLERANCE,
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

/** A look misses its target by more than `LOOK_TOLERANCE`: `measured` is the eyes' remaining angle in degrees. */
export const LOOK_UNREACHABLE = 'LOOK_UNREACHABLE';
/** The eyes are on their target when they point within this angle of it (degrees). */
export const LOOK_TOLERANCE = 0.5;

/**
 * Turns the eyes, head, neck and chest so the eyes look at `target` (a world point), sharing the turn as people do:
 * the eyes take at most `EYES_CAP` (30 degrees) in the head, the head at most `HEAD_CAP` (45) on the chest, and the
 * chest the rest within its own limits. The neck sits between the head and the chest: the head group's share (its
 * weight is `head + neck`) is split between the neck and head joints by their weights, each within its limits, as
 * the cervical spine's rotation is shared by its lower and upper joints (the rig splits the 60 degrees evenly).
 *
 * The look is absolute: where the target lies relative to the body below the chest (spine2) decides every share,
 * whatever the head, neck and eyes did in the input pose. The yaw is measured in spine2's frame from the gaze point of
 * the head facing straight ahead and shared between eyes, head group and chest (the chest's twist). The chest's flex
 * is posture (a stoop, a lift) and is kept: the pitch, measured in the turned chest's frame, is shared between the
 * eyes and the head group only. The three joints' lean (abduct) is kept, as is every other joint. Then each eye is
 * aimed at the target exactly from where it is (so the two converge), within the 30 degree cap and its limits.
 *
 * A target behind the body has two ways round. The side is chosen without state: the yaw is taken on the side the
 * head already faces when the other side would mean turning more than half a turn from it, so a target crossing
 * straight behind keeps the turn going the way it was and does not flip; with the head straight ahead, behind-left
 * and behind-right go their own ways.
 *
 * `residual` is the largest angle in degrees between an eye's line of sight and the target; past `LOOK_TOLERANCE`
 * the result carries `LOOK_UNREACHABLE` with that angle. Each weight is a finite number of at least 0; they must not
 * all be 0.
 */
export function solveLook(pose: Pose, r: RigInstance, target: Vec3, weights: LookWeights): { pose: Pose; residual: number; diagnostic?: Diagnostic } {
  checkVec(target, 'target', 'distributeLook');
  const ws = [weights.eyes, weights.head, weights.neck, weights.chest];
  if (!ws.every((v) => Number.isFinite(v) && v >= 0) || ws.reduce((s, v) => s + v, 0) <= 0) {
    throw new RangeError(`distributeLook: the weights [${ws.join(', ')}] must be finite, at least 0 and not all 0`);
  }
  const out = copyPose(pose);
  const w0 = worldJoints(pose, r);
  const read = (joint: 'chest' | 'neck' | 'head'): [number, number, number] => anatomicalAngles(r, joint, localOf(pose, joint));
  const chest0 = read('chest');
  const neck0 = read('neck');
  const head0 = read('head');
  const set = (joint: 'chest' | 'neck' | 'head', flex: number, lean: number, turn: number): void => {
    setLocal(out, joint, localRotation(r, joint, [flex, lean, turn]));
  };
  // The head facing straight ahead on an unturned chest (the chest's posture kept): the look's starting point.
  set('chest', chest0[0], chest0[1], 0);
  set('neck', 0, neck0[1], 0);
  set('head', 0, head0[1], 0);
  const base = worldJoints(out, r);
  const toTarget = sub(target, attachmentPosition(base, r.sockets.gaze));
  let yawTotal = 0;
  if (len(toTarget) > 1e-6) {
    const below = quatConjugate(jointRotation(w0, 'spine2'));
    const [ty] = yawPitch(quatRotate(below, toTarget));
    const [hy] = yawPitch(quatRotate(below, quatRotate(jointRotation(w0, 'head'), [0, 0, 1])));
    yawTotal = Math.abs(ty - hy) > 180 ? ty - 360 * Math.sign(ty) : ty;
    const lim = { chest: limitsOf('chest'), neck: limitsOf('neck'), head: limitsOf('head') };
    const group = (k: 'flex' | 'twist'): [number, number] => [Math.max(-HEAD_CAP, lim.neck[k][0] + lim.head[k][0]), Math.min(HEAD_CAP, lim.neck[k][1] + lim.head[k][1])];
    const eyeRange: [number, number] = [-EYES_CAP, EYES_CAP];
    const [, gy, cy] = splitAxis(yawTotal, weights, eyeRange, group('twist'), lim.chest.twist);
    set('chest', chest0[0], chest0[1], cy);
    // The pitch, in the turned chest's frame.
    const turned = worldJoints(out, r);
    const [, tp] = yawPitch(quatRotate(quatConjugate(jointRotation(turned, 'chest')), sub(target, attachmentPosition(turned, r.sockets.gaze))));
    const [, gp] = splitAxis(tp, weights, eyeRange, group('flex'), [0, 0]);
    const [ny, hdy] = splitGroup(gy, weights, lim.neck.twist, lim.head.twist);
    const [np, hdp] = splitGroup(gp, weights, lim.neck.flex, lim.head.flex);
    set('neck', np, neck0[1], ny);
    set('head', hdp, head0[1], hdy);
  }
  // The eyes, aimed exactly from where the turned head put them.
  const w1 = worldJoints(out, r);
  let residual = 0;
  for (const eye of ['eye.l', 'eye.r'] as const) {
    const toEye = sub(target, jointPosition(w1, eye));
    if (len(toEye) < 1e-6) continue;
    const frame = quatMultiply(parentRotation(w1, eye), neutralOf(r, eye));
    const want = unit(quatRotate(quatConjugate(frame), toEye));
    let v = want;
    const angle = Math.acos(clamp(v[2], -1, 1));
    if (angle > EYES_CAP * DEG) {
      const ax = cross([0, 0, 1], v);
      const axis: Vec3 = len(ax) > 1e-9 ? unit(ax) : [0, 1, 0];
      v = quatRotate(quatFromAxisAngle(axis, EYES_CAP * DEG), [0, 0, 1]);
    }
    const [yaw, pitch] = yawPitch(v);
    const l = limitsOf(eye);
    const q = localRotation(r, eye, [clamp(pitch, l.flex[0], l.flex[1]), clamp(yaw, l.abduct[0], l.abduct[1]), 0]);
    setLocal(out, eye, q);
    // The eye's line of sight in the frame `want` is written in (its parent's frame turned by its neutral orientation).
    const sight = quatRotate(quatMultiply(quatConjugate(neutralOf(r, eye)), q), [0, 0, 1]);
    residual = Math.max(residual, Math.acos(clamp(dot(sight, want), -1, 1)) / DEG);
  }
  if (residual <= LOOK_TOLERANCE) return { pose: out, residual };
  return {
    pose: out,
    residual,
    diagnostic: {
      code: LOOK_UNREACHABLE,
      measured: residual,
      bound: LOOK_TOLERANCE,
      detail: `the eyes stop ${residual.toFixed(1)} degrees short of the target: it lies ${yawTotal.toFixed(1)} degrees to the side of the body, past what the eyes (${EYES_CAP}), the head on the chest (${HEAD_CAP}) and the chest can turn`,
      remedy: 'turn the body (the root) toward the target, or let the look fall short',
    },
  };
}

/** The pose of `solveLook`: the look shared between eyes, head, neck and chest (see there). */
export function distributeLook(pose: Pose, r: RigInstance, target: Vec3, weights: LookWeights): Pose {
  return solveLook(pose, r, target, weights).pose;
}
