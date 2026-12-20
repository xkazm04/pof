import { describe, expect, it } from 'vitest';
import {
  advanceMotion,
  anatomicalAngles,
  armAbductionFor,
  atSpeed,
  walkTiming,
  attachmentPosition,
  clampLimits,
  createMotionState,
  DEFAULT_WALK,
  gaitPose,
  JOINT_INDEX,
  jointPosition,
  jointRotation,
  planWalk,
  quatConjugate,
  quatRotate,
  rigFor,
  rootAt,
  samplePose,
  standingFeet,
  TORSO_DEPTH_RATIO,
  torsoHalfWidth,
  worldJoints,
  type JointName,
  type Pose,
  type Quat,
  type RigMeasurements,
  type Vec3,
  type WalkPlan,
} from '../src/index.ts';

/** The miller's skeleton and girths (engine-character's MILLER, copied: engine-character depends on this package). */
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
const WAIST_GIRTH = 1.04;
const HIP_GIRTH = 1.04;
/** The arm's radius the clearance is computed with (design, as gait.ts states it). */
const ARM_RADIUS = 0.045;
const rig = rigFor(MILLER);
const DEG = Math.PI / 180;
const START = standingFeet([0, 0], 0, DEFAULT_WALK.stepWidth);
const plan: WalkPlan = planWalk([[0, 0], [0, 12]], DEFAULT_WALK, START, { rig });
const abduction = armAbductionFor(rig, WAIST_GIRTH);

interface Sample {
  t: number;
  pose: Pose;
  w: ReturnType<typeof worldJoints>;
  contact: { l: string; r: string };
}
function sampleAt(t: number): Sample {
  const r = rootAt(plan, t);
  const g = gaitPose(plan, t, rig, { root: r, armAbduction: abduction });
  return { t, pose: g.pose, w: worldJoints(g.pose, rig), contact: { l: g.feet.l.contact, r: g.feet.r.contact } };
}
const local = (p: Pose, j: JointName): Quat => {
  const o = JOINT_INDEX[j] * 4;
  return [p.local[o], p.local[o + 1], p.local[o + 2], p.local[o + 3]];
};
const angles = (p: Pose, j: JointName): [number, number, number] => anatomicalAngles(rig, j, local(p, j));
/** A world rotation's yaw (about +Y, 0 facing +Z) in degrees. */
const yawOf = (q: Quat): number => {
  const f = quatRotate(q, [0, 0, 1]);
  return Math.atan2(f[0], f[2]) / DEG;
};
/** A world rotation's roll: how far its +X axis tips out of the ground plane, in degrees. */
const rollOf = (q: Quat): number => Math.asin(quatRotate(q, [1, 0, 0])[1]) / DEG;
const range = (v: number[]): number => Math.max(...v) - Math.min(...v);
function correlation(a: number[], b: number[]): number {
  const ma = a.reduce((s, x) => s + x, 0) / a.length;
  const mb = b.reduce((s, x) => s + x, 0) / b.length;
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < a.length; i++) {
    sab += (a[i] - ma) * (b[i] - mb);
    saa += (a[i] - ma) ** 2;
    sbb += (b[i] - mb) ** 2;
  }
  return sab / Math.sqrt(saa * sbb);
}

// Two cruise cycles, from 3 s (well after the start) on.
const cycleTicks = plan.timing.cycleSeconds * 60;
const cruise: Sample[] = [];
for (let t = 180; t < 180 + 2 * cycleTicks; t++) cruise.push(sampleAt(t));

describe('the gait drives the whole body (round 12, 2A)', () => {
  it('the pelvis turns, lists and tilts within the published excursions, and bobs', () => {
    const tilt = cruise.map((s) => angles(s.pose, 'pelvis')[0]);
    const roll = cruise.map((s) => angles(s.pose, 'pelvis')[1]);
    const yaw = cruise.map((s) => angles(s.pose, 'pelvis')[2]);
    // Transverse rotation about +-pelvisYaw (5): 8-12 degrees total.
    expect(range(yaw)).toBeGreaterThan(8);
    expect(range(yaw)).toBeLessThan(12);
    // Obliquity 6-11 degrees total, tilt 2-5 degrees total (AAPM&R, round 12's table).
    expect(range(roll)).toBeGreaterThanOrEqual(6);
    expect(range(roll)).toBeLessThanOrEqual(11);
    expect(range(tilt)).toBeGreaterThanOrEqual(2);
    expect(range(tilt)).toBeLessThanOrEqual(5);
    // The pelvis rises and falls 2.5-6 cm a step (vertical excursion of the centre of mass in walking).
    const y = cruise.map((s) => jointPosition(s.w, 'pelvis')[1]);
    expect(range(y)).toBeGreaterThan(0.025);
    expect(range(y)).toBeLessThan(0.06);
    // And sways toward the stance foot.
    const x = cruise.map((s) => jointPosition(s.w, 'pelvis')[0]);
    expect(range(x)).toBeGreaterThan(0.02);
    expect(range(x)).toBeLessThan(0.07);
  });

  it('the thorax counter-rotates against the pelvis, and the head stays steady', () => {
    const pelvisYaw = cruise.map((s) => yawOf(jointRotation(s.w, 'pelvis')));
    const chestYaw = cruise.map((s) => yawOf(jointRotation(s.w, 'chest')));
    expect(correlation(pelvisYaw, chestYaw)).toBeLessThan(-0.5);
    expect(range(chestYaw)).toBeGreaterThan(3);
    const headYaw = cruise.map((s) => yawOf(jointRotation(s.w, 'head')));
    const headRoll = cruise.map((s) => rollOf(jointRotation(s.w, 'head')));
    expect(range(headYaw)).toBeLessThan(0.4 * range(pelvisYaw));
    expect(range(headRoll)).toBeLessThan(2);
  });

  it('each arm swings opposite its leg, the elbow with it, and lags the leg', () => {
    const armR = cruise.map((s) => angles(s.pose, 'upperarm.r')[0]);
    const legLForward = cruise.map((s) => jointPosition(s.w, 'foot.l')[2] - jointPosition(s.w, 'foot.r')[2]);
    expect(correlation(armR, legLForward)).toBeGreaterThan(0.5);
    expect(range(armR)).toBeGreaterThan(25);
    expect(range(armR)).toBeLessThan(45);
    const elbowR = cruise.map((s) => angles(s.pose, 'forearm.r')[0]);
    expect(range(elbowR)).toBeGreaterThan(8);
    // The right arm's forward peak comes after the left heel strike, within 15 % of the cycle.
    const peak = cruise[armR.indexOf(Math.max(...armR))].t;
    const strike = plan.steps.filter((s) => s.side === 'l' && s.land <= peak).at(-1)!.land;
    expect((peak - strike) / cycleTicks).toBeGreaterThan(0);
    expect((peak - strike) / cycleTicks).toBeLessThan(0.15);
  });

  it('the shoulders move with the arms: the clavicle protracts as its arm swings forward', () => {
    const armR = cruise.map((s) => angles(s.pose, 'upperarm.r')[0]);
    const clavR = cruise.map((s) => angles(s.pose, 'clavicle.r')[0]);
    expect(correlation(armR, clavR)).toBeGreaterThan(0.5);
  });

  it('the knee bends to about 15 degrees at loading', () => {
    const lands = plan.steps.filter((s) => s.side === 'r' && s.kind === 'walk' && s.land > 150 && s.land < 450);
    expect(lands.length).toBeGreaterThan(2);
    for (const s of lands) {
      let peak = 0;
      for (let t = Math.ceil(s.land); t < s.land + 0.25 * cycleTicks; t++) peak = Math.max(peak, angles(sampleAt(t).pose, 'shin.r')[0]);
      expect(peak).toBeGreaterThanOrEqual(10);
      expect(peak).toBeLessThanOrEqual(20);
    }
  });

  it('a planted foot moves at most 2 mm while locked, heel strike to toe-off', () => {
    let worst = 0;
    let checked = 0;
    for (const side of ['l', 'r'] as const) {
      let heelRef: Vec3 | undefined;
      let toeRef: Vec3 | undefined;
      let last = 'swing';
      for (let t = 0; t <= plan.end; t++) {
        const s = sampleAt(t);
        const c = s.contact[side];
        const heel = attachmentPosition(s.w, rig.landmarks[`heel.${side}`]);
        const toe = jointPosition(s.w, `toe.${side}`);
        if (c === 'swing') {
          heelRef = toeRef = undefined;
        } else {
          if (c === 'heel' || c === 'flat' || c === 'stand') heelRef ??= heel;
          if (c === 'flat' || c === 'toe' || c === 'stand') toeRef ??= toe;
          if (c !== 'toe' && heelRef) worst = Math.max(worst, Math.hypot(heel[0] - heelRef[0], heel[1] - heelRef[1], heel[2] - heelRef[2]));
          if (c !== 'heel' && toeRef) worst = Math.max(worst, Math.hypot(toe[0] - toeRef[0], toe[1] - toeRef[1], toe[2] - toeRef[2]));
          if (last !== c) checked++;
        }
        last = c;
      }
    }
    expect(checked).toBeGreaterThan(20);
    expect(worst).toBeLessThanOrEqual(0.002);
  });

  it('keeps every leg, trunk and arm joint inside its limits, and the soles above the ground', () => {
    for (let t = 0; t <= plan.end; t += 3) {
      const s = sampleAt(t);
      const v = clampLimits(s.pose, rig).violations.filter((x) => x.excess > 0.5);
      expect(v.map((x) => `${x.joint} ${x.excess.toFixed(1)}`)).toEqual([]);
      for (const side of ['l', 'r'] as const) {
        expect(attachmentPosition(s.w, rig.landmarks[`heel.${side}`])[1]).toBeGreaterThan(-0.002);
        expect(attachmentPosition(s.w, rig.landmarks[`toeTip.${side}`])[1]).toBeGreaterThan(-0.002);
      }
    }
  });

  it('the arms clear the torso: elbows outside the waist and wrists outside the hips', () => {
    expect(abduction).toBeGreaterThan(8);
    expect(abduction).toBeLessThan(20);
    const outside = (s: Sample, joint: JointName, frame: JointName, girth: number): number => {
      const a = torsoHalfWidth(girth) + ARM_RADIUS;
      const b = torsoHalfWidth(girth) * TORSO_DEPTH_RATIO + ARM_RADIUS;
      const p = jointPosition(s.w, joint);
      const o = jointPosition(s.w, frame);
      const l = quatRotate(quatConjugate(jointRotation(s.w, frame)), [p[0] - o[0], p[1] - o[1], p[2] - o[2]]);
      return (l[0] / a) ** 2 + (l[2] / b) ** 2;
    };
    for (const s of cruise) {
      for (const side of ['l', 'r'] as const) {
        expect(outside(s, `forearm.${side}`, 'spine2', WAIST_GIRTH)).toBeGreaterThanOrEqual(1);
        expect(outside(s, `hand.${side}`, 'pelvis', HIP_GIRTH)).toBeGreaterThanOrEqual(1);
      }
    }
  });
});

describe('the gait in the motion state', () => {
  it('samplePose of a walking state is pure and deterministic', () => {
    let s = advanceMotion(createMotionState({}), { walk: { path: [[0, 0], [0, 3]], params: DEFAULT_WALK, body: MILLER } }, {}, 1);
    s = advanceMotion(s, {}, {}, 90);
    const before = structuredClone(s);
    const a = samplePose(s, 0.25, rig);
    const b = samplePose(s, 0.25, rig);
    expect(s).toEqual(before);
    expect(Array.from(a.local)).toEqual(Array.from(b.local));
    expect(a.root).toEqual(b.root);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });

  it('alpha 1 equals alpha 0 one tick later', () => {
    let s = advanceMotion(createMotionState({}), { walk: { path: [[0, 0], [0, 3]], params: DEFAULT_WALK, body: MILLER } }, {}, 1);
    s = advanceMotion(s, {}, {}, 70);
    const a = samplePose(s, 1, rig);
    const b = samplePose(advanceMotion(s, {}, {}, 1), 0, rig);
    for (let i = 0; i < a.local.length; i++) expect(a.local[i]).toBeCloseTo(b.local[i], 5);
    for (let k = 0; k < 3; k++) expect(a.root.position[k]).toBeCloseTo(b.root.position[k], 6);
  });
});

/**
 * A walk run through the motion contract, one gait sample a tick (the same evaluation samplePose makes), from a
 * standing start through the stop and the settling.
 */
function runWalk(path: [number, number][], speed = DEFAULT_WALK.speed): { samples: ReturnType<typeof gaitPose>[]; diagnostics: number; quickest: number } {
  const params = atSpeed(DEFAULT_WALK, speed);
  let s = advanceMotion(createMotionState({}), { walk: { path, params, body: MILLER, armAbduction: abduction } }, {}, 1);
  const sf = s.gait!.plan.timing.stanceFraction;
  // The quickest stride the walk takes (seconds): turns and reach are met by quicker steps.
  const quickest = Math.min(...s.gait!.plan.steps.map((st) => (st.land - st.lift) / (1 - sf) / 60));
  const out: ReturnType<typeof gaitPose>[] = [];
  const end = s.gait!.startTick + s.gait!.plan.end + 10;
  while (s.tick <= end) {
    const g = s.gait!;
    const t = s.tick - g.startTick;
    const r = rootAt(g.plan, t);
    out.push(gaitPose(g.plan, t, rig, { root: { position: [r.position[0] + g.offset[0], r.position[1] + g.offset[1]], heading: r.heading }, armAbduction: abduction }));
    s = advanceMotion(s, {}, {}, 1);
  }
  return { samples: out, diagnostics: s.gait!.diagnostics.length, quickest };
}

const quatAngle = (a: ArrayLike<number>, b: ArrayLike<number>): number => {
  const d = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]);
  return (2 * Math.acos(Math.min(1, d))) / DEG;
};

const WALKS: { name: string; path: [number, number][]; speed?: number }[] = [
  { name: 'a start and a stop', path: [[0, 0], [0, 4]] },
  { name: 'a 90 degree corner', path: [[0, 0], [0, 2.5], [1.5, 2.5]] },
  { name: 'a 180 degree turn in place', path: [[0, 0], [0, -1.5]] },
  { name: 'a 1.6 m/s walk', path: [[0, 0], [0, 4]], speed: 1.6 },
  { name: 'a walk starting with a 45 degree turn in place', path: [[0, 0], [Math.sin(Math.PI / 4) * 1.5, Math.cos(Math.PI / 4) * 1.5]] },
  { name: 'a walk starting with a 60 degree turn in place', path: [[0, 0], [Math.sin(Math.PI / 3) * 1.5, Math.cos(Math.PI / 3) * 1.5]] },
];

describe('continuity from tick to tick (fix round 1: no pops at start, turns and stop)', () => {
  for (const walk of WALKS) {
    it(`${walk.name}: the pelvis, the joints and the body's placement move without a jump, and planted feet stay`, () => {
      const { samples, diagnostics, quickest } = runWalk(walk.path, walk.speed);
      expect(diagnostics).toBe(0);
      // The bounds are set at the miller's cruise stride (1.04 s at 1.25 m/s). A quicker stride (a faster walk, a turn's
      // quicker steps) moves the joints faster: their speeds grow with the stepping rate and their accelerations with
      // its square, so the bounds scale by the walk's quickest stride against the cruise one.
      const pace = Math.max(1, walkTiming(DEFAULT_WALK).cycleSeconds / quickest);
      const W = samples.map((s) => worldJoints(s.pose, rig));
      const pelvisY = W.map((w) => jointPosition(w, 'pelvis')[1]);
      let dy = 0;
      let ddy = 0;
      let root2 = 0;
      for (let i = 1; i < samples.length; i++) {
        dy = Math.max(dy, Math.abs(pelvisY[i] - pelvisY[i - 1]));
        if (i > 1) {
          ddy = Math.max(ddy, Math.abs(pelvisY[i] - 2 * pelvisY[i - 1] + pelvisY[i - 2]));
          const p = (k: number): Vec3 => samples[k].pose.root.position;
          root2 = Math.max(root2, Math.hypot(p(i)[0] - 2 * p(i - 1)[0] + p(i - 2)[0], p(i)[2] - 2 * p(i - 1)[2] + p(i - 2)[2]));
        }
      }
      // The pelvis: at most 6.5 mm a tick at 1.25 m/s (0.39 m/s; the body's centre of mass moves up and down at up to
      // about 0.3 m/s in walking), in proportion to the speed, and no step in that speed beyond 3 mm a tick; the body's
      // placement no step beyond 3 mm.
      expect(dy).toBeLessThanOrEqual((0.0065 * (walk.speed ?? DEFAULT_WALK.speed)) / DEFAULT_WALK.speed);
      expect(ddy).toBeLessThanOrEqual(0.003 * pace * pace);
      expect(root2).toBeLessThanOrEqual(0.003 * pace * pace);
      // Every joint: at most 14 degrees a tick (the toes at toe-off are the fastest), and its speed never changing by
      // more than 8 degrees a tick from one tick to the next (the review's pops changed it by 26). One declared event:
      // the push-off, where the ankle and the toes reverse (plantarflexing and extending, then dorsiflexing and flexing)
      // within the two ticks either side of toe-off, held to 12.
      const toeOff = { l: new Set<number>(), r: new Set<number>() };
      for (let i = 1; i < samples.length; i++) {
        for (const side of ['l', 'r'] as const) {
          if (samples[i].feet[side].contact === 'swing' && samples[i - 1].feet[side].contact !== 'swing') for (let k = -2; k <= 2; k++) toeOff[side].add(i + k);
        }
      }
      let speed = 0;
      let jerk = 0;
      let pushOff = 0;
      let where = '';
      const n = rig.rig.joints.length;
      let prev = new Float64Array(n);
      for (let i = 1; i < samples.length; i++) {
        const v = new Float64Array(n);
        for (let j = 1; j < n; j++) {
          v[j] = quatAngle(samples[i].pose.local.subarray(j * 4, j * 4 + 4), samples[i - 1].pose.local.subarray(j * 4, j * 4 + 4));
          speed = Math.max(speed, v[j]);
          if (i < 2) continue;
          const name = rig.rig.joints[j].name;
          const change = Math.abs(v[j] - prev[j]);
          const toeSide = name === 'toe.l' || name === 'foot.l' ? 'l' : name === 'toe.r' || name === 'foot.r' ? 'r' : undefined;
          if (toeSide && toeOff[toeSide].has(i)) pushOff = Math.max(pushOff, change);
          else if (change > jerk) {
            jerk = change;
            where = `${name} at ${i}`;
          }
        }
        prev = v;
      }
      expect(speed).toBeLessThanOrEqual(14 * pace);
      expect(jerk, where).toBeLessThanOrEqual(8 * pace * pace);
      expect(pushOff).toBeLessThanOrEqual(12 * pace * pace);
      // Planted feet: the heel while it bears (heel strike and flat), the ball while it bears (flat and heel rise), each
      // within 2 mm of where it was put down, and no part of a foot below the floor by more than 2 mm.
      let slide = 0;
      for (const side of ['l', 'r'] as const) {
        let heel: Vec3 | undefined;
        let ball: Vec3 | undefined;
        for (let i = 0; i < samples.length; i++) {
          const c = samples[i].feet[side].contact;
          const h = attachmentPosition(W[i], rig.landmarks[`heel.${side}`]);
          const b = attachmentPosition(W[i], rig.landmarks[`ball.${side}`]);
          if (c === 'swing') {
            heel = ball = undefined;
            continue;
          }
          if (c === 'heel' || c === 'flat' || c === 'stand') {
            heel ??= h;
            slide = Math.max(slide, Math.hypot(h[0] - heel[0], h[2] - heel[2]));
          } else heel = undefined;
          if (c !== 'heel') {
            ball ??= b;
            slide = Math.max(slide, Math.hypot(b[0] - ball[0], b[2] - ball[2]));
          }
          for (const n2 of ['heel', 'ball', 'toeTip'] as const) expect(attachmentPosition(W[i], rig.landmarks[`${n2}.${side}`])[1]).toBeGreaterThan(-0.002);
        }
      }
      expect(slide).toBeLessThanOrEqual(0.002);
    });
  }
});

describe('the knee follows the published curve (fix round 2)', () => {
  /**
   * Bands per phase from the normative sagittal knee angle in level walking (Perry and Burnfield, "Gait Analysis",
   * 2nd ed., 2010, ch. 7; Winter, "Biomechanics and Motor Control of Human Movement", 4th ed., 2009, appendix): a
   * loading-response peak of about 15-20 at about 15 % of the cycle, near extension (about 5) through mid and terminal
   * stance to about 45 %, flexing through pre-swing to about 35-40 at toe-off (about 60 %), a swing peak of about
   * 60-65 at 70-75 %. The bands, set by the review before measuring: loading 10-20, at most 20 until 45 %, at most 10
   * at about 40 % (the bin centred at 42.5 %), 35-40 at 60-65 %, swing peak 58-66 at 70-75 %; and pre-swing flexing
   * without extending from 45 % to the peak.
   */
  it('loads to 10-20, stays near extension through mid-stance, flexes to 35-40 at toe-off and peaks at 58-66 in swing', () => {
    const bins: number[][] = Array.from({ length: 20 }, () => []);
    for (let t = 150; t < 480; t++) {
      const g = gaitPose(plan, t, rig, { root: rootAt(plan, t), armAbduction: abduction });
      if (g.phase === undefined || g.envelope < 0.999) continue;
      bins[Math.min(19, Math.floor(g.phase * 20))].push(angles(g.pose, 'shin.r')[0]);
    }
    const k = bins.map((b) => b.reduce((s, v) => s + v, 0) / b.length);
    // Loading response: the peak of the 10-15 and 15-20 % bins.
    expect(Math.max(k[2], k[3])).toBeGreaterThanOrEqual(10);
    expect(Math.max(k[2], k[3])).toBeLessThanOrEqual(20);
    // At most 20 until 45 %.
    for (let b = 0; b < 9; b++) expect(k[b], `bin ${b}`).toBeLessThanOrEqual(20);
    // Mid-stance: at most 10 at about 40 %.
    expect(k[8]).toBeLessThanOrEqual(10);
    // Pre-swing: rising to 35-40 at 60-65 %, never extending on the way to the swing peak.
    expect(k[12]).toBeGreaterThanOrEqual(35);
    expect(k[12]).toBeLessThanOrEqual(40);
    const peak = k.indexOf(Math.max(...k));
    for (let b = 10; b <= peak; b++) expect(k[b], `bin ${b}`).toBeGreaterThan(k[b - 1]);
    // Swing peak 58-66 at 70-75 %.
    expect(k[14]).toBeGreaterThanOrEqual(58);
    expect(k[14]).toBeLessThanOrEqual(66);
    expect(Math.max(...k)).toBeLessThanOrEqual(66);
    expect(peak === 14 || peak === 15).toBe(true);
  });
});
