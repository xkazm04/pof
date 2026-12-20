import { describe, expect, it } from 'vitest';
import {
  anatomicalAngles,
  checkReach,
  clampJoint,
  clampLimits,
  distributeLook,
  GRIP_UNREACHABLE,
  HUMANOID_RIG,
  insideSwingLimits,
  JOINT_AXES,
  isSwingLimited,
  JOINT_INDEX,
  JOINT_LIMIT,
  JOINT_NAMES,
  localRotation,
  LOOK_UNREACHABLE,
  quatConjugate,
  quatFromAxisAngle,
  quatMultiply,
  quatRotate,
  REACH_DEGENERATE,
  REACH_TOLERANCE,
  quatFromTo,
  solveLook,
  swingCone,
  swingFrame,
  swingLimit,
  swingTwistAngles,
  restPose,
  rigFor,
  solveTwoBone,
  worldJoints,
  type AnatomicalAngles,
  type JointName,
  type Pose,
  type Quat,
  type RigInstance,
  type RigMeasurements,
  type Vec3,
} from '../src/index.ts';

/** The miller's skeleton (engine-character's MILLER, copied: engine-character depends on this package, not the reverse). */
const MILLER: RigMeasurements = {
  height: 1.72,
  headScale: 1.08,
  pelvisHeight: 0.93,
  legLength: 0.885,
  armLength: 0.565,
  shoulderWidth: 0.37,
  hipWidth: 0.18,
  handLength: 0.19,
  handBreadth: 0.098,
  footLength: 0.265,
};
const rig = rigFor(MILLER);

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (v: Vec3, k: number): Vec3 => [v[0] * k, v[1] * k, v[2] * k];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (v: Vec3): number => Math.hypot(v[0], v[1], v[2]);
const unit = (v: Vec3): Vec3 => scale(v, 1 / len(v));
const dist = (a: Vec3, b: Vec3): number => len(sub(a, b));

const at = (p: Pose, r: RigInstance, name: JointName): Vec3 => {
  const w = worldJoints(p, r);
  const o = JOINT_INDEX[name] * 3;
  return [w.positions[o], w.positions[o + 1], w.positions[o + 2]];
};
const rotationAt = (p: Pose, r: RigInstance, name: JointName): Quat => {
  const w = worldJoints(p, r);
  const o = JOINT_INDEX[name] * 4;
  return [w.rotations[o], w.rotations[o + 1], w.rotations[o + 2], w.rotations[o + 3]];
};
const localOf = (p: Pose, name: JointName): Quat => {
  const o = JOINT_INDEX[name] * 4;
  return [p.local[o], p.local[o + 1], p.local[o + 2], p.local[o + 3]];
};
const anglesOf = (p: Pose, r: RigInstance, name: JointName): [number, number, number] => anatomicalAngles(r, name, localOf(p, name));
/** The angle in degrees between two rotations: 2 atan2 of the relative rotation's vector and scalar parts, exact for small angles (acos of a dot product near 1 is not). */
const rotationAngle = (a: Quat, b: Quat): number => {
  const [x, y, z, w] = [
    a[3] * b[0] - a[0] * b[3] - a[1] * b[2] + a[2] * b[1],
    a[3] * b[1] + a[0] * b[2] - a[1] * b[3] - a[2] * b[0],
    a[3] * b[2] - a[0] * b[1] + a[1] * b[0] - a[2] * b[3],
    a[3] * b[3] + a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  ];
  return (2 * Math.atan2(Math.hypot(x, y, z), Math.abs(w)) * 180) / Math.PI;
};

/** `base` (the rest pose when omitted) with each listed joint set to anatomical angles. */
function posed(r: RigInstance, angles: Partial<Record<JointName, AnatomicalAngles>>, base: Pose = restPose(r)): Pose {
  const p: Pose = { root: { position: [...base.root.position] as Vec3, rotation: [...base.root.rotation] as Quat }, local: base.local.slice() };
  for (const [name, a] of Object.entries(angles) as [JointName, AnatomicalAngles][]) p.local.set(localRotation(r, name, a), JOINT_INDEX[name] * 4);
  return p;
}

/** The component of `p - s` perpendicular to the line from `s` toward `t`. */
function offLine(p: Vec3, s: Vec3, t: Vec3): Vec3 {
  const n = unit(sub(t, s));
  const v = sub(p, s);
  return sub(v, scale(n, dot(v, n)));
}

/** A joint's local rotation with its neutral orientation taken out: its anatomical rotation. */
const anatomicalOf = (r: RigInstance, name: JointName, local: Quat): Quat => {
  const o = JOINT_INDEX[name] * 4;
  return quatMultiply(quatConjugate([r.neutralLocal[o], r.neutralLocal[o + 1], r.neutralLocal[o + 2], r.neutralLocal[o + 3]]), local);
};

/**
 * The joints (all but the root when not given) outside their limits by more than 0.01 degrees: the swing-limited ones
 * (pelvis, upper arms, thighs) by their swing cone and twist, the others by their angle reading.
 */
function insideLimits(p: Pose, r: RigInstance, joints: readonly JointName[] = JOINT_NAMES.slice(1)): string[] {
  const out: string[] = [];
  for (const name of joints) {
    const l = HUMANOID_RIG.joints[JOINT_INDEX[name]].limits;
    if (isSwingLimited(name)) {
      const q = anatomicalOf(r, name, localOf(p, name));
      if (!insideSwingLimits(name, q)) out.push(`${name} ${JSON.stringify(swingTwistAngles(name, q))} outside its swing cone or twist range`);
      continue;
    }
    const a = anglesOf(p, r, name);
    (['flex', 'abduct', 'twist'] as const).forEach((ch, k) => {
      if (a[k] < l[ch][0] - 0.01 || a[k] > l[ch][1] + 0.01) out.push(`${name} ${ch} ${a[k].toFixed(3)} outside ${l[ch][0]}..${l[ch][1]}`);
    });
  }
  return out;
}

/** A seeded generator (mulberry32), so the random targets are the same on every run. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const joints3: JointName[] = ['upperarm.r', 'upperarm.twist.r', 'forearm.r'];
/** Shoulder to wrist with the elbow straight. */
const ARM_REACH = rig.measurements.armLength;

describe('solveTwoBone', () => {
  it('hits a leg target within reach within 1 mm with the knee on the pole side', () => {
    const p = restPose(rig);
    const hip = at(p, rig, 'thigh.l');
    const target: Vec3 = [hip[0] + 0.04, 0.3, 0.18];
    const pole: Vec3 = [hip[0], 0.5, 1.2];
    const out = solveTwoBone(p, rig, 'leg.l', target, pole);
    expect(out.diagnostic).toBeUndefined();
    expect(dist(at(out.pose, rig, 'foot.l'), target)).toBeLessThan(0.001);
    expect(out.residual).toBeLessThan(0.001);
    const knee = at(out.pose, rig, 'shin.l');
    expect(dot(offLine(knee, hip, target), offLine(pole, hip, target))).toBeGreaterThan(0);
    // The knee bends, and the right leg and everything else stay where they were.
    expect(anglesOf(out.pose, rig, 'shin.l')[0]).toBeGreaterThan(5);
    expect(localOf(out.pose, 'shin.r')).toEqual(localOf(p, 'shin.r'));
    expect(insideLimits(out.pose, rig)).toEqual([]);
  });

  it('hits an arm target within reach within 1 mm with the elbow on the pole side, inside the limits', () => {
    const p = restPose(rig);
    const shoulder = at(p, rig, 'upperarm.r');
    const target: Vec3 = [shoulder[0] - 0.05, 1.0, 0.32];
    const pole: Vec3 = [shoulder[0] - 0.4, 1.0, -0.5];
    const out = solveTwoBone(p, rig, 'arm.r', target, pole);
    expect(out.diagnostic).toBeUndefined();
    expect(dist(at(out.pose, rig, 'hand.r'), target)).toBeLessThan(0.001);
    const elbow = at(out.pose, rig, 'forearm.r');
    expect(dot(offLine(elbow, shoulder, target), offLine(pole, shoulder, target))).toBeGreaterThan(0);
    expect(insideLimits(out.pose, rig)).toEqual([]);
  });

  it('reaches straight ahead at shoulder and hip height, the singular flex 90, without a false limit', () => {
    const p = restPose(rig);
    const shoulder = at(p, rig, 'upperarm.r');
    const hand: Vec3 = [shoulder[0], shoulder[1], shoulder[2] + ARM_REACH - 0.02];
    const arm = solveTwoBone(p, rig, 'arm.r', hand, add(shoulder, [-0.3, -0.5, 0.2]));
    expect(arm.diagnostic).toBeUndefined();
    expect(dist(at(arm.pose, rig, 'hand.r'), hand)).toBeLessThan(0.001);
    const hip = at(p, rig, 'thigh.l');
    const reach = dist(hip, at(p, rig, 'shin.l')) + dist(at(p, rig, 'shin.l'), at(p, rig, 'foot.l'));
    const foot: Vec3 = [hip[0], hip[1], hip[2] + reach];
    const leg = solveTwoBone(p, rig, 'leg.l', foot, add(hip, [0, 1, 0.3]));
    expect(leg.diagnostic).toBeUndefined();
    expect(dist(at(leg.pose, rig, 'foot.l'), foot)).toBeLessThan(0.001);
    expect(Math.abs(anglesOf(leg.pose, rig, 'thigh.l')[0] - 90)).toBeLessThan(0.5);
  });

  it('straightens the limb with no NaN for a target exactly at full reach', () => {
    const p = restPose(rig);
    const shoulder = at(p, rig, 'upperarm.r');
    const target = add(shoulder, scale(unit([-0.2, -0.6, 0.5]), ARM_REACH));
    const out = solveTwoBone(p, rig, 'arm.r', target, [shoulder[0], shoulder[1], -1]);
    expect(Array.from(out.pose.local).every(Number.isFinite)).toBe(true);
    expect(Number.isFinite(out.residual)).toBe(true);
    expect(out.diagnostic).toBeUndefined();
    expect(anglesOf(out.pose, rig, 'forearm.r')[0]).toBeLessThan(0.5);
    expect(anglesOf(out.pose, rig, 'forearm.r')[0]).toBeGreaterThanOrEqual(-1e-3);
    expect(dist(at(out.pose, rig, 'hand.r'), target)).toBeLessThan(0.001);
  });

  it('gives the closest straight pose and GRIP_UNREACHABLE with the 8.4 cm shortfall for a target beyond reach', () => {
    const p = restPose(rig);
    const shoulder = at(p, rig, 'upperarm.r');
    const dir = unit([-0.1, -0.7, 0.6]);
    const target = add(shoulder, scale(dir, ARM_REACH + 0.084));
    const out = solveTwoBone(p, rig, 'arm.r', target, [shoulder[0], shoulder[1], -1]);
    expect(out.diagnostic?.code).toBe(GRIP_UNREACHABLE);
    expect(out.diagnostic?.code).toBe('GRIP_UNREACHABLE');
    expect(Math.abs(out.diagnostic!.measured - 0.084)).toBeLessThan(0.001);
    expect(out.diagnostic!.remedy).toMatch(/closer/);
    expect(Math.abs(out.residual - 0.084)).toBeLessThan(0.001);
    // Straight, and pointing at the target: the wrist lies on the line from the shoulder to the target.
    expect(anglesOf(out.pose, rig, 'forearm.r')[0]).toBeLessThan(0.5);
    const wrist = at(out.pose, rig, 'hand.r');
    expect(len(offLine(wrist, shoulder, target))).toBeLessThan(0.001);
    expect(Math.abs(dist(wrist, shoulder) - ARM_REACH)).toBeLessThan(0.001);
    expect(Array.from(out.pose.local).every(Number.isFinite)).toBe(true);
  });

  it('gives REACH_DEGENERATE and the input pose unchanged for a target at the shoulder', () => {
    const p = posed(rig, { 'forearm.r': [40, 0, 0] });
    const shoulder = at(p, rig, 'upperarm.r');
    const out = solveTwoBone(p, rig, 'arm.r', shoulder, [0, 1, -1]);
    expect(out.diagnostic?.code).toBe(REACH_DEGENERATE);
    expect(out.diagnostic!.measured).toBeLessThan(0.001);
    expect(Array.from(out.pose.local)).toEqual(Array.from(p.local));
    expect(out.pose.root).toEqual(p.root);
    expect(out.pose.local).not.toBe(p.local);
    expect(Number.isFinite(out.residual)).toBe(true);
  });

  it('reports JOINT_LIMIT with the residual rather than break a limit for a target behind the back', () => {
    const p = restPose(rig);
    const shoulder = at(p, rig, 'upperarm.r');
    const target: Vec3 = [shoulder[0] + 0.25, shoulder[1] + 0.1, -0.35];
    const out = solveTwoBone(p, rig, 'arm.r', target, [shoulder[0] - 0.5, shoulder[1], 0]);
    expect(out.diagnostic?.code).toBe(JOINT_LIMIT);
    expect(out.residual).toBeGreaterThan(0.001);
    expect(Math.abs(out.diagnostic!.measured - out.residual)).toBeLessThan(1e-9);
    expect(insideLimits(out.pose, rig)).toEqual([]);
  });

  /**
   * The sweeps of the review (fix round 1). The bound k is 20 degrees of joint per cm of target travel (2 degrees per
   * 1 mm step). Why 20: the chain's own sensitivity at 0.8 of its reach is about 4 degrees per cm at the elbow, and the
   * arm sweeps measure under 2; the steepest legitimate motion is the hand-over into the limits, where the stretch of
   * swivels that keep the first joint inside closes and the swivel moves to its last reaching point (8 degrees per cm at
   * 0.6 mm steps on the leg sweep, with the narrow-stretch rule in `findSwivel`). A switch between two solutions, the
   * fault this guards against, measured 600 to 1,300 degrees per cm before the fix. So 20 leaves a 2.5 x margin over
   * the worst legitimate step and fails any switch by a factor of 30 or more.
   */
  const K = 20;
  const chainChange = (a: Pose, b: Pose, joints: readonly JointName[]): number => Math.max(...joints.map((j) => rotationAngle(localOf(a, j), localOf(b, j))));

  /**
   * A sweep of a chain's target in steps of `step` metres. Returns the steps whose joints changed by more than K (20
   * degrees per cm) as switches, each with the residual on both sides, and the largest angle (degrees) between the
   * side the middle joint bends toward (n x hinge axis) and the pole's side about the line to the target.
   */
  function sweep(chain: 'arm.r' | 'leg.l', targets: readonly Vec3[], poleOf: (target: Vec3) => Vec3, step: number) {
    const joints: JointName[] = chain === 'arm.r' ? ['upperarm.r', 'upperarm.twist.r', 'forearm.r'] : ['thigh.l', 'shin.l'];
    const upper: JointName = chain === 'arm.r' ? 'upperarm.r' : 'thigh.l';
    const middle: JointName = chain === 'arm.r' ? 'forearm.r' : 'shin.l';
    const p = restPose(rig);
    const s = at(p, rig, upper);
    const o = JOINT_INDEX[middle] * 4;
    const neutral: Quat = [rig.neutralLocal[o], rig.neutralLocal[o + 1], rig.neutralLocal[o + 2], rig.neutralLocal[o + 3]];
    const flex = JOINT_AXES[middle].flex;
    const switches: { at: number; before: number; after: number }[] = [];
    let bendFar = 0;
    let prev: { pose: Pose; residual: number } | null = null;
    targets.forEach((target, i) => {
      const pole = poleOf(target);
      const out = solveTwoBone(p, rig, chain, target, pole);
      expect(Array.from(out.pose.local).every(Number.isFinite)).toBe(true);
      expect(insideLimits(out.pose, rig, joints), `step ${i}`).toEqual([]);
      // The hinge axis in the world: the middle joint's parent's rotation, its neutral orientation, its flex axis.
      const parent = rotationAt(out.pose, rig, JOINT_NAMES[HUMANOID_RIG.joints[JOINT_INDEX[middle]].parent === null ? 0 : JOINT_INDEX[HUMANOID_RIG.joints[JOINT_INDEX[middle]].parent!]]);
      const hinge = quatRotate(quatMultiply(parent, neutral), scale(flex.axis, flex.sign));
      const n = unit(sub(target, s));
      const bend: Vec3 = [n[1] * hinge[2] - n[2] * hinge[1], n[2] * hinge[0] - n[0] * hinge[2], n[0] * hinge[1] - n[1] * hinge[0]];
      const ps = offLine(pole, s, target);
      if (len(bend) > 1e-6 && len(ps) > 1e-6) bendFar = Math.max(bendFar, (Math.acos(Math.max(-1, Math.min(1, dot(bend, ps) / len(bend) / len(ps)))) * 180) / Math.PI);
      if (prev && chainChange(prev.pose, out.pose, joints) > K * step * 100) switches.push({ at: i, before: prev.residual, after: out.residual });
      prev = { pose: out.pose, residual: out.residual };
    });
    return { switches, bendFar };
  }

  /**
   * Out of reach the closest pose can only switch between two distinct poses where the measure it minimises ties; then
   * the residual is the same on both sides of the step but for the step itself (and a sliver for the pole's preference).
   */
  function expectTrueTies(switches: readonly { at: number; before: number; after: number }[], step: number, most: number): void {
    expect(switches.length, JSON.stringify(switches)).toBeLessThanOrEqual(most);
    for (const sw of switches) expect(Math.abs(sw.after - sw.before), `switch at step ${sw.at}`).toBeLessThan(step + 0.001);
  }

  it('follows an arm reach swept from out at the side to across the body without a jump (elevations 0, 15, 30)', () => {
    const p = restPose(rig);
    const s = at(p, rig, 'upperarm.r');
    const D = 0.8 * ARM_REACH;
    const joints: JointName[] = ['upperarm.r', 'upperarm.twist.r', 'forearm.r'];
    for (const el of [0, 15, 30]) {
      const e = (el * Math.PI) / 180;
      const dAz = 0.001 / (D * Math.cos(e));
      let prev: Pose | null = null;
      // Azimuth 0 is straight ahead, -90 out to the right (-X), +40 across the body to the left.
      for (let az = -Math.PI / 2; az <= (40 * Math.PI) / 180; az += dAz) {
        const target = add(s, scale([Math.sin(az) * Math.cos(e), Math.sin(e), Math.cos(az) * Math.cos(e)], D));
        const out = solveTwoBone(p, rig, 'arm.r', target, add(s, [0, -0.6, 0]));
        expect(out.diagnostic, `elevation ${el} azimuth ${((az * 180) / Math.PI).toFixed(2)}`).toBeUndefined();
        if (prev) expect(chainChange(prev, out.pose, joints), `elevation ${el} azimuth ${((az * 180) / Math.PI).toFixed(2)}`).toBeLessThan(K * 0.1);
        prev = out.pose;
      }
    }
  });

  it('follows a leg target swept from below to above and behind the hip, switching at most once at a true tie', () => {
    const hip = at(restPose(rig), rig, 'thigh.l');
    const L = 0.65;
    const step = 0.004;
    const targets: Vec3[] = [];
    for (let b = 0; b <= (135 * Math.PI) / 180; b += step / L) targets.push(add(hip, [0, -Math.cos(b) * L, -Math.sin(b) * L]));
    // The knee forward and a little out (a pole off the sweep's plane, so the pole never lies on the line to the target).
    const { switches } = sweep('leg.l', targets, () => add(hip, [0.15, -0.4, 0.8]), step);
    // Within reach it is continuous; out of reach (past about 68 degrees) the closest pose switches once, at 132.
    expectTrueTies(switches, step, 1);
  });

  it('follows a leg target swept forward and up over the hip out of reach, switching at most once at a true tie', () => {
    // The review's sweep: the target 0.8 of the leg's reach from the hip, from straight ahead up over the hip, the
    // knee's pole straight ahead. Before the fix: 150 degrees of knee and 933 mm of ankle in one step.
    const hip = at(restPose(rig), rig, 'thigh.l');
    const L = 0.8 * 0.818;
    const step = 0.004;
    const targets: Vec3[] = [];
    for (let e = 0; e <= (135 * Math.PI) / 180; e += step / L) targets.push(add(hip, [0, Math.sin(e) * L, Math.cos(e) * L]));
    const { switches, bendFar } = sweep('leg.l', targets, () => add(hip, [0, 0, 0.8]), step);
    expectTrueTies(switches, step, 1);
    // The knee bends toward the pole's half (within 88 degrees of it, a degree or two over where the limits press).
    expect(bendFar).toBeLessThan(90);
  });

  it('follows an arm swept from out at the side across the body at elevation 30 with an out-back pole, switching at most once at a true tie', () => {
    // The review's sweep: before the fix, three flips in a row near azimuth 48.6, each 36 degrees of upper arm.
    const s = at(restPose(rig), rig, 'upperarm.r');
    const D = 0.8 * ARM_REACH;
    const e = (30 * Math.PI) / 180;
    const step = 0.001;
    const targets: Vec3[] = [];
    for (let az = -Math.PI / 2; az <= (70 * Math.PI) / 180; az += step / (D * Math.cos(e))) targets.push(add(s, scale([Math.sin(az) * Math.cos(e), Math.sin(e), Math.cos(az) * Math.cos(e)], D)));
    const { switches, bendFar } = sweep('arm.r', targets, () => add(s, [-0.5, -0.3, -0.5]), step);
    expectTrueTies(switches, step, 1);
    expect(bendFar).toBeLessThan(90);
  });

  it('follows a pole orbiting the reach line, switching sides only once, across the swivels the shoulder cannot take', () => {
    // A full orbit cannot be followed: the elbow plane turning once round the reach line asks the humerus for a full
    // turn of twist, and it has 160 degrees. Where the pole's own swivel is outside, the elbow waits at the nearest edge
    // of the swivels the shoulder can take, and switches to the other edge once, where the two are equally far.
    const p = restPose(rig);
    const s = at(p, rig, 'upperarm.r');
    const n = unit([-0.1, -0.5, 0.8]);
    const target = add(s, scale(n, 0.8 * ARM_REACH));
    const e1 = unit([n[1] * 0 - n[2] * 1, n[2] * 0 - n[0] * 0, n[0] * 1 - n[1] * 0]);
    const e2: Vec3 = [n[1] * e1[2] - n[2] * e1[1], n[2] * e1[0] - n[0] * e1[2], n[0] * e1[1] - n[1] * e1[0]];
    const joints: JointName[] = ['upperarm.r', 'upperarm.twist.r', 'forearm.r'];
    let prev: Pose | null = null;
    let switches = 0;
    let followed = 0;
    for (let deg = 0; deg <= 360; deg += 1) {
      const a = (deg * Math.PI) / 180;
      const pole = add(add(s, scale(n, 0.2)), add(scale(e1, 0.5 * Math.cos(a)), scale(e2, 0.5 * Math.sin(a))));
      const out = solveTwoBone(p, rig, 'arm.r', target, pole);
      expect(out.diagnostic, `pole at ${deg}`).toBeUndefined();
      expect(out.residual).toBeLessThan(0.001);
      const elbow = at(out.pose, rig, 'forearm.r');
      if (dot(unit(offLine(elbow, s, target)), unit(offLine(pole, s, target))) > 0.9999) followed++;
      if (prev) {
        const change = chainChange(prev, out.pose, joints);
        if (change > 3) switches++;
      }
      prev = out.pose;
    }
    expect(switches).toBeLessThanOrEqual(1);
    // Most of the orbit is followed exactly.
    expect(followed).toBeGreaterThan(180);
  });

  it('swivels the elbow off an elbow-down pole to reach where the pole alone breaks the shoulder (elevation 30, 10 degrees across)', () => {
    const p = restPose(rig);
    const s = at(p, rig, 'upperarm.r');
    const e = (30 * Math.PI) / 180;
    const az = (10 * Math.PI) / 180;
    for (const dist of [0.35, 0.4, 0.45, 0.5]) {
      const target = add(s, scale([Math.sin(az) * Math.cos(e), Math.sin(e), Math.cos(az) * Math.cos(e)], dist));
      const out = solveTwoBone(p, rig, 'arm.r', target, add(s, [0, -0.6, 0]));
      expect(out.diagnostic, `${dist} m`).toBeUndefined();
      expect(out.residual).toBeLessThan(1e-4);
      expect(insideLimits(out.pose, rig, joints3)).toEqual([]);
    }
  });

  it('does not report a shortfall within the reach tolerance', () => {
    const p = restPose(rig);
    const s = at(p, rig, 'upperarm.r');
    const out = solveTwoBone(p, rig, 'arm.r', add(s, scale(unit([-0.2, -0.6, 0.5]), ARM_REACH + 0.00006)), [s[0], s[1], -1]);
    expect(out.diagnostic).toBeUndefined();
    expect(out.residual).toBeLessThan(REACH_TOLERANCE);
  });

  it('never inverts the elbow across 1,000 seeded random targets, nor the knee across 400', () => {
    const rand = seeded(20261220);
    for (const chain of ['arm.r', 'leg.l'] as const) {
      const p = restPose(rig);
      const upper: JointName = chain === 'arm.r' ? 'upperarm.r' : 'thigh.l';
      const middle: JointName = chain === 'arm.r' ? 'forearm.r' : 'shin.l';
      // The joints a solve changes; every other joint keeps its bytes (checked on one below).
      const chainJoints: JointName[] = chain === 'arm.r' ? ['upperarm.r', 'upperarm.twist.r', 'forearm.r'] : ['thigh.l', 'shin.l'];
      const other: JointName = chain === 'arm.r' ? 'hand.r' : 'foot.l';
      const s = at(p, rig, upper);
      // The elbow points back and out, the knee forward.
      const pole: Vec3 = chain === 'arm.r' ? add(s, [-0.3, -0.3, -0.6]) : add(s, [0, -0.4, 0.8]);
      let clean = 0;
      const reach = dist(at(p, rig, upper), at(p, rig, middle)) + dist(at(p, rig, middle), at(p, rig, chain === 'arm.r' ? 'hand.r' : 'foot.l'));
      // The brief's 1,000 for the elbow; 400 for the knee, whose out-of-reach solves cost the closest-pose search.
      for (let n = 0; n < (chain === 'arm.r' ? 1000 : 400); n++) {
        // A direction uniform on the sphere, at a distance up to 1.3 times the limb's reach.
        const z = rand() * 2 - 1;
        const az = rand() * 2 * Math.PI;
        const ring = Math.sqrt(1 - z * z);
        const target = add(s, scale([ring * Math.cos(az), z, ring * Math.sin(az)], rand() * 1.3 * reach));
        const out = solveTwoBone(p, rig, chain, target, pole);
        expect(Array.from(out.pose.local).every(Number.isFinite), `target ${target}`).toBe(true);
        expect(localOf(out.pose, other)).toEqual(localOf(p, other));
        const flex = anglesOf(out.pose, rig, middle)[0];
        expect(flex, `${chain} ${target}`).toBeGreaterThanOrEqual(-1e-3);
        expect(flex, `${chain} ${target}`).toBeLessThanOrEqual(150 + 1e-3);
        expect(insideLimits(out.pose, rig, chainJoints), `${chain} ${target} ${out.diagnostic?.code} ${insideLimits(out.pose, rig, chainJoints)}`).toEqual([]);
        if (out.diagnostic === undefined) {
          clean++;
          expect(out.residual).toBeLessThan(0.001);
          const mid = at(out.pose, rig, middle);
          const off = offLine(mid, s, target);
          if (len(off) > 1e-4) expect(dot(off, offLine(pole, s, target)), `${chain} ${target}`).toBeGreaterThan(0);
        }
      }
      // A good share of the targets is reached cleanly, so the side checks above have something to check.
      expect(clean).toBeGreaterThan(chain === 'arm.r' ? 100 : 40);
    }
  });

  it('refuses non-finite targets and poles by name', () => {
    const p = restPose(rig);
    expect(() => solveTwoBone(p, rig, 'arm.l', [Number.NaN, 1, 0], [0, 0, 0])).toThrow(/target/);
    expect(() => solveTwoBone(p, rig, 'arm.l', [0.3, 1, 0.3], [0, Infinity, 0])).toThrow(/pole/);
  });
});

describe('checkReach', () => {
  it('measures the right palm short of a sack by the arm, before any action', () => {
    const p = restPose(rig);
    const shoulder = at(p, rig, 'upperarm.r');
    const g = rig.sockets['grip.r'];
    const reach = ARM_REACH + len(g.offset);
    const near = add(shoulder, scale(unit([0, -1, 0.4]), reach - 0.05));
    expect(checkReach(p, rig, 'grip.r', near)).toEqual({ reachable: true, shortfall: 0 });
    const far = add(shoulder, scale(unit([0, -1, 0.4]), reach + 0.084));
    const r = checkReach(p, rig, 'grip.r', far);
    expect(r.reachable).toBe(false);
    expect(Math.abs(r.shortfall - 0.084)).toBeLessThan(1e-9);
  });

  it('measures a socket no limb carries by its distance', () => {
    const p = restPose(rig);
    const s = rig.sockets['shoulder.r'].rest;
    expect(checkReach(p, rig, 'shoulder.r', s).reachable).toBe(true);
    const r = checkReach(p, rig, 'shoulder.r', add(s, [0, 0.1, 0]));
    expect(r.reachable).toBe(false);
    expect(Math.abs(r.shortfall - 0.1)).toBeLessThan(1e-6);
  });
});

describe('clampLimits', () => {
  it('leaves a pose inside its limits byte for byte and reports nothing', () => {
    const p = posed(rig, { 'forearm.l': [90, 0, 0], 'thigh.r': [60, 10, -20], 'upperarm.r': [120, 40, 30], pelvis: [30, 5, 10] });
    const out = clampLimits(p, rig);
    expect(out.violations).toEqual([]);
    expect(Array.from(out.pose.local)).toEqual(Array.from(p.local));
  });

  it('brings a hyperextended knee back to straight and names it', () => {
    const p = posed(rig, { 'shin.l': [-20, 0, 0] });
    const out = clampLimits(p, rig);
    expect(out.violations).toHaveLength(1);
    const v = out.violations[0];
    expect(v.joint).toBe('shin.l');
    expect(Math.abs(v.excess - 20)).toBeLessThan(0.01);
    expect(v.channels).toEqual([{ channel: 'flex', measured: expect.closeTo(-20, 3), bound: 0 }]);
    expect(Math.abs(anglesOf(out.pose, rig, 'shin.l')[0])).toBeLessThan(0.01);
    expect(insideLimits(out.pose, rig)).toEqual([]);
  });

  it('limits the upper arm in swing-twist form: a flexed arm crosses the midline to the AAOS horizontal limit', () => {
    const joint = 'upperarm.r';
    const f = swingFrame(joint);
    const o = JOINT_INDEX[joint] * 4;
    const N: Quat = [rig.neutralLocal[o], rig.neutralLocal[o + 1], rig.neutralLocal[o + 2], rig.neutralLocal[o + 3]];
    // The arm horizontal, `past` degrees across the front past straight ahead (medial is -lateral), no twist.
    const across = (past: number): Quat => {
      const p = (past * Math.PI) / 180;
      return quatMultiply(N, quatFromTo(f.bone, [f.forward[0] * Math.cos(p) - f.lateral[0] * Math.sin(p), f.forward[1] * Math.cos(p) - f.lateral[1] * Math.sin(p), f.forward[2] * Math.cos(p) - f.lateral[2] * Math.sin(p)]));
    };
    // Horizontal flexion from the abducted position: 90 + 45 = 135 degrees (AAOS about 135).
    expect(swingLimit(swingCone(HUMANOID_RIG.joints[JOINT_INDEX[joint]].limits), -45)).toBeCloseTo(90, 9);
    expect(clampJoint(rig, joint, across(40)).excess).toBe(0);
    const out = clampJoint(rig, joint, across(50));
    expect(out.channels.map((c) => c.channel)).toEqual(['swing']);
    // Shortened along its own azimuth to the cone's 150 - 120 * 50 / 90 = 83.33 degrees.
    expect(out.excess).toBeCloseTo(90 - (150 - (120 * 50) / 90), 3);
    // An arm forward with a small twist, at the angle order's singular flex 90, is inside and kept byte for byte.
    const q = localRotation(rig, joint, [90, 20, -10]);
    expect(clampJoint(rig, joint, q)).toMatchObject({ local: q, excess: 0 });
    // The arm forward and rolled about itself by 170 (the angle reading (90, 140, -30)) is outside: twist, not swing.
    const rolled = clampJoint(rig, joint, localRotation(rig, joint, [90, 140, -30]));
    expect(rolled.channels.map((c) => c.channel)).toEqual(['twist']);
    expect(insideSwingLimits(joint, anatomicalOf(rig, joint, rolled.local))).toBe(true);
  });

  it('keeps a sumo squat thigh (flexed 100, spread 45) and honours a knees-out pole in a deep squat within 1 degree', () => {
    // The thigh 100 degrees from hanging, 45 degrees out from straight ahead: inside the hip's cone, left as it is.
    const f = swingFrame('thigh.l');
    const o = JOINT_INDEX['thigh.l'] * 4;
    const N: Quat = [rig.neutralLocal[o], rig.neutralLocal[o + 1], rig.neutralLocal[o + 2], rig.neutralLocal[o + 3]];
    const sw = (100 * Math.PI) / 180;
    const az = (45 * Math.PI) / 180;
    const dir = add(scale(f.bone, Math.cos(sw)), scale(add(scale(f.forward, Math.cos(az)), scale(f.lateral, Math.sin(az))), Math.sin(sw)));
    const sumo = quatMultiply(N, quatFromTo(f.bone, dir));
    expect(clampJoint(rig, 'thigh.l', sumo).excess).toBe(0);
    // Hips 0.45 m down over the feet, each knee's pole 40 degrees out from straight ahead.
    const rest = restPose(rig);
    for (const out of [20, 40]) {
      let p: Pose = { root: { position: [0, -0.45, 0], rotation: [0, 0, 0, 1] }, local: rest.local.slice() };
      for (const side of ['l', 'r'] as const) {
        const ankle = at(rest, rig, `foot.${side}`);
        const hip = at(p, rig, `thigh.${side}`);
        const a = (out * Math.PI) / 180;
        const mid = scale(add(hip, ankle), 0.5);
        const pole = add(mid, [(side === 'l' ? 1 : -1) * Math.sin(a), 0, Math.cos(a)]);
        const solved = solveTwoBone(p, rig, `leg.${side}`, ankle, pole);
        expect(solved.diagnostic, `${side} ${out}`).toBeUndefined();
        p = solved.pose;
        const knee = offLine(at(p, rig, `shin.${side}`), hip, ankle);
        const want = offLine(pole, hip, ankle);
        const angle = (Math.acos(Math.max(-1, Math.min(1, dot(knee, want) / len(knee) / len(want)))) * 180) / Math.PI;
        expect(angle, `${side} knee ${out} out`).toBeLessThan(1);
      }
    }
  });

  it('clamps continuously along smooth paths through the singular flex 90 (pelvis, upper arm, thigh)', () => {
    // Bound: the radial swing clamp moves the bone by at most (1 + |d limit / d azimuth|) / sin(swing) times the
    // input's move, at most (1 + 120 / 90) / sin 30 = 4.67 (the steepest cone side, the narrowest cone side); the twist
    // clamp is 1-Lipschitz. So each 0.1 degree input step may move the output by at most 5 x 0.1 + 0.05 (float32).
    const rand = seeded(9001);
    for (const joint of ['upperarm.r', 'thigh.l', 'pelvis'] as const) {
      const l = HUMANOID_RIG.joints[JOINT_INDEX[joint]].limits;
      let worst = 0;
      for (let path = 0; path < 30; path++) {
        const start = localRotation(rig, joint, [
          Math.min(l.flex[1], 70 + rand() * 40),
          l.abduct[0] - 20 + rand() * (l.abduct[1] - l.abduct[0] + 40),
          l.twist[0] - 20 + rand() * (l.twist[1] - l.twist[0] + 40),
        ]);
        const axis = unit([rand() - 0.5, rand() - 0.5, rand() - 0.5]);
        let prevIn: Quat | null = null;
        let prevOut: Quat | null = null;
        for (let k = 0; k <= 300; k++) {
          const q = quatMultiply(start, quatFromAxisAngle(axis, (k * 0.1 * Math.PI) / 180));
          const out = clampJoint(rig, joint, q);
          expect(insideSwingLimits(joint, anatomicalOf(rig, joint, out.local)), `${joint} path ${path} step ${k}`).toBe(true);
          // Continuity is claimed near the limits: skip steps whose input twist lies more than 60 degrees outside its
          // range (the clamp switches ends in the middle of the excluded arc, at least 90 degrees outside, by design).
          const tw = swingTwistAngles(joint, anatomicalOf(rig, joint, q)).twist;
          const near = tw > l.twist[0] - 60 && tw < l.twist[1] + 60;
          if (prevIn && prevOut && near) {
            const stepOut = rotationAngle(prevOut, out.local);
            worst = Math.max(worst, stepOut / rotationAngle(prevIn, q));
            expect(stepOut, `${joint} path ${path} step ${k} in ${JSON.stringify(swingTwistAngles(joint, anatomicalOf(rig, joint, q)))} prev ${JSON.stringify(swingTwistAngles(joint, anatomicalOf(rig, joint, prevIn)))}`).toBeLessThan(5 * rotationAngle(prevIn, q) + 0.05);
          }
          prevIn = near ? q : null;
          prevOut = near ? out.local : null;
        }
      }
      expect(worst).toBeGreaterThan(0);
    }
  });

  it('returns the closest rotation inside the limits for an elbow bent sideways', () => {
    // The forearm is a hinge: the sideways part goes, the bend stays.
    const q = localRotation(rig, 'forearm.l', [60, 10, 0]);
    const out = clampJoint(rig, 'forearm.l', q);
    const a = anatomicalAngles(rig, 'forearm.l', out.local);
    expect(Math.abs(a[1])).toBeLessThan(0.01);
    expect(Math.abs(a[2])).toBeLessThan(0.01);
    expect(Math.abs(a[0] - 60)).toBeLessThan(1);
    // The closest: no rotation inside the limits is nearer than the one returned (a scan of the hinge's range).
    let best = Infinity;
    for (let f = 0; f <= 150; f += 0.05) best = Math.min(best, rotationAngle(q, localRotation(rig, 'forearm.l', [f, 0, 0])));
    expect(out.excess).toBeLessThanOrEqual(best + 1e-3);
    expect(out.excess).toBeGreaterThan(9);
    expect(out.excess).toBeLessThanOrEqual(10 + 1e-6);
  });
});

describe('distributeLook', () => {
  it('splits a look 90 degrees to the side: eyes at most 30, head at most 45 on the chest, the chest the rest within its limits', () => {
    const p = restPose(rig);
    const gaze = rig.sockets.gaze.rest;
    // 90 degrees to the figure's left at eye height, 5 m away.
    const target: Vec3 = [gaze[0] + 5, gaze[1], gaze[2]];
    const out = distributeLook(p, rig, target, { eyes: 0.3, head: 0.3, neck: 0.2, chest: 0.2 });
    const chest = anglesOf(out, rig, 'chest')[2];
    const headOnChest = anglesOf(out, rig, 'neck')[2] + anglesOf(out, rig, 'head')[2];
    for (const eye of ['eye.l', 'eye.r'] as const) {
      const yaw = anglesOf(out, rig, eye)[1];
      expect(yaw).toBeLessThanOrEqual(30 + 1e-3);
      expect(yaw).toBeGreaterThan(20);
      // The eye's forward (+Z) points at the target within 1 degree.
      const fwd = quatRotate(rotationAt(out, rig, eye), [0, 0, 1]);
      const to = unit(sub(target, at(out, rig, eye)));
      expect(dot(fwd, to)).toBeGreaterThan(Math.cos(Math.PI / 180));
      expect(Math.abs(chest + headOnChest + yaw - 90)).toBeLessThan(2);
    }
    expect(headOnChest).toBeLessThanOrEqual(45 + 1e-3);
    expect(headOnChest).toBeGreaterThan(30);
    expect(chest).toBeGreaterThan(5);
    expect(chest).toBeLessThanOrEqual(20 + 1e-3);
    expect(insideLimits(out, rig)).toEqual([]);
  });

  it('gives the chest the rest when the weights ask the eyes for more than their cap', () => {
    const p = restPose(rig);
    const gaze = rig.sockets.gaze.rest;
    const target: Vec3 = [gaze[0] + 5, gaze[1], gaze[2]];
    const out = distributeLook(p, rig, target, { eyes: 1, head: 0, neck: 0, chest: 0 });
    const chest = anglesOf(out, rig, 'chest')[2];
    const headOnChest = anglesOf(out, rig, 'neck')[2] + anglesOf(out, rig, 'head')[2];
    const yaw = anglesOf(out, rig, 'eye.l')[1];
    expect(yaw).toBeLessThanOrEqual(30 + 1e-3);
    expect(chest).toBeLessThanOrEqual(20 + 1e-3);
    expect(headOnChest).toBeLessThanOrEqual(45 + 1e-3);
    expect(Math.abs(chest + headOnChest + yaw - 90)).toBeLessThan(2);
  });

  it('is absolute: a head already turned away comes back to the target, whatever the input look', () => {
    const W = { eyes: 0.3, head: 0.3, neck: 0.2, chest: 0.2 };
    const gaze = rig.sockets.gaze.rest;
    const ahead: Vec3 = [gaze[0] + 0.3, gaze[1], gaze[2] + 5];
    const fresh = distributeLook(restPose(rig), rig, ahead, W);
    // The head, neck and chest turned 40 degrees the other way and the eyes 25, then the same look.
    const turned = posed(rig, { chest: [0, 0, -15], neck: [10, 0, -20], head: [-5, 0, -20], 'eye.l': [0, -25, 0], 'eye.r': [0, -25, 0] });
    const again = distributeLook(turned, rig, ahead, W);
    for (const j of ['chest', 'neck', 'head', 'eye.l', 'eye.r'] as const) {
      expect(rotationAngle(localOf(again, j), localOf(fresh, j)), j).toBeLessThan(0.01);
    }
  });

  it('reports LOOK_UNREACHABLE with the remaining angle for a target behind, and keeps the side it turned to', () => {
    const W = { eyes: 0.3, head: 0.3, neck: 0.2, chest: 0.2 };
    const gaze = rig.sockets.gaze.rest;
    const behind = (deg: number): Vec3 => [gaze[0] + 5 * Math.sin((deg * Math.PI) / 180), gaze[1], gaze[2] + 5 * Math.cos((deg * Math.PI) / 180)];
    const first = solveLook(restPose(rig), rig, behind(170), W);
    expect(first.diagnostic?.code).toBe(LOOK_UNREACHABLE);
    // The eyes 30, the head on the chest 45, the chest 20: 95 of the 170 degrees, about 75 left.
    expect(Math.abs(first.residual - 75)).toBeLessThan(3);
    expect(first.diagnostic!.measured).toBe(first.residual);
    expect(anglesOf(first.pose, rig, 'chest')[2]).toBeGreaterThan(19);
    // The target crosses straight behind to 190 (-170): the body keeps turning left instead of flipping right.
    let pose = first.pose;
    for (const deg of [175, 179.9, 180.1, 185, 190]) {
      pose = solveLook(pose, rig, behind(deg), W).pose;
      expect(anglesOf(pose, rig, 'chest')[2], `target at ${deg}`).toBeGreaterThan(19);
    }
    // From a head facing straight ahead, behind-right is turned to on the right.
    expect(anglesOf(distributeLook(restPose(rig), rig, behind(190), W), rig, 'chest')[2]).toBeLessThan(-19);
  });

  it('leaves the rest of the pose as it was and refuses weights that sum to zero', () => {
    const p = posed(rig, { spine1: [20, 0, 0], 'forearm.r': [70, 0, 0] });
    const gaze = at(p, rig, 'head');
    const out = distributeLook(p, rig, [gaze[0] + 0.5, gaze[1] - 0.3, gaze[2] + 2], { eyes: 0.4, head: 0.3, neck: 0.15, chest: 0.15 });
    expect(localOf(out, 'spine1')).toEqual(localOf(p, 'spine1'));
    expect(localOf(out, 'forearm.r')).toEqual(localOf(p, 'forearm.r'));
    expect(() => distributeLook(p, rig, [0, 1.5, 3], { eyes: 0, head: 0, neck: 0, chest: 0 })).toThrow(/weights/);
  });
});
