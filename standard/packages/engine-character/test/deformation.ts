/**
 * Test helpers for the body's deformation checks: poses built only through `localRotation` with anatomical angles,
 * CPU linear blend skinning through the boundary's arithmetic (engine-render3d's `skinPositions`), and the measures
 * the deformation tests state (inverted triangles, cone volume about a joint, the area of a ring of vertices).
 */
import { skinDirections, skinPositions } from '@pof-std/engine-render3d';
import {
  DEFORMING_JOINTS,
  HUMANOID_RIG,
  JOINT_INDEX,
  REST_ANGLES,
  localRotation,
  palette,
  restPose,
  worldTransforms,
  type AnatomicalAngles,
  type JointName,
  type Pose,
  type RigInstance,
  type Vec3,
} from '@pof-std/engine-motion';
import { foldedTriangles, type SkinArithmetic, type SkinnedMesh } from '../src/index.ts';

/** The rest (A-) pose with the given joints set to anatomical angles from the neutral pose. */
export function poseWith(rig: RigInstance, angles: Partial<Record<JointName, AnatomicalAngles>>): Pose {
  const p = restPose(rig);
  for (const [joint, a] of Object.entries(angles) as [JointName, AnatomicalAngles][]) {
    p.local.set(localRotation(rig, joint, a ?? REST_ANGLES[joint] ?? [0, 0, 0]), JOINT_INDEX[joint] * 4);
  }
  return p;
}

/** The mesh's positions skinned on the CPU under the pose (object space; the root's placement is not applied). */
export function skinned(mesh: SkinnedMesh, rig: RigInstance, pose: Pose): Float64Array {
  const out = new Float64Array(mesh.positions.length);
  skinPositions(mesh.positions, mesh.joints, mesh.weights, palette(pose, rig), out);
  return out;
}

/** A joint's position in object space under the pose. */
export function jointAt(rig: RigInstance, pose: Pose, joint: JointName): Vec3 {
  const w = worldTransforms(pose, rig);
  const o = JOINT_INDEX[joint] * 12;
  return [w[o + 9], w[o + 10], w[o + 11]];
}

const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The triangles the pose folds over (engine-character's `foldedTriangles` with the boundary's skinning sums). */
export function invertedTriangles(mesh: SkinnedMesh, rig: RigInstance, pose: Pose, triangles: Iterable<number>): number[] {
  return foldedTriangles(mesh, palette(pose, rig), SKIN, triangles);
}

/** The boundary's skinning arithmetic, for the checks. */
export const SKIN: SkinArithmetic = { positions: skinPositions, directions: skinDirections };

/**
 * The signed volume of the cones from `apex` to the given triangles (the divergence theorem's sum over an open
 * surface): for the skin round a joint with the apex at the joint centre, the volume of flesh about the joint. A rigid
 * turn about the apex keeps it; a collapsing crease loses it, and a fold counts negative.
 */
export function coneVolume(positions: ArrayLike<number>, indices: ArrayLike<number>, triangles: Iterable<number>, apex: Vec3): number {
  let v = 0;
  for (const t of triangles) {
    const p = [0, 1, 2].map((k): Vec3 => {
      const i = indices[t * 3 + k] * 3;
      return [positions[i] - apex[0], positions[i + 1] - apex[1], positions[i + 2] - apex[2]];
    });
    v += dot(p[0], cross(p[1], p[2])) / 6;
  }
  return v;
}

/** The area of the closed polygon through the vertices in order (the length of its vector area). */
export function loopArea(positions: ArrayLike<number>, loop: readonly number[]): number {
  const s: Vec3 = [0, 0, 0];
  for (let k = 0; k < loop.length; k++) {
    const a = loop[k] * 3;
    const b = loop[(k + 1) % loop.length] * 3;
    const c = cross([positions[a], positions[a + 1], positions[a + 2]], [positions[b], positions[b + 1], positions[b + 2]]);
    s[0] += c[0];
    s[1] += c[1];
    s[2] += c[2];
  }
  return Math.hypot(s[0], s[1], s[2]) / 2;
}

/** The triangles whose three vertices all carry one of the labels. */
export function trianglesLabelled(mesh: SkinnedMesh, labels: readonly number[]): number[] {
  const want = new Set(labels);
  const out: number[] = [];
  for (let t = 0; t < mesh.indices.length / 3; t++) {
    if ([0, 1, 2].every((k) => want.has(mesh.labels[mesh.indices[t * 3 + k]]))) out.push(t);
  }
  return out;
}

/**
 * The triangles a pose of the given joints can move: those with a corner influenced by one of them or by a joint below
 * them. Every other triangle keeps the identity palette, so it cannot fold; checking only these is exact and fast.
 */
export function trianglesMovedBy(mesh: SkinnedMesh, joints: readonly JointName[]): number[] {
  const moved = new Set<JointName>(joints);
  for (const j of HUMANOID_RIG.joints) if (j.parent !== null && moved.has(j.parent)) moved.add(j.name);
  const slots = new Set([...moved].map((j) => DEFORMING_JOINTS.indexOf(j)));
  const out: number[] = [];
  for (let t = 0; t < mesh.indices.length / 3; t++) {
    let hit = false;
    for (let k = 0; k < 3 && !hit; k++) {
      const v = mesh.indices[t * 3 + k];
      for (let i = 0; i < 4; i++) if (mesh.weights[v * 4 + i] > 0 && slots.has(mesh.joints[v * 4 + i])) hit = true;
    }
    if (hit) out.push(t);
  }
  return out;
}
