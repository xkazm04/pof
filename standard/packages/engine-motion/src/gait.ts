/**
 * The biomechanical walk: the parameters (round 12's block) and the body's rhythm at every tick of a walk plan.
 *
 * Round 12, section 2A: "A foot-placement solver alone will give us a puppet with particularly accurate feet. The
 * pelvis, spine, shoulders and head need coordinated movement before the feet are corrected." So `gaitPose` builds the
 * pose in that order, as a direct evaluation per tick (not angle tracks: every value is a function of the plan and the
 * time, so sampling stays pure):
 *  1. the gait phase and the walk's envelope (how far into the walk the body is: standing 0, cruising 1);
 *  2. the pelvis: transverse rotation, list (obliquity), tilt, the sideways sway of an inverted pendulum over the stance
 *     foot (Hof's), and its height, found from the supporting legs (the stance knee's published flexion profile sets the
 *     leg's length), so it rises over the stance foot and falls in double support;
 *  3. the trunk: the spine counter-rotates against the pelvis and holds the shoulders level, leans forward and into
 *     turns; the clavicles follow their arms;
 *  4. the arms: shoulder swing opposite the same-side leg and lagging it, with the elbow;
 *  5. the head: steadied against the trunk's sway, turning into a corner ahead of the body;
 *  6. then the feet: each foot's place and roll (heel strike, flat, heel rise, toe-off; the swing between), and the
 *     legs solved to them by two-bone IK with the knee pole forward along the foot.
 *
 * The root (the simulation's travel) is an input and is never moved: the body's sway and bob ride on it as the pose's
 * root offset, and `Pose.root` is the body's placement (the simulation's root plus that offset).
 *
 * Published numbers carry their source; numbers marked "design" are our choice and await visual calibration.
 */
import { anatomicalAngles, JOINT_INDEX, localRotation, rigFor, type AnatomicalAngles, type JointName, type RigInstance, type RigMeasurements, type SocketName } from './rig.ts';
import type { Pose, Transform } from './pose.ts';
import { quatConjugate, quatFromAxisAngle, quatMultiply, quatRotate, type Quat, type Vec3 } from './quat.ts';
import { clampJoint, jointRotation, solveTwoBone, worldJoints, type Diagnostic } from './solvers.ts';
import type { Vec2 } from './balance.ts';
import { footAt, frontalOmega, holdLock, LOCK_TWIST, OVER_FOOT, locksAt, planWalk, rootAt, standingFeet, type FootHistory, type FootLock, type FootPlace, type FootState, type PlannedStep, type PlanOptions, type Side, type WalkPlan } from './steps.ts';

/** A load carried while walking: its mass and the socket it bears on. */
export interface WalkLoad {
  readonly massKg: number;
  readonly support: SocketName;
}

/**
 * Round 12's walk controls (file 25, section 2A), exactly. Angles in degrees.
 * - `speed` (m/s), `stepLength` (m, one step), `stanceFraction` (of the cycle), `stepWidth` (m, between the ankle
 *   centres), `footClearance` (m, the swing foot's lowest point at mid-swing);
 * - `pelvisYaw` and `pelvisRoll`: amplitudes (half the total excursion) of the pelvis's turn and list;
 * - `armSwing`: the shoulder's swing amplitude; `forwardLean`: the trunk's lean at the cruise speed;
 * - `stiffness` (0..1): how little the trunk and elbows give; 0.35 is the published walk, 1 a rigid trunk and elbows,
 *   0 half as loose again;
 * - `effort` (0..1): how hard the walk is; 0.4 is ordinary, more leans the trunk and bends the knee at loading;
 * - `load`: a carried load (it shortens and widens the steps: `walkTiming`).
 */
export interface WalkParams {
  readonly speed: number;
  readonly stepLength: number;
  readonly stanceFraction: number;
  readonly stepWidth: number;
  readonly footClearance: number;
  readonly pelvisYaw: number;
  readonly pelvisRoll: number;
  readonly armSwing: number;
  readonly forwardLean: number;
  readonly stiffness: number;
  readonly effort: number;
  readonly load?: WalkLoad;
}

/**
 * Round 12's proposed authoring defaults, checked against the published walk (round 12's table; AAPM&R, "Biomechanics
 * of Normal Gait", updated March 2025; Perry and Burnfield, "Gait Analysis", 2nd ed., 2010):
 * - stance 61 % (about 60 %), so double support 2 x 11 % = 22 % (about 20 %, in two intervals);
 * - pelvis turn +-5 and list +-3.5 (total 7, inside the published 6-11); its tilt is `PELVIS_TILT` (total 3, inside 2-5);
 * - 1.25 m/s over 0.65 m steps: 115 steps a minute, inside the 100-120 of adult free walking (Perry and Burnfield);
 * - the heel rise at 31 % (`HEEL_RISE`), the opposite heel strike at 50 % (the step timing) and the toe-off at
 *   `stanceFraction` (61 %, inside 60-62 %), and the knee at loading about 15 degrees (`LOADING_KNEE`).
 */
export const DEFAULT_WALK: WalkParams = Object.freeze({
  speed: 1.25,
  stepLength: 0.65,
  stanceFraction: 0.61,
  stepWidth: 0.16,
  footClearance: 0.065,
  pelvisYaw: 5,
  pelvisRoll: 3.5,
  armSwing: 18,
  forwardLean: 4,
  stiffness: 0.35,
  effort: 0.4,
});

/** The heel rises at 31 % of the cycle (round 12's table, after AAPM&R). */
export const HEEL_RISE = 0.31;
/** The foot is flat at 8 % of the cycle, the end of the heel rocker in loading response (Perry and Burnfield: 0-10 %). */
export const FOOT_FLAT = 0.08;
/** The knee's flexion at loading, degrees, peaking at `LOADING_PEAK` (round 12's table: about 15). */
export const LOADING_KNEE = 15;
/** Where the loading flexion peaks, as a share of the cycle (Perry and Burnfield: the end of loading response, 12-15 %). */
export const LOADING_PEAK = 0.15;
/** The stance knee at heel strike and in terminal stance, degrees (Perry and Burnfield: about 5). */
export const KNEE_EXTENDED = 5;
/** A standing knee, degrees (design: relaxed, not locked). */
export const STANDING_KNEE = 4;
/** The knee at toe-off, degrees (Perry and Burnfield: about 40; Winter 2009: 35-40). */
export const TOE_OFF_KNEE = 38;
/** Pre-swing: the knee flexes over this share of the cycle before toe-off (Perry and Burnfield: pre-swing is 50-62 %; flexion starts near 45 %). */
export const PRE_SWING = 0.16;
/** A lifting leg's hold on the pelvis's height fades over this share of the cycle before toe-off (design: late heel rise). */
export const PRE_SWING_FADE = 0.12;
/** The toes lift this far (degrees) for the heel strike and come down with the foot (design). */
export const TOE_LIFT = 10;
/** The pelvis's anterior tilt, total excursion in degrees, twice a stride (round 12's table: 2-5). */
export const PELVIS_TILT = 3;
/** The pelvis drops furthest on the swing side at this share of the cycle after the stance foot's heel strike (Perry and Burnfield: early single support). */
export const LIST_PEAK = 0.17;
/**
 * The thorax turns this share of the pelvis's turn the other way (design: Lamoth et al., "Pelvis-thorax coordination
 * in the transverse plane during gait", Eur Spine J 11, 2002, find the thorax turning less than the pelvis and close
 * to antiphase at ordinary speeds).
 */
export const THORAX_SHARE = 0.6;
/**
 * The shoulder swings about this mean (degrees; negative is extension) with `armSwing` either side: Murray, Sepic and
 * Barnard, "Patterns of sagittal rotation of the upper limbs in walking", Phys Ther 47(4), 1967, measured a shoulder
 * excursion of about 30-35 degrees at free speed, more behind the body than in front.
 */
export const SHOULDER_MEAN = -6;
/**
 * The arm lags its opposite leg by this share of the cycle (design: arm swing runs close to antiphase with the
 * same-side leg, Collins, Adamczyk and Kuo, "Dynamic arm swinging in human walking", Proc R Soc B 276, 2009, with
 * the passive arm trailing slightly).
 */
export const ARM_LAG = 0.04;
/** The elbow's flexion follows its shoulder a little later still (design). */
export const ELBOW_LAG = 0.07;
/** The elbow's resting flexion and its added flexion at the forward peak of the swing (degrees; after Murray et al. 1967, design split). */
export const ELBOW_REST = 10;
export const ELBOW_SWING = 16;
/** The share of the trunk's turn and tilt the neck and head take back (design: the head is held steady in walking, not perfectly). */
export const HEAD_STEADY = 0.85;
/** The head turns into a corner this far ahead (seconds) and by this share of the turn coming (design: gaze leads the body in a turn). */
export const HEAD_LEAD_SECONDS = 0.35;
export const HEAD_LEAD_SHARE = 0.7;
/** The foot's angle to the ground at heel strike, toes up (degrees, design after Perry and Burnfield's heel rocker). */
export const HEEL_STRIKE_PITCH = 16;
/** The foot's angle to the ground at toe-off, heel up (degrees, design: the heel well up while the toes stay down). */
export const TOE_OFF_PITCH = 67;

/** The share of the trunk's forward lean taken at the hips by the pelvis's tilt (design); the spine takes the rest. */
export const LEAN_AT_HIPS = 0.4;
/** The heel rise accelerates as the power of its progress (design: slow at heel-off, fastest at toe-off). */
export const ROLL_POWER = 3;

/** The trunk's depth over its width at the waist (design, a stocky trunk), for the girth's ellipse. */
export const TORSO_DEPTH_RATIO = 0.72;
/** The upper arm's radius the arm clearance uses (m, design: a working man's arm). */
export const ARM_CLEARANCE_RADIUS = 0.045;
/** The gap kept between the arm and the trunk (m, design). */
export const ARM_CLEARANCE_GAP = 0.01;

const DEG = Math.PI / 180;
const TICKS_PER_SECOND = 60;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const smooth = (u: number): number => {
  const x = clamp(u, 0, 1);
  return x * x * (3 - 2 * x);
};
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const YAW_AXIS: Vec3 = [0, 1, 0];
const yaw = (h: number): Quat => quatFromAxisAngle(YAW_AXIS, h);
/** The foot's angle to the ground, positive toes up: a turn about the foot's left (+X) by minus that angle. */
const pitch = (p: number): Quat => quatFromAxisAngle([1, 0, 0], -p * DEG);
const add3 = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub3 = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/**
 * Half the trunk's width from its girth: the cross-section as an ellipse `TORSO_DEPTH_RATIO` as deep as wide, its
 * perimeter by Ramanujan's approximation pi (3 (a + b) - sqrt((3a + b)(a + 3b))).
 */
export function torsoHalfWidth(girth: number): number {
  if (!(Number.isFinite(girth) && girth > 0)) throw new RangeError(`torsoHalfWidth: the girth ${girth} must be a positive finite number`);
  const r = TORSO_DEPTH_RATIO;
  return girth / (Math.PI * (3 * (1 + r) - Math.sqrt((3 + r) * (1 + 3 * r))));
}

/**
 * The upper arm's abduction (degrees) that keeps a walking arm clear of the trunk: the elbow, one upper arm below the
 * shoulder joint, must lie outside the waist (half its width from the girth) by the arm's radius and a gap. The
 * miller's waist of 1.04 m gives about 11 degrees; a hanging arm (0) would sink into his sides. Never below 4.
 */
export function armAbductionFor(r: RigInstance, waistGirth: number): number {
  const shoulder = r.measurements.shoulderWidth / 2;
  const o = (j: JointName): Vec3 => {
    const k = JOINT_INDEX[j] * 12;
    return [r.restWorld[k + 9], r.restWorld[k + 10], r.restWorld[k + 11]];
  };
  const a = o('upperarm.l');
  const b = o('forearm.l');
  const upper = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const need = torsoHalfWidth(waistGirth) + ARM_CLEARANCE_RADIUS + ARM_CLEARANCE_GAP - shoulder;
  return Math.max(4, Math.asin(clamp(need / upper, -1, 1)) / DEG);
}

// ---------------------------------------------------------------------------------------------------------------------
// The feet.

/** What a foot is doing: rolling over the heel, flat, rising onto the toes, in the air, or standing (no step either side). */
export type FootContact = 'heel' | 'flat' | 'toe' | 'swing' | 'stand';

interface FootGeometry {
  /** In the frame of the ground point under the ankle (x left, y up, z forward): the ankle, the heel's ground point, the ball joint, the toe tip. */
  readonly ankle: Vec3;
  readonly heel: Vec3;
  readonly ball: Vec3;
  readonly tip: Vec3;
}

function footGeometry(r: RigInstance, side: Side): FootGeometry {
  const at = (j: JointName): Vec3 => {
    const k = JOINT_INDEX[j] * 12;
    return [r.restWorld[k + 9], r.restWorld[k + 10], r.restWorld[k + 11]];
  };
  const ankle = at(`foot.${side}`);
  const base: Vec3 = [ankle[0], 0, ankle[2]];
  return {
    ankle: sub3(ankle, base),
    heel: sub3(r.landmarks[`heel.${side}`].rest, base),
    ball: sub3(at(`toe.${side}`), base),
    tip: sub3(r.landmarks[`toeTip.${side}`].rest, base),
  };
}

interface FootPose {
  readonly contact: FootContact;
  /** The ankle joint's world position. */
  readonly ankle: Vec3;
  /** The foot's angle to the ground (degrees, toes up positive) and its heading. */
  readonly pitch: number;
  readonly heading: number;
  /** The toes' flexion against the foot (degrees), or `undefined` when the toes lie flat on the ground. */
  readonly toeFlex?: number;
  /** While the foot is in stance: where it stands. */
  readonly place?: FootPlace;
  /** The stance knee's target flexion at this instant (degrees), from the published knee curve (`stanceKnee`). */
  readonly kneeTarget: number;
  /**
   * How much this leg sets the pelvis's height, 0..1: 1 through stance, fading to 0 over the last `PRE_SWING_FADE` of
   * the stride before toe-off, so a lifting leg never lets go of the pelvis in one tick.
   */
  readonly weight: number;
  /** In swing: the share of the swing done. */
  readonly swing?: number;
  readonly step?: PlannedStep;
  /** In stance after a heel strike: when it landed, and the stride it was timed with (ticks). */
  readonly landedAt?: number;
  readonly strideTicks: number;
}

/** The stride (ticks) at the root speed `v`: as the step planner times it outside turns. */
function strideTicks(plan: WalkPlan, v: number): number {
  const t = plan.timing;
  const ve = Math.max(v, 0.5 * t.speed);
  return ((2 * t.stepLength) / Math.sqrt(ve * t.speed)) * TICKS_PER_SECOND;
}

/** The stride (ticks) a planned step was timed with: its swing is `1 - stanceFraction` of it (quicker in turns). */
const strideOf = (plan: WalkPlan, s: PlannedStep): number => (s.land - s.lift) / (1 - plan.timing.stanceFraction);

/**
 * The stance knee's flexion (degrees) after the published knee curve (Perry and Burnfield 2010; Winter 2009): about 5
 * at heel strike, the loading peak `LOADING_KNEE` at `LOADING_PEAK` of the cycle, back to about 5 by 40 % and held
 * near extension to about 45 %, then flexing monotonically through pre-swing to `TOE_OFF_KNEE` at toe-off (about 12
 * at 50 %, 22 at 55 %). `u` is the share of the stride since the heel strike (undefined when the foot was standing),
 * `v` the share left before toe-off (undefined when no step follows); `load` and `pre` scale the two flexions by
 * how long the steps around them are.
 */
export function stanceKnee(u: number | undefined, v: number | undefined, load = 1, pre = 1, effort = 0.4): number {
  let k = u === undefined ? STANDING_KNEE : KNEE_EXTENDED;
  if (u !== undefined) {
    const peak = KNEE_EXTENDED + (LOADING_KNEE - KNEE_EXTENDED + (effort - 0.4) * 10) * load;
    if (u < LOADING_PEAK) k = KNEE_EXTENDED + (peak - KNEE_EXTENDED) * smooth(u / LOADING_PEAK);
    else if (u < 0.4) k = peak - (peak - KNEE_EXTENDED) * smooth((u - LOADING_PEAK) / (0.4 - LOADING_PEAK));
  }
  if (v !== undefined && v < PRE_SWING) k = Math.max(k, KNEE_EXTENDED + (TOE_OFF_KNEE - KNEE_EXTENDED) * pre * (1 - v / PRE_SWING) ** 1.5);
  return k;
}

/** How far a step carries the foot against a full stride, 0.25..1.2: short steps roll the foot less. */
const rollScale = (plan: WalkPlan, s: PlannedStep | undefined): number => {
  if (!s) return 0.25;
  const d = Math.hypot(s.to.position[0] - s.from.position[0], s.to.position[1] - s.from.position[1]);
  return clamp(d / (2 * plan.timing.stepLength), 0.25, 1.2);
};

/**
 * How far the heel rises for a step's toe-off, as a share of `TOE_OFF_PITCH`: by how far the body is ahead of the foot
 * when it lifts, against a cruise step's (the root then `stanceFraction - OVER_FOOT` of a stride ahead), 0.25..1.25.
 * A short step whose body has still moved well ahead (a stop) rises fully; a step in place barely.
 */
const toeOffScale = (plan: WalkPlan, s: PlannedStep | undefined): number => {
  if (!s) return 0.25;
  const r = rootAt(plan, s.lift).position;
  const ahead = Math.hypot(r[0] - s.from.position[0], r[1] - s.from.position[1]);
  const cruise = (plan.timing.stanceFraction - OVER_FOOT) * 2 * plan.timing.stepLength;
  return clamp(ahead / cruise, 0.25, 1.25);
};

/** A point of the foot in the world: placed at `place`, turned to `heading`, pitched by `p` about the pivot `pivot`. */
function footPoint(place: Vec2, heading: number, p: number, pivot: Vec3, point: Vec3): Vec3 {
  const local = add3(pivot, quatRotate(pitch(p), sub3(point, pivot)));
  const w = quatRotate(yaw(heading), local);
  return [place[0] + w[0], w[1], place[1] + w[2]];
}

/**
 * A foot in stance at tick `t`: after a heel strike it rolls down over the heel to flat by `FOOT_FLAT` of the stride;
 * from `HEEL_RISE` of the cycle before its toe-off it rises over the ball joint (the toes stay flat) to
 * `TOE_OFF_PITCH`, both scaled by how long its steps are.
 */
function stanceFoot(plan: WalkPlan, g: FootGeometry, place: FootPlace, t: number, land: number | undefined, landed: PlannedStep | undefined, lift: number | undefined, next: PlannedStep | undefined): FootPose {
  const sf = plan.timing.stanceFraction;
  const Tl = land === undefined ? 0 : landed ? strideOf(plan, landed) : strideTicks(plan, rootAt(plan, land).speed);
  const To = lift === undefined ? 0 : next ? strideOf(plan, next) : strideTicks(plan, rootAt(plan, lift).speed);
  const loading = land === undefined ? 1 : (t - land) / (FOOT_FLAT * Tl);
  const rising = lift === undefined ? -1 : 1 - (lift - t) / ((sf - HEEL_RISE) * To);
  const phs = HEEL_STRIKE_PITCH * Math.min(1, rollScale(plan, landed));
  const pto = TOE_OFF_PITCH * toeOffScale(plan, next);
  const u = land === undefined ? undefined : (t - land) / Tl;
  const v = lift === undefined ? undefined : (lift - t) / To;
  const kneeTarget = stanceKnee(u, v, Math.min(1, rollScale(plan, landed) * 1.6), Math.min(1, rollScale(plan, next) * 1.25), plan.params.effort);
  const weight = v === undefined ? 1 : smooth(v / PRE_SWING_FADE);
  const timing = { ...(land === undefined ? {} : { landedAt: land }), strideTicks: Tl > 0 ? Tl : strideTicks(plan, plan.timing.speed) };

  const heelPhase = loading < 1 && (rising <= 0 || loading < 0.5);
  if (heelPhase) {
    const p = phs * (1 - loading) * (1 - loading);
    // The toes, lifted 10 degrees for the heel strike, come down with the foot.
    const toeFlex = landed ? -TOE_LIFT * (1 - loading) * (1 - loading) : 0;
    return { contact: 'heel', ankle: footPoint(place.position, place.heading, p, g.heel, g.ankle), pitch: p, heading: place.heading, toeFlex, place, kneeTarget, weight, ...timing };
  }
  if (rising > 0) {
    const p = -pto * Math.pow(Math.min(1, rising), ROLL_POWER);
    return { contact: 'toe', ankle: footPoint(place.position, place.heading, p, g.ball, g.ankle), pitch: p, heading: place.heading, place, kneeTarget, weight, ...timing };
  }
  const contact: FootContact = land === undefined && lift === undefined ? 'stand' : 'flat';
  return { contact, ankle: footPoint(place.position, place.heading, 0, g.ball, g.ankle), pitch: 0, heading: place.heading, toeFlex: 0, place, kneeTarget, weight, ...timing };
}

/** Cubic Hermite between `a` and `b` with end slopes `ma` and `mb` (per unit of `u`). */
const hermite = (a: number, b: number, ma: number, mb: number, u: number): number => {
  const u2 = u * u;
  const u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * ma + (-2 * u3 + 3 * u2) * b + (u3 - u2) * mb;
};

/**
 * The foot's lowest point below its ankle (metres, negative) at pitch `p` with the toes flexed `toeFlex` against the
 * foot: the heel, the ball (its joint less the sole's thickness under it) and the toe tip carried by the toes.
 */
function lowestBelowAnkle(g: FootGeometry, p: number, toeFlex: number): number {
  const q = pitch(p);
  const heel = quatRotate(q, sub3(g.heel, g.ankle))[1];
  const ball = quatRotate(q, sub3(g.ball, g.ankle));
  const tip = add3(ball, quatRotate(quatMultiply(q, pitch(-toeFlex)), sub3(g.tip, g.ball)))[1];
  return Math.min(heel, tip, ball[1] - g.ball[1]);
}

/** The swing's bump never lifts the ankle more than this above its base curve (m, design: a guard, not a target). */
const MAX_SWING_LIFT = 0.15;
/** The least a swinging foot clears the floor (m, design): margin for the ankle easing into its limit, which carries the toes a little lower than planned. */
const SWING_FLOOR = 0.006;
/** How much of the clearance is let go after early swing (design: real minimum toe clearance in mid-swing is 1-2 cm, Winter 2009). */
const LATE_CLEARANCE_EASE = 0.75;
/** The clearance builds from this share of the swing over this share (design: the toe only just leaves the ground at toe-off). */
const EARLY_CLEARANCE = [0.1, 0.35] as const;
/** The swing bump's shape u^1.5 (1 - u)^3 peaks at u = 1/3 with this value, by which it is normalised to 1. */
const BUMP_PEAK = (1 / 3) ** 1.5 * (2 / 3) ** 3;
/** The swing foot's forward travel ends at this share of the swing (design: terminal swing, Perry and Burnfield's last 13 % of the cycle, is the knee's extension and the foot's descent). */
const SWING_REACH = 0.88;
/** Where the swing pitch passes its middle key, as a share of the swing (design: the foot is about level early in mid-swing). */
const SWING_MID = 0.38;
/** The share of the roll's angular speed at toe-off the swing carries on (design: less overshoot past the toe-off pitch). */
const TOE_OFF_CARRY = 1;
/** The swing foot's pitch passes its toe-off pitch by at most this (degrees, design). */
const TOE_OFF_OVERSHOOT = 3;

/**
 * A foot in the air: it leaves the toe-off pose with the roll's speed, comes up to about level by `SWING_MID` and
 * reaches the heel-strike pitch with no angular speed; the toes, bent back at toe-off, relax by 30 % of the swing and
 * lift a little for the heel strike. Its ankle travels by Hermite curves from the toe-off ankle (with its velocity) to
 * the heel-strike ankle (arriving slowly), lifted by a bump just big enough for the foot's lowest point to clear the
 * ground by the step's clearance through mid-swing, tapering to nothing at toe-off and heel strike.
 */
function swingFoot(plan: WalkPlan, g: FootGeometry, step: PlannedStep, t: number): FootPose {
  const D = step.land - step.lift;
  const s = clamp((t - step.lift) / D, 0, 1);
  const sf = plan.timing.stanceFraction;
  const To = strideOf(plan, step);
  const pto = TOE_OFF_PITCH * toeOffScale(plan, step);
  const phs = HEEL_STRIKE_PITCH * Math.min(1, rollScale(plan, step));
  const riseTicks = (sf - HEEL_RISE) * To;
  // The roll's angular speed at toe-off, in degrees per unit of the swing: d/dt of -pto * v^1.6 at v = 1.
  const pitchRate = (-ROLL_POWER * pto * D) / riseTicks;
  const pMid = -3 * rollScale(plan, step);
  const midSlope = (phs - pMid) / (1 - SWING_MID);
  // The foot carries on past its toe-off pitch by at most a few degrees (a soft limit), so its toes, still level with
  // the ground, are not pressed into it.
  const overshoot = (p: number): number => (p >= -pto ? p : -pto - TOE_OFF_OVERSHOOT * Math.tanh((-pto - p) / TOE_OFF_OVERSHOOT));
  const pitchRaw = (u: number): number =>
    u < SWING_MID
      ? hermite(-pto, pMid, TOE_OFF_CARRY * pitchRate * SWING_MID, midSlope * SWING_MID, u / SWING_MID)
      : hermite(pMid, phs, midSlope * (1 - SWING_MID), 0, (u - SWING_MID) / (1 - SWING_MID));
  const pitchAt = (u: number): number => overshoot(pitchRaw(u));
  // The toes: level with the ground as they leave it (flexed by the foot's pitch, carrying the stance's speed), handing
  // over within the first 15 % of the swing to flexing back on their own from the push-off's bend over the first half,
  // then lifting for the heel strike.
  const toeAt = (u: number): number => {
    const relax = -pto * (1 - smooth(u / 0.5));
    // The level toes ease into their 70 degree extension limit rather than stopping at it as the foot's pitch overshoots.
    const p0 = Math.min(0, pitchAt(u));
    const level = p0 > -60 ? p0 : -60 - 9.5 * Math.tanh((-60 - p0) / 9.5);
    return level + (relax - level) * smooth(u / 0.15) - TOE_LIFT * smooth((u - 0.6) / 0.4);
  };
  const a0 = footPoint(step.from.position, step.from.heading, -pto, g.ball, g.ankle);
  const a1 = footPoint(step.to.position, step.to.heading, phs, g.heel, g.ankle);
  // The ankle's velocity at toe-off (per unit of swing): the roll about the ball joint at pitchRate.
  const eps = 0.01;
  const aPrev = footPoint(step.from.position, step.from.heading, -pto - (pitchRate / D) * eps, g.ball, g.ankle);
  const v0 = sub3(a0, aPrev).map((v) => (v / eps) * D) as Vec3;
  // The foot's travel forward ends before contact (at `SWING_REACH` of the swing, with no speed): in terminal swing the
  // knee finishes extending and the foot drops onto its heel, rather than reaching full extension in the last tick.
  const sh = Math.min(1, s / SWING_REACH);
  const x = hermite(a0[0], a1[0], v0[0] * SWING_REACH, 0, sh);
  const z = hermite(a0[2], a1[2], v0[2] * SWING_REACH, 0, sh);
  const base = (u: number): number => hermite(a0[1], a1[1], v0[1], (-0.1 * D) / TICKS_PER_SECOND, u);
  // The lift peaks in the first third of the swing, as the knee's flexion does (Perry and Burnfield: peak knee flexion
  // and foot height early in mid-swing, about 72 % of the cycle), with no slope at either end.
  const bump = (u: number): number => (u ** 1.5 * (1 - u) ** 3) / BUMP_PEAK;
  // The clearance is the foot's lift early in mid-swing; later the foot passes lower (the minimum toe clearance of real
  // walking is 1-2 cm, Winter 2009), down to nothing at the heel strike.
  const want = (u: number): number => step.clearance * smooth((u - EARLY_CLEARANCE[0]) / EARLY_CLEARANCE[1]) * (1 - LATE_CLEARANCE_EASE * smooth((u - 0.3) / 0.35)) * (1 - smooth((u - 0.8) / 0.18));
  // The bump's height: the least that keeps the lowest point at the wanted clearance all through.
  let lift = 0;
  for (let u = 0.1; u <= 0.901; u += 0.02) {
    const need = Math.max(want(u), SWING_FLOOR) - (base(u) + lowestBelowAnkle(g, pitchAt(u), toeAt(u)));
    if (need > 0) lift = Math.max(lift, need / bump(u));
  }
  lift = Math.min(lift, MAX_SWING_LIFT);
  const y = base(s) + lift * bump(s);
  const heading = step.from.heading + wrap(step.to.heading - step.from.heading) * smooth(s);
  return { contact: 'swing', ankle: [x, y, z], pitch: pitchAt(s), heading, toeFlex: toeAt(s), kneeTarget: KNEE_EXTENDED, weight: 0, swing: s, step, strideTicks: strideOf(plan, step) };
}

function footPose(plan: WalkPlan, g: FootGeometry, side: Side, t: number): FootPose {
  const f = footAt(plan, side, t);
  if ('swing' in f) return swingFoot(plan, g, f.swing, t);
  return stanceFoot(plan, g, f.stance, t, f.land, f.landed, f.lift, f.next);
}

// ---------------------------------------------------------------------------------------------------------------------
// Phase, envelope and sway.

/** The right foot's cycle phase at `t` (0 at its heel strike, `stanceFraction` at its toe-off), extrapolated before and after its steps. */
function phaseAt(plan: WalkPlan, t: number): number | undefined {
  const sf = plan.timing.stanceFraction;
  const f = footAt(plan, 'r', t);
  if ('swing' in f) return sf + (1 - sf) * clamp((t - f.swing.lift) / (f.swing.land - f.swing.lift), 0, 1);
  if (f.land !== undefined && f.lift !== undefined) return (sf * (t - f.land)) / (f.lift - f.land);
  if (f.lift !== undefined) return sf - (f.lift - t) / (f.next ? strideOf(plan, f.next) : strideTicks(plan, rootAt(plan, f.lift).speed));
  if (f.land !== undefined) return (t - f.land) / (f.landed ? strideOf(plan, f.landed) : strideTicks(plan, rootAt(plan, f.land).speed));
  return undefined;
}

/** 0 standing, rising to 1 over 0.3 s before the first toe-off, falling back to 0 over 0.6 s after the last landing. */
function steppingAt(plan: WalkPlan, t: number): number {
  if (plan.steps.length === 0) return 0;
  const first = plan.steps[0].lift;
  const last = Math.max(...plan.steps.map((s) => s.land));
  // A plan made on the move starts from the walk that was under way, not from standing.
  const rise = rootAt(plan, 0).speed > 0 ? 1 : smooth((t - (first - 18)) / 18);
  return Math.min(rise, 1 - smooth((t - last) / 36));
}

/** The walk's envelope: the root's speed against the cruise speed, at least 0.3 while stepping (turning in place). */
function envelopeAt(plan: WalkPlan, t: number): number {
  return clamp(Math.max(rootAt(plan, t).speed / plan.timing.speed, 0.3 * steppingAt(plan, t)), 0, 1) * steppingAt(plan, t) ** 0.5;
}

/** The sway cross-fades between support intervals over this many ticks either side of each switch (design). */
const SWAY_BLEND = 6;

/**
 * The pelvis's sideways sway (m, toward the figure's left positive): Hof's inverted pendulum over each stance foot.
 * With the support switching at mid double support, the periodic solution over a support interval of length D with
 * the stance foot u to the side is x = u (1 - cosh(w (tau - D/2)) / cosh(w D/2)), w = sqrt(g / (1.34 h)) the
 * frontal-plane pendulum on the trochanteric height (Hof, Gazendam and Sinke 2005). Each interval's solution starts and
 * ends on the path, but its speed there matches the next interval's only in a steady walk (equal u and D): where a
 * turn, a start or a stop changes them, the two solutions (each continued past its interval) are cross-faded over
 * `SWAY_BLEND` ticks either side of the switch, and the first and last fade from and to standing still.
 */
function swayAt(plan: WalkPlan, t: number, root: { position: Vec2; heading: number }): number {
  const steps = plan.steps;
  if (steps.length === 0) return 0;
  const w = frontalOmega(plan.hipHeight);
  const ds = (plan.timing.stanceFraction - 0.5) * strideTicks(plan, plan.timing.speed);
  const bounds = (k: number): [number, number] => [
    k === 0 ? steps[0].lift - ds / 2 : (steps[k - 1].land + steps[k].lift) / 2,
    k === steps.length - 1 ? steps[k].land + ds / 2 : (steps[k].land + steps[k + 1].lift) / 2,
  ];
  /** Interval k's solution at t, continued past its ends; 0 where it has no single stance foot (a stumble). */
  const solution = (k: number): number => {
    if (k < 0 || k >= steps.length) return 0;
    if (k > 0 && steps[k - 1].side === steps[k].side) return 0;
    const [a, b] = bounds(k);
    if (b <= a) return 0;
    const f = footAt(plan, steps[k].side === 'l' ? 'r' : 'l', (a + b) / 2);
    if ('swing' in f) return 0;
    const l: Vec2 = [Math.cos(root.heading), -Math.sin(root.heading)];
    const u = (f.stance.position[0] - root.position[0]) * l[0] + (f.stance.position[1] - root.position[1]) * l[1];
    const D = (b - a) / TICKS_PER_SECOND;
    const tau = (t - a) / TICKS_PER_SECOND;
    return u * (1 - Math.cosh(w * (tau - D / 2)) / Math.cosh((w * D) / 2));
  };
  for (let k = 0; k < steps.length; k++) {
    const [a, b] = bounds(k);
    if (t < a - SWAY_BLEND || t >= b + SWAY_BLEND) continue;
    // Near a switch, blend this interval's solution with its neighbour's (or with standing at the first and last).
    if (t < a + SWAY_BLEND) return solution(k - 1) + (solution(k) - solution(k - 1)) * smooth((t - (a - SWAY_BLEND)) / (2 * SWAY_BLEND));
    if (t >= b - SWAY_BLEND) return solution(k) + (solution(k + 1) - solution(k)) * smooth((t - (b - SWAY_BLEND)) / (2 * SWAY_BLEND));
    return solution(k);
  }
  return 0;
}

// ---------------------------------------------------------------------------------------------------------------------
// The pose.

export interface GaitOptions {
  /** The simulation's root now: its ground position and heading. The gait reads it and never moves it. */
  readonly root: { readonly position: Vec2; readonly heading: number };
  /** The upper arm's abduction while walking (degrees); `armAbductionFor` computes it from the waist. Default 12. */
  readonly armAbduction?: number;
}

export interface GaitFoot {
  readonly contact: FootContact;
  /** The ankle's target in the world. */
  readonly ankle: Vec3;
  /** Where the foot stands while in stance. */
  readonly place?: FootPlace;
  /** The leg's IK residual (metres): how far the ankle stayed from its target. */
  readonly residual: number;
}

export interface GaitSample {
  readonly pose: Pose;
  readonly feet: { readonly l: GaitFoot; readonly r: GaitFoot };
  /** The right foot's cycle phase, 0..1, or `undefined` while standing. */
  readonly phase?: number;
  readonly envelope: number;
  /** The hip joints' world positions after the pelvis was placed. */
  readonly hips: { readonly l: Vec3; readonly r: Vec3 };
  /**
   * The hip joints with the pelvis lowered as far as the gait lowers it (`MAX_DROP` below standing): what a foot lock
   * is checked against, since the body can still crouch to keep a planted foot before the leg runs out of length.
   */
  readonly lowestHips: { readonly l: Vec3; readonly r: Vec3 };
  readonly diagnostics: readonly Diagnostic[];
}

/** Lowers the pelvis no further than this below its standing height while walking (m, design). */
const MAX_DROP = 0.08;
/** The soft minimum's width over the pelvis's ceilings (m, design): rounds the moment a ceiling takes over. */
const SOFT = 0.004;
/** A planted leg may straighten to this knee flexion (degrees) before it limits the pelvis's height (design). */
const REACH_KNEE = 2;
/** In terminal swing the knee eases from KNEE_EXTENDED plus this (at 70 % of the swing) down to KNEE_EXTENDED at contact (degrees, design). */
const TERMINAL_KNEE = 10;
/** The terminal swing's span limit softens over this distance (m, design). */
const TERMINAL_SOFT = 0.02;
/** The ankle-limit roll's step per round and its most in all (degrees, design). */
const ROLL_STEP = 3;
const MAX_ROLL = 12;
/** One correction round: the roll the unrolled leg asks for. Iterating feeds back (the roll bends the knee, which asks for more roll). */
const ROLL_ROUNDS = 1;
/** The ankle's dorsiflexion limit (degrees): the rig's foot flex range (AAOS: dorsiflexion 20). */
const ANKLE_DORSI_LIMIT = 20;
/** The ankle-limit roll eases in over this many degrees either side of the limit (design). */
const ROLL_ONSET = 1.5;
/** A swinging ankle's dorsiflexion is eased above this (degrees) toward this much more, short of its 20 degree limit (design). */
const SWING_DORSI_SOFT = -6;
const SWING_DORSI_ROOM = 25;
/** The swing leg's coming heel strike starts to hold the pelvis down this share of a stride before it lands (design). */
const ANTICIPATE = 0.17;
/** How much the coming heel strike's ask outweighs a fading leg's by the landing (design). */
const LAND_DOMINANCE = 3;
/** The coming heel strike's ceiling starts this far above its height and closes on it by the landing (m, design: above any single-support height, so it takes over gradually). */
const LAND_CEILING_EASE = 0.06;

/** The distance from hip joint to ankle joint with the knee flexed `k` degrees. */
const legSpan = (thigh: number, shank: number, k: number): number => Math.sqrt(thigh * thigh + shank * shank + 2 * thigh * shank * Math.cos(k * DEG));

const restPosition = (r: RigInstance, j: JointName): Vec3 => {
  const k = JOINT_INDEX[j] * 12;
  return [r.restWorld[k + 9], r.restWorld[k + 10], r.restWorld[k + 11]];
};

/** Sets a joint's local rotation from anatomical angles, each inside the joint's limits. */
function setAngles(pose: Pose, r: RigInstance, joint: JointName, a: AnatomicalAngles): void {
  const l = r.rig.joints[JOINT_INDEX[joint]].limits;
  const c: AnatomicalAngles = [clamp(a[0], l.flex[0], l.flex[1]), clamp(a[1], l.abduct[0], l.abduct[1]), clamp(a[2], l.twist[0], l.twist[1])];
  pose.local.set(localRotation(r, joint, c), JOINT_INDEX[joint] * 4);
}

/**
 * A leg solved to its ankle target with the knee toward the foot's heading. The foot's joint has no twist (turning the
 * foot in or out is the hip's), so the foot can take its heading only when its lateral axis lies in the shin's plane
 * (across the knee's hinge and along the shin). The pole starts ahead along the foot's heading, half way down the leg,
 * and is swivelled about the hip-ankle line by a few secant steps until the foot's lateral axis has no component along
 * the shin's forward axis: the knee then points where the foot can follow without the clamp turning it.
 */
function solveLeg(pose: Pose, r: RigInstance, side: Side, hip: Vec3, ankle: Vec3, heading: number): { pose: Pose; residual: number; diagnostic?: Diagnostic } {
  const axisRaw = sub3(ankle, hip);
  const al = Math.hypot(...axisRaw);
  const axis: Vec3 = al > 1e-9 ? [axisRaw[0] / al, axisRaw[1] / al, axisRaw[2] / al] : [0, -1, 0];
  const mid: Vec3 = [(hip[0] + ankle[0]) / 2, (hip[1] + ankle[1]) / 2, (hip[2] + ankle[2]) / 2];
  const ahead: Vec3 = [Math.sin(heading), 0, Math.cos(heading)];
  const lateral: Vec3 = [Math.cos(heading), 0, -Math.sin(heading)];
  const solveAt = (psi: number): { s: ReturnType<typeof solveTwoBone>; err: number } => {
    const pole = add3(mid, quatRotate(quatFromAxisAngle(axis, psi), ahead));
    const s = solveTwoBone(pose, r, `leg.${side}`, ankle, pole);
    const shin = jointRotation(worldJoints(s.pose, r), `shin.${side}`);
    return { s, err: quatRotate(quatConjugate(shin), lateral)[2] };
  };
  let a = 0;
  let fa = solveAt(a);
  if (Math.abs(fa.err) < 1e-4) return fa.s;
  let b = -fa.err;
  let fb = solveAt(b);
  for (let k = 0; k < 4 && Math.abs(fb.err) > 1e-4; k++) {
    const d = fb.err - fa.err;
    if (Math.abs(d) < 1e-12) break;
    const c = clamp(b - (fb.err * (b - a)) / d, -0.6, 0.6);
    a = b;
    fa = fb;
    b = c;
    fb = solveAt(b);
  }
  return Math.abs(fb.err) <= Math.abs(fa.err) ? fb.s : fa.s;
}

/** Relaxed fingers (degrees, design): a loose hand curls its fingers a little more toward the little finger. */
const RELAXED_FINGERS: Readonly<Record<string, number>> = { index: 12, middle: 16, ring: 20, pinky: 24 };

/**
 * The walking body at tick `t` of `plan` (fractional ticks interpolate), placed on the simulation's root. See the
 * file's comment for the order of evaluation. Pure: the same plan, time, rig and options give the same pose.
 */
export function gaitPose(plan: WalkPlan, t: number, r: RigInstance, o: GaitOptions): GaitSample {
  const p = plan.params;
  const m = r.measurements;
  const heading = o.root.heading;
  const left: Vec2 = [Math.cos(heading), -Math.sin(heading)];
  const pose: Pose = { root: { position: [0, 0, 0], rotation: yaw(heading) }, local: new Float32Array(r.rig.joints.length * 4) };
  pose.local.set([0, 0, 0, 1], 0);
  for (let i = 1; i < r.rig.joints.length; i++) pose.local.set(localRotation(r, r.rig.joints[i].name, [0, 0, 0]), i * 4);

  // 1. Phase and envelope.
  const phase = phaseAt(plan, t);
  const phi = phase ?? 0;
  const e = phase === undefined ? 0 : envelopeAt(plan, t);
  const eArm = phase === undefined ? 0 : envelopeAt(plan, t - 12);
  const cos2 = (shift: number): number => Math.cos(2 * Math.PI * (phi - shift));
  // The trunk and elbows give less as stiffness rises: 1 at the published 0.35.
  const loose = clamp((1 - p.stiffness) / (1 - DEFAULT_WALK.stiffness), 0, 1.6);
  const speedNow = rootAt(plan, t).speed;
  // Turning: the heading's rate (rad/s) and the trunk's lean into it (atan of the centripetal acceleration over g, half of it, capped).
  const turnRate = wrap(rootAt(plan, t + 1).heading - rootAt(plan, t - 1).heading) * (TICKS_PER_SECOND / 2);
  const leanIn = clamp((Math.atan((speedNow * turnRate) / 9.81) / DEG) * 0.5, -6, 6);

  // 2. The pelvis: turn, list, tilt.
  const pelvisYaw = e * p.pelvisYaw * cos2(0);
  const pelvisRoll = e * p.pelvisRoll * cos2(LIST_PEAK);
  const tiltOsc = e * (PELVIS_TILT / 2) * Math.cos(4 * Math.PI * (phi - 0.4));
  // The trunk's forward lean, part of it from the hips (the pelvis tilts forward over the legs, which the leg IK takes
  // up) and the rest along the spine, so the whole trunk leans rather than only the chest.
  const lean = e * (p.forwardLean + (p.effort - 0.4) * 6);
  setAngles(pose, r, 'pelvis', [tiltOsc + LEAN_AT_HIPS * lean, pelvisRoll, pelvisYaw]);

  // The feet's targets (placed before the legs are solved, but the pelvis's height needs them).
  const geo = { l: footGeometry(r, 'l'), r: footGeometry(r, 'r') };
  const feet = { l: footPose(plan, geo.l, 'l', t), r: footPose(plan, geo.r, 'r', t) };

  // The sway and the pelvis's height. The hip joints sit at a fixed offset in the pelvis's frame.
  const sway = e > 0 ? swayAt(plan, t, o.root) : 0;
  const rootQ = yaw(heading);
  const pelvisQ: Quat = [pose.local[4], pose.local[5], pose.local[6], pose.local[7]];
  const worldPelvisQ = quatMultiply(rootQ, pelvisQ);
  const pelvisRest = restPosition(r, 'pelvis');
  const base: Vec2 = [o.root.position[0] + left[0] * sway, o.root.position[1] + left[1] * sway];
  const hipOffset = (side: Side): Vec3 => quatRotate(worldPelvisQ, sub3(restPosition(r, `thigh.${side}`), pelvisRest));
  const thigh = Math.hypot(...sub3(restPosition(r, 'shin.l'), restPosition(r, 'thigh.l')));
  const shank = Math.hypot(...sub3(restPosition(r, 'foot.l'), restPosition(r, 'shin.l')));
  /** The pelvis joint's height that gives a leg from its hip to `ankle` the span of a knee flexed `k`, the pelvis over `at`. */
  const heightFor = (side: Side, ankle: Vec3, k: number, at: Vec2 = base): number => {
    const off = hipOffset(side);
    const hx = at[0] + off[0] - ankle[0];
    const hz = at[1] + off[2] - ankle[2];
    const span = legSpan(thigh, shank, k);
    const flat = Math.min(hx * hx + hz * hz, span * span * 0.999);
    return ankle[1] + Math.sqrt(span * span - flat) - off[1];
  };
  // Each planted leg asks for the pelvis height that gives its knee the target flexion (`stanceKnee`, the published
  // curve); the asks are averaged by the legs' weights, and a lifting leg's weight fades across late heel rise, so its
  // ask never vanishes in one tick. The swing leg's coming heel strike joins over the last `ANTICIPATE` of its swing,
  // judged with the pelvis where the root will carry it by then. Every planted leg is also a ceiling (the pelvis never
  // rises past where the leg reaches its ankle with the knee at `REACH_KNEE`; just after a heel strike at
  // `KNEE_EXTENDED`, easing down), and so is the coming heel strike, fading in, so the heel lands with the knee at
  // `KNEE_EXTENDED`. The ceilings enter by a soft minimum.
  const standHeight = m.pelvisHeight;
  const pelvisHeight = (): number => {
    let sum = 0;
    let wsum = 0;
    const ceilings: number[] = [];
    for (const side of ['l', 'r'] as const) {
      const f = feet[side];
      if (f.contact !== 'swing') {
        sum += f.weight * heightFor(side, f.ankle, f.kneeTarget);
        wsum += f.weight;
        const since = f.landedAt === undefined ? Infinity : (t - f.landedAt) / f.strideTicks;
        ceilings.push(heightFor(side, f.ankle, KNEE_EXTENDED - (KNEE_EXTENDED - REACH_KNEE) * smooth(since / 0.1)));
      } else if (f.step) {
        const left = (f.step.land - t) / strideOf(plan, f.step);
        if (left > ANTICIPATE) continue;
        const a = smooth(1 - left / ANTICIPATE);
        // The coming heel strike's ask grows to dominate the blend by the landing (a lifting leg's weight is still fading).
        const weight = a * (1 + LAND_DOMINANCE * a * a);
        const landing = footPoint(f.step.to.position, f.step.to.heading, HEEL_STRIKE_PITCH * Math.min(1, rollScale(plan, f.step)), geo[side].heel, geo[side].ankle);
        const now = rootAt(plan, t).position;
        const then = rootAt(plan, f.step.land).position;
        const need = heightFor(side, landing, KNEE_EXTENDED, [base[0] + then[0] - now[0], base[1] + then[1] - now[1]]);
        sum += weight * need;
        wsum += weight;
        ceilings.push(need + (1 - a) * (1 - a) * LAND_CEILING_EASE);
      }
    }
    let h = wsum > 1e-9 ? sum / wsum : m.pelvisHeight - 0.01;
    if (ceilings.length > 0) {
      const all = [h, ...ceilings];
      const lo = Math.min(...all);
      h = lo - SOFT * Math.log(all.reduce((acc, v) => acc + Math.exp(-(v - lo) / SOFT), 0));
    }
    return Math.max(h, standHeight - MAX_DROP);
  };
  let h = pelvisHeight();
  // A planted foot whose ankle would pass its dorsiflexion limit (20 degrees) with the pelvis there rolls over the part
  // that bears (the heel rises on the ball; on the heel the toes come down sooner) by the excess, and the height is
  // found again: the raised ankle lifts the pelvis, as a rising heel lifts the body, rather than bending the knee.
  const plannedPitch = { l: feet.l.pitch, r: feet.r.pitch };
  for (let pass = 0; pass < 3; pass++) {
  pose.root.position = [base[0], h - pelvisRest[1], base[1]];
  let rolled = false;
  for (const side of ['l', 'r'] as const) {
    const f = feet[side];
    if (!f.place || f.contact === 'swing') continue;
    const hipNow = add3([base[0], h, base[1]], hipOffset(side));
    const trial = solveLeg(pose, r, side, hipNow, f.ankle, f.heading).pose;
    const shin = jointRotation(worldJoints(trial, r), `shin.${side}`);
    const dorsi = anatomicalAngles(r, `foot.${side}`, quatMultiply(quatConjugate(shin), quatMultiply(yaw(f.heading), pitch(f.pitch))))[0];
    // The roll starts smoothly: a quadratic blend over ROLL_ONSET either side of the limit (no kink in the motion).
    const over = dorsi - (ANKLE_DORSI_LIMIT - 0.3);
    if (over <= -ROLL_ONSET) continue;
    const excess = over >= ROLL_ONSET ? over : ((over + ROLL_ONSET) * (over + ROLL_ONSET)) / (4 * ROLL_ONSET);
    const p2 = Math.max(f.pitch - excess, plannedPitch[side] - MAX_ROLL);
    if (p2 >= f.pitch) continue;
    const onHeel = f.contact === 'heel';
    feet[side] = { ...f, pitch: p2, ankle: footPoint(f.place.position, f.heading, p2, onHeel ? geo[side].heel : geo[side].ball, geo[side].ankle), ...(f.contact === 'flat' && excess > 0.5 ? { contact: 'toe' as const } : {}) };
    rolled = true;
  }
  if (!rolled) break;
  h = pelvisHeight();
  }
  pose.root.position = [base[0], h - pelvisRest[1], base[1]];
  const hips = { l: add3([base[0], h, base[1]], hipOffset('l')), r: add3([base[0], h, base[1]], hipOffset('r')) };
  const low = standHeight - MAX_DROP;
  const lowestHips = { l: add3([base[0], low, base[1]], hipOffset('l')), r: add3([base[0], low, base[1]], hipOffset('r')) };

  // 3. The trunk: counter-rotation, level shoulders, forward lean, lean into turns.
  const thoraxWorld = -THORAX_SHARE * loose * e * p.pelvisYaw * cos2(0);
  const spineTwist = thoraxWorld - pelvisYaw;
  const level = -0.85 * pelvisRoll;
  const SPLIT = { spine1: [0.3, 0.45, 0.2], spine2: [0.3, 0.35, 0.35], chest: [0.4, 0.2, 0.45] } as const;
  for (const j of ['spine1', 'spine2', 'chest'] as const) {
    const [fl, ab, tw] = SPLIT[j];
    setAngles(pose, r, j, [(1 - LEAN_AT_HIPS) * lean * fl - 0.5 * tiltOsc * fl, (level + leanIn) * ab, spineTwist * tw]);
  }

  // 4. The arms: each shoulder swings opposite its leg and lags it, the elbow later still; the clavicle follows.
  const abduct = o.armAbduction ?? 12;
  for (const side of ['l', 'r'] as const) {
    const shift = side === 'l' ? 0 : 0.5;
    const swing = eArm * p.armSwing * Math.cos(2 * Math.PI * (phi - shift - ARM_LAG));
    const shoulder = eArm * SHOULDER_MEAN + swing;
    const elbow = ELBOW_REST + eArm * loose * ELBOW_SWING * 0.5 * (1 + Math.cos(2 * Math.PI * (phi - shift - ELBOW_LAG)));
    setAngles(pose, r, `clavicle.${side}`, [0.2 * swing, 0, 0]);
    setAngles(pose, r, `upperarm.${side}`, [shoulder, abduct, 0]);
    setAngles(pose, r, `forearm.${side}`, [elbow, 0, 0]);
    setAngles(pose, r, `hand.${side}`, [6, 0, 0]);
    for (const [finger, curl] of Object.entries(RELAXED_FINGERS)) {
      setAngles(pose, r, `${finger}1.${side}` as JointName, [curl, 0, 0]);
      setAngles(pose, r, `${finger}2.${side}` as JointName, [curl * 1.4, 0, 0]);
      setAngles(pose, r, `${finger}3.${side}` as JointName, [curl * 0.8, 0, 0]);
    }
    setAngles(pose, r, `thumb2.${side}`, [10, 0, 0]);
  }

  // 5. The head: steadied against the trunk, turning into a corner ahead of the body.
  {
    const w = worldJoints(pose, r);
    const coming = wrap(rootAt(plan, t + HEAD_LEAD_SECONDS * TICKS_PER_SECOND).heading - rootAt(plan, t).heading);
    const look = heading + clamp(coming * HEAD_LEAD_SHARE, -35 * DEG, 35 * DEG);
    const need = quatMultiply(quatConjugate(jointRotation(w, 'chest')), yaw(look));
    const a = anatomicalAngles(r, 'neck', need);
    const share = HEAD_STEADY;
    setAngles(pose, r, 'neck', [a[0] * share * 0.5, a[1] * share * 0.5, a[2] * 0.5]);
    setAngles(pose, r, 'head', [a[0] * share * 0.5, a[1] * share * 0.5, a[2] * 0.5]);
  }

  // 6. The legs to their feet: two-bone IK with the knee toward the foot's heading, then the foot and the toes.
  const diagnostics: Diagnostic[] = [];
  const residual = { l: 0, r: 0 };
  let posed = pose;
  for (const side of ['l', 'r'] as const) {
    const f = feet[side];
    const hip = hips[side];
    // Terminal swing: the leg extends toward the heel strike but its knee eases down to KNEE_EXTENDED, arriving with no
    // speed, rather than snapping straight a tick before contact: the ankle's target is held within the span of that knee.
    let ankle = f.ankle;
    if (f.contact === 'swing' && f.swing !== undefined && f.swing > 0.5) {
      const kmin = KNEE_EXTENDED + TERMINAL_KNEE * (1 - smooth((f.swing - 0.7) / 0.3));
      const span = legSpan(thigh, shank, kmin);
      const d = sub3(ankle, hip);
      const dl = Math.hypot(...d);
      // A soft limit: unchanged up to `soft` short of the span, then saturating toward it, so the knee's motion has no
      // kink; the softness shrinks to nothing at contact, where the pelvis has been lowered so the heel-strike point lies
      // at exactly the span of a knee at KNEE_EXTENDED, and the heel lands where it is planted.
      const soft = TERMINAL_SOFT * (1 - smooth((f.swing - 0.8) / 0.2));
      const knee0 = span - soft;
      if (dl > knee0) ankle = add3(hip, d.map((x) => (x * (soft > 1e-9 ? span - soft * Math.exp(-(dl - knee0) / soft) : span)) / dl) as Vec3);
    }
    // A planted foot whose ankle has run out of dorsiflexion (20 degrees) cannot keep its planned pitch: the clamp would
    // turn it toes-down about the ankle, lifting its heel off its point (on the heel) or pushing its ball into the
    // ground (on the ball). Instead it rolls over the part that bears by the shortfall: on the heel the toes come down
    // sooner, on the ball the heel rises; the leg is solved again (a few rounds).
    const onBall = f.place !== undefined && (f.contact === 'flat' || f.contact === 'toe' || f.contact === 'stand');
    const onHeel = f.place !== undefined && f.contact === 'heel';
    let footPitch = f.pitch;
    let solved = solveLeg(posed, r, side, hip, ankle, f.heading);
    for (let round = 0; ; round++) {
      const w = worldJoints(solved.pose, r);
      const footWorld = quatMultiply(yaw(f.heading), pitch(footPitch));
      let footLocal = quatMultiply(quatConjugate(jointRotation(w, `shin.${side}`)), footWorld);
      if (f.contact === 'swing') {
        // In the air the ankle eases into its dorsiflexion limit instead of stopping dead at it (the knee's flexion
        // leans the shank further than the planned pitch allows the foot to follow).
        const [d, ev, tw] = anatomicalAngles(r, `foot.${side}`, footLocal);
        if (d > SWING_DORSI_SOFT) footLocal = localRotation(r, `foot.${side}`, [SWING_DORSI_SOFT + SWING_DORSI_ROOM * Math.tanh((d - SWING_DORSI_SOFT) / SWING_DORSI_ROOM), ev, tw]);
      }
      const clamped = clampJoint(r, `foot.${side}`, footLocal).local;
      solved.pose.local.set(clamped, JOINT_INDEX[`foot.${side}`] * 4);
      if ((!onBall && !onHeel) || round >= ROLL_ROUNDS) break;
      const fwd = quatRotate(quatMultiply(jointRotation(w, `shin.${side}`), clamped), [0, 0, 1]);
      const actual = Math.atan2(fwd[1], Math.hypot(fwd[0], fwd[2])) / DEG;
      if (actual > footPitch - 0.1 || footPitch <= f.pitch - MAX_ROLL) break;
      // Rolling raises the ankle, which bends the knee and leans the shank, which asks for more roll: two answers can
      // satisfy the limit (a little roll on a straight knee, much roll on a bent one). Small steps from the plan, and a
      // cap, keep to the first.
      footPitch = Math.max(actual - 0.2, footPitch - ROLL_STEP, f.pitch - MAX_ROLL);
      ankle = footPoint(f.place!.position, f.heading, footPitch, onHeel ? geo[side].heel : geo[side].ball, geo[side].ankle);
      solved = solveLeg(posed, r, side, hip, ankle, f.heading);
    }
    if (footPitch < f.pitch - 0.5 && feet[side].contact === 'flat') feet[side] = { ...feet[side], contact: 'toe' };
    posed = solved.pose;
    residual[side] = solved.residual;
    if (solved.diagnostic && f.contact !== 'swing') diagnostics.push(solved.diagnostic);
    if (f.toeFlex === undefined || (onBall && footPitch < f.pitch)) {
      const w2 = worldJoints(posed, r);
      const toeLocal = quatMultiply(quatConjugate(jointRotation(w2, `foot.${side}`)), yaw(f.heading));
      posed.local.set(clampJoint(r, `toe.${side}`, toeLocal).local, JOINT_INDEX[`toe.${side}`] * 4);
    } else setAngles(posed, r, `toe.${side}`, [f.toeFlex, 0, 0]);
  }
  const out = (s: Side): GaitFoot => ({ contact: feet[s].contact, ankle: feet[s].ankle, ...(feet[s].place ? { place: feet[s].place } : {}), residual: residual[s] });
  return { pose: posed, feet: { l: out('l'), r: out('r') }, ...(phase === undefined ? {} : { phase: ((phase % 1) + 1) % 1 }), envelope: e, hips, lowestHips, diagnostics };
}

// ---------------------------------------------------------------------------------------------------------------------
// The gait in the motion state.

/** A walk command: the path (its first point is replaced by where the root stands; with no other point it is an order to stop), the walk and the body. */
export interface WalkCommand {
  readonly path: readonly Vec2[];
  readonly params?: WalkParams;
  readonly body: RigMeasurements;
  /** The upper arm's abduction while walking (degrees), as `armAbductionFor` gives it; default 12. */
  readonly armAbduction?: number;
  /**
   * Stop the body on this tick, where it is, and walk the path (if it has more than its first point) as from standing.
   * Without it a body on the move keeps its speed into the new path, and slows down over about half a metre when the
   * path has no other point.
   */
  readonly stopNow?: boolean;
}

/**
 * The gait's part of `MotionState`, plain data: the plan (made at `startTick`), the body it was made for, the
 * displacement the world has pushed the root by since (`offset`, metres on the ground), the feet locked at the
 * state's tick, and the diagnostics raised so far (each with its tick).
 */
/** How many recovery records a gait keeps, the newest: they are for looking at what went wrong lately, not a log. */
export const DIAGNOSTICS_KEPT = 64;

export interface GaitState {
  readonly plan: WalkPlan;
  readonly startTick: number;
  readonly body: RigMeasurements;
  readonly armAbduction?: number;
  readonly offset: Vec2;
  readonly locks: readonly FootLock[];
  /** The newest `DIAGNOSTICS_KEPT` recovery steps, oldest first, carried from walk to walk. */
  readonly diagnostics: readonly Diagnostic[];
  /**
   * Once the walk has settled (the plan's end passed, nothing pushing): the final pose, kept so it is not solved again
   * every tick: its joint rotations (4 numbers per joint) and its placement.
   */
  readonly settled?: { readonly local: readonly number[]; readonly root: Transform };
  /** The foot the plan has a recovery step for: while that step waits for the other foot to land, the twist it takes out does not plan another. */
  readonly recovering?: Side;
}

/** Compare measurement and walk parameter values without depending on object key order. */
function settingsKey(value: RigMeasurements | WalkParams): string {
  return JSON.stringify(value, (_key, item: unknown) => {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) return item;
    const fields = item as Record<string, unknown>;
    return Object.fromEntries(Object.keys(fields).sort().map((key) => [key, fields[key]]));
  });
}

const rigCache = new Map<string, RigInstance>();
/** The rig of a body, built once per distinct measurements (`rigFor` is pure, so the cache cannot change a result). */
function rigOf(body: RigMeasurements): RigInstance {
  const key = settingsKey(body);
  let r = rigCache.get(key);
  if (!r) {
    r = rigFor(body);
    if (rigCache.size > 32) rigCache.clear();
    rigCache.set(key, r);
  }
  return r;
}

/** A deep copy with every -0 made +0, so the state survives JSON byte for byte. */
function plain<T>(v: T): T {
  if (typeof v === 'number') return (v + 0) as T;
  if (Array.isArray(v)) return v.map(plain) as T;
  if (v !== null && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, plain(x)])) as T;
  return v;
}

const headingOf = (q: Readonly<Quat>): number => {
  const f = quatRotate(q, [0, 0, 1]);
  return Math.atan2(f[0], f[2]);
};

/** Both feet where the gait has them at plan tick `t` (a foot in the air counts as landed where it is going). */
function feetNow(g: GaitState, t: number): { feet: FootState; before: FootHistory; inFlight?: PlannedStep } {
  const shift = (s: PlannedStep): PlannedStep => ({ ...s, lift: s.lift - t, land: s.land - t });
  const at = (side: Side): { place: FootPlace; flying?: PlannedStep; landed?: PlannedStep } => {
    const f = footAt(g.plan, side, t);
    return 'swing' in f ? { place: f.swing.to, flying: f.swing } : { place: f.stance, ...(f.landed ? { landed: f.landed } : {}) };
  };
  const l = at('l');
  const r = at('r');
  const flying = l.flying ?? r.flying;
  const before = { ...(l.landed ? { l: shift(l.landed) } : {}), ...(r.landed ? { r: shift(r.landed) } : {}) };
  return { feet: { l: l.place, r: r.place }, before, ...(flying ? { inFlight: shift(flying) } : {}) };
}

/** The commanded path still ahead of plan tick `t`: the vertices after the path segment the root is on. */
function remainingPath(g: GaitState, t: number, from: Vec2): Vec2[] {
  const path = g.plan.path;
  const here = rootAt(g.plan, t).position;
  let best = 0;
  let bd = Infinity;
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i];
    const b = path[i + 1];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const l2 = dx * dx + dz * dz;
    const u = l2 > 0 ? clamp(((here[0] - a[0]) * dx + (here[1] - a[1]) * dz) / l2, 0, 1) : 0;
    const d = Math.hypot(a[0] + dx * u - here[0], a[1] + dz * u - here[1]);
    if (d < bd - 1e-9) {
      bd = d;
      best = i;
    }
  }
  return [from, ...path.slice(best + 1).filter((p) => Math.hypot(p[0] - from[0], p[1] - from[1]) > 1e-3)];
}

/** Whether `g` is already walking what the command asks: the same body at the same pace over the same places still ahead. */
function walksAlready(g: GaitState, t: number, here: Vec2, params: WalkParams, cmd: WalkCommand): boolean {
  // A shove has moved the plan's end off the place it was made for: the walk must be planned again to get there.
  if (Math.hypot(g.offset[0], g.offset[1]) > 1e-6 || g.armAbduction !== cmd.armAbduction) return false;
  if (settingsKey(params) !== settingsKey(g.plan.params) || settingsKey(cmd.body) !== settingsKey(g.body)) return false;
  const ahead = remainingPath(g, t, here).slice(1);
  const asked = cmd.path.slice(1);
  return ahead.length === asked.length && ahead.every((p, i) => Math.hypot(p[0] - asked[i][0], p[1] - asked[i][1]) < 1e-6);
}

/**
 * Starts (or replaces) a walk at `tick` from where the root and the feet are: from standing when there is no gait yet
 * (the feet beside the root, `stepWidth` apart), otherwise from the current feet with any step in the air kept. On the
 * move it goes on at the body's speed, in an arc from the way it faces onto the new path; where no arc leads there (the
 * path sets out behind the body, or too close beside it) the body slows down first and turns where it comes to stand.
 * A command for the walk already under way changes nothing, so a caller may repeat it every tick.
 */
export function startGait(prev: GaitState | undefined, root: Transform, tick: number, cmd: WalkCommand): GaitState {
  const params = cmd.params ?? DEFAULT_WALK;
  const rig = rigOf(cmd.body);
  if (cmd.armAbduction !== undefined && !Number.isFinite(cmd.armAbduction)) throw new RangeError(`startGait: armAbduction ${cmd.armAbduction} must be a finite number of degrees`);
  const here: Vec2 = [root.position[0], root.position[2]];
  const moving = prev !== undefined && rootAt(prev.plan, tick - prev.startTick).speed > 0;
  if (prev && !(cmd.stopNow && moving) && walksAlready(prev, tick - prev.startTick, here, params, cmd)) return prev;
  const path: Vec2[] = [here, ...cmd.path.slice(1)];
  let start: FootState;
  let going: Pick<PlanOptions, 'before' | 'inFlight' | 'speed' | 'heading' | 'first' | 'lead'> = {};
  if (prev) {
    const t = tick - prev.startTick;
    const now = feetNow(prev, t);
    start = now.feet;
    going = { before: now.before, ...(now.inFlight ? { inFlight: now.inFlight } : {}) };
    const r = rootAt(prev.plan, t);
    // Until the body stands it goes on from the way it faces, which is not the feet's while it turns over them.
    if (t < prev.plan.moveEnd) going = { ...going, heading: r.heading };
    // On the move it keeps its speed too, and the feet their turns.
    if (moving && !cmd.stopNow) {
      const due = prev.plan.steps.find((s) => s.lift >= t);
      going = { ...going, speed: r.speed, ...(due && !now.inFlight ? { first: due.side, lead: due.lift - t } : {}) };
    }
  } else start = standingFeet(here, headingOf(root.rotation), params.stepWidth);
  const plan = planWalk(path, params, start, { rig, ...going });
  return plain({
    plan,
    startTick: tick,
    body: cmd.body,
    ...(cmd.armAbduction === undefined ? {} : { armAbduction: cmd.armAbduction }),
    offset: [0, 0] as Vec2,
    locks: locksAt(plan, 0),
    diagnostics: prev ? [...prev.diagnostics] : [],
  });
}

/**
 * The gait at `tick` (one tick after its last): the root moved by the simulation (the plan's timeline plus what the
 * world pushed), then every lock checked against the body's hips lowered as far as the gait crouches (`lowestHips`):
 * a lock the leg could hold only beyond 98 % of its length even then releases with `RECOVERY_STEP`, and the walk is replanned from here with a recovery step for that foot (under
 * the extrapolated centre of mass) and the rest of the path. At most one lock releases a tick, and a twisted foot
 * whose recovery step waits for the other foot to land does not release again (a shove does: its speed changes).
 */
export function stepGait(g: GaitState, tick: number, push?: Vec2): { gait: GaitState; root: Transform } {
  const offset: Vec2 = push ? [g.offset[0] + push[0], g.offset[1] + push[1]] : [g.offset[0], g.offset[1]];
  const t = tick - g.startTick;
  const r = rootAt(g.plan, t);
  const root = { position: [r.position[0] + offset[0], r.position[1] + offset[1]] as Vec2, heading: r.heading };
  const placed: Transform = { position: [root.position[0], 0, root.position[1]], rotation: yaw(root.heading) };
  // Settled and not pushed: nothing moves, so nothing is solved again.
  if (g.settled && !push) return { gait: g, root: placed };
  const rig = rigOf(g.body);
  const options = { root, ...(g.armAbduction === undefined ? {} : { armAbduction: g.armAbduction }) };
  const sample = gaitPose(g.plan, t, rig, options);
  const locks = locksAt(g.plan, t);
  const { settled: _drop, ...rest } = g;
  void _drop;
  // Only what this tick made is copied plain: the rest of the state is plain already, and the plan of a 200 m walk took
  // half as long to copy as the tick takes.
  let next: GaitState = { ...rest, offset: plain(offset), locks: plain(locks) };
  if (t >= g.plan.end && !push) {
    const final = gaitPose(g.plan, g.plan.end, rig, options).pose;
    next = { ...next, settled: plain({ local: Array.from(final.local), root: { position: [...final.root.position] as Vec3, rotation: [...final.root.rotation] as Quat } }) };
  }
  for (const lock of locks) {
    const d = holdLock(lock, sample.lowestHips[lock.side], sample.feet[lock.side].ankle, g.plan.legLength, { body: root.heading, toeOut: g.plan.timing.toeOut });
    if (!d) continue;
    // Twisted, with its recovery step planned and waiting for the other foot to land: planning again would find nothing new.
    if (d.bound === LOCK_TWIST && !push && g.recovering === lock.side && (g.plan.steps.find((s) => s.side === lock.side)?.lift ?? t) > t) continue;
    // The root's velocity (m/s) over the last tick, the push included: what the recovery step must catch.
    const prev = rootAt(g.plan, t - 1);
    const pushed = push ?? [0, 0];
    const velocity: Vec2 = [(r.position[0] - prev.position[0] + pushed[0]) * TICKS_PER_SECOND, (r.position[1] - prev.position[1] + pushed[1]) * TICKS_PER_SECOND];
    const now = feetNow(g, t);
    // The released foot steps from where it was locked, whatever the plan had it doing next.
    const feet: FootState = { ...now.feet, [lock.side]: lock.anchor };
    const path = remainingPath(g, t, root.position);
    const plan = plain(planWalk(path, g.plan.params, feet, {
      rig,
      lead: 0,
      speed: r.speed,
      heading: r.heading,
      before: now.before,
      recover: { side: lock.side, velocity },
      ...(now.inFlight && now.inFlight.side !== lock.side ? { inFlight: now.inFlight } : {}),
    }));
    // From `rest`, not `g`: a settled pose belongs to the plan that ended, and kept here it would stop the lock checks
    // of the recovery and be drawn again, at the place the body was shoved from, once the new plan ends.
    next = { ...rest, plan, startTick: tick, recovering: lock.side, offset: [0, 0], locks: plain(locksAt(plan, 0)), diagnostics: [...g.diagnostics.slice(1 - DIAGNOSTICS_KEPT), plain({ ...d, tick })] };
    break;
  }
  return { gait: next, root: placed };
}

/** The walking pose at absolute tick `t` (fractional): the plan evaluated on the simulation's root. Pure. */
export function sampleGait(g: GaitState, t: number, rig: RigInstance): Pose {
  const local = t - g.startTick;
  if (g.settled && local >= g.plan.end) {
    return { root: { position: [...g.settled.root.position] as Vec3, rotation: [...g.settled.root.rotation] as Quat }, local: Float32Array.from(g.settled.local) };
  }
  const r = rootAt(g.plan, local);
  const root = { position: [r.position[0] + g.offset[0], r.position[1] + g.offset[1]] as Vec2, heading: r.heading };
  return gaitPose(g.plan, local, rig, { root, ...(g.armAbduction === undefined ? {} : { armAbduction: g.armAbduction }) }).pose;
}
