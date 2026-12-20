import { describe, expect, it } from 'vitest';
import {
  anatomicalAngles,
  checkReach,
  clampJoint,
  clampLimits,
  distributeLook,
  GRIP_UNREACHABLE,
  HUMANOID_RIG,
  JOINT_INDEX,
  JOINT_LIMIT,
  JOINT_NAMES,
  localRotation,
  quatRotate,
  REACH_DEGENERATE,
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
/** The angle in degrees between two rotations. */
const rotationAngle = (a: Quat, b: Quat): number => {
  const d = Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]));
  return (2 * Math.acos(d) * 180) / Math.PI;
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

/** The joints (all but the root when not given) whose angle reading lies outside their limits (by more than 0.01 degrees). */
function insideLimits(p: Pose, r: RigInstance, joints: readonly JointName[] = JOINT_NAMES.slice(1)): string[] {
  const out: string[] = [];
  for (const name of joints) {
    const l = HUMANOID_RIG.joints[JOINT_INDEX[name]].limits;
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

  it('never inverts the elbow or the knee across 1,000 seeded random targets each', () => {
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
      for (let n = 0; n < 1000; n++) {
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
        expect(insideLimits(out.pose, rig, chainJoints), `${chain} ${target}`).toEqual([]);
        if (out.diagnostic === undefined) {
          clean++;
          expect(out.residual).toBeLessThan(0.001);
          const mid = at(out.pose, rig, middle);
          const off = offLine(mid, s, target);
          if (len(off) > 1e-4) expect(dot(off, offLine(pole, s, target)), `${chain} ${target}`).toBeGreaterThan(0);
        }
      }
      // A good share of the targets is reached cleanly, so the side checks above have something to check.
      expect(clean).toBeGreaterThan(100);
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

  it('keeps a rotation at the singular flex 90 whose angle split reads outside but another split is inside', () => {
    // At flex +90 only abduct - twist is defined. (90, 140, -30) is inside the upper arm's limits; anatomicalAngles
    // returns the same rotation as (90, 170, 0), whose abduct is past 150. An Euler clamp would move the arm 20 degrees.
    for (const [joint, angles] of [['upperarm.r', [90, 140, -30]], ['thigh.l', [90, 40, -40]]] as const) {
      const q = localRotation(rig, joint, angles);
      const read = anatomicalAngles(rig, joint, q);
      const l = HUMANOID_RIG.joints[JOINT_INDEX[joint]].limits;
      expect(read[1] > l.abduct[1] || read[1] < l.abduct[0], `${joint} reads ${read}`).toBe(true);
      const out = clampJoint(rig, joint, q);
      expect(out.excess).toBe(0);
      expect(out.local).toEqual(q);
      const p = posed(rig, { [joint]: angles });
      expect(clampLimits(p, rig).violations).toEqual([]);
    }
  });

  it('moves continuously along a path through the singular flex 90 that leaves the limits', () => {
    for (const joint of ['upperarm.r', 'thigh.l', 'pelvis'] as const) {
      const l = HUMANOID_RIG.joints[JOINT_INDEX[joint]].limits;
      let prevIn: Quat | null = null;
      let prevOut: Quat | null = null;
      for (let k = 0; k <= 400; k++) {
        // The flex sweeps across 90 with the abduct 12 degrees past its upper bound and the twist near its lower one.
        const flex = Math.min(l.flex[1], 80 + (k / 400) * 20);
        const q = localRotation(rig, joint, [flex, l.abduct[1] + 12, l.twist[0] + 2]);
        const out = clampJoint(rig, joint, q);
        // Inside: the returned angles lie in the box and give the returned rotation. (At flex exactly 90 the reading of
        // out.local lumps abduct and twist together, so it is not the test of being inside.)
        const a = out.angles;
        expect(rotationAngle(localRotation(rig, joint, a), out.local), `${joint} at step ${k}`).toBeLessThan(1e-3);
        (['flex', 'abduct', 'twist'] as const).forEach((ch, c) => {
          expect(a[c], `${joint} ${ch} at step ${k}`).toBeGreaterThanOrEqual(l[ch][0] - 0.01);
          expect(a[c], `${joint} ${ch} at step ${k}`).toBeLessThanOrEqual(l[ch][1] + 0.01);
        });
        if (prevIn && prevOut) {
          const stepIn = rotationAngle(prevIn, q);
          const stepOut = rotationAngle(prevOut, out.local);
          expect(stepOut, `${joint} step ${k}: input moved ${stepIn.toFixed(4)} degrees`).toBeLessThan(3 * stepIn + 0.05);
        }
        prevIn = q;
        prevOut = out.local;
      }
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

  it('leaves the rest of the pose as it was and refuses weights that sum to zero', () => {
    const p = posed(rig, { spine1: [20, 0, 0], 'forearm.r': [70, 0, 0] });
    const gaze = at(p, rig, 'head');
    const out = distributeLook(p, rig, [gaze[0] + 0.5, gaze[1] - 0.3, gaze[2] + 2], { eyes: 0.4, head: 0.3, neck: 0.15, chest: 0.15 });
    expect(localOf(out, 'spine1')).toEqual(localOf(p, 'spine1'));
    expect(localOf(out, 'forearm.r')).toEqual(localOf(p, 'forearm.r'));
    expect(() => distributeLook(p, rig, [0, 1.5, 3], { eyes: 0, head: 0, neck: 0, chest: 0 })).toThrow(/weights/);
  });
});
