import { describe, expect, it } from 'vitest';
import {
  CHAINS,
  HUMANOID_RIG,
  insideSwingLimits,
  isSwingLimited,
  JOINT_INDEX,
  quatConjugate,
  quatMultiply,
  restPose,
  rigFor,
  solveTwoBone,
  worldJoints,
  type JointName,
  type Pose,
  type Quat,
  type RigMeasurements,
  type Vec3,
} from '../src/index.ts';

/**
 * The review's sweeps and pole orbits for `solveTwoBone` (fix rounds 1 to 3), in their own file because they are the
 * slowest tests of the package and run in parallel with the rest.
 *
 * The rule every sweep is held to (ruling R18): the joints move by at most K = 20 degrees per cm of target travel,
 * except where the solve switches between two poses at a true tie, and a switch is a true tie only when the residual
 * (the end's distance to the target) changes by at most 0.5 mm plus the step. Why 20: the chain's own sensitivity at
 * 0.8 of its reach is about 4 degrees per cm at the elbow; the steepest legitimate motion is the hand-over into the
 * limits, where a stretch of reaching swivels closes (8 degrees per cm measured); a switch between solutions measured
 * 600 to 3,600 degrees per cm before the fixes.
 */

/** The miller's skeleton (engine-character's MILLER, copied: engine-character depends on this package, not the reverse). */
const MILLER: RigMeasurements = {
  height: 1.72,
  headScale: 1.08,
  pelvisHeight: 0.93,
  legLength: 0.885,
  armLength: 0.565,
  shoulderWidth: 0.37,
  hipWidth: 0.18,
  handLength: 0.19,
  handBreadth: 0.098,
  footLength: 0.265,
};
const rig = rigFor(MILLER);
const rest = restPose(rig);
const K = 20;
const TIE = 0.0005;
const D = Math.PI / 180;
const ARM = 0.565;
const LEG = 0.81792;

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (v: Vec3, k: number): Vec3 => [v[0] * k, v[1] * k, v[2] * k];
const dist = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const unit = (v: Vec3): Vec3 => scale(v, 1 / Math.hypot(v[0], v[1], v[2]));
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const at = (p: Pose, name: JointName): Vec3 => {
  const o = JOINT_INDEX[name] * 3;
  const w = worldJoints(p, rig);
  return [w.positions[o], w.positions[o + 1], w.positions[o + 2]];
};
const localOf = (p: Pose, name: JointName): Quat => {
  const o = JOINT_INDEX[name] * 4;
  return [p.local[o], p.local[o + 1], p.local[o + 2], p.local[o + 3]];
};
/** The angle in degrees between two rotations (2 atan2 of the relative rotation, exact for small angles). */
const rotationAngle = (a: Quat, b: Quat): number => {
  const d = quatMultiply(quatConjugate(a), b);
  return (2 * Math.atan2(Math.hypot(d[0], d[1], d[2]), Math.abs(d[3])) * 180) / Math.PI;
};
const SHOULDER = at(rest, 'upperarm.r');
const HIP = at(rest, 'thigh.l');

/** Whether the chain's swing-limited first joint lies inside its cone and twist range (the others are hinges in range by construction). */
function insideUpper(p: Pose, upper: JointName): boolean {
  if (!isSwingLimited(upper)) return true;
  const o = JOINT_INDEX[upper] * 4;
  const N: Quat = [rig.neutralLocal[o], rig.neutralLocal[o + 1], rig.neutralLocal[o + 2], rig.neutralLocal[o + 3]];
  return insideSwingLimits(upper, quatMultiply(quatConjugate(N), localOf(p, upper)), HUMANOID_RIG.joints[JOINT_INDEX[upper]].limits, 0.05);
}

interface Switch {
  readonly step: number;
  readonly degrees: number;
  readonly before: number;
  readonly after: number;
  readonly travel: number;
}

/**
 * Solves `chain` for `targets[i]` with `poles[i]` and returns every step whose joints changed by more than `limit`
 * degrees (K per cm of target travel, or a fixed limit for a pole orbit), with the residual on both sides.
 */
function sweep(chain: 'arm.r' | 'leg.l', targets: readonly Vec3[], poles: readonly Vec3[], fixedLimit?: number): { switches: Switch[]; maxResidual: number } {
  const c = CHAINS[chain];
  const joints = [c.upper, c.twist, c.middle].filter((j): j is JointName => j !== undefined);
  const switches: Switch[] = [];
  let prev: { pose: Pose; residual: number; target: Vec3 } | null = null;
  let maxResidual = 0;
  targets.forEach((target, i) => {
    const out = solveTwoBone(rest, rig, chain, target, poles[i]);
    expect(Array.from(out.pose.local).every(Number.isFinite)).toBe(true);
    expect(insideUpper(out.pose, c.upper), `step ${i}`).toBe(true);
    maxResidual = Math.max(maxResidual, out.residual);
    if (prev) {
      const travel = dist(prev.target, target);
      const degrees = Math.max(...joints.map((j) => rotationAngle(localOf(prev!.pose, j), localOf(out.pose, j))));
      if (degrees > (fixedLimit ?? K * travel * 100)) switches.push({ step: i, degrees, before: prev.residual, after: out.residual, travel });
    }
    prev = { pose: out.pose, residual: out.residual, target };
  });
  return { switches, maxResidual };
}

/** Every switch is a true tie: the residual on both sides of the step within 0.5 mm plus the step. */
function expectTrueTies(switches: readonly Switch[]): void {
  for (const s of switches) {
    expect(Math.abs(s.after - s.before), `step ${s.step}: ${s.degrees.toFixed(1)} degrees, residual ${(s.before * 1000).toFixed(2)} -> ${(s.after * 1000).toFixed(2)} mm`).toBeLessThanOrEqual(TIE + s.travel + 1e-9);
  }
}

const range = (from: number, to: number, n: number): number[] => [...Array(n + 1).keys()].map((i) => from + ((to - from) * i) / n);

describe('solveTwoBone sweeps: the joints move continuously except at true ties', () => {
  it('an arm swept from out at the side to across the body (elevations 0, 15, 30, pole below the shoulder) reaches throughout', () => {
    for (const el of [0, 15, 30]) {
      const D8 = 0.8 * ARM;
      const targets = range(-90, 40, 700).map((az) => add(SHOULDER, scale([Math.sin(az * D) * Math.cos(el * D), Math.sin(el * D), Math.cos(az * D) * Math.cos(el * D)], D8)));
      const { switches, maxResidual } = sweep('arm.r', targets, targets.map(() => add(SHOULDER, [0, -0.6, 0])));
      expect(switches, `elevation ${el}`).toEqual([]);
      expect(maxResidual).toBeLessThan(0.001);
    }
  });

  it('a leg swept from straight down to 135 degrees up behind the hip (knee forward and a little out)', () => {
    const targets = range(0, 135, 450).map((b) => add(HIP, [0, -Math.cos(b * D) * 0.65, -Math.sin(b * D) * 0.65]));
    const { switches } = sweep('leg.l', targets, targets.map(() => add(HIP, [0.15, -0.4, 0.8])));
    expectTrueTies(switches);
  });

  it('the review\'s leg sweep at 0.95 of reach, forward and up over the hip and behind, knee pole forward', () => {
    // Before round 3: switches that were not ties and a 179-degree flip; the forward-up target out of the limits.
    const targets = range(-90, 110, 1400).map((e) => add(HIP, scale([0.05, Math.sin(e * D), Math.cos(e * D)], LEG * 0.95)));
    const { switches } = sweep('leg.l', targets, targets.map(() => add(HIP, [0, 0, 1])));
    expectTrueTies(switches);
  });

  it('the same leg targets with the pole forward and a little out, through elevation -22 (the edge of the limits) and 19', () => {
    // Round 2 jumped 0 -> 39.93 mm at elevation -22.05 (the reach handed over to a stricter fallback) and flipped 179
    // degrees with 820 mm of ankle travel at 19.00.
    const targets = range(-90, 110, 1400).map((e) => add(HIP, scale([0.05, Math.sin(e * D), Math.cos(e * D)], LEG * 0.95)));
    const { switches } = sweep('leg.l', targets, targets.map(() => add(HIP, [0.15, -0.4, 0.8])));
    expectTrueTies(switches);
    // Finely across the edge at -22: the residual stays continuous (it is 0 throughout: the knee swivels past 88).
    const fine = range(-23, -21, 300).map((e) => add(HIP, scale([0.05, Math.sin(e * D), Math.cos(e * D)], LEG * 0.95)));
    const near = sweep('leg.l', fine, fine.map(() => add(HIP, [0.15, -0.4, 0.8])));
    expectTrueTies(near.switches);
  });

  it('the review\'s arm sweep from out at the side to across at elevation 30, 0.75 of reach, out-back pole', () => {
    const targets = range(-60, 50, 700).map((az) => add(SHOULDER, scale([Math.sin(az * D) * Math.cos(30 * D), Math.sin(30 * D), Math.cos(az * D) * Math.cos(30 * D)], ARM * 0.75)));
    const { switches } = sweep('arm.r', targets, targets.map(() => add(SHOULDER, [-0.5, -0.3, -0.5])));
    expectTrueTies(switches);
  });

  it('the review\'s arm sweep from front to back, elbow-down pole, across the edge of the limits near 155.5 degrees', () => {
    const targets = range(-60, 180, 1000).map((a) => add(SHOULDER, scale([-Math.sin(a * D), -0.2, Math.cos(a * D)], ARM * 0.8)));
    const { switches } = sweep('arm.r', targets, targets.map(() => add(SHOULDER, [0, -0.6, 0])));
    expectTrueTies(switches);
    // Finely across the hand-over from reach to the closest pose: the residual grows from 0 continuously.
    const fine = range(154.5, 157, 300).map((a) => add(SHOULDER, scale([-Math.sin(a * D), -0.2, Math.cos(a * D)], ARM * 0.8)));
    const near = sweep('arm.r', fine, fine.map(() => add(SHOULDER, [0, -0.6, 0])));
    expect(near.switches).toEqual([]);
  });

  it('the review\'s arm sweep overhead, forward through up to behind, 0.85 of reach, elbow-out pole', () => {
    // Round 2 lost a valley at 119.79 (247 mm where 119 mm was available) and at 160.16.
    const targets = range(0, 180, 800).map((e) => add(SHOULDER, scale([-0.15, Math.sin(e * D), Math.cos(e * D)], ARM * 0.85)));
    const { switches } = sweep('arm.r', targets, targets.map(() => add(SHOULDER, [-0.4, -0.2, 0])));
    expectTrueTies(switches);
  });

  it('21 pole orbits (7 reach directions at 0.5, 0.8 and 0.95 of reach): every target reached, every switch a true tie', () => {
    // A full orbit cannot be followed everywhere (turning the elbow plane once round the reach line asks the humerus
    // for a full turn of twist), so it switches; measured: once in 20 orbits, twice in one (back-down 0.5).
    const dirs: Vec3[] = [[-0.1, -0.5, 0.8], [0, 0, 1], [-1, 0, 0.1], [0.5, -0.2, 0.8], [-0.1, -1, 0.1], [-0.1, 0.7, 0.6], [-0.3, -0.8, -0.4]];
    let total = 0;
    for (const d0 of dirs) {
      for (const k of [0.5, 0.8, 0.95]) {
        const n = unit(d0);
        const target = add(SHOULDER, scale(n, ARM * k));
        const e1 = unit(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
        const e2 = cross(n, e1);
        const poles = range(0, 360, 360).map((deg) => add(add(SHOULDER, scale(n, 0.2)), add(scale(e1, 0.5 * Math.cos(deg * D)), scale(e2, 0.5 * Math.sin(deg * D)))));
        // A pole step moves no target, so a switch is a step over 6 degrees of joint for 1 degree of pole.
        const { switches, maxResidual } = sweep('arm.r', poles.map(() => target), poles, 6);
        expect(maxResidual, `${d0} ${k}`).toBeLessThan(0.001);
        expectTrueTies(switches);
        expect(switches.length, `${d0} ${k}`).toBeLessThanOrEqual(2);
        total += switches.length;
      }
    }
    expect(total).toBeLessThanOrEqual(22);
  });
});

