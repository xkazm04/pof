/**
 * The pose and forward kinematics: a pose's joint transforms in the character's object space and the skinning palette.
 *
 * Object space is the root joint's frame: the character faces +Z, its left is +X, its soles rest on y = 0 at rest.
 * `Pose.root` places that space in the world, and the renderer applies it as the actor's row transform, so neither
 * `worldTransforms` nor `palette` includes it.
 */
import { affineCompose, affineMultiply, quatSlerp, type Quat, type Vec3 } from './quat.ts';
import { HUMANOID_RIG, JOINT_INDEX, JOINT_NAMES, localRotation, REST_ANGLES, type JointName, type RigInstance } from './rig.ts';

/** A rigid placement: the rotation, then the translation. */
export interface Transform {
  position: Vec3;
  rotation: Quat;
}

/**
 * A pose: per joint in rig order, 4 floats (a unit quaternion `[x, y, z, w]`), the joint's local rotation in its
 * parent's frame. Joint translations are not posed: every joint keeps its rest translation from `rigFor`, so a body's
 * proportions cannot drift. Only the root moves, and its placement in the world is `root`. The root's own slot in
 * `local` must be the identity (or its negation) and is refused otherwise: the root's orientation is `root.rotation`,
 * never two places at once.
 */
export interface Pose {
  root: Transform;
  local: Float32Array;
}

const JOINTS = JOINT_NAMES.length;
/** Each joint's parent's index in rig order; the root, which has none, gets 0 and is never posed through it. */
const PARENT_INDEX: Int32Array = Int32Array.from(HUMANOID_RIG.joints, (j) => (j.parent === null ? 0 : JOINT_INDEX[j.parent]));

/**
 * The joints that deform the skin, in rig order: every joint but `root`. Entry `i` of a palette belongs to
 * `DEFORMING_JOINTS[i]`, so a skinned vertex names rig joint `i + 1` as palette index `i`.
 */
export const DEFORMING_JOINTS: readonly JointName[] = Object.freeze(JOINT_NAMES.slice(1));

/** The rest (bind) pose: every joint at its rest rotation (`REST_ANGLES`, the A-pose), the root at the origin. */
export function restPose(r: RigInstance): Pose {
  const local = new Float32Array(JOINTS * 4);
  local.set([0, 0, 0, 1], 0);
  for (let i = 1; i < JOINTS; i++) {
    const name = JOINT_NAMES[i];
    local.set(localRotation(r, name, REST_ANGLES[name] ?? [0, 0, 0]), i * 4);
  }
  return { root: { position: [0, 0, 0], rotation: [0, 0, 0, 1] }, local };
}

function checkPose(p: Pose): void {
  if (p.local.length !== JOINTS * 4) throw new RangeError(`pose: local holds ${p.local.length} floats, not 4 for each of the rig's ${JOINTS} joints`);
  const l = p.local;
  // The identity or its negation (the same rotation); anything else would be a root rotation silently ignored.
  if (!(l[0] === 0 && l[1] === 0 && l[2] === 0 && Math.abs(l[3]) === 1)) {
    throw new RangeError(`pose: the root's slot in local is [${l[0]}, ${l[1]}, ${l[2]}, ${l[3]}], not the identity; the root's rotation belongs in pose.root`);
  }
}

function checkOut(out: Float32Array, floats: number, what: string): void {
  if (out.length !== floats) throw new RangeError(`${what}: the output array holds ${out.length} floats, not ${floats}`);
}

/** Float64 working space for the object-space transforms, reused across calls so a tick allocates nothing. */
const objectScratch = new Float64Array(JOINTS * 12);
const localScratch = new Float64Array(12);

/**
 * Forward kinematics into `objectScratch` (float64, 12 floats per joint): each joint's posed local rotation with its
 * rest translation, times its parent's transform. Parents come before children in rig order, so one pass suffices.
 */
function objectSpace(p: Pose, r: RigInstance): Float64Array {
  checkPose(p);
  const w = objectScratch;
  w.fill(0, 0, 12);
  w[0] = 1;
  w[4] = 1;
  w[8] = 1;
  const q: Quat = [0, 0, 0, 1];
  const t: Vec3 = [0, 0, 0];
  for (let i = 1; i < JOINTS; i++) {
    const o = i * 12;
    q[0] = p.local[i * 4];
    q[1] = p.local[i * 4 + 1];
    q[2] = p.local[i * 4 + 2];
    q[3] = p.local[i * 4 + 3];
    t[0] = r.restLocal[o + 9];
    t[1] = r.restLocal[o + 10];
    t[2] = r.restLocal[o + 11];
    affineCompose(localScratch, 0, q, t);
    affineMultiply(w, o, w, PARENT_INDEX[i] * 12, localScratch, 0);
  }
  return w;
}

/**
 * Every joint's transform in the character's object space, 12 floats per joint in rig order (a 4x3 affine, as
 * quat.ts packs it); the root's entry is the identity. Written into `out` when given (it must hold 12 floats per
 * joint), so a caller that keeps one array allocates nothing per tick.
 */
export function worldTransforms(p: Pose, r: RigInstance, out?: Float32Array): Float32Array {
  const dst = out ?? new Float32Array(JOINTS * 12);
  checkOut(dst, JOINTS * 12, 'worldTransforms');
  dst.set(objectSpace(p, r));
  return dst;
}

/**
 * The skinning palette: per deforming joint (`DEFORMING_JOINTS`, rig order without the root), 12 floats, the joint's
 * object-space transform times its inverse bind. The packing is the render boundary's (engine-render3d's
 * `src/skinning.ts`: a 3 x 4 affine, column-major, the rotation's three columns then the translation) and must stay
 * identical to it; this package does not import engine-render3d, so the two are kept equal by hand. The rest pose's
 * palette is the identity. Written into `out` when given (12 floats per deforming joint).
 */
export function palette(p: Pose, r: RigInstance, out?: Float32Array): Float32Array {
  const floats = DEFORMING_JOINTS.length * 12;
  const dst = out ?? new Float32Array(floats);
  checkOut(dst, floats, 'palette');
  const w = objectSpace(p, r);
  for (let i = 1; i < JOINTS; i++) affineMultiply(dst, (i - 1) * 12, w, i * 12, r.inverseBind, i * 12);
  return dst;
}

/**
 * The pose `w` of the way from `a` to `b`: each joint's rotation by short-arc slerp (so `q` and `-q`, the same
 * rotation, blend without a spin), the root's position linearly and its rotation by slerp.
 */
export function blendPoses(a: Pose, b: Pose, w: number): Pose {
  checkPose(a);
  checkPose(b);
  if (!(w >= 0 && w <= 1)) throw new RangeError(`blendPoses: the weight ${w} lies outside 0..1`);
  if (w === 0 || w === 1) {
    const from = w === 0 ? a : b;
    return { root: { position: [...from.root.position], rotation: [...from.root.rotation] }, local: from.local.slice() };
  }
  const local = new Float32Array(JOINTS * 4);
  for (let i = 0; i < JOINTS; i++) {
    const o = i * 4;
    const qa: Quat = [a.local[o], a.local[o + 1], a.local[o + 2], a.local[o + 3]];
    const qb: Quat = [b.local[o], b.local[o + 1], b.local[o + 2], b.local[o + 3]];
    local.set(quatSlerp(qa, qb, w), o);
  }
  const pa = a.root.position;
  const pb = b.root.position;
  return {
    root: {
      position: [pa[0] + (pb[0] - pa[0]) * w, pa[1] + (pb[1] - pa[1]) * w, pa[2] + (pb[2] - pa[2]) * w],
      rotation: quatSlerp(a.root.rotation, b.root.rotation, w),
    },
    local,
  };
}
