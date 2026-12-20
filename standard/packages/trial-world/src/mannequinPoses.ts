/**
 * The mill worker's skeleton and poses (Task 11 rulings 3 and 4). A pose is a small table of joint angles; forward
 * kinematics on the skeleton turns it into one rotation and translation per segment in the figure's frame (metres, +y
 * up, the figure faces +z, its left is +x, the soles on y = 0). Scale is always 1, so two poses differ only in segment
 * transforms. The figure is set on the ground after the kinematics: the root is raised or lowered so the lower boot's
 * sole touches y = 0.
 *
 * Joint angles are `[flex, abduct, twist]` in degrees. For a limb (hanging down in the rest pose) flex moves its far
 * end forward (a knee bends with negative flex, a boot's toe rises with positive), abduct moves it away from the body,
 * twist turns it about its own axis (positive turns its front outward). For the spine (pelvis, chest, head) flex bends
 * forward, abduct leans toward the figure's left, twist turns to the left. The rotation is twist first, then flex,
 * then abduct, each about the parent's axes after the ones before.
 *
 * The sack is the one attachment: in `stand` it stands on the ground at the right foot, in `carry` it lies across the
 * right shoulder, carried by the chest, the right hand holding its front, the body leaning left to balance it and the
 * left foot forward.
 */
import { rotateByQuat } from '@pof-std/engine-cook';
import { mannequin, SEGMENTS, type Segment } from './mannequin.ts';

type Vec3 = [number, number, number];
type Quat = [number, number, number, number];
type Body = Exclude<Segment, 'sack'>;

/** Each segment's parent and where its joint sits in the parent's frame (the pelvis's in the figure's). */
export const SKELETON: Record<Body, { parent: Body | 'root'; at: Vec3; kind: 'spine' | 'left' | 'right' }> = {
  pelvis: { parent: 'root', at: [0, 0.93, 0], kind: 'spine' },
  chest: { parent: 'pelvis', at: [0, 0.13, 0], kind: 'spine' },
  head: { parent: 'chest', at: [0, 0.43, -0.01], kind: 'spine' },
  'upper-arm-l': { parent: 'chest', at: [0.175, 0.36, -0.01], kind: 'left' },
  'forearm-l': { parent: 'upper-arm-l', at: [0, -0.29, 0], kind: 'left' },
  'upper-arm-r': { parent: 'chest', at: [-0.175, 0.36, -0.01], kind: 'right' },
  'forearm-r': { parent: 'upper-arm-r', at: [0, -0.29, 0], kind: 'right' },
  'thigh-l': { parent: 'pelvis', at: [0.09, 0, 0], kind: 'left' },
  'shin-l': { parent: 'thigh-l', at: [0, -0.43, 0], kind: 'left' },
  'boot-l': { parent: 'shin-l', at: [0, -0.41, 0], kind: 'left' },
  'thigh-r': { parent: 'pelvis', at: [-0.09, 0, 0], kind: 'right' },
  'shin-r': { parent: 'thigh-r', at: [0, -0.43, 0], kind: 'right' },
  'boot-r': { parent: 'shin-r', at: [0, -0.41, 0], kind: 'right' },
};

export interface Pose {
  joints: Partial<Record<Body, [number, number, number]>>;
  /** The sack: carried by a segment (in its frame) or standing on the ground (in the figure's frame); `turn` is x, y, z degrees. */
  sack: { on: Body | 'ground'; at: Vec3; turn: [number, number, number] };
}

export const POSES = {
  stand: {
    joints: {
      chest: [2, 0, 0], head: [-2, 0, 0],
      'upper-arm-l': [-12, 38, -70], 'forearm-l': [100, 0, 0],
      'upper-arm-r': [4, 7, 0], 'forearm-r': [12, 0, 0],
      'thigh-l': [0, 4, 0], 'boot-l': [0, -4, 8],
      'thigh-r': [0, 4, 0], 'boot-r': [0, -4, 8],
    },
    sack: { on: 'ground', at: [-0.38, 0, 0.16], turn: [0, 25, 0] },
  },
  carry: {
    joints: {
      chest: [5, 11, 0], head: [-3, 12, 0],
      'upper-arm-r': [55, 48, 0], 'forearm-r': [126, 0, 0],
      'upper-arm-l': [-8, 14, 0], 'forearm-l': [18, 0, 0],
      'thigh-l': [20, 3, 0], 'shin-l': [-10, 0, 0], 'boot-l': [-10, -3, 0],
      'thigh-r': [-10, 3, 0], 'shin-r': [-12, 0, 0], 'boot-r': [22, -3, 0],
    },
    sack: { on: 'chest', at: [-0.3, 0.49, -0.3], turn: [90, 0, -18] },
  },
} satisfies Record<string, Pose>;
export type PoseName = keyof typeof POSES;

const axisQuat = (axis: 0 | 1 | 2, degrees: number): Quat => {
  const h = (degrees * Math.PI) / 360;
  const q: Quat = [0, 0, 0, Math.cos(h)];
  q[axis] = Math.sin(h);
  return q;
};
export function quatMul(a: readonly number[], b: readonly number[]): Quat {
  const [ax, ay, az, aw] = a, [bx, by, bz, bw] = b;
  return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
}

/** A joint's rotation from its pose angles (see the header). */
function jointQuat(kind: 'spine' | 'left' | 'right', [flex, abduct, twist]: [number, number, number]): Quat {
  if (kind === 'spine') return quatMul(axisQuat(2, -abduct), quatMul(axisQuat(0, flex), axisQuat(1, twist)));
  const side = kind === 'left' ? 1 : -1;
  return quatMul(axisQuat(2, side * abduct), quatMul(axisQuat(0, -flex), axisQuat(1, side * twist)));
}

export interface SegmentTransform { segment: Segment; t: Vec3; r: Quat }

/** The lowest y a mesh reaches under a transform. */
function lowestOf(positions: Float32Array, t: Vec3, r: Quat): number {
  let low = Infinity;
  for (let i = 0; i < positions.length; i += 3) low = Math.min(low, rotateByQuat(r, positions[i], positions[i + 1], positions[i + 2])[1] + t[1]);
  return low;
}

const memo = new Map<PoseName, SegmentTransform[]>();

/** Every segment's transform in the figure's frame, in `SEGMENTS` order. */
export function posedSegments(name: PoseName): SegmentTransform[] {
  const hit = memo.get(name);
  if (hit) return hit;
  const pose: Pose = POSES[name];
  const world = new Map<Body, { t: Vec3; r: Quat }>();
  const solve = (s: Body): { t: Vec3; r: Quat } => {
    const known = world.get(s);
    if (known) return known;
    const j = SKELETON[s];
    const parent = j.parent === 'root' ? { t: [0, 0, 0] as Vec3, r: [0, 0, 0, 1] as Quat } : solve(j.parent);
    const o = rotateByQuat(parent.r, ...j.at);
    const out = { t: [parent.t[0] + o[0], parent.t[1] + o[1], parent.t[2] + o[2]] as Vec3, r: quatMul(parent.r, jointQuat(j.kind, pose.joints[s] ?? [0, 0, 0])) };
    world.set(s, out);
    return out;
  };
  for (const s of SEGMENTS) if (s !== 'sack') solve(s);
  // On the ground: the lower boot's sole at y = 0.
  const bootPositions = (s: Segment): Float32Array => mannequin().segments.find((q) => q.name === s)!.positions;
  const drop = Math.min(lowestOf(bootPositions('boot-l'), world.get('boot-l')!.t, world.get('boot-l')!.r), lowestOf(bootPositions('boot-r'), world.get('boot-r')!.t, world.get('boot-r')!.r));
  for (const v of world.values()) v.t = [v.t[0], v.t[1] - drop, v.t[2]];
  const turn = quatMul(axisQuat(1, pose.sack.turn[1]), quatMul(axisQuat(0, pose.sack.turn[0]), axisQuat(2, pose.sack.turn[2])));
  let sack: { t: Vec3; r: Quat };
  if (pose.sack.on === 'ground') sack = { t: pose.sack.at, r: turn };
  else {
    const p = world.get(pose.sack.on)!;
    const o = rotateByQuat(p.r, ...pose.sack.at);
    sack = { t: [p.t[0] + o[0], p.t[1] + o[1], p.t[2] + o[2]], r: quatMul(p.r, turn) };
  }
  const out = SEGMENTS.map((segment): SegmentTransform => (segment === 'sack' ? { segment, ...sack } : { segment, ...world.get(segment)! }));
  memo.set(name, out);
  return out;
}
