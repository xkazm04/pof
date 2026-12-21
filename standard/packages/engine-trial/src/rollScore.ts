/**
 * The courier's forward dodge. Channels in degrees, lengths in metres except the
 * height control (centimetres, to condition the offline solver). No imported motion.
 */
import {
  centreOfMass, JOINT_INDEX, localRotation, quatFromAxisAngle, quatMultiply,
  restPose, rigFor, sampleCurve, type Curve, type JointName, type Pose, type Quat, type Vec3,
} from '@pof-std/engine-motion';

import { liftSpline } from './rollLift.ts';
import { COURIER } from '@pof-std/engine-character';
export { COURIER };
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

// Integral of a smoothstep in frame units. Push from the plant to first
// hand contact, conserve speed in the dive, shed it on the back and catch.
// Both forward speed and acceleration match at every boundary.
function impulse(t: number, a: number, b: number): number {
  const u = (t-a)/(b-a);
  return (b-a) * (u<=0 ? 0 : u>=1 ? u-0.5 : u*u*u*(1-u*0.5));
}

function horizontal(t:number,pulse:typeof impulse,startX:number,startZ:number,units:number):Vec3 {
  // Each pulse spends a change in speed over one push. Keep the
  // horizontal velocity constant in flight. Push hardest on the planted
  // boot and spend most of the braking impulse on the back and catch.
  const x = startX - .251*pulse(t,8,19) + .271*pulse(t,27,38)
    + .020*pulse(t,39,43) - .317*pulse(t,50,60) + .194*pulse(t,60,67)
    + .069*pulse(t,65,75) - .239*pulse(t,83,96);
  const push = .537*pulse(t,27,34) + .106*pulse(t,33,39) + .102*pulse(t,37,39);
  const brake = .338*pulse(t,47,65) + .298*pulse(t,57,66) + .109*pulse(t,59,75);
  const z = startZ + push - brake;
  return [x/units,0,z/units];
}

export function course(t: number): Vec3 {
  return horizontal(t,impulse,t*.094,(t-25)*3.5,60);
}

function curvature(t:number,a:number,b:number) {
  const u = (t-a)/(b-a);
  return u<=0 || u>=1 ? 0 : 6*u*(1-u)/(b-a);
}

/** Twice differentiate the integrated pulses. One tick is 1/60 s. */
export function horizontalAcceleration(t:number):Vec3 {
  return horizontal(t,curvature,0,0,1/60);
}

// COM height, pitch, bank, turn, spine curl, side bend, twist, neck nod, tilt, gaze.
const trunk = track([
  [0, 99, 6, 1,-4,  6, 1, 9,-10, 0,-4],
  [4, 101, 5, 0,-6,  6, 0,12, -9, 0,-5],
  [12, 94, 7,-3,-4,  6, 3, 8,-11,-1,-3],
  [17, 96, 7,-1, 1,  7, 0,-2,-12, 1, 1],
  [23, 99, 6, 1, 6,  9,-1,-13,-10, 0,6],
  [27, 93,12, 3, 6, 13,-3,-11,-11, 0,5],
  [32, 76,30, 2, 4, 22,-2, -1,-15, 0,0],
  [36, 67,51, 2, 3, 27,-1,  9,-10, 2,-2],
  [40, 60,77, 3, 2, 35, 3, 18, 12, 7, 2],
  [44, 51,112,-2, 1, 54, 7,  9, 37,23,13],
  [47, 45,151,-8,-2, 68, 9,-12, 45,32,19],
  [50, 37,190,-7, 0, 74, 8,-22, 45,29,16],
  [53, 28,226,-3, 9, 73, 4,-17, 42,15, 9],
  [56, 26,258, 3,17, 68, 1,-10, 39, 3, 0],
  [59, 32,293, 7,17, 60, 2,-14, 33,-2,-5],
  [63, 48,337, 4,10, 41, 0,-12, 16, 0, 1],
  [67, 66,366, 2, 4, 35,-5, -4,-12, 3, 0],
  [71, 82,374, 2,-1, 24,-4,  7,-20, 1,-4],
  [76, 94,371,-1,-7, 13, 0, 15,-16, 0,-7],
  [80,101,369,-3,-6,  6, 2, 11,-12,-1,-5],
  [87, 94,367,-2,-2,  5, 2,  3,-11, 0,-1],
  [94, 98,366, 1, 6,  6,-2,-12,-10, 1, 6],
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
  [50,114,11,12,131,-13,0,0], [54,129,8,6,145,-8,0,0],
  [58,125,9,10,149,-4,0,0], [62,106,14,22,146,5,0,-13],
  [66,91, 9,15,144, 9,0,-32], [70,84, 4,11,135,0,0,-28],
  [76,75, 2, 5,101,-3,0, -4], [81,54,1,4,41,2,0,0],
  [85,39, 0, 4, 30, 0,0,0], [90,27,0,4,35,11,0,-7],
  [95, 1, 0, 3, 26,-9,0,-33], [100,5,0,3,63,-17,0,-15],
]);

// Shoulder reach and lift, arm sweep, flare, upper twist, elbow flex, pronation,
// wrist extension and radial deviation. Arms trail one another into and out of the dive.
const rightArm = track([
  [0, 4,0, 21, 9,-16,94, 16, 4, 0], [7, 5,1, 32, 8,-20,101, 14, 0, 2],
  [15, 0,0,-12,10,-10,75, 12, 4, 0], [23,-5,2,-44,14, -4,69, 10, 6,-2],
  [28, 1,3, 10,18, -8,52, 23,10,-1], [34, 9,4, 90,19,-18,31, 47,19, 3],
  [38,12,5, 91,13,-24,36, 61,46, 2], [41,14,8,103,10,-37,58, 67,61, 2],
  [44,13,16,112,5,-56,78, 61,51, 1], [47,6,21, 95,31,-13,82,39,24,-3],
  [51, 7,8, 58,30, -4,91,15, 6, 0], [56, 8,5, 37,25,-12,87,15,7,0],
  [61,10,4, 44,20,-15,73,28, 4, 0], [66, 9,2, 48,22,-16,53,33,6,-3],
  [71, 6,1, 25,15,-18,67, 20, 5, 0], [78, 5,1, 32,10,-20,102,14,0,1],
  [86, 2,0,  4, 8,-14,82, 14, 4, 0], [95,-6,1,-42,13,-6,67,10,6,-2],
  [100,-4,0,-34,11,-7,70,12,5,-1],
]);
const leftArm = track([
  [0,-5,1,-42,14,-6,67,10,6,-2], [7,-4,0,-33,12,-7,70,12,5,-1],
  [14, 4,0, 11, 9,-16,83,17, 3, 0], [23, 5,1, 32,8,-20,100,14,0,0],
  [28, 6,1, 30,11,-17,69,24, 6, 0], [34, 9,5, 62,14,-17,39,53,24,4],
  [39,11,6, 96,12,-22,39,65,58, 1], [43,12,9,115,13,-34,66,69,60,2],
  [46,10,8,110,38,-14,87,53,39,0], [50,6,5,70,36, -4,91,28,17,0],
  [55, 6,3, 35,34,-8,95,16, 5, 0], [61,6,2,34,33,-12,65,19,4,0],
  [66, 3,0, 13,36,-10,54,22, 5, 0], [72,-6,0,-39,26,-5,53,13,6,0],
  [78,-5,1,-43,13,-6,67,10, 6,-2], [86, 1,0,-5,10,-13,79,16,4,0],
  [95, 5,1, 32, 8,-20,100,14,0,1], [100,4,0,19,9,-14,91,15,4,1],
]);

export function score(t: number): number[] {
  return [...trunk(t), ...rightLeg(t), ...leftLeg(t), ...rightArm(t), ...leftArm(t)];
}

export const legBase = (s: Side) => s === 'r' ? 10 : 17;
export const armBase = (s: Side) => s === 'r' ? 24 : 33;
// The right hand takes weight first. Fan the fingers ahead of contact,
// then curl the index and thumb onto the floor as the wrist turns out.
const spread = track([
  [0,0.07,0],[22,0.07,0],[28,0.18,0],[32,0.48,0],[35,0.87,0],
  [38,1,0],[39,1,0.14],[41,1,0.89],[43,1,1],[45,1,0.73],[48,0.68,0],
  [54,0,0],
]);
// Keep the trailing hand long as the wrist turns. Let the fingers fall
// in after the wrist, then reach out again for balance on the way up.
const relaxLeft = track([
  [0,1],[46,1],[49,.88],[53,.8],[55,.745],[59,.5],[61,.5],
  [66,.74],[73,.32],[81,.07],[100,.07],
]);
const relaxRight = track([
  [0,1],[45,1],[48,.84],[51,.62],[55,.42],[58,.41],
  [65,.74],[72,.32],[80,.07],[100,.07],
]);
// Clamp the overshoot at full extension and after release. Zero tangent
// at the limit gives a continuous speed where fingers meet the plane.
const unloaded = (x: number) => x>0.08 ? x : Math.max(0,x)**2*(0.16-x)/0.08**2;
const rest = restPose(rig);
export function poseAt(t: number, row: readonly number[]): Pose {
  const local = rest.local.slice();
  const set = (j: JointName, q: Quat) => local.set(q, 4 * JOINT_INDEX[j]);
  const rotate = (j: JointName, a: number, b = 0, c = 0) => set(j, localRotation(rig, j, [a, b, c]));
  const [height, pitch, bank, turn, curl, bend, twist, nod, tilt, gaze] = row;
  // Put the unwrapped revolution at the pelvis pivot. The object axis stays
  // parallel to the street, so its translation does not swing a metre in the air.
  set('pelvis', spin(pitch,bank,turn));
  rotate('spine1', 0.37 * curl, bend * 0.30, twist * 0.19);
  rotate('spine2', 0.36 * curl, bend * 0.38, twist * 0.37);
  rotate('chest', 0.27 * curl, bend * 0.32, twist * 0.44);
  rotate('neck', nod * 0.68, tilt * 0.78, gaze * 0.6);
  rotate('head', nod * 0.32, tilt * 0.22, gaze * 0.4);
  for (const s of SIDES) {
    const sign = s === 'r' ? -1 : 1;
    const [flex, lateral, yaw, knee, ankle, roll, toe] = row.slice(legBase(s), legBase(s) + 7);
    // Knee azimuth comes before flexion so the knee can pass outside the ribs.
    set(`thigh.${s}`, thighSwing(sign,flex,lateral,yaw));
    rotate(`shin.${s}`, knee);
    rotate(`foot.${s}`, ankle, roll);
    rotate(`toe.${s}`, toe);
    const [reach, lift, swing, flare, twistArm, elbow, pronation, wrist, radial] = row.slice(armBase(s));
    rotate(`clavicle.${s}`, reach, lift);
    const neutral = localRotation(rig, `upperarm.${s}`, [0, 0, 0]);
    set(`upperarm.${s}`, mul(neutral, armSwing(sign,swing,flare,twistArm)));
    rotate(`upperarm.twist.${s}`, 0, 0, twistArm / 2);
    rotate(`forearm.${s}`, elbow);
    rotate(`forearm.twist.${s}`, 0, 0, -pronation);
    rotate(`hand.${s}`, -wrist, radial);
    const phase = s==='r' ? t : t-1;
    const [fan,load] = spread(phase);
    const extension = phase<45 ? fan : (s==='r' ? relaxRight : relaxLeft)(t)[0];
    const open = 1-unloaded(1-extension);
    const pressure = unloaded(load);
    let i = 0;
    for (const f of ['index', 'middle', 'ring', 'pinky'] as const) {
      const curve = (1 - open) * (1 + i * 0.12);
      rotate(`${f}1.${s}`, 36 * curve + [6, 2.5, 0.75, 0][i] * pressure, [10, 1, 7, 17][i] * open);
      rotate(`${f}2.${s}`, 52 * curve);
      rotate(`${f}3.${s}`, 26 * curve);
      i++;
    }
    rotate(`thumb1.${s}`, 18 - 36 * open + 4 * pressure, 28 - 41 * open + 9 * pressure, 33 * (1 - open));
    rotate(`thumb2.${s}`, 23 * (1 - open));
    rotate(`thumb3.${s}`, 21 * (1 - open));
  }
  const pose: Pose = { root: { position: [0, 0, 0], rotation: [0, 0, 0, 1] }, local };
  const centre = centreOfMass(pose, rig);
  const [x, , z] = course(t);
  pose.root.position = [x - centre[0], height / 100 - centre[1], z - centre[2]];
  return pose;
}

/** Hermite tangent offsets in degrees per tick for the three landings.
 * The hands can be steady at both keys while the next half-frame rides
 * the much larger velocity from the dive. Fit the wrist and fingertips
 * to the chord between keys at 1/4, 1/2 and 3/4, then soften the leading
 * wrist as the fingers take pressure. Apply the same idea at the boot.
 * These are action data in the channel order used by poseAt. */
function landingTangents(rows:number[][]) {
  const delta = rows.map(r=>r.map(()=>0));
  const add = (from:number,start:number,keys:number[][]) => {
    keys.forEach((v,i)=>v.forEach((a,k)=>delta[from+i][start+k]+=a));
  };
  add(27,legBase('r'),[
    [0.064, 0.008, 0.005, 0, 1.461, -0.002, 0],
    [0.075, 0.006, 0.005, 0, -0.518, 0.001, 0],
    [0.045, 0.003, 0.003, 0, -0.19, 0, 0],
    [0.025, 0, 0, 0, -0.128, 0, 0],
    [-0.227, 0.001, 0.001, 0, 0.19, 0, 0],
    [-0.038, -0.002, -0.002, 0, 0.03, 0, 0],
  ]);
  add(39,armBase('r'),[
    [-1.755, -3.983, -1.512, -4.651, 0, 0.627, -0.004, -0.719, 0.156],
    [0.179, 0.495, -0.139, 0.388, 0, 0.118, 0.001, 0.943, 0.506],
    [0.178, 0.06, -0.065, 0.326, 0, 0.225, -0.01, 0.808, 0.257],
    [0.598, 0.555, 0.166, 0.954, 0, 0.17, 0.017, 0.008, -0.447],
    [-0.713, -1.902, 5.399, 0.96, 0, -0.328, -0.025, -3.328, -2.465],
  ]);
  add(40,armBase('l'),[
    [-1.112, -6.66, -3.037, -6.163, 0, 0.641, 0.004, 0.391, 0.425],
    [0.634, 0.408, 0.582, 0.575, 0, 0.032, -0.002, 0.172, 0.758],
    [0.211, 0.231, 0.184, 0.264, 0, 0.052, 0.008, 0.114, 0.276],
    [0.051, 0.032, 0.246, -0.047, 0, 0.118, 0.016, -0.127, 0.377],
    [0.674, 0.227, 0.384, -0.001, 0, 0.052, 0.001, -0.517, 0.439],
    [-2.99, 0.652, 1.491, -0.128, 0, 0.041, 0.039, 0.216, -0.633],
  ]);

  // At these near-flat extrema, bound the through tangent on both
  // sides by the shorter secant. Keep the angular velocity continuous.
  function limit(channel:number,from:number,to:number) {
    for (let i=from;i<=to;i++) {
      const a = rows[i][channel]-rows[i-1][channel];
      const b = rows[i+1][channel]-rows[i][channel];
      const v = (a+b)/2;
      const bound = 2.5*Math.min(Math.abs(a),Math.abs(b));
      const safe = a*b<=0 ? 0 : Math.sign(v)*Math.min(Math.abs(v),bound);
      delta[i][channel] += safe-v;
    }
  }
  limit(legBase('r')+3,31,32);
  limit(legBase('r')+6,29,31);
  limit(legBase('l')+3,51,53);
  limit(armBase('r')+4,40,43);
  limit(armBase('r')+4,58,59);
  limit(armBase('l')+4,60,61);
  return delta;
}

/** Interpolate the fitted angles before posing. A half-speed showing or a
 * high-rate audit therefore samples the same continuous path as the film. */
export function playback(rows: number[][]) {
  const curve: Curve = { keys: rows.map((value,t)=>({ t, value, kind:'through' })) };
  const lift = liftSpline(rows.map(row=>row[0]));
  const delta = rows.length===LAST+1 ? landingTangents(rows) : undefined;
  const controls = (t: number) => {
    if (Number.isInteger(t) && rows[t]) return rows[t];
    const row = sampleCurve(curve,t);
    const i = Math.floor(t), u = t-i;
    if (delta && i>=0 && i+1<rows.length) {
      // The two cubic Hermite velocity basis functions vanish at both keys.
      for (let j=1;j<row.length;j++) row[j] += u*(1-u)*((1-u)*delta[i][j]-u*delta[i+1][j]);
    }
    row[0] = lift.height(t);
    return row;
  };
  const pose = (t: number) => poseAt(t,controls(t));
  return { controls, pose, loads:lift.loads };
}

/** Rotations whose swing depends on more than one rapidly moving channel.
 * A constant premultiplication (the arm's neutral rotation) cancels from
 * the distance, so the pair constraint only needs the moving factors. */
const spin = (pitch: number,bank: number,turn: number) => mul(X(pitch),mul(Z(bank),Y(turn)));
const armSwing = (sign: number,swing: number,flare: number,twist: number) =>
  mul(X(-swing),mul(Z(sign*flare),Y(sign*twist/2)));
const thighSwing = (sign: number,flex: number,lateral: number,yaw: number) =>
  mul(Y(sign*yaw),mul(X(-flex),Z(sign*lateral)));

export function fastRotations(row: readonly number[]) {
  const values = [spin(row[1],row[2],row[3])];
  for (const s of SIDES) {
    const sign = s==='r' ? -1 : 1;
    const i = armBase(s), k = legBase(s);
    values.push(armSwing(sign,row[i+2],row[i+3],row[i+4]),thighSwing(sign,row[k],row[k+1],row[k+2]));
  }
  return values;
}
