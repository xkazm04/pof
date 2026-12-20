import {
  attachmentPosition, fitTrajectory, jointPosition, jointRotation, quatRotate, worldJoints,
  type FitStep, type JointName, type Vec3, type WorldJoints,
} from '@pof-std/engine-motion';
import { armBase, COURIER, LAST, legBase, poseAt, rig, score, SIDES, type Side } from './rollScore.ts';

export interface Contact {
  part: string;
  from: number;
  to: number;
}

export const contacts: Contact[] = [
  { part: 'foot.r', from: 27, to: 38 },
  { part: 'palm.r', from: 39, to: 43 },
  { part: 'palm.l', from: 40, to: 45 },
  { part: 'blade.r', from: 46, to: 49 },
  { part: 'back.upper', from: 50, to: 51 },
  { part: 'back.middle', from: 52, to: 53 },
  { part: 'back.lower', from: 54, to: 55 },
  { part: 'seat.l', from: 56, to: 59 },
  { part: 'foot.r', from: 61, to: 76 },
  { part: 'foot.l', from: 65, to: 68 },
];

export interface Plant {
  side: Side;
  start: number;
  lift: number;
  end: number;
  x: number;
  z: number;
}

/** Heel lock and forefoot pivot. X and Z denote the ankle with the sole flat. */
export const plants: Plant[] = [
  { side: 'r', start: -10, lift: -3, end: 1, x: -0.09, z: -1.84 },
  { side: 'l', start: 8, lift: 15, end: 20, x: 0.091, z: -0.78 },
  { side: 'r', start: 27, lift: 33, end: 38, x: -0.121, z: 0.335 },
  { side: 'r', start: 61, lift: 70, end: 76, x: -0.135, z: 2.822 },
  { side: 'l', start: 65, lift: 64, end: 68, x: 0.17, z: 2.361 },
  { side: 'l', start: 82, lift: 89, end: 95, x: 0.098, z: 3.893 },
  { side: 'r', start: 101, lift: 108, end: 113, x: -0.088, z: 5.017 },
];

const plus = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const distance = (a: Vec3, b: Vec3) => Math.hypot(...minus(a,b));
const between = (t: number, a: number, b: number) => t >= a && t <= b;

export function point(w: WorldJoints, j: JointName, x: number, y: number, z: number): Vec3 {
  return plus(jointPosition(w, j), quatRotate(jointRotation(w, j), [x, y, z]));
}

export interface Probe {
  part: string;
  at: Vec3;
  radius: number;
}
export function probes(w: WorldJoints): Probe[] {
  const balls: Probe[] = [];
  const add = (part: string, at: Vec3, radius: number) => balls.push({ part, at, radius });
  add('head', point(w, 'head', 0, 0.06, -0.018), 0.128);
  add('head', point(w, 'head', 0, -0.016, 0.052), 0.085);
  add('neck', jointPosition(w, 'neck'), 0.067);
  add('back.upper', point(w, 'chest', 0, 0.004, -0.028), 0.119);
  add('back.middle', point(w, 'spine2', 0, 0, -0.016), 0.108);
  add('back.lower', point(w, 'spine1', 0, 0, -0.01), 0.108);
  for (const s of SIDES) {
    const sign = s === 'r' ? -1 : 1;
    const j = (base: string) => `${base}.${s}` as JointName;
    const pos = (base: string) => jointPosition(w, j(base));
    const off = (base: string, x: number, y: number, z: number) => point(w, j(base), x * sign, y, z);
    const ball = (part: string, at: Vec3, radius: number) => add(`${part}.${s}`, at, radius);
    ball('blade', plus(pos('upperarm'), quatRotate(jointRotation(w, 'chest'), [-0.048 * sign, 0.021, -0.058])), 0.092);
    ball('blade', pos('upperarm'), 0.079);
    ball('seat', point(w, 'pelvis', 0.073 * sign, -0.042, -0.038), 0.105);
    ball('arm', pos('upperarm.twist'), 0.054);
    ball('elbow', pos('forearm'), 0.045);
    ball('forearm', pos('forearm.twist'), 0.048);
    ball('palm', pos('hand'), 0.031);
    ball('palm', off('hand', -0.004, -0.075, 0), 0.024);
    for (const digit of ['index','middle','ring','pinky']) {
      ball('fingers', pos(digit + '1'), 0.016);
      ball('fingers', off(digit + '3', 0, -0.02, 0), 0.01);
    }
    ball('fingers', pos('thumb3'), 0.016);
    ball('thigh', off('thigh', 0, -0.183, 0), 0.092);
    ball('knee', pos('shin'), 0.071);
    ball('calf', off('shin', 0, -0.154, -0.01), 0.071);
    ball('foot', pos('foot'), 0.062);
    for (const key of ['heel','ball','toeTip'] as const) {
      ball('foot', attachmentPosition(w, rig.landmarks[`${key}.${s}`]), 0);
    }
  }
  return balls;
}

export function heights(balls: Probe[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const b of balls) out[b.part] = Math.min(out[b.part] ?? Infinity, b.at[1] - b.radius);
  return out;
}

const legTolerance = [9, 5, 6, 12, 9, 5, 14];
const armTolerance = [5, 5, 12, 11, 14, 14, 21, 17, 7];
const poseTolerance = [
  2.8, 6, 5, 7, 7, 6, 8, 8, 9, 11,
  ...legTolerance, ...legTolerance, ...armTolerance, ...armTolerance,
];
const legAcc = [1.4, 0.72, 0.8, 2.0, 1.5, 1, 2.6];
const armAcc = [0.85, 0.85, 1.7, 1.2, 1.5, 1.8, 1.9, 1.7, 1.1];
const acceleration = [
  0.35, 0.72, 0.60, 0.75, 0.92, 0.79, 0.98, 1.4, 1.2, 1.5,
  ...legAcc, ...legAcc, ...armAcc, ...armAcc,
];

function objective(t: number, row: readonly number[], source: readonly number[], precision: number): number[] {
  const pose = poseAt(t, row);
  const world = worldJoints(pose, rig);
  const balls = probes(world);
  const y = heights(balls);
  const e = row.map((v, i) => (v - source[i]) / poseTolerance[i]);
  const fit = (err: number, tolerance: number) => e.push(err / tolerance);
  const limit = (value: number, lo: number, hi: number, tolerance: number) =>
    fit(value - Math.max(lo, Math.min(hi, value)), tolerance);
  limit(row[4], -12, 77, 1.2);
  limit(row[7], -42, 46, 1.4);
  limit(row[8], -41, 41, 1.5);
  for (const s of SIDES) {
    const [flex, lateral, yaw, knee, ankle, roll, toe] = row.slice(legBase(s));
    limit(flex, -30, 134, 1);
    limit(lateral, -11, 26, 1);
    limit(yaw, -22, 38, 1);
    limit(knee, 6, 150, 0.85);
    limit(ankle, -49, 26, 1.2);
    limit(roll, -23, 16, 1.1);
    limit(toe, -63, 12, 1);
    const [reach, lift, swing, flare, twistArm, elbow, pronation, wrist, radial] = row.slice(armBase(s));
    limit(reach, -14, 16, 1);
    limit(lift, -10, 30, 1);
    limit(swing, -55, 152, 1.2);
    limit(flare, -28, 85, 1.1);
    limit(twistArm, -73, 79, 1.2);
    limit(elbow, 8, 146, 1.2);
    limit(pronation, -78, 82, 1.4);
    limit(wrist, -62, 72, 1.6);
    limit(radial, -27, 21, 1.1);
  }

  for (const [part, gap] of Object.entries(y)) {
    const cushion = /^(head|neck)/.test(part) ? 0.036 : /^(elbow|arm|forearm|knee|calf|thigh)/.test(part) ? 0.018 : 0;
    fit(Math.min(0, gap - cushion), (cushion ? 0.004 : 0.002) * precision);
  }
  for (const c of contacts) {
    if (between(t, c.from, c.to)) fit(y[c.part] - 0.002, 0.003 * precision);
  }
  for (const p of plants) {
    const s = p.side;
    const heel = attachmentPosition(world, rig.landmarks[`heel.${s}`]);
    const ball = attachmentPosition(world, rig.landmarks[`ball.${s}`]);
    const tip = attachmentPosition(world, rig.landmarks[`toeTip.${s}`]);
    const delta = Math.max(0, p.start - t, t - p.end);
    if (delta <= 3) {
      const sigma = delta === 0 ? 0.0028 * precision : 0.015 * delta * delta;
      const to = (point: Vec3, z: number, flat: boolean) => {
        fit(point[0] - p.x, sigma);
        fit(point[2] - p.z - z * COURIER.footLength, sigma);
        if (flat) fit(point[1] - 0.002, sigma);
      };
      if (t <= p.lift) to(heel, -0.22, delta === 0);
      to(ball, 0.51, delta === 0);
      to(tip, 0.78, delta === 0);
      if (delta === 0) fit(row[legBase(s) + 5], 2.0 * precision);
    }
  }

  for (const s of SIDES) {
    const right = s === 'r';
    const start = right ? 39 : 40;
    const end = right ? 43 : 45;
    const sign = right ? -1 : 1;
    const joint = `hand.${s}` as const;
    const base = jointPosition(world, joint);
    const finger = point(world, joint, 0, -0.18, 0);
    const palm = point(world, joint, -sign * 0.05, 0, 0);
    const delta = Math.max(0, start - t, t - end);
    if (delta <= 3) {
      const tolerance = delta === 0 ? 0.006 * precision : 0.026 * delta * delta;
      fit(base[0] - (right ? -0.157 : 0.223), tolerance);
      fit(base[2] - (right ? 1.362 : 1.455), tolerance);
      if (!delta) {
        fit(base[1] - 0.033, 0.003 * precision);
        fit(finger[1] - 0.017, 0.004 * precision);
        fit(palm[1] - base[1] + 0.05, 0.0023 * precision);
        fit(finger[0] - base[0] - (right ? 0.148 : -0.034), 0.018);
        fit(finger[2] - base[2] - (right ? 0.101 : 0.174), 0.018);
      }
    }
  }
  return e;
}

export function rehearse(iterations: number, log?: (step: FitStep) => void): number[][] {
  const action = Array.from({ length: LAST + 1 }, (_, t) => score(t));
  let seed = action;
  for (const precision of [4, 1]) {
    seed = fitTrajectory({
      seed, acceleration, jerk: acceleration.map(x => x * 0.85),
      speed: acceleration.map(x => x * 12),
      errors: (t, row) => objective(t, row, action[t], precision),
    }, iterations, log);
  }
  return seed;
}
