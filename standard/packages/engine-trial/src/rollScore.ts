/**
 * The courier's forward dodge. Channels in degrees, lengths in metres except the
 * height control (centimetres, to condition the offline solver). No imported motion.
 */
import {
  centreOfMass, JOINT_INDEX, localRotation, quatFromAxisAngle, quatMultiply,
  restPose, rigFor, sampleCurve, type Curve, type JointName, type Pose, type Quat, type Vec3,
} from '@pof-std/engine-motion';

export const COURIER = {
  height: 1.75, headScale: 1.08, pelvisHeight: 0.975, legLength: 0.93, armLength: 0.596,
  shoulderWidth: 0.378, hipWidth: 0.181, handLength: 0.204, handBreadth: 0.098, footLength: 0.286,
  chestGirth: 0.946, waistGirth: 0.762, hipGirth: 0.938,
} as const;
export const rig = rigFor(COURIER);
export const LAST = 100;
export const SIDES = ['r', 'l'] as const;
export type Side = typeof SIDES[number];
export const DEG = Math.PI / 180;
const X = (a: number) => quatFromAxisAngle([1, 0, 0], a * DEG);
const Y = (a: number) => quatFromAxisAngle([0, 1, 0], a * DEG);
const Z = (a: number) => quatFromAxisAngle([0, 0, 1], a * DEG);
const mul = quatMultiply;

function track(rows: number[][]): (t: number) => number[] {
  const curve: Curve = { keys: rows.map(([t, ...value]) => ({ t, value, kind: 'through' })) };
  return t => sampleCurve(curve, t);
}

// The root follows the mass centre, leaving the pelvis free to orbit it.
// Shoulder-roll reference for the head turn, tucked heel and staggered recovery:
// Australian Parkour Association, Parkour Techniques and Movements, pp. 10-12.
const travel = track([
  [0, -1.458, 0.000], [8, -0.992, 0.012], [16, -0.525, 0.017],
  [25, 0, -0.009], [33, 0.480, -0.020], [41, 1.037, -0.012],
  [49, 1.610, 0.005], [57, 2.155, 0.016], [65, 2.663, 0.008],
  [75, 3.258, -0.008], [84, 3.783, 0.013], [91, 4.191, 0.016], [100, 4.716, -0.007],
]);
export function course(t: number): Vec3 {
  const [z, x] = travel(t);
  return [x, 0, z];
}

// COM height, pitch, bank, turn, spine curl, side bend, twist, neck nod, tilt, gaze.
const trunk = track([
  [0, 101, 6, 1,-4,  6, 1, 9,-10, 0,-4],
  [5, 102, 5, 0,-6,  6, 0,12, -9, 0,-5],
  [12, 96, 7,-3,-4,  6, 3, 8,-11,-1,-3],
  [17, 97, 7,-1, 1,  7, 0,-2,-12, 1, 1],
  [23,101, 6, 1, 6,  9,-1,-13,-10, 0,6],
  [27, 93,12, 3, 6, 13,-3,-11,-11, 0,5],
  [32, 76,30, 2, 4, 22,-2, -1,-15, 0,0],
  [36, 67,51, 2, 3, 27,-1,  9,-10, 2,-2],
  [40, 60,77, 3, 2, 35, 3, 18, 12, 7, 2],
  [44, 51,112,-2, 1, 54, 7,  9, 37,23,13],
  [47, 42,144,-8,-2, 68, 9,-12, 45,32,19],
  [50, 32,176,-7, 0, 74, 8,-22, 45,29,16],
  [53, 26,211,-3, 9, 73, 4,-17, 42,15, 9],
  [56, 25,247, 3,17, 68, 1,-10, 39, 3, 0],
  [59, 29,281, 7,17, 60, 2,-14, 33,-2,-5],
  [63, 39,317, 4,10, 54, 0,-12, 16, 0, 1],
  [67, 59,345, 2, 4, 44,-5, -4,-12, 3, 0],
  [71, 79,361, 2,-1, 32,-4,  7,-20, 1,-4],
  [76, 94,371,-1,-7, 13, 0, 15,-16, 0,-7],
  [80,100,369,-3,-6,  6, 2, 11,-12,-1,-5],
  [87, 96,367,-2,-2,  5, 2,  3,-11, 0,-1],
  [94,101,366, 1, 6,  6,-2,-12,-10, 1, 6],
  [100,100,367,3, 5,  5,-3,-10,-10, 1,5],
]);

// Hip flexion, lateral sweep, knee direction, knee bend, ankle flexion, eversion and toe bend.
const rightLeg = track([
  [0, 0,0, 3, 28,-14,0,-34], [5, 8,0, 4, 68,-14,0,-18],
  [11,39,0, 4, 97,-12,0, 0], [17,64,1, 5, 83, -5,0, 0],
  [22,62,1, 5, 49,  5,0, 0], [27,53,1, 4, 33,  0,0, 0],
  [32,78,3, 8, 77, 20,0,-7], [37,69,3,10, 56,  5,0,-42],
  [41,52,4,10, 35,-18,0,-18], [45,59,7, 9, 55,-22,0,-2],
  [49,89,10, 9, 88,-14,0, 0], [53,120,14,9,119,-12,0,0],
  [56,114,11,7,110,-6,0, 0], [60,82,5, 6,107, 12,0, 0],
  [64,96, 5, 6,130, 17,0, 0], [68,91, 3, 8,105,22,0,-5],
  [72,58, 2, 5, 69, 14,0,-23], [76,13,0, 3, 32, -4,0,-40],
  [81, 5, 0, 3, 65,-16,0,-19], [87,40,0, 3, 95,-10,0,0],
  [93,64, 1, 4, 75, -4,0, 0], [100,47,0, 4,31, 1,0,0],
]);
const leftLeg = track([
  [0,65, 0, 4, 74, -3,0, 0], [5,50, 1, 4, 38, 3,0,0],
  [9,40, 1, 4, 28, -2,0, 0], [14,34, 1, 5, 40,13,0,-1],
  [20, 1, 0, 4, 25,-10,0,-36], [25, 8, 1, 5,75,-18,0,-21],
  [31,57, 2, 6,115,-20,0, 0], [36,83,4, 7,125,-14,0,0],
  [41,78, 4, 4,105,-19,0, 0], [46,89, 8,10,110,-18,0,0],
  [50,114,11,12,131,-13,0,0], [54,129,15,15,145,-8,0,0],
  [58,125,18,19,149,-4,0,0], [62,106,14,22,146,5,0,-13],
  [66,91, 9,15,144, 9,0,-32], [70,84, 4,11,135,0,0,-28],
  [76,75, 2, 5,101,-3,0, -4], [81,54,1,4,41,2,0,0],
  [85,39, 0, 4, 30, 0,0,0], [90,27,0,4,35,11,0,-7],
  [95, 1, 0, 3, 26,-9,0,-33], [100,5,0,3,63,-17,0,-15],
]);

// Shoulder reach and lift, arm sweep, flare, upper twist, elbow flex, pronation,
// wrist extension and radial deviation. Arms trail one another into and out of the dive.
const rightArm = track([
  [0, 4,0, 20, 9,-16,82, 16, 4, 0], [7, 5,1, 25, 8,-20,88, 14, 0, 2],
  [15, 0,0,-12,10,-10,75, 12, 4, 0], [23,-5,2,-44,14, -4,69, 10, 6,-2],
  [28, 1,3,-23,18, -8,52, 23,10,-1], [34, 9,4, 61,19,-18,31, 47,19, 3],
  [38,12,5, 91,13,-24,36, 61,46, 2], [41,14,8,103,10,-37,58, 67,61, 2],
  [44,13,16,112,5,-56,78, 61,51, 1], [47,6,21, 95,-4,-59,91,39,24,-3],
  [51, 7,8, 58, 2,-30,105,15, 6, 0], [56, 8,5, 37,14,-21,94,15,7,0],
  [61,10,4, 44,20,-15,73,28, 4, 0], [66, 9,2, 48,22,-16,53,33,6,-3],
  [71, 6,1, 25,15,-18,67, 20, 5, 0], [78, 5,1, 26,10,-20,89,14,0,1],
  [86, 2,0,  4, 8,-14,82, 14, 4, 0], [95,-6,1,-42,13,-6,67,10,6,-2],
  [100,-4,0,-34,11,-7,70,12,5,-1],
]);
const leftArm = track([
  [0,-5,1,-42,14,-6,67,10,6,-2], [7,-4,0,-33,12,-7,70,12,5,-1],
  [14, 4,0, 11, 9,-16,83,17, 3, 0], [23, 5,1, 27,8,-20,86,14,0,0],
  [28, 6,1, 30,11,-17,69,24, 6, 0], [34, 9,5, 62,14,-17,39,53,24,4],
  [39,11,6, 96,12,-22,39,65,58, 1], [43,12,9,115,13,-34,66,69,60,2],
  [46,10,8,110,18,-41,87,53,39,0], [50,6,5,70,22,-27,97,28,17,0],
  [55, 6,3, 35,28,-19,95,16, 5, 0], [61,6,2,34,33,-12,65,19,4,0],
  [66, 3,0, 13,36,-10,54,22, 5, 0], [72,-6,0,-39,26,-5,53,13,6,0],
  [78,-5,1,-43,13,-6,67,10, 6,-2], [86, 1,0,-5,10,-13,79,16,4,0],
  [95, 5,1, 27, 8,-20,88,14,0,1], [100,4,0,18,9,-14,82,15,4,1],
]);

export function score(t: number): number[] {
  return [...trunk(t), ...rightLeg(t), ...leftLeg(t), ...rightArm(t), ...leftArm(t)];
}

export const legBase = (s: Side) => s === 'r' ? 10 : 17;
export const armBase = (s: Side) => s === 'r' ? 24 : 33;
const spread = track([[0, 0.19], [25, 0.19], [34, 0.68], [38, 1], [45, 1], [50, 0.5], [56, 0.29], [65, 0.74], [77, 0.23], [100, 0.19]]);
const rest = restPose(rig);
export function poseAt(t: number, row: readonly number[]): Pose {
  const local = rest.local.slice();
  const set = (j: JointName, q: Quat) => local.set(q, 4 * JOINT_INDEX[j]);
  const rotate = (j: JointName, a: number, b = 0, c = 0) => set(j, localRotation(rig, j, [a, b, c]));
  const [height, pitch, bank, turn, curl, bend, twist, nod, tilt, gaze] = row;
  // Put the unwrapped revolution at the pelvis pivot. The object axis stays
  // parallel to the street, so its translation does not swing a metre in the air.
  set('pelvis', mul(X(pitch), mul(Z(bank), Y(turn))));
  rotate('spine1', 0.37 * curl, bend * 0.30, twist * 0.19);
  rotate('spine2', 0.36 * curl, bend * 0.38, twist * 0.37);
  rotate('chest', 0.27 * curl, bend * 0.32, twist * 0.44);
  rotate('neck', nod * 0.68, tilt * 0.78, gaze * 0.6);
  rotate('head', nod * 0.32, tilt * 0.22, gaze * 0.4);
  const open = Math.min(1, spread(t)[0]);
  for (const s of SIDES) {
    const sign = s === 'r' ? -1 : 1;
    const [flex, lateral, yaw, knee, ankle, roll, toe] = row.slice(legBase(s), legBase(s) + 7);
    // Knee azimuth comes before flexion so the knee can pass outside the ribs.
    set(`thigh.${s}`, mul(Y(sign * yaw), mul(X(-flex), Z(sign * lateral))));
    rotate(`shin.${s}`, knee);
    rotate(`foot.${s}`, ankle, roll);
    rotate(`toe.${s}`, toe);
    const [reach, lift, swing, flare, twistArm, elbow, pronation, wrist, radial] = row.slice(armBase(s));
    rotate(`clavicle.${s}`, reach, lift);
    const neutral = localRotation(rig, `upperarm.${s}`, [0, 0, 0]);
    set(`upperarm.${s}`, mul(neutral, mul(X(-swing), mul(Z(sign * flare), Y(sign * twistArm / 2)))));
    rotate(`upperarm.twist.${s}`, 0, 0, twistArm / 2);
    rotate(`forearm.${s}`, elbow);
    rotate(`forearm.twist.${s}`, 0, 0, -pronation);
    rotate(`hand.${s}`, -wrist, radial);
    let i = 0;
    for (const f of ['index', 'middle', 'ring', 'pinky'] as const) {
      const curve = (1 - open) * (1 + i * 0.12);
      rotate(`${f}1.${s}`, 32 * curve, [10, 1, 7, 17][i] * open);
      rotate(`${f}2.${s}`, 47 * curve);
      rotate(`${f}3.${s}`, 23 * curve);
      i++;
    }
    rotate(`thumb1.${s}`, 15 - 33 * open, 23 - 36 * open, 29 * (1 - open));
    rotate(`thumb2.${s}`, 23 * (1 - open));
    rotate(`thumb3.${s}`, 21 * (1 - open));
  }
  const pose: Pose = { root: { position: [0, 0, 0], rotation: [0, 0, 0, 1] }, local };
  const centre = centreOfMass(pose, rig);
  const [x, , z] = course(t);
  pose.root.position = [x - centre[0], height / 100 - centre[1], z - centre[2]];
  return pose;
}
