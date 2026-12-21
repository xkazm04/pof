import {
  attachmentPosition, fitTrajectory, GRAVITY, JOINT_NAMES, jointPosition, jointRotation, quatRotate, worldJoints,
  type DifferenceLimit, type FitStep, type JointName, type Vec3, type WorldJoints,
} from '@pof-std/engine-motion';
import { armBase, COURIER, course, fastRotations, LAST, legBase, poseAt, rig, score, SIDES, type Side } from './rollScore.ts';
import { settleLift } from './rollLift.ts';
import { floorFit } from './rollSurface.ts';
import { point, separations, wardrobeClearance } from './rollClearance.ts';

export interface Contact {
  part: string;
  from: number;
  to: number;
}

export const contacts: Contact[] = [
  { part: 'foot.r', from: 27, to: 38 },
  { part: 'palm.r', from: 39, to: 43 },
  { part: 'palm.l', from: 40, to: 45 },
  { part: 'blade.r', from: 47, to: 49 },
  { part: 'back.upper', from: 50, to: 51 },
  { part: 'back.middle', from: 52, to: 53 },
  { part: 'back.lower', from: 54, to: 55 },
  { part: 'seat.l', from: 56, to: 59 },
  { part: 'foot.r', from: 60, to: 75 },
  { part: 'foot.l', from: 63, to: 66 },
];

export interface Plant {
  side: Side;
  start: number;
  lift: number;
  end: number;
  x: number;
  z: number;
  settle?: number;
  yaw?: number;
}

/** Heel lock and forefoot pivot. X and Z denote the ankle with the sole flat. */
export const plants: Plant[] = [
  { side: 'r', start: -10, lift: -3, end: 1, x: -0.09, z: -1.84 },
  { side: 'l', start: 8, lift: 15, end: 20, x: 0.091, z: -0.78 },
  { side: 'r', start: 27, lift: 33, end: 38, x: -0.121, z: 0.335 },
  { side: 'r', start: 60, lift: 68, end: 75, x: -0.135, z: 2.819, settle: 62, yaw: -5 },
  { side: 'l', start: 63, lift: 62, end: 66, x: 0.185, z: 2.411, yaw: 16 },
  { side: 'l', start: 82, lift: 89, end: 95, x: 0.098, z: 3.893 },
  { side: 'r', start: 101, lift: 108, end: 113, x: -0.088, z: 5.017 },
];

const plus = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const between = (t: number, a: number, b: number) => t >= a && t <= b;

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

const legTolerance = [11, 5, 6, 12, 9, 5, 14];
const armTolerance = [6, 6, 13, 14, 17, 16, 21, 17, 7];
const poseTolerance = [
  2.8, 6, 5, 7, 7, 6, 8, 8, 9, 11,
  ...legTolerance, ...legTolerance, ...armTolerance, ...armTolerance,
];
const legAcc = [1.4, 0.72, 0.8, 2.0, 1.5, 1, 2.6];
const armAcc = [0.85, 0.85, 1.7, 1.2, 1.5, 1.8, 1.9, 1.7, 1.1];
const acceleration = [
  0.24, 0.72, 0.60, 0.75, 0.92, 0.79, 0.98, 1.4, 1.2, 1.5,
  ...legAcc, ...legAcc, ...armAcc, ...armAcc,
];

export const dressedContacts: Contact[] = [
  { part: 'foot.r', from: 27, to: 38 },
  { part: 'palm.r', from: 39, to: 43 },
  { part: 'palm.l', from: 40, to: 45 },
  { part: 'guard.r', from: 47, to: 47 },
  { part: 'blade.r', from: 48, to: 49 },
  { part: 'back.upper', from: 50, to: 51 },
  { part: 'back.middle', from: 52, to: 53 },
  { part: 'back.lower', from: 54, to: 54 },
  { part: 'seat.l', from: 55, to: 59 },
  { part: 'foot.r', from: 60, to: 75 },
  { part: 'foot.l', from: 63, to: 66 },
];

// Recovery guides sampled at 60 Hz. Pitch is measured down from level
// from tick 55. From 57 the guard height and trailing wrist limit are
// in metres, relative to the floor and to the forward path respectively.
// Left wrist in the frame translating with the courier. Keep one
// shallow sweep around the knee as the right hand rises into guard.
const sweep = [
  [0.400,0.19,-0.096],[0.404,0.25,-0.142],[0.398,0.302,-0.160],
  [0.391,0.339,-0.156],[0.377,0.37,-0.131],[0.367,0.394,-0.087],
  [0.364,0.41,-0.031],[0.386,0.42,0.030],[0.402,0.421,0.10],
  [0.412,0.42,0.168],[0.402,0.405,0.221],[0.392,0.385,0.262],
  [0.406,0.362,0.281],[0.420,0.34,0.282],[0.432,0.33,0.249],
  [0.438,0.32,0.202],[0.429,0.32,0.15],[0.416,0.33,0.10],
  [0.40,0.36,0.05],[0.39,0.40,-0.01],[0.38,0.45,-0.07],
];
// Right wrist sweeps outside the lead knee, then closes into guard.
const lead = [
  [-0.20,0.22,-0.23],[-0.23,0.29,-0.28],[-0.26,0.37,-0.30],
  [-0.28,0.45,-0.29],[-0.30,0.53,-0.24],[-0.31,0.59,-0.18],
  [-0.31,0.64,-0.10],[-0.31,0.68,-0.02],[-0.30,0.71,0.06],
  [-0.29,0.73,0.14],[-0.28,0.74,0.21],[-0.27,0.74,0.28],
  [-0.25,0.72,0.35],[-0.23,0.69,0.41],[-0.22,0.66,0.46],
  [-0.21,0.64,0.50],[-0.21,0.63,0.53],[-0.22,0.63,0.54],
];
const chinDown = [5,6,8,10,11,12,13,15,16,16,15,14,13,12,10,8,7,6,5];
const guardHeight = [0.74,0.75,0.73,0.70,0.68,0.67,0.66,0.66,0.67,0.69,0.72,0.75,0.78,0.82,0.87,0.92,0.97];
const trailLimit = [0.21,0.18,0.14,0.12,0.11,0.10,0.08,0.04,-0.01,-0.07,-0.13,-0.19,-0.24,-0.28,-0.30,-0.31,-0.32];

function fitDress(t: number, row: readonly number[], y: Record<string,number>, precision: number,
  fit: (err:number,tolerance:number)=>void) {
  const lower = (gap: number, margin: number, tol: number) => fit(Math.min(0,gap-margin),tol*precision);
  const ceiling = (value: number, upper: number, tol: number) => fit(Math.max(0,value-upper),tol*precision);
  for (const [part,gap] of Object.entries(y)) {
    if (part==='head') lower(gap,0.047,0.00145);
    else if (part==='tail') lower(gap,0.027,0.0011);
    else if (part==='neck') lower(gap,0.013,0.0014);
    else if (part.startsWith('fingers')) lower(gap,0.0040,0.00051);
    else if (part==='leg' || part==='cap.l' || part==='other' || part==='front') lower(gap,0.012,0.002);
    else if (part==='seat.r' || part==='blade.l') lower(gap,0.018,0.0018);
    else lower(gap,0.0012,0.00067);
  }
  for (const s of SIDES) {
    const k = legBase(s);
    ceiling(row[k+3],149.2,0.19);
    ceiling(row[k+4],19.65,0.19);
    ceiling(row[k+5],14.5,0.21);
  }
  ceiling(row[7],43.9,0.23);
  for (const c of dressedContacts) {
    if (between(t,c.from,c.to)) {
      const release = c.part.startsWith('palm') && t===c.to;
      fit(y[c.part]-(release ? 0.006 : 0.002),0.0017*precision);
      // The soft seat and belt have very different radii. Keep pressure
      // on that last part of the arc as the heel comes round.
      if (c.part==='seat.l' || c.part.startsWith('back.') || c.part==='blade.r') ceiling(y[c.part],0.0036,0.00040);
    }
  }
  if (between(t,47,49)) lower(y['blade.l']-y['blade.r'],0.10,0.005);
  if (between(t,55,59)) lower(y['seat.r']-y['seat.l'],0.03,0.003);
}

function objective(t: number, row: readonly number[], source: readonly number[], precision: number,
  floor?: ReturnType<typeof floorFit>): number[] {
  const pose = poseAt(t, row);
  const world = worldJoints(pose, rig);
  const balls = probes(world);
  const dressed = floor?.(pose,t);
  const y = dressed?.gap ?? heights(balls);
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
    // Keep an armhole open past the ribs, with another two degrees for
    // the bag strap on the right. Only the dressed pass needs this.
    if (dressed) fit(Math.min(0,flare-(s==='r' ? 18 : 16)),0.62);
    limit(twistArm, -73, 79, 1.2);
    limit(elbow, 8, 146, 1.2);
    limit(pronation, -78, 82, 1.4);
    limit(wrist, -62, 72, 1.6);
    limit(radial, -27, 21, 1.1);
  }

  if (dressed) {
    if (t<=27 || t>=76) {
      // Pump the arms in opposition, a little higher at the front
      // of the stride. Release the guide as the hands open for the dive.
      const stride = Math.cos((t-(t<36 ? 3.5 : 77.5))*Math.PI/19);
      const ease = 1+0.38*Math.max(0, t<36 ? t-21 : 80-t)**2;
      for (const s of SIDES) {
        const sign = s==='r' ? -1 : 1;
        const swing = -sign*stride, w = jointPosition(world,`hand.${s}`);
        fit(sign*w[0]-0.226+0.045*swing,0.038*ease);
        fit(w[1]-row[0]*0.01-0.058-0.151*swing-0.055*swing*swing,0.035*ease);
        fit(w[2]-course(t)[2]-0.062-0.313*swing,0.036*ease);
        fit(row[armBase(s)+5]-87-13*swing,5.2*ease);
      }
    }
    if (between(t,17,37)) {
      // Sit into the lead step before the shoulders tip past level.
      const compress = Math.sin((t-17)*Math.PI/20)**2;
      const dip = Math.sin((Math.max(0,t-24))*Math.PI/16)**2;
      fit(row[0]-source[0]+5.0*compress,0.83);
      fit(Math.min(0,row[13]-26-41*dip),3.7);
    }
    if (between(t,30,50)) {
      // Preserve the inside of the elbow and space behind the raised
      // shoulder. Leave the cross-body strap room to follow the clavicle.
      fit(Math.max(0,row[29]-134.5),0.29);
      fit(Math.max(0,row[34]-29),0.28);
      fit(Math.min(0,row[33]+9),0.39);
      fit(Math.min(0,row[34]+8),0.36);
    }
    if (between(t,26,38)) {
      // The guard side reaches down first. Let daylight show between
      // the wrists during the gather, even in a strict side silhouette.
      const lead = jointPosition(world,'hand.r'), away = jointPosition(world,'hand.l');
      const separation = 0.123-0.007*Math.max(0,t-32);
      const ease = 1+0.25*Math.max(0,30-t)**2;
      fit(Math.min(0,away[1]-lead[1]-separation),0.026*ease);
      fit(Math.min(0,away[2]-lead[2]-0.080),0.037*ease);
    }
    // The trunk takes the stride while the eyes hold the horizon. Let
    // the chin lead the exit, ahead of the chest and the next step.
    const nod = row[1]+row[4]+row[7]-(t>50 ? 360 : 0);
    if (t<=25 || t>=74) {
      const step = t<=25 ? t-5 : t-79;
      fit(nod-5+1.6*Math.cos(Math.PI*step/9),1.9);
      fit(row[1]+row[4]-(t>50 ? 360 : 0)-14,3.8);
      const forward = quatRotate(jointRotation(world,'head'),[0,0,1]);
      fit(forward[0],0.081);
    }
    if (between(t,55,73)) {
      fit(nod-chinDown[t-55],2.3);
      const forward = quatRotate(jointRotation(world,'head'),[0,0,1]);
      fit(forward[0],0.063);
    }
    // Hold the lead shoulder back while the crown goes past the wrists.
    if (between(t,39,45)) {
      const dome = point(world,'head',0,.06,-.018);
      const near = jointPosition(world,'upperarm.r');
      const far = jointPosition(world,'upperarm.l');
      const elbow = jointPosition(world,'forearm.l');
      const target = [97,100,100,89,51,-40,-97][t-39];
      fit(dome[2]-near[2]-target/1000,.010);
      fit(Math.min(0,dome[2]-far[2]-target/1000),.012);
      fit(Math.min(0,dome[2]-elbow[2]-[60,80,127,158,138,63,-7][t-39]/1000),.011);
    }
    if (between(t,47,64)) {
      const [x,y,z] = lead[t-47];
      const hand = jointPosition(world,'hand.r');
      fit(hand[0]-x,0.035);
      fit(hand[1]-y,0.019);
      fit(hand[2]-course(t)[2]-z,0.022);
    }
    if (between(t,48,68)) {
      // Let the hand trail the elbow on release, then soften the wrist.
      const bend = 4 + 30*Math.exp(-((t-47)**2)/24) + .47*(65-t);
      fit(row[40]-bend,3.8);
      fit(Math.min(0,row[39]-29),6.5);
      const [x,y,z] = sweep[t-48];
      const hand = jointPosition(world,'hand.l');
      fit(hand[0]-x,0.029);
      fit(hand[1]-y,0.012);
      fit(hand[2]-course(t)[2]-z,0.018);
    }
    if (between(t,57,73)) {
      // Draw the left hand back as the right comes up into a guard.
      const k = t-57;
      const right = jointPosition(world,'hand.r'), left = jointPosition(world,'hand.l');
      fit(right[1]-guardHeight[k],0.048);
      fit(Math.min(0,right[2]-course(t)[2]-0.29),0.052);
      fit(row[29]-82,9);
      fit(Math.max(0,left[2]-course(t)[2]-trailLimit[k]),0.049);
    }
    // Leave the upswing for the heel catch and push from both feet.
    if (between(t,54,70)) {
      const centre = [27,27.5,28.5,29.8,31.2,32.9,35,37.9,41.5,45.8,50.3,55,59.5,63.9,68.1,72.1,75.9];
      fit(row[0]-centre[t-54],.43);
    }
    if (between(t,61,68)) {
      const slack = Math.max(0,62-t,t-66);
      const tol = 0.0014*precision + 0.0025*slack**3;
      fit(dressed.toe[0]-0.18,tol);
      fit(dressed.toe[2]-2.59,tol);
      if (t===62) fit(Math.min(0,y['foot.l']-0.016),0.002*precision);
    }
    if (between(t,35,49)) {
      // Let the free heel describe one arc through the launch.
      const rise = [449,539,632,718,791,843,876,896,913,925,928,917,894,862,817];
      const lift = jointPosition(world,'foot.l');
      fit(lift[1]-rise[t-35]*0.001,0.017);
    }
    if (between(t,46,56)) {
      // Chase the rolling shoulder with the right heel. Keep the left
      // knee folded until the recovery foot turns under the pelvis.
      const rise = Math.min(1,(t-45)/6);
      const knee = [82,94,106,118,130,142,149,141,132,124,118][t-46];
      fit(row[13]-knee,.635);
      fit(Math.min(0,row[20]-104-40*rise),2.5);
      fit(Math.min(0,row[10]-127.5+3.0*Math.abs(t-48)),.79);
      fit(Math.min(0,row[14]+3+1.6*Math.abs(t-52)),2.45);
      fit(Math.min(0,row[17]-124+3.1*Math.abs(t-52)),2.21);
      const vertical = [-175,-54,23,85,131,140,142,147,134,103,54][t-46];
      const gap = jointPosition(world,'foot.r')[1]-jointPosition(world,'foot.l')[1];
      fit(Math.min(0,gap-vertical/1000),.0105);
      // Offset both the height and forward travel of the boots in profile.
      const stagger = [-404,-380,-324,-265,-206,-155,-114,-75,-25,38,100][t-46];
      const toes = jointPosition(world,'toe.r')[2]-jointPosition(world,'toe.l')[2];
      fit(Math.max(0,toes-stagger/1000),.016);
      fit(Math.min(0,row[20]-147+1.6*Math.abs(t-52)),2.0);
      fit(Math.min(0,row[17]-119+3*Math.abs(t-52)),3.3);
    }
    // As the trailing leg folds, let the knee skirt the buckle.
    if (between(t,56,62)) {
      const knee = [118,113,109,108,111,115,117][t-56];
      fit(row[13]-knee,2.5);
    }
    if (between(t,57,62)) {
      fit(Math.max(0,row[17]-119),0.32);
      fit(Math.min(0,row[18]-(5-(t-59)*4)),0.85);
    }
    if (between(t,44,68)) {
      for (const [k,r] of [[0.172,0.064],[0.22,0.086],[0.28,0.090]]) {
        const [x,y,z] = point(world,'thigh.r',0,-k,0);
        for (const v of dressed.bag) {
          fit(Math.min(0,Math.hypot(x-v[0],y-v[1],z-v[2])-r),0.0028*Math.sqrt(precision));
        }
      }
      // Leave space for the belt as the knee turns in beside the hip.
      const opening = Math.max(0,5-row[18]);
      fit(Math.max(0,row[17]+0.32*opening-124.7),0.32);
    }
    if (between(t,48,49)) {
      fit(y['blade.r']-0.002,0.00112*precision);
      fit(Math.min(0,y['neck']-0.010),0.00072*precision);
    }
    fitDress(t,row,y,precision,fit);
    wardrobeClearance(world,t,(gap,scale)=>fit(gap,scale*Math.sqrt(precision)));
  }
  else for (const [part, gap] of Object.entries(y)) {
    const cushion = /^(head|neck)/.test(part) ? 0.036 : /^(elbow|arm|forearm|knee|calf|thigh)/.test(part) ? 0.018 : 0;
    fit(Math.min(0, gap - cushion - (part.startsWith('fingers') ? 0.004 : 0)), (cushion ? 0.004 : 0.002) * precision);
  }
  if (!floor) for (const c of contacts) {
    if (between(t, c.from, c.to)) fit(y[c.part] - 0.002, 0.0019 * precision);
  }
  for (const p of plants) {
    const s = p.side;
    const heel = attachmentPosition(world, rig.landmarks[`heel.${s}`]);
    const ball = attachmentPosition(world, rig.landmarks[`ball.${s}`]);
    const tip = attachmentPosition(world, rig.landmarks[`toeTip.${s}`]);
    const delta = Math.max(0, p.start - t, t - p.end);
    if (delta > 0 && delta <= 5) {
      const rise = [0, 0.016, 0.035, 0.055, 0.067, 0.075][delta];
      fit(Math.min(0, y[`foot.${s}`] - rise), 0.003 * precision);
    }
    if (delta <= 3) {
      const sigma = (delta === 0 ? 0.0023 * precision : 0.006 * delta * delta) * (dressed && p.start===63 ? 1.65 : 1);
      const yaw = (p.yaw ?? 0) * Math.PI / 180;
      const to = (point: Vec3, z: number, flat: boolean) => {
        fit(point[0] - p.x - Math.sin(yaw) * z * COURIER.footLength, sigma);
        fit(point[2] - p.z - Math.cos(yaw) * z * COURIER.footLength, sigma);
        if (flat) fit(point[1] - 0.002, sigma);
      };
      if (t <= p.lift) to(heel, -0.22, delta === 0);
      if (!p.settle || t >= p.settle) {
        to(ball, 0.51, delta === 0);
        to(tip, 0.78, delta === 0);
      } else {
        fit(tip[1] - (p.settle - t) * 0.04, 0.026 * precision);
      }
      // During the flat part of stance let the ankle settle once,
      // with a shallow compression under body weight, before the
      // forefoot pivot. Keep a little freedom for the toe break.
      const flat = p.settle ?? p.start;
      const hinge = p.lift-(p.settle ? 2 : 1);
      if (dressed && between(t,flat,hinge)) {
        const u = (t-flat)/(hinge-flat);
        const ankle = jointPosition(world,`foot.${s}`);
        fit(ankle[0]-p.x-(s==='l' ? 1 : -1)*0.0007*u,0.00056*precision);
        fit(ankle[1]-0.0695-0.0015*(2*u-1)**2,0.00039*precision);
        fit(ankle[2]-p.z-0.0017*(u-0.5),0.00045*precision);
      }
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
    if (delta > 0 && delta <= 4) {
      const air = (dressed ? [0,0.024,0.045,0.072,0.10] : [0,0.015,0.036,0.063,0.09])[delta];
      fit(Math.min(0,y[`fingers.${s}`]-air), (dressed ? 0.0016 : 0.003) * precision);
      if (dressed) fit(Math.min(0,y[`palm.${s}`]-air),0.0016 * precision);
    }
    if (dressed && t===end) {
      fit(Math.min(0,y[`palm.${s}`]-0.006),0.0008*precision);
      fit(Math.min(0,y[`fingers.${s}`]-0.0075),0.0008*precision);
    }
    if (delta <= 3) {
      const tolerance = delta === 0 ? (dressed ? 0.0019 : 0.0038) * precision : (dressed ? 0.010 : 0.017) * delta * delta;
      fit(base[0] - (right ? -0.228 : floor ? 0.341 : 0.302), tolerance);
      fit(base[2] - (right ? 1.385 : floor ? 1.54 : 1.48), tolerance);
      if (!delta) {
        fit(base[1] - 0.033, 0.003 * precision);
        fit(finger[1] - 0.017, 0.004 * precision);
        fit(palm[1] - base[1] + 0.05, 0.0023 * precision);
        if (dressed) {
          // Let the pads take pressure and roll back out. Avoid an
          // alternating error around a stationary wrist target as the
          // supporting digit changes.
          const u = (2*t-start-end)/(end-start);
          const x = right ? -0.228+0.0015*u*u : 0.341+0.002*u;
          const z = right ? 1.3855-0.002*u*u : 1.541-0.003*u*u+0.001*u;
          const height = right ? 0.032+0.003*u*u-0.001*u : 0.0305+0.005*u*u-0.0013*u;
          fit(base[0]-x,0.00052*precision);
          fit(base[2]-z,0.00052*precision);
          fit(base[1]-height,0.00085*precision);
          // A wrist pin by itself lets the fingers draw a wide arc on
          // the ground. Hold a second point out at the knuckles.
          fit(finger[0] - (right ? -0.093 : 0.319), 0.0025*precision);
          fit(finger[2] - (right ? 1.503 : 1.718), 0.0025*precision);
          fit(palm[2]-base[2]+(right ? 0.007 : 0.005),0.002);
        } else {
          fit(finger[0] - base[0] - (right ? 0.148 : -0.034), 0.018);
          fit(finger[2] - base[2] - (right ? 0.101 : 0.174), 0.018);
        }
      }
    }
  }
  // Keep the hands outside the knees as they sweep past the temple.
  for (const s of SIDES) {
    const sign = s === 'r' ? -1 : 1;
    const wrist = jointPosition(world, `hand.${s}`);
    const elbow = jointPosition(world, `forearm.${s}`);
    const knee = jointPosition(world, `shin.${s}`);
    if (between(t, 47, 60)) {
      fit(Math.min(0, sign * wrist[0] - 0.29), 0.042);
      fit(Math.min(0, sign * elbow[0] - 0.34), 0.029);
      fit(Math.max(0, sign * knee[0] - 0.21), 0.036);
    }
    if (t <= 22 || t >= 80) fit(Math.min(0, sign * wrist[0] - 0.225), 0.025);
  }
  separations(world, (a, b, d) => {
    const soft = a.section === 1 && b.section === 6;
    fit(Math.min(0, d - (soft ? -0.002 : 0.012)), (soft ? 0.006 : 0.0045) * precision);
  });
  if (between(t, 60, 76)) {
    fit(row[1] + row[4] - source[1] - source[4], 4);
  }
  if (!floor && between(t, 47, 49)) fit(Math.min(0, y['blade.l'] - y['blade.r'] - 0.11), 0.008);
  if (!floor && between(t, 56, 59)) fit(Math.min(0, y['seat.r'] - y['seat.l'] - 0.046), 0.003);
  if (between(t, 43, dressed ? 45 : 48)) {
    // At push-off the right leg unfolds behind the dive before the heel chases the hip.
    fit(Math.max(0, row[13] - 33 - 3 * (t - 43)), dressed ? 8 : 6);
  }
  if (between(t, 52, 57)) fit(Math.min(0, row[17] - 126), 1.65);
  if (dressed && between(t,69,87)) {
    const ease = Math.sin((t-69)*Math.PI/18);
    fit(row[0]-source[0]+5.0*ease,0.8);
  }
  if (t <= 25 || (t >= 78 && (!dressed || t>=88))) fit(row[0] - source[0], 0.62);
  if (between(t, 29, 38)) {
    const ideal = Math.min(0.45, 0.25 + 0.032 * (t - 29));
    for (const s of SIDES) {
      const z = jointPosition(world, `hand.${s}`)[2] - course(t)[2];
      fit(Math.min(0, z - ideal), 0.043);
    }
  }
  return e;
}

function motionLimits(scale: number): DifferenceLimit[] {
  const limits: DifferenceLimit[] = [];
  // Gravity in centimetres per tick squared. The feet can only push upwards.
  const g = GRAVITY * 100 / 3600;
  limits.push({ channel: 0, order: 2, from: 1, to: LAST - 1, min: -g, max: 1.05, tolerance: 0.022 * scale });
  for (const [from,to] of [[2,7], [21,26], [76,81], [96,99]]) {
    limits.push({ channel: 0, order: 2, from, to, min: -g, max: -g, tolerance: 0.035 * scale });
  }
  for (const channel of [1, 10, 13, 17, 20, 26, 29, 35, 38]) {
    const max = channel === 1 ? 11.55 : channel === 26 || channel === 35 ? 10.8 : 11.6;
    limits.push({ channel, order: 1, from: 1, to: LAST, min: -max, max, tolerance: (channel === 1 ? 0.11 : 0.23) * scale });
  }
  return limits;
}

export function rehearse(iterations: number, log?: (step: FitStep) => void): number[][] {
  const action = Array.from({ length: LAST + 1 }, (_, t) => score(t));
  let seed = action;
  for (const precision of [4, 1.8, 0.78]) {
    seed = fitTrajectory({
      seed, acceleration, limits: motionLimits(precision), jerk: acceleration.map(x => x * 0.85),
      speed: acceleration.map(x => x * 12),
      errors: (t, row) => objective(t, row, action[t], precision),
    }, iterations, log);
  }
  return seed;
}

function rollLimits(scale: number) {
  const limits = motionLimits(scale);
  // Target a hand catch and a progressive transfer from pelvis to
  // heel, leaving the feet loaded for the push into the next stride.
  const g = GRAVITY*100/3600;
  for (const [from,to,low,high,tolerance] of [
    [28,37,0.36,2.4,0.031], [38,42,0.67,3.2,0.040],
    [43,45,0.11,2,0.024], [46,46,0,0,0.016],
    [47,51,0.86,3.9,0.038], [52,54,1.7,4.0,0.024], [55,56,1.35,3.15,0.018], [57,59,1.2,2.2,0.015],
    [60,62,2.15,3.4,0.016], [63,64,1.35,2.8,0.018], [65,67,0.47,2.8,0.020], [68,70,0.35,2.0,0.016], [71,75,0.17,2,0.013], [76,81,0,0,0.008],
  ]) limits.push({
    channel:0,order:2,from,to,min:(low-1)*g,max:(high-1)*g,tolerance:tolerance*scale,
  });
  for (const channel of [29,38]) {
    limits.push({ channel,order:1,from:35,to:50,min:-11.62,max:11.62,tolerance:0.072*scale });
  }
  // One weight shift per catch. In particular do not unbend a knee and
  // immediately bend it back as the sole changes the point of support.
  for (const [channel,from,to,sign] of [
    [13,26,36,1], [13,45,52,1], [13,54,58,-1], [13,60,62,1], [20,44,53,1], [20,55,57,-1], [20,58,61,1], [20,64,80,-1],
    [14,69,75,-1], [16,26,38,-1], [16,61,65,1], [39,1,7,1], [28,27,44,-1], [28,56,63,1], [29,58,66,1], [30,36,45,1], [35,53,64,-1], [37,58,66,-1], [40,50,65,-1], [38,49,60,-1], [15,69,72,-1], [37,25,36,-1], [39,53,62,1],
  ]) limits.push({
    channel,from,to,order:1,min:sign>0 ? 0.06 : -12,max:sign>0 ? 12 : -0.06,tolerance:0.020*scale,
  });
  return limits;
}

function angularCost(a: readonly number[],b: readonly number[],precision: number) {
  const start = fastRotations(a), end = fastRotations(b);
  return start.map((p,i)=>{
    const q = end[i];
    const dot = Math.abs(p[0]*q[0]+p[1]*q[1]+p[2]*q[2]+p[3]*q[3]);
    const angle = 360/Math.PI*Math.acos(Math.min(1,dot));
    return Math.max(0,angle-11.72)/(0.085*precision);
  });
}

/** Start from the coarse capsule solve and progressively engage the actual
 * worn surfaces. Keep the same authored through-keys as the soft guide. */
export function dressFit(start: number[][], iterations: number, log?: (step: FitStep) => void): number[][] {
  const action = start.map((_,t)=>score(t));
  let seed = start;
  for (const precision of [2.4,1,0.52]) {
    const floor = floorFit(seed);
    seed = fitTrajectory({
      seed, acceleration, limits: rollLimits(precision), jerk: acceleration.map(x=>x*0.85),
      speed: acceleration.map(x=>x*12),
      markers: {
        acceleration: 0.021, jerk: 0.0095,
        sample(t,row) {
          const w = worldJoints(poseAt(t,row),rig);
          return SIDES.flatMap(s=>[
            ...jointPosition(w,`foot.${s}`), ...jointPosition(w,`shin.${s}`),
            ...jointPosition(w,`hand.${s}`), ...jointPosition(w,`forearm.${s}`),
          ]);
        },
      },
      errors: (t,row) => objective(t,row,action[t],precision,floor),
      transition: (t,a,b)=>{
        const error = angularCost(a,b,precision);
        // Bound the ankle's two-axis swing through the toe catch.
        for (const k of [14,21]) {
          const delta = Math.hypot(a[k]-b[k],a[k+1]-b[k+1]);
          error.push(Math.max(0,delta-11.65)/(.092*precision));
        }
        if (between(t,47,59)) {
          const tolerance = (t<48 ? 0.0040 : t<52 ? 0.0028 : t<58 ? 0.00128 : 0.0024)*Math.sqrt(precision);
          const slide = floor.drift(t,a,b);
          for (const distance of (t===47 ? slide.slice(2) : slide)) error.push(distance/tolerance);
        }
        return error;
      },
    }, iterations, log);
  }
  // Absorb the drop into the fingers over the first hand plant. Settle
  // the longer, stationary toe holds against the final C2 height curve.
  const catchPose = settleHolds(seed,'hands');
  const held = settleHolds(settleLift(catchPose),'feet');
  const stride = cushionStride(held);
  finishTransfers(stride);
  return stride;
}

/** Draw in the right shoulder before the hand travels back. Lift the
 * free boot over the ground as the heel comes in beneath the hip.
 * Offsets in degrees in the same channel order as the through keys. */
function finishTransfers(rows:number[][]) {
  function offset(start:number,channel:number,values:number[][]) {
    values.forEach((v,i)=>v.forEach((angle,j)=>rows[start+i][channel+j]+=angle));
  }
  offset(42,armBase('r'),[
    [0,-.08],[-.87,-.90,0,-.105,0,.184],[-1.4,-1.28,.10,-.3,0,.39],
    [-.87,-.82,.06,-.17,0,.14],[-.30,-.31,0,0,0,.06],
  ]);
  // Reach out a little earlier on the trailing side. Keep the pushing
  // toe under the runner as the hips start their forward turn.
  offset(36,armBase('l'),[-.18,-.56,-.88,-.75,-.21,-.105,-.065,-.028].map(x=>[x]));
  offset(36,legBase('r'),[.04,.18,.57,1.14,1.13,.94,.63,.3,.085].map(x=>[x,0,0,1.14*x]));
  offset(56,legBase('l'),[
    [0,0,0,0,.4],[0,0,0,0,1.3,-.25],[0,0,0,0,2.7,-.7],[.18,0,0,0,4.14,-1.7],
    [.49,0,0,0,4.93,-2.36],[.60,0,0,0,4.75,-2.46],[.05,0,0,.33,3.2,-2.13],[.04,0,0,0,.07,-.12],
  ]);
  // Turn the thumb away from the rising shin as the elbow opens.
  offset(46,armBase('r')+4,[.10,.34,.72,1,.86,.54,.19,.04].map(v=>[1.13*v]));
  // Keep the outside shoulder clear while the folded leg passes it.
  for (const [j,w] of [.18,.52,.9,1,.63,.24,.14,.28,.32,.13,.06].entries()) {
    rows[j+52][armBase('l')+3] += 1.3*w;
    rows[j+52][legBase('l')+1] -= w;
  }
  // Relax the hip as the knee clears the buckle.
  offset(58,legBase('l'),[.08,.44,1,.65,.16].map(x=>[-0.74*x]));
  // Shift weight from the seat into the right heel. The small height
  // adjustment is in cubic spline control points (centimetres). Taking
  // the [1,4,1] average retains the same acceleration outside the catch.
  function compress(from:number,sink:number[]) {
    sink.forEach((v,i)=>{
      rows[from+i][0] += (4*v+(sink[i-1]??0)+(sink[i+1]??0))/6;
    });
  }
  compress(55,[0,-.04,-.185,-.37,-.52,-.20,-.03,0]);
  const right = legBase('r'), left = legBase('l');
  offset(55,right,[
    [-.69,-.08,-.13,-.11],[-2.65,-.28,-.45,-.66],[-5.46,-.73,-1.16,-1.67],
    [-7.46,-1.31,-1.82,-2.36],[-6.72,-1.65,-1.96,-2.32],[-1.03,-.57,-.68,-.45],[0,-.04,-.11],
  ]);

  // Spread the first impact from the guard to the shoulder blade.
  // A small change of bank keeps the upper back from sliding sideways.
  compress(48,[0,-.17,-.18,-.043,0]);
  offset(46,1,[.02,.068,.096,-.10,-.12,-.064,-.024].map(v=>[v,-1.72*v]));

  // Bring the heel down as the load starts. Let the toe follow the
  // ground until the push is complete, including between film frames.
  offset(4,left,[
    [-.60,0,0,-1.05,.2],[-1.89,0,0,-3.15,.88],[-3.27,0,0,-5,1.9],[-3.78,0,0,-5.43,2.52],
  ]);
  offset(24,right,[-.43,-1,-1.54].map(a=>[a,0,0,a*1.63,a*.17]));
  offset(79,left,[[-.28,0,0,-.46,-.04],[-1.16,0,0,-1.92,-.22],[-2.07,0,0,-3.4155,-.3726]]);
  offset(2,right,[
    [.35,0,0,-.29,-3.78,0,2.1],[.30,0,0,-.41,-3.05,0,1.71],
    [.13,0,0,-.15,-1.23,0,.68],[.03,0,0,-.06,-.32,0,.17],
  ]);
  offset(34,right+4,[
    [.03,0,-.04],[.08,0,-.13],[.10,0,-.20],[-.04,0,-.09],
    [-.08,0,.37],[-.11,0,.28],[-.05,0,.11],
  ]);
  offset(76,right,[
    [.28,0,0,-.25,-2.14,0,.58],[.24,0,0,-.22,-1.95,0,.54],[.13,0,0,-.09,-.66,0,.19],
  ]);
  offset(96,left,[
    [.09,0,0,-.70,-3.22,0,1.96],[.04,0,0,-.52,-3.61,0,2.1],
    [0,0,0,-.18,-1.72,0,.98],[0,0,0,0,-.43,0,.18],
  ]);
}

/** Ease the femur into the first landing. Split the knee correction
 * across hip and ankle so their net pitch at the sole stays fixed.
 * Relax the last toe bend before push-off. Offsets are degrees. */
export function cushionStride(rows:number[][]) {
  const result = rows.map(r=>r.slice());
  const leg = legBase('l');
  for (const [i,v] of [.08,.26,.37,.43,-.35,-.23,-.04].entries()) {
    const row = result[i+5];
    row[leg] += v;
    row[leg+3] += v*1.94;
    row[leg+4] += v*.94;
  }
  for (const [i,v] of [.03,-.085,-.19,.20,.24].entries()) result[i+90][leg+6] += v;
  return result;
}

/** The primary solve is dominated by the weight-bearing limbs. Settle
 * the much smaller motions at the toes and digits during each hold.
 * Fit corrections in degrees and their resulting paths in millimetres.
 * The right digits already start to peel on their last palm sample. */
export function settleHolds(rows: number[][], region: 'all'|'hands'|'feet'='all'): number[][] {
  const result = rows.map(r=>r.slice());
  function settle(side: Side,arm:boolean,from:number,to:number) {
    if (to-from<2 || from<0 || to>=result.length) return;
    const start = arm ? armBase(side) : legBase(side);
    const names:JointName[] = arm
      ? JOINT_NAMES.filter(n=>n.endsWith('.'+side) && /^(hand|thumb|index|middle|ring|pinky)/.test(n))
      : [`toe.${side}`];
    const seed = Array.from({length:to-from+1},()=>Array<number>(arm?9:7).fill(0));
    function sample(i:number,delta:readonly number[]) {
      const t = i+from, r = result[t].slice();
      delta.forEach((v,k)=>r[k+start]+=v);
      const w = worldJoints(poseAt(t,r),rig);
      return names.flatMap(n=>jointPosition(w,n).map(x=>x*1000));
    }
    const base = seed.map((r,t)=>sample(t,r));
    // Preserve the elbow drive, forearm roll and controlled ankle break.
    const give = arm ? [1,1,.6,1,.4,.06,.02,.7,.7] : [1,1,1,1,.48,1,1];
    const smoothing = arm ? .07 : .21;
    const corrections = fitTrajectory({
      seed, speed:seed[0].map(()=>.13), acceleration:seed[0].map(()=>.19),
      markers:{sample,acceleration:smoothing,jerk:smoothing*1.55},
      errors(i,delta) {
        return [
          ...delta.map((v,k)=>v/(.085*give[k])),
          ...sample(i,delta).map((v,k)=>(v-base[i][k])/(arm && k%3===1 ? .11 : .67)),
        ];
      },
    },8);
    corrections.forEach((row,i)=>row.forEach((v,k)=>result[i+from][k+start]+=v));
  }
  if (region!=='hands') for (const p of plants) settle(p.side,false,p.settle??p.start,p.end);
  if (region!=='feet') for (const p of dressedContacts) {
    if (p.part.startsWith('palm.')) settle(p.part==='palm.r'?'r':'l',true,p.from,p.part==='palm.r' ? p.to-1 : p.to);
  }
  return result;
}
