/**
 * Contact projection in the courier's authored bend plane. The general
 * swivel search can switch between different feasible poles. In a fast
 * tuck we instead transport the current plane to the new contact and
 * report the miss if the chain is too short. Angles here are radians.
 */
import {
  CHAINS, JOINT_INDEX, jointPosition, jointRotation, quatConjugate, quatFromAxisAngle,
  quatFromTo, quatMultiply, quatRotate, quatSlerp, type Chain, type JointName,
  type Pose, type Quat, type RigInstance, type Vec3, type WorldJoints,
} from '@pof-std/engine-motion';

export interface Target {
  position: Vec3;
  rotation: Quat;
}

export const plus = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const times = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 =>
  [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export function ease(a: number, b: number, t: number) {
  const x = clamp((t - a) / (b - a), 0, 1);
  return x * x * (3 - 2 * x);
}

export const pitch = (rad: number) => quatFromAxisAngle([1, 0, 0], rad);
export const yaw = (rad: number) => quatFromAxisAngle([0, 1, 0], rad);
export const bank = (rad: number) => quatFromAxisAngle([0, 0, 1], rad);
const mul = quatMultiply, inv = quatConjugate;

export function local(pose: Pose, joint: JointName): Quat {
  const i = JOINT_INDEX[joint] * 4, q = pose.local;
  return [q[i], q[i+1], q[i+2], q[i+3]];
}

export function setLocal(pose: Pose, joint: JointName, q: Quat) {
  pose.local.set(q, JOINT_INDEX[joint] * 4);
}

export function at(world: WorldJoints, joint: JointName): Target {
  return { position: jointPosition(world, joint), rotation: jointRotation(world, joint) };
}

export function blendTarget(a: Target, b: Target, t: number): Target {
  return { position: mix3(a.position, b.position, t), rotation: quatSlerp(a.rotation, b.rotation, t) };
}

/** A straight chain has no defined pole. Limit extension a few millimetres
 * short of that singularity. Both Poof limb chains point down their local Y. */
export function links(
  upper: number, lower: number, delta: Vec3, frame: Quat, arm: boolean, softness = 0.07,
) {
  const distance = Math.hypot(...delta);
  const c = (distance * distance - upper * upper - lower * lower) / (2 * upper * lower);
  // A hard change at the limit of travel can snap a hinge back
  // as the target moves back in range. Match the first derivative over
  // the last few millimetres and keep a small bend during push-off or a reach.
  const width = Math.max(1e-6,softness);
  const excess = Math.max(0,width-Math.abs(0.97-c));
  const reachLimit = Math.min(c,0.97)-excess*excess/(4*width);
  const angle = Math.acos(Math.max(reachLimit,Math.cos((arm ? 151 : 156) * Math.PI / 180)));
  const hinge = pitch(arm ? -angle : angle);
  const reach = quatRotate(frame, plus([0, -upper, 0], quatRotate(hinge, [0, -lower, 0])));
  const span = Math.hypot(...reach);
  const swing = distance > 1e-8 ? quatFromTo(times(reach, 1 / span), times(delta, 1 / distance)) : [0, 0, 0, 1] as Quat;
  return { rotation: mul(swing, frame), hinge, miss: distance - span };
}

export function lengthOf(rig: RigInstance, child: JointName) {
  const i = JOINT_INDEX[child] * 12 + 9;
  return Math.hypot(rig.restLocal[i], rig.restLocal[i+1], rig.restLocal[i+2]);
}

/** Write one independent chain of a fresh pose, keeping the effector's
 * world rotation and both twist channels. The same FK snapshot serves
 * all four chains as long as their parents are unchanged. */
export function projectLimb(
  pose: Pose, rig: RigInstance, world: WorldJoints, chain: Chain, target: Target, plane?: Quat, softness?: number,
): number {
  const { upper, twist, middle, end } = CHAINS[chain];
  const side = chain.endsWith('l') ? 'l' : 'r';
  const base = jointRotation(world, twist ?? upper);
  const delta = minus(target.position, jointPosition(world, upper));
  const fore: JointName = `forearm.twist.${side}`;
  const a = lengthOf(rig, middle) + (twist ? lengthOf(rig, twist) : 0);
  const b = lengthOf(rig, end) + (twist ? lengthOf(rig, fore) : 0);
  const { rotation, hinge, miss } = links(a, b, delta, plane ?? base, !!twist, softness);
  const parent = jointRotation(world, twist ? `clavicle.${side}` : 'pelvis');
  const top = twist ? mul(rotation, inv(local(pose, twist))) : rotation;
  const bottom = twist ? mul(mul(rotation, hinge), local(pose, fore)) : mul(rotation, hinge);
  setLocal(pose, upper, mul(inv(parent), top));
  setLocal(pose, middle, hinge);
  setLocal(pose, end, mul(inv(bottom), target.rotation));
  return miss;
}
