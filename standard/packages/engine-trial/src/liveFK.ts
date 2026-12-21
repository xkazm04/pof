import {
  HUMANOID_RIG, JOINT_INDEX, JOINT_NAMES, quatNormalize,
  type Pose, type RigInstance, type WorldJoints,
} from '@pof-std/engine-motion';

const parents = HUMANOID_RIG.joints.map(j => j.parent === null ? -1 : JOINT_INDEX[j.parent]);

export function workspace(): WorldJoints {
  return {
    positions:new Float64Array(3*JOINT_NAMES.length),
    rotations:new Float64Array(4*JOINT_NAMES.length),
  };
}

/** The same transform convention as worldJoints. Keep the parent and
 * its child in registers while composing, with no tuples per joint.
 * Inputs are finite unit rotations from the pose builder. */
export function forward(pose: Pose, r: RigInstance, out = workspace()): WorldJoints {
  const p = out.positions, q = out.rotations;
  p.set(pose.root.position);
  q.set(quatNormalize(pose.root.rotation));
  const l = pose.local, rest = r.restLocal;
  for (let i=1;i<parents.length;i++) {
    const parent = parents[i], j = 4*parent;
    const x = q[j], y = q[j+1], z = q[j+2], w = q[j+3];
    const o = 12*i;
    const a = rest[o+9], b = rest[o+10], c = rest[o+11];
    const u = y*c-z*b, v = z*a-x*c, s = x*b-y*a;
    p[3*i] = p[3*parent]+(a+2*(w*u+y*s-z*v));
    p[3*i+1] = p[3*parent+1]+(b+2*(w*v+z*u-x*s));
    p[3*i+2] = p[3*parent+2]+(c+2*(w*s+x*v-y*u));
    const k = 4*i;
    const i0 = l[k], i1 = l[k+1], i2 = l[k+2], i3 = l[k+3];
    const rx = w*i0+x*i3+y*i2-z*i1;
    const ry = w*i1-x*i2+y*i3+z*i0;
    const rz = w*i2+x*i1-y*i0+z*i3;
    const rw = w*i3-x*i0-y*i1-z*i2;
    const inv = 1/Math.sqrt(rx*rx+ry*ry+rz*rz+rw*rw);
    q[k] = rx*inv;
    q[k+1] = ry*inv;
    q[k+2] = rz*inv;
    q[k+3] = rw*inv;
  }
  return out;
}
