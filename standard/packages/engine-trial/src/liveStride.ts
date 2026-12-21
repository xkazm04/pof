import {
  JOINT_INDEX, quatFromTo, quatMultiply, quatRotate, worldJoints, type Pose,
  type RigInstance, type Vec3,
} from '@pof-std/engine-motion';
import { type Ground } from './liveGround.ts';
import { DEG, poseAt, score, SIDES, type Side } from './rollScore.ts';
import { blendTarget, clamp, ease, minus, mix, pitch, plus, projectLimb, yaw, type Target } from './liveLimb.ts';

export interface Travel {
  x: number;
  z: number;
  yaw: number;
  speed: number;
}

export interface Stride {
  phase: number;
  feet: Record<Side, Target>;
}

export const hand = (s: Side) => s === 'l' ? 1 : -1;
export const footPhase = (phase: number, s: Side) => (phase + (s === 'l' ? 1 : 0)) % 2;
export const strideTime = (speed: number) => 0.31 * Math.pow(3.5 / Math.max(2.5, speed), 0.38);
export const scaleOf = (r: RigInstance) => r.measurements.legLength / 0.93;
export const stance = 0.72;

export function offset(travel: Travel, x: number, z: number): Vec3 {
  const c = Math.cos(travel.yaw), s = Math.sin(travel.yaw);
  return [travel.x + x*c + z*s, 0, travel.z - x*s + z*c];
}

/** Toe and heel turn about different pivots, fixed on the tread. */
export function shoe(r: RigInstance, anchor: Target, angle: number): Target {
  const k = r.measurements.footLength / 0.286;
  const h = r.restWorld[JOINT_INDEX['foot.l'] * 12 + 10];
  const pivot: Vec3 = angle < 0 ? [0, 0, -0.045*k] : [0, 0.023*k, 0.146*k];
  const sole = plus(pivot, quatRotate(pitch(angle), minus([0,h,0], pivot)));
  return {
    position: plus(anchor.position, quatRotate(anchor.rotation, sole)),
    rotation: quatMultiply(anchor.rotation, pitch(angle)),
  };
}

export function foothold(r: RigInstance, g: Ground, x: number, z: number, heading: number): Target {
  const k = r.measurements.footLength / 0.286;
  const n = g.normal(x + Math.sin(heading)*0.07, z + Math.cos(heading)*0.07, 0.16*k);
  const rotation = quatMultiply(quatFromTo([0,1,0], n), yaw(heading));
  let floor = -Infinity;
  for (const a of [-0.052, 0, 0.052]) for (const b of [-0.06, 0.02, 0.12, 0.175, 0.224]) {
    const v = quatRotate(rotation, [a*k, 0, b*k]);
    floor = Math.max(floor, g.height(x + v[0], z + v[2]) - v[1]);
  }
  return { position: [x, floor + 0.002, z], rotation };
}

function plant(r: RigInstance, g: Ground, t: Travel, s: Side, ahead: number) {
  const lead = t.speed * strideTime(t.speed);
  const [x,,z] = offset(t, hand(s) * r.measurements.hipWidth * 0.45, (ahead + 0.25) * lead);
  return foothold(r, g, x, z, t.yaw + hand(s)*0.053);
}

export function startStride(r: RigInstance, g: Ground, t: Travel, phase = 0): Stride {
  const init = (s: Side) => plant(r, g, t, s, -footPhase(phase, s));
  return { phase, feet: { l: init('l'), r: init('r') } };
}

export function advanceStride(r: RigInstance, g: Ground, t: Travel, stride: Stride) {
  const delta = 1 / (60 * strideTime(t.speed));
  stride.phase = (stride.phase + delta) % 2;
  for (const side of SIDES) {
    const u = footPhase(stride.phase, side);
    if (u < delta) stride.feet[side] = plant(r, g, t, side, -u);
  }
}

function boot(r: RigInstance, g: Ground, t: Travel, stride: Stride, s: Side) {
  const u = footPhase(stride.phase, s);
  const run = ease(0, 2.5, t.speed);
  const anchor = stride.feet[s];
  const toe = 38 * DEG * run;
  if (u < stance) {
    const a = toe*ease(0.39, stance, u) - 7*DEG*run*ease(0.14, 0, u);
    return { ...shoe(r, anchor, a), bend: -Math.max(0, a) };
  }
  const next = plant(r, g, t, s, 2-u);
  const v = (u - stance) / (2 - stance);
  const target = blendTarget(shoe(r, anchor, toe), shoe(r, next, -7*DEG*run), ease(0, 1, v));
  const sweep = ease(0, 0.32, v) * ease(0.94, 0.32, v);
  const kick = run * (50 * sweep + 12 * Math.sin(Math.PI * v));
  target.rotation = quatMultiply(target.rotation, pitch(kick * DEG));
  target.position[1] += scaleOf(r) * run * (0.168 * sweep + 0.055 * Math.sin(Math.PI * v));
  return { ...target, bend: -toe*ease(0.35, 0, v) };
}

const relaxed = score(0);

/** The arm drive and opposite pelvis twist share the continuous gait phase.
 * Each ankle tracks the same point during load, including the downhill step. */
export function jogging(r: RigInstance, g: Ground, t: Travel, stride: Stride): Pose {
  const run = ease(0, 2.5, t.speed);
  const swing = Math.cos(Math.PI * (stride.phase + 0.14)) * run;
  const pulse = Math.cos(Math.PI * 2 * (stride.phase - 0.25)) * run;
  const row = relaxed.slice();
  row.splice(0, 10, 98, 3+4*run, 2.5*swing, 6*swing, 3+4*run, -2*swing, -12*swing, -5-6*run, 0, 4*swing);
  for (const s of SIDES) {
    const f = swing * hand(s);
    row.splice(s === 'r' ? 24 : 33, 9, 5*f, 1, -6+37*f, 10, -8-6*f, 22+63*run+15*f, 15, 3, 0);
  }
  const pose = poseAt(0, row);
  const heading = yaw(t.yaw);
  const k = scaleOf(r);
  const right = boot(r, g, t, stride, 'r'), left = boot(r, g, t, stride, 'l');
  const foot = { r: right, l: left };
  const x = t.x, z = t.z;
  const floor = g.height(x,z);
  const pelvis = offset(t, -0.013*swing*k, -0.039*k*run);
  pelvis[1] = floor + r.measurements.pelvisHeight - k * (0.015 + 0.039*run + 0.034*pulse);
  const hip = r.measurements.pelvisHeight - r.measurements.legLength;
  const leg = r.measurements.legLength - r.restWorld[12*JOINT_INDEX['foot.r'] + 10];
  for (const s of SIDES) {
    const u = footPhase(stride.phase, s);
    const load = u < stance ? 1 : Math.max(ease(stance+0.18, stance, u), ease(1.82, 2, u));
    if (load <= 0) continue;
    const [fx, fy, fz] = foot[s].position;
    const dist = Math.hypot(fx-pelvis[0], fz-pelvis[2]);
    const high = fy + hip + Math.sqrt(Math.max(0, (leg-0.012)**2 - dist**2));
    pelvis[1] = mix(pelvis[1], Math.min(pelvis[1], high), load);
  }
  pose.root = { rotation: heading, position: minus(pelvis, [0,r.measurements.pelvisHeight,0]) };
  const world = worldJoints(pose, r);
  for (const s of SIDES) {
    projectLimb(pose, r, world, `leg.${s}`, foot[s], yaw(t.yaw + hand(s)*0.095));
    pose.local.set(pitch(foot[s].bend), 4*JOINT_INDEX[`toe.${s}`]);
  }
  return pose;
}
