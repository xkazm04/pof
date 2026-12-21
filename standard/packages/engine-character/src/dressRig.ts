/**
 * A garment can extend a humanoid palette with a few computed frames. The original joints keep
 * their slots. A helper uses the same inverse-bind rule, weights and GPU path as any other bone.
 */
import {
  affineCompose, affineInvert, affineMultiply, affineTransformPoint, DEFORMING_JOINTS,
  jointPosition, jointRotation, JOINT_INDEX, palette, quatConjugate, quatFromAxisAngle,
  quatMultiply, quatRotate, quatSlerp, restPose, worldJoints,
  type JointName, type Pose, type Quat, type RigInstance, type Vec3, type WorldJoints,
} from '@pof-std/engine-motion';

export type Side = 'l' | 'r';
export const sides = ['l','r'] as const;
export const slot = (joint: JointName) => JOINT_INDEX[joint] - 1;
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0]+b[0], a[1]+b[1], a[2]+b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
export const scale = (a: Vec3, f: number): Vec3 => [a[0]*f, a[1]*f, a[2]*f];
export const mix = (a: Vec3, b: Vec3, f: number): Vec3 => add(a, scale(sub(b,a), f));
export const dot = (a: Vec3, b: Vec3) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 =>
  [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
export const unit = (a: Vec3): Vec3 => {
  const size = Math.hypot(...a);
  if (!(size > 1e-12)) throw new RangeError('Degenerate surface direction');
  return scale(a, 1 / size);
};
export const rad = Math.PI / 180;
export const TAU = Math.PI * 2;
export const clamp = (x: number) => Math.max(0, Math.min(1, x));
export const ramp = (a: number, b: number, x: number) => {
  const t = clamp((x-a)/(b-a));
  return t*t*(3-2*t);
};
export const round = (x: number, power: number) => Math.sign(x) * Math.pow(Math.abs(x), power);

export interface DressState {
  hair?: number;
  hairTip?: number;
  bag?: number;
  blink?: number;
  /** Iris travel in mm. Positive X is toward the actor's left. */
  focus?: [number,number];
  /** Expression weights in [0,1]. */
  furrow?: number;
  pressLips?: number;
}

export type Frame = { p: Vec3; q: Quat };
export type Helper = (w: WorldJoints, state: DressState) => Frame;

interface Bone {
  name: string;
  frame: Helper;
  inverse: Float64Array;
}

export const inFrame = (f: Frame, p: Vec3) => add(f.p, quatRotate(f.q, p));

export class DressRig {
  readonly rig: RigInstance;
  readonly rest: WorldJoints;
  readonly extra: Bone[] = [];

  constructor(rig: RigInstance) {
    this.rig = rig;
    this.rest = worldJoints(restPose(rig), rig);
  }

  at(j: JointName, x = 0, y = 0, z = 0): Vec3 {
    return affineTransformPoint(this.rig.restWorld, 12 * JOINT_INDEX[j], [x, y, z]);
  }

  local(j: JointName, p: Vec3): Vec3 {
    return affineTransformPoint(this.rig.inverseBind, 12 * JOINT_INDEX[j], p);
  }

  helper(name: string, frame: Helper): number {
    const bind = frame(this.rest, {});
    const rest = new Float64Array(12), inverse = new Float64Array(12);
    affineCompose(rest, 0, bind.q, bind.p);
    affineInvert(inverse, 0, rest, 0);
    const index = DEFORMING_JOINTS.length + this.extra.length;
    if (index >= 256 || this.extra.some(b => b.name === name)) throw new RangeError('Invalid helper ' + name);
    this.extra.push({ name, frame, inverse });
    return index;
  }

  /** A point on a bend follows a fraction of the swing, sharing a pivot with the distal bone. */
  bend(name: string, proximal: JointName, distal: JointName, factor: number): number {
    return this.helper(name, w => ({
      p: jointPosition(w, distal),
      q: quatSlerp(jointRotation(w, proximal), jointRotation(w, distal), factor),
    }));
  }

  /**
   * Half bend with a little room for the back of the knee or the inside of the elbow.
   * Deep flexion would send the two inner surfaces through each other. Move their
   * support frames apart along the bisector as the available space closes.
   */
  hinge(name: string, parent: JointName, child: JointName, side: number, clearance: number, recess = 0): number {
    return this.helper(name, w => {
      const qa = jointRotation(w, parent), qb = jointRotation(w, child);
      const q = quatSlerp(qa, qb, 0.5);
      const cos = Math.abs(quatMultiply(quatConjugate(qa), qb)[3]);
      const amount = ramp(0.82, 0.23, cos);
      return { p: add(jointPosition(w, child), quatRotate(q, [0, side * clearance * amount, -recess * amount])), q };
    });
  }

  accessory(name: string, parent: JointName, pivot: Vec3, axis: Vec3, angle: (state: DressState, joints: WorldJoints) => number): number {
    const offset = this.local(parent, pivot);
    return this.helper(name, (w, state) => {
      const q = jointRotation(w, parent);
      return {
        p: add(jointPosition(w, parent), quatRotate(q, offset)),
        q: quatMultiply(q, quatFromAxisAngle(axis, rad * angle(state,w))),
      };
    });
  }

  skin(pose: Pose, state: DressState = {}): Float32Array {
    const base = palette(pose, this.rig);
    const result = new Float32Array(base.length + this.extra.length * 12);
    result.set(base);
    // Keep scene placement out of the palette. The executor applies it to the whole row.
    const joints = worldJoints({ local: pose.local, root: { position: [0,0,0], rotation: [0,0,0,1] } }, this.rig);
    const current = new Float64Array(12);
    this.extra.forEach((bone, i) => {
      const f = bone.frame(joints, state);
      affineCompose(current, 0, f.q, f.p);
      affineMultiply(result, base.length + i*12, current, 0, bone.inverse, 0);
    });
    return result;
  }
}
