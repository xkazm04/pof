/**
 * The step planner: where and when the feet land, foot locks with their release, and the root's travel.
 *
 * Round 12, section 4, binds the split of authority: "The simulation owns the character's travel through the world.
 * The animation system can request a shorter step, a turn or an adjustment of stance. It cannot silently move the
 * character." So a walk plan has two parts that never feed each other backwards:
 * - **The root's timeline** (`WalkPlan.root`): the simulation's travel along the commanded path, a function of the
 *   path and the speed only. Corners up to `SHARP_TURN` are rounded by an arc (people do not walk a polyline's
 *   corner); sharper ones, and a first segment that faces away, become a turn in place. The steps never change it
 *   (tested: two step lengths give the same timeline).
 * - **The steps**: where each foot lands and when, chosen to follow the root: a foot lands where the root will stand
 *   a little after the heel strike (`OVER_FOOT`), half a step width to its side, turned to the root's heading and
 *   toed out. Cadence and step length follow the speed with a constant walk ratio. Start, stop and turns fall out of
 *   the same rule; a stop ends with both feet beside the path's end.
 *
 * A foot is locked from its heel strike to its toe-off (`locksAt`). A lock is held only while the leg can keep it:
 * when holding it would take more than `LOCK_REACH` (98 %) of the leg's length (hip joint to ankle) with the pelvis
 * lowered as far as the gait lowers it, it releases and reports `RECOVERY_STEP` (`holdLock`), and the motion state
 * plans a recovery step instead of stretching the leg. The span is judged from the lowest pelvis because a standing
 * or heel-striking leg with its knee at 5 degrees already spans 99.9 % of its length: 98 % of the span at the hips as
 * they are would forbid ordinary standing (it is the span of a knee bent 23 degrees).
 *
 * Times are ticks (60 per second) from the plan's start, fractional where a step event falls between ticks. Ground
 * positions are `[x, z]` in metres; a heading is radians about +Y, 0 facing +Z, positive turning toward +X (the
 * figure's left), so the forward direction is `(sin h, cos h)` and the left `(cos h, -sin h)`.
 */
import { extrapolatedCom, GRAVITY, type Vec2 } from './balance.ts';
import type { WalkParams } from './gait.ts';
import type { Vec3 } from './quat.ts';
import { JOINT_INDEX, type JointName, type RigInstance } from './rig.ts';
import type { Diagnostic } from './solvers.ts';
import { TICKS_PER_SECOND } from './spring.ts';

export type Side = 'l' | 'r';

/** Where a foot stands: the ground point under its ankle when it is flat, and the way it points. */
export interface FootPlace {
  readonly position: Vec2;
  readonly heading: number;
}

/** Both feet. */
export interface FootState {
  readonly l: FootPlace;
  readonly r: FootPlace;
}

export type StepKind = 'start' | 'walk' | 'turn' | 'stop' | 'recovery';

/** One step: the foot leaves `from` at toe-off (`lift`) and strikes `to` with the heel at `land`. */
export interface PlannedStep {
  readonly side: Side;
  readonly kind: StepKind;
  readonly from: FootPlace;
  readonly to: FootPlace;
  readonly lift: number;
  readonly land: number;
  /** How high the foot's lowest point clears the ground at mid-swing (metres). */
  readonly clearance: number;
}

/** The walk's rhythm from its parameters (and a load). */
export interface WalkTiming {
  readonly speed: number;
  readonly stepLength: number;
  readonly stepWidth: number;
  readonly stanceFraction: number;
  /** Steps per second at the cruise speed. */
  readonly cadence: number;
  /** One stride (two steps) at the cruise speed, in seconds. */
  readonly cycleSeconds: number;
  /** The share of the cycle with both feet down: 2 x (stanceFraction - 0.5). */
  readonly doubleSupport: number;
  readonly footClearance: number;
  /** Each foot's toe-out against the heading (radians). */
  readonly toeOut: number;
}

/** A turn in place in the root's timeline: the heading turns from tick `from` to `to` while the root stands. */
export interface TurnInPlace {
  readonly from: number;
  readonly to: number;
}

/** A walk: the simulation's root timeline and the steps that follow it. Plain data, serialisable. */
export interface WalkPlan {
  readonly params: WalkParams;
  readonly timing: WalkTiming;
  readonly path: readonly Vec2[];
  readonly start: FootState;
  /** The step each foot standing in `start` landed with, before the plan (ticks at or below 0). */
  readonly before?: FootHistory;
  /** Per tick from 0: x, z, heading, arc length travelled (4 numbers a tick). Past the end the root stands. */
  readonly root: readonly number[];
  readonly turns: readonly TurnInPlace[];
  readonly steps: readonly PlannedStep[];
  /** The last tick at which the root moves or turns. */
  readonly moveEnd: number;
  /** The tick at which the walk has settled: the last landing plus a settling time. */
  readonly end: number;
  /** The leg's length, hip joint to ankle joint (thigh plus shank), the plan was made for (metres). */
  readonly legLength: number;
  /** The hip joint's height above the floor standing (the trochanteric height Hof's pendulum and the Froude number use). */
  readonly hipHeight: number;
}

/** A foot held to the ground from its heel strike (`since`) to its toe-off (`until`); either is omitted when open. */
export interface FootLock {
  readonly side: Side;
  readonly anchor: FootPlace;
  readonly since?: number;
  readonly until?: number;
}

/** The last step of each foot that has one. */
export interface FootHistory { readonly l?: PlannedStep; readonly r?: PlannedStep }

export interface PlanOptions {
  /** The body the plan is for: its leg length and mass. Without it the reference values below. */
  readonly rig?: RigInstance;
  /** The side that steps first (otherwise the one toward a first turn, else the right). */
  readonly first?: Side;
  /** Ticks from the plan's start to the first toe-off when the walk starts from standing (default `START_LEAD`). */
  readonly lead?: number;
  /** A step already in the air when the plan is made, in this plan's ticks; it is kept as it is. */
  readonly inFlight?: PlannedStep;
  /** The step each standing foot landed with before the plan was made, in this plan's ticks (at or below 0): the gait goes on from it. */
  readonly before?: FootHistory;
  /** The first step is a recovery step for this side: it lifts after `lead` and lands under the extrapolated centre of mass. */
  readonly recover?: { readonly side: Side; readonly velocity: Vec2 };
  /** The root's speed along the path when the plan starts (m/s; 0 from standing): a replan continues the travel. */
  readonly speed?: number;
  /** The way the root faces when the plan starts (radians); without it the feet's mean direction. */
  readonly heading?: number;
}

/** Body mass the load is judged against when no rig is given: the miller's (25 kg/m^2 x 1.72^2, as balance.ts). */
export const REFERENCE_BODY_MASS = 74;
/** Leg length (hip joint to ankle) when no rig is given: the miller's 0.885 m hip height less his 0.067 m ankle. */
export const REFERENCE_LEG_LENGTH = 0.818;
/** Hip joint height (floor to the hip joint, the trochanteric height) when no rig is given: the miller's. */
export const REFERENCE_HIP_HEIGHT = 0.885;

/**
 * Walking ends at a Froude number v^2 / (g h) of about 0.5, h the hip height: people change to running there (Alexander,
 * "Optimization and gaits in the locomotion of vertebrates", Physiol Rev 69(4), 1989; Kram, Domingo and Ferris, "Effect of
 * reduced gravity on the preferred walk-run transition speed", J Exp Biol 200, 1997). A faster walk is refused by name.
 */
export const WALK_RUN_FROUDE = 0.5;
/**
 * The longest step a walk takes, as a share of the hip height: Alexander's relative stride (stride / h = 2.3 Fr^0.3,
 * "Estimates of speeds of dinosaurs", Nature 261, 1976) at the walk-run transition, halved for one step:
 * 1.15 x 0.5^0.3 = 0.934. A faster walk past it lengthens no further and raises the cadence instead.
 */
export const MAX_STEP_TO_HIP = 1.15 * WALK_RUN_FROUDE ** 0.3;
/**
 * The longest step this gait carries, as a share of the hip height (design, measured): with the heel struck on a
 * nearly straight knee, the pelvis lowered at most 8 cm and the ankle's 20 degrees of dorsiflexion, the miller walked
 * 1.6 m/s with steps up to 0.72 m (0.81 of his 0.885 m hip height) without a planted foot running out of reach, and
 * failed at 0.735. Capped below that, at 0.78 (0.69 m on the miller); it binds before `MAX_STEP_TO_HIP`.
 */
export const MAX_STEP_GAIT = 0.78;

/** A held lock releases when the leg would need more than this share of its length (the plan's rule). */
export const LOCK_REACH = 0.98;
/** The code `holdLock` reports when a lock releases. */
export const RECOVERY_STEP = 'RECOVERY_STEP';

/**
 * A foot lands where the root will stand this share of a stride after the heel strike (design): the body passes over
 * the stance foot early in mid-stance, after the end of loading response (about 12 % of the cycle, Perry and
 * Burnfield, "Gait Analysis", 2nd ed., 2010). The share also splits each step between the leading leg (straight at
 * heel strike) and the trailing leg (its heel rising): 0.25 puts the leading ankle about 0.3 m ahead of the body at
 * the cruise speed, which with the stance knee's profile (gait.ts) keeps the pelvis's drop in double support near
 * 4 cm and lets the trailing knee bend toward its toe-off flexion rather than fold early or lock straight.
 */
export const OVER_FOOT = 0.22;
/** Ticks from a standing start's command to the first toe-off: the anticipatory weight shift, about 0.3 s (Winter 2009, gait initiation). */
export const START_LEAD = 18;
/** Corners sharper than this (degrees) become a turn in place (design). */
export const SHARP_TURN = 120;
/** A foot may turn at most this far against the other (degrees): about the sum of the two hips' rotation (45 each, AAOS) less a margin. */
export const MAX_FOOT_SPLAY = 70;
/** Foot progression angle, each foot's toe-out (degrees): about 5-7 in adults (Seber et al. 1981, Gait analysis norms). */
export const TOE_OUT = 5;
/**
 * How far the body may turn over a planted foot either way (degrees): the hip's rotation (45 each way, AAOS; the rig's
 * thigh twist range) less the pelvis's own turn in the gait (5), the toe-out (5) and a margin (3). The planner keeps
 * every stance inside it by quicker steps in a turn; a lock pushed past `LOCK_TWIST` releases.
 */
export const HIP_TURN = 32;
/** A held lock releases when the body has turned this far (degrees) against the planted foot: the hip's rotation less the gait's pelvic turn. */
export const LOCK_TWIST = 40;
/** The quickest stride the planner asks for in a turn or to keep a planted foot within reach (seconds, design): 150 steps a minute. */
const MIN_TURN_STRIDE = 0.8;
/**
 * How far the root may get from a planted foot (its place on the ground) before that foot lifts, as a share of the leg
 * (hip joint to ankle; design): at toe-off the ankle has risen about 15 cm over the ball and moved about 10 cm forward,
 * and with the pelvis at its lowest the leg reaches about 0.46 m behind the hip, so about 0.56 m, 0.66 of the miller's leg.
 */
export const MAX_PLANT_REACH = 0.7;
/** How far from the root a foot already in the air may land, as a share of the leg (design): a cruise step's 0.30 m on the miller and a margin. */
const LAND_REACH = 0.42;
/** The same where the body will be standing when it lands: it no longer comes over the foot, so the leg must hold it from there. */
const LAND_REACH_STANDING = 0.3;

/** Forward acceleration from standing (m/s^2, design): the cruise speed in about 1.25 s, over the first two or three steps (Winter 2009, gait initiation). */
const ACCELERATION = 1.0;
/** Deceleration to a stop (m/s^2, design). */
const DECELERATION = 1.4;
/** Lateral acceleration allowed round a corner (m/s^2, design): a 90 degree corner of 0.4 m at about 0.8 m/s. */
const CORNER_ACCELERATION = 1.6;
/** The most a rounded corner's arc strays from the commanded polyline (m): ruling R17's 15 cm less a centimetre. */
export const MAX_ROUTE_DEVIATION = 0.14;
/** The corner arc's radius for a 90 degree corner (design); sharper corners use less, so 2-3 steps turn the body. */
const CORNER_RADIUS = 0.4;
/**
 * Turning in place, the heading's peak rate (degrees per second, design). The turn follows a smootherstep, whose peak
 * rate is 1.875 times its mean, so a half turn takes 3.1 s; the bound comes from the planted feet: at the quickest
 * stride a stance lasts about 0.5 s, and 110 degrees a second turns the body about 27 degrees either side of a planted
 * foot, inside `HIP_TURN`.
 */
const TURN_PEAK_RATE = 110;
/** The root's arc length is smoothed over this many ticks either side (a triangular kernel), so its acceleration has no steps. */
const SMOOTH = 9;
/** After the last landing the body settles for this long (ticks): the gait's stepping envelope fades over 36 and the arms follow it 12 later. */
const SETTLE = 48;
/** The slowest the step timing assumes (a share of the cruise speed): starting, stopping and turning in place step at this pace. */
const MIN_PACE = 0.5;

const DEG = Math.PI / 180;
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const fwd = (h: number): Vec2 => [Math.sin(h), Math.cos(h)];
const leftOf = (h: number): Vec2 => [Math.cos(h), -Math.sin(h)];
const dist2 = (a: Vec2, b: Vec2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const plus0 = (v: number): number => v + 0;

function checkParams(p: WalkParams): void {
  const positive = ['speed', 'stepLength', 'stepWidth', 'footClearance'] as const;
  for (const k of positive) if (!(Number.isFinite(p[k]) && p[k] > 0)) throw new RangeError(`walk: ${k} ${p[k]} must be a positive finite number`);
  if (!(p.stanceFraction > 0.5 && p.stanceFraction < 0.8)) throw new RangeError(`walk: stanceFraction ${p.stanceFraction} must lie between 0.5 (no double support) and 0.8`);
  for (const k of ['pelvisYaw', 'pelvisRoll', 'armSwing', 'forwardLean'] as const) {
    if (!Number.isFinite(p[k])) throw new RangeError(`walk: ${k} ${p[k]} must be a finite number of degrees`);
  }
  for (const k of ['stiffness', 'effort'] as const) if (!(p[k] >= 0 && p[k] <= 1)) throw new RangeError(`walk: ${k} ${p[k]} must lie in 0..1`);
  if (p.load !== undefined && !(Number.isFinite(p.load.massKg) && p.load.massKg >= 0)) throw new RangeError(`walk: the load's mass ${p.load.massKg} kg must be a finite number of at least 0`);
}

/**
 * The walk's rhythm. Without a load it is the parameters as given: cadence = speed / stepLength. A load carried on the
 * body changes it as loaded walkers do (Martin and Nelson, "The effect of carried loads on the walking patterns of men
 * and women", Ergonomics 29(10), 1986: stride length falls and double support grows with the load), in proportion to
 * the load's share of body mass `k` (design coefficients): the step shortens by k / 2 (16 kg on the miller's 74 kg:
 * 10.8 %), the step widens by k / 2 (a wider base under the shifted combined centre of mass), and the stance fraction
 * grows by k / 20. The speed is the simulation's and does not change, so the cadence rises.
 */
export function walkTiming(p: WalkParams, bodyMassKg = REFERENCE_BODY_MASS, hipHeight = REFERENCE_HIP_HEIGHT): WalkTiming {
  checkParams(p);
  const froude = (p.speed * p.speed) / (GRAVITY * hipHeight);
  if (froude > WALK_RUN_FROUDE) {
    throw new RangeError(`walk: speed ${p.speed} m/s is a Froude number of ${froude.toFixed(2)} on a ${hipHeight} m hip height, past the walk-run transition at ${WALK_RUN_FROUDE} (${Math.sqrt(WALK_RUN_FROUDE * GRAVITY * hipHeight).toFixed(2)} m/s): that is a run`);
  }
  const k = p.load ? p.load.massKg / bodyMassKg : 0;
  const stepLength = Math.min(p.stepLength, MAX_STEP_TO_HIP * hipHeight, MAX_STEP_GAIT * hipHeight) * (1 - k / 2);
  const stepWidth = p.stepWidth * (1 + k / 2);
  const stanceFraction = Math.min(0.75, p.stanceFraction + k / 20);
  const cadence = p.speed / stepLength;
  return {
    speed: p.speed,
    stepLength,
    stepWidth,
    stanceFraction,
    cadence,
    cycleSeconds: 2 / cadence,
    doubleSupport: 2 * (stanceFraction - 0.5),
    footClearance: p.footClearance,
    toeOut: TOE_OUT * DEG,
  };
}

/**
 * The same walk at another speed with the walk ratio (step length over cadence) kept: people change speed by
 * changing both, in proportion to the square root of the speed (Sekiya and Nagasaki, "Reproducibility of the walking
 * patterns of normal young adults: test-retest reliability of the walk ratio", Gait and Posture 7(3), 1998). So a
 * walk 15 % faster has steps and cadence each about 7 % up.
 */
export function atSpeed(p: WalkParams, speed: number): WalkParams {
  if (!(Number.isFinite(speed) && speed > 0)) throw new RangeError(`atSpeed: the speed ${speed} must be a positive finite number`);
  return { ...p, speed, stepLength: p.stepLength * Math.sqrt(speed / p.speed) };
}

/** Both feet standing beside `position`, facing `heading`, `width` apart (ankle centres), each toed out by `TOE_OUT`. */
export function standingFeet(position: Vec2, heading: number, width: number): FootState {
  const l = leftOf(heading);
  const t = TOE_OUT * DEG;
  return {
    l: { position: [plus0(position[0] + (l[0] * width) / 2), plus0(position[1] + (l[1] * width) / 2)], heading: plus0(heading + t) },
    r: { position: [plus0(position[0] - (l[0] * width) / 2), plus0(position[1] - (l[1] * width) / 2)], heading: plus0(heading - t) },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The route and the root's timeline (the simulation's travel).

interface Line { readonly kind: 'line'; readonly a: Vec2; readonly heading: number; readonly length: number }
interface Arc { readonly kind: 'arc'; readonly centre: Vec2; readonly radius: number; readonly h0: number; readonly sign: 1 | -1; readonly length: number; readonly speed: number }
type Piece = Line | Arc;
interface Leg { readonly pieces: Piece[]; readonly length: number; readonly startHeading: number }

function pieceAt(p: Piece, s: number): { position: Vec2; heading: number } {
  if (p.kind === 'line') {
    const f = fwd(p.heading);
    return { position: [p.a[0] + f[0] * s, p.a[1] + f[1] * s], heading: p.heading };
  }
  const h = p.h0 + (p.sign * s) / p.radius;
  const l = leftOf(h);
  return { position: [p.centre[0] - p.sign * p.radius * l[0], p.centre[1] - p.sign * p.radius * l[1]], heading: h };
}

function legAt(leg: Leg, s: number): { position: Vec2; heading: number } {
  let rest = Math.min(Math.max(s, 0), leg.length);
  for (let i = 0; i < leg.pieces.length; i++) {
    const p = leg.pieces[i];
    if (rest <= p.length || i === leg.pieces.length - 1) return pieceAt(p, Math.min(rest, p.length));
    rest -= p.length;
  }
  throw new Error('steps: a leg without pieces');
}

/** A body on the move when its route is laid: the way it faces and its speed (m/s). */
interface Going { readonly heading: number; readonly speed: number; /** How much wider than its speed needs the first arc is laid. */ readonly widen: number }

/**
 * The arc that turns a moving body from its own heading onto the straight line to `to`, wide enough for its speed; none
 * when the point lies too far round, or inside the circle the body turns on.
 */
function openingArc(from: Vec2, to: Vec2, going: Going): { arc: Arc; end: Vec2; heading: number } | undefined {
  const off = wrap(Math.atan2(to[0] - from[0], to[1] - from[1]) - going.heading);
  if (Math.abs(off) > SHARP_TURN * DEG) return undefined;
  const sign: 1 | -1 = off < 0 ? -1 : 1;
  const radius = going.widen * Math.max(CORNER_RADIUS, going.speed ** 2 / CORNER_ACCELERATION);
  const l = leftOf(going.heading);
  const centre: Vec2 = [from[0] + sign * radius * l[0], from[1] + sign * radius * l[1]];
  const away: Vec2 = [to[0] - centre[0], to[1] - centre[1]];
  const line2 = away[0] ** 2 + away[1] ** 2 - radius * radius;
  if (line2 <= 1e-6) return undefined;
  const line = Math.sqrt(line2);
  const heading = Math.atan2(away[0], away[1]) + sign * Math.atan2(radius, line);
  const turn = Math.abs(off) < 1e-9 ? 0 : sign * wrap(heading - going.heading);
  if (turn < 0) return undefined;
  const h = going.heading + sign * turn;
  const e = leftOf(h);
  return {
    arc: { kind: 'arc', centre, radius, h0: going.heading, sign, length: radius * turn, speed: Math.sqrt(CORNER_ACCELERATION * radius) },
    end: [centre[0] - sign * radius * e[0], centre[1] - sign * radius * e[1]],
    heading: h,
  };
}

/**
 * Splits the path into legs at sharp corners and rounds the other corners with arcs. An arc's radius is
 * `CORNER_RADIUS` scaled by the corner's share of 90 degrees (a gentle bend is rounded less), and shrinks so the arc
 * takes at most 45 % of either neighbouring segment.
 */
function buildLegs(path: readonly Vec2[], speed: number, going?: Going): { legs: Leg[]; corners: number[] } {
  const pts: Vec2[] = [];
  for (const p of path) if (pts.length === 0 || dist2(pts[pts.length - 1], p) > 1e-6) pts.push([p[0], p[1]]);
  const legs: Leg[] = [];
  const corners: number[] = [];
  const opening = going && pts.length > 1 ? openingArc(pts[0], pts[1], going) : undefined;
  // Where no arc leads to the first point, the body slows down on the way it faces, turns where it stands and sets out.
  // With no point to go to it slows down and stands.
  const braking = going !== undefined && opening === undefined;
  if (braking) {
    const f = fwd(going.heading);
    const d = going.speed ** 2 / (2 * DECELERATION);
    pts.splice(1, 0, [pts[0][0] + f[0] * d, pts[0][1] + f[1] * d]);
  }
  if (pts.length < 2) return { legs, corners };
  const seg = pts.slice(1).map((p, i) => ({ a: pts[i], b: p, heading: Math.atan2(p[0] - pts[i][0], p[1] - pts[i][1]), length: dist2(pts[i], p) }));
  let pieces: Piece[] = [];
  if (opening && opening.arc.length > 1e-6) {
    pieces.push(opening.arc);
    seg[0] = { a: opening.end, b: pts[1], heading: opening.heading, length: dist2(opening.end, pts[1]) };
  }
  let cursor: Vec2 = seg[0].a;
  let legStart = going ? going.heading : seg[0].heading;
  const close = (): void => {
    legs.push({ pieces, length: pieces.reduce((s, p) => s + p.length, 0), startHeading: legStart });
    pieces = [];
  };
  for (let i = 0; i < seg.length; i++) {
    const s = seg[i];
    const next = seg[i + 1];
    const turn = next ? wrap(next.heading - s.heading) : 0;
    let cut = 0;
    let arc: Arc | undefined;
    if (next && !(braking && i === 0) && Math.abs(turn) > 1e-9 && Math.abs(turn) <= SHARP_TURN * DEG) {
      // The arc strays R (1 - cos(theta / 2)) from the commanded polyline at its middle (theta the bend): the radius is
      // capped so that stays within MAX_ROUTE_DEVIATION for every bend (ruling R17: within 15 cm).
      let radius = Math.min(CORNER_RADIUS * Math.min(1, Math.abs(turn) / (Math.PI / 2)), MAX_ROUTE_DEVIATION / (1 - Math.cos(Math.abs(turn) / 2)));
      cut = radius * Math.tan(Math.abs(turn) / 2);
      const room = 0.45 * Math.min(s.length, next.length);
      if (cut > room) {
        radius *= room / cut;
        cut = room;
      }
      const sign: 1 | -1 = turn > 0 ? 1 : -1;
      const f = fwd(s.heading);
      const start: Vec2 = [s.b[0] - f[0] * cut, s.b[1] - f[1] * cut];
      const l = leftOf(s.heading);
      arc = {
        kind: 'arc',
        centre: [start[0] + sign * radius * l[0], start[1] + sign * radius * l[1]],
        radius,
        h0: s.heading,
        sign,
        length: radius * Math.abs(turn),
        speed: Math.min(speed, Math.sqrt(CORNER_ACCELERATION * radius)),
      };
    }
    const lineLength = dist2(cursor, s.b) - cut;
    if (lineLength > 1e-9) pieces.push({ kind: 'line', a: cursor, heading: s.heading, length: lineLength });
    if (arc) {
      pieces.push(arc);
      const f = fwd(next!.heading);
      cursor = [s.b[0] + f[0] * cut, s.b[1] + f[1] * cut];
    } else {
      cursor = s.b;
      if (next) {
        // A sharp corner: the leg ends here and the next begins after a turn in place.
        close();
        corners.push(turn);
        legStart = next.heading;
      }
    }
  }
  close();
  return { legs, corners };
}

/** The highest speed allowed at arc length `s` of a leg so that every corner and the leg's end can still be met. */
function allowedSpeed(leg: Leg, s: number, cruise: number): number {
  let v = cruise;
  let at = 0;
  for (const p of leg.pieces) {
    if (p.kind === 'arc') {
      if (s >= at && s <= at + p.length) v = Math.min(v, p.speed);
      else if (s < at) v = Math.min(v, Math.sqrt(p.speed * p.speed + 2 * DECELERATION * (at - s)));
    }
    at += p.length;
  }
  return Math.min(v, Math.sqrt(2 * DECELERATION * Math.max(0, leg.length - s)));
}

/** The raw arc length per tick along one leg: accelerating from rest, held under the allowed speed, ending at rest. */
function legProfile(leg: Leg, cruise: number, v0 = 0): number[] {
  const dt = 1 / TICKS_PER_SECOND;
  const out = [0];
  let s = 0;
  let v = v0;
  // A guard against a leg that never ends, well past what this leg takes at its cruise speed with its corners.
  const most = 10_000 + Math.ceil((4 * leg.length * TICKS_PER_SECOND) / cruise);
  for (let n = 0; n < most; n++) {
    v = Math.min(v + ACCELERATION * dt, allowedSpeed(leg, s, cruise));
    s += v * dt;
    if (leg.length - s < 1e-4 || (v < 1e-6 && s > 0)) {
      out.push(leg.length);
      return out;
    }
    out.push(s);
  }
  throw new Error(`steps: the root never reached the end of a leg of ${leg.length} m at ${cruise} m/s: it was at ${s} m after ${most} ticks`);
}

/** A heading's smooth turn from `a` by `delta` over `ticks`: smootherstep, zero speed and acceleration at both ends. */
function turnHeading(a: number, delta: number, ticks: number, n: number): number {
  const u = Math.min(1, Math.max(0, n / ticks));
  return a + delta * u * u * u * (u * (u * 6 - 15) + 10);
}

interface Timeline {
  readonly root: number[];
  readonly turns: TurnInPlace[];
  readonly moveEnd: number;
  readonly totalLength: number;
}

/**
 * The simulation's travel, per tick: turns in place where the route needs them and the leg profiles between, the arc
 * length smoothed by a triangular kernel (non-causal: it is a plan) so the root's acceleration has no steps. Padding
 * of `SMOOTH` ticks around every hold keeps the smoothed root exactly still while it turns and exactly at the end.
 */
function timeline(path: readonly Vec2[], speed: number, startHeading: number, v0 = 0, turnStretch = 1): Timeline {
  const { legs, corners } = buildLegs(path, speed, v0 > 1e-6 ? { heading: startHeading, speed: v0, widen: turnStretch } : undefined);
  const origin = path[0];
  // Raw per-tick samples: leg index, arc length in the leg, and a heading override while turning.
  const raw: { leg: number; s: number; turn?: number }[] = [];
  const turns: TurnInPlace[] = [];
  // A hold may name the heading the root keeps while it stands (`turn`); without one the heading is the route's at s.
  const hold = (leg: number, s: number, ticks: number, heading?: number): void => {
    for (let n = 0; n < ticks; n++) raw.push(heading === undefined ? { leg, s } : { leg, s, turn: heading });
  };
  // The hold before a turn keeps the heading the turn starts from (the route's heading at that point may already be the
  // next leg's: a walk that starts with a turn would otherwise face the new way for the hold and snap back); the hold
  // after it belongs to the leg that starts there, so the root's heading after the turn is the new leg's.
  const turnInPlace = (before: number, sBefore: number, after: number, from: number, delta: number): void => {
    hold(before, sBefore, SMOOTH, from);
    const ticks = Math.round(turnStretch * Math.max(36, ((1.875 * Math.abs(delta)) / DEG / TURN_PEAK_RATE) * TICKS_PER_SECOND));
    turns.push({ from: raw.length, to: raw.length + ticks });
    for (let n = 0; n <= ticks; n++) raw.push({ leg: after, s: 0, turn: turnHeading(from, delta, ticks, n) });
    hold(after, 0, SMOOTH);
  };
  // A plan made while the root moves (a replan) starts at that speed on its own heading, with no hold and no turn in place.
  const moving = v0 > 1e-6 && legs.length > 0;
  if (legs.length > 0) {
    const first = wrap(legs[0].startHeading - startHeading);
    if (!moving) hold(0, 0, SMOOTH, startHeading);
    if (!moving && Math.abs(first) > 2 * DEG) turnInPlace(0, 0, 0, startHeading, first);
    legs.forEach((leg, i) => {
      for (const s of legProfile(leg, speed, i === 0 && moving ? v0 : 0)) raw.push({ leg: i, s });
      if (i < corners.length) turnInPlace(i, leg.length, i + 1, legAt(leg, leg.length).heading, corners[i]);
    });
  }
  hold(Math.max(0, legs.length - 1), legs.length > 0 ? legs[legs.length - 1].length : 0, SMOOTH + 1);
  // Global arc length, then smoothed.
  const offsets = legs.map((_, i) => legs.slice(0, i).reduce((s, l) => s + l.length, 0));
  const global = raw.map((r) => (legs.length > 0 ? offsets[r.leg] + r.s : 0));
  // Before the first tick the root stands, or (a replan) keeps its speed, so the smoothing starts exactly where it is.
  const before = (n: number): number => (moving ? (n * v0) / TICKS_PER_SECOND : 0);
  const smoothed = global.map((_, n) => {
    let sum = 0;
    let wsum = 0;
    for (let k = -SMOOTH; k <= SMOOTH; k++) {
      const w = SMOOTH + 1 - Math.abs(k);
      sum += w * (n + k < 0 ? before(n + k) : global[Math.min(global.length - 1, n + k)]);
      wsum += w;
    }
    return sum / wsum;
  });
  // On the move the kernel sees the speed change to come, and puts the first tick a hair off where the root is: eased out.
  const smooth = smoothed.map((s, n) => Math.max(0, moving ? s - smoothed[0] * Math.max(0, 1 - n / (2 * SMOOTH)) : s));
  const totalLength = legs.reduce((s, l) => s + l.length, 0);
  const root: number[] = [];
  let moveEnd = 0;
  let heading = startHeading;
  for (let n = 0; n < raw.length; n++) {
    // On the move the smoothing may run a hair past a very short first leg: the root is still on it, not round its corner.
    const g = Math.min(moving && raw[n].leg === 0 ? legs[0].length : totalLength, smooth[n]);
    let x = origin[0];
    let z = origin[1];
    if (legs.length > 0) {
      // Find the leg holding this arc length: the raw sample's leg when the smoothed value lies inside it.
      let li = raw[n].leg;
      while (li > 0 && g < offsets[li] - 1e-12) li--;
      while (li < legs.length - 1 && g > offsets[li] + legs[li].length + 1e-12) li++;
      const at = legAt(legs[li], g - offsets[li]);
      x = at.position[0];
      z = at.position[1];
      // While the root travels its heading is the route's; while it turns in place, the turn's.
      heading = raw[n].turn ?? at.heading;
    }
    root.push(plus0(x), plus0(z), plus0(heading), plus0(g));
    if (n > 0 && (x !== root[(n - 1) * 4] || z !== root[(n - 1) * 4 + 1] || heading !== root[(n - 1) * 4 + 2])) moveEnd = n;
  }
  return { root, turns, moveEnd, totalLength };
}

/**
 * Where the simulation's root is at tick `t` of the plan (fractional ticks interpolate), its heading and its speed
 * (m/s, along the ground). After the timeline the root stands at its last place; before 0 it stands at its first, or, in
 * a plan made on the move, came to it straight on at the speed it has there.
 */
export function rootAt(plan: WalkPlan, t: number): { position: Vec2; heading: number; speed: number } {
  const n = plan.root.length / 4;
  if (t < 0 && n > 1) {
    const now = rootAt(plan, 0);
    if (now.speed > ON_THE_MOVE) {
      const back = t * (now.speed / TICKS_PER_SECOND);
      const f = fwd(now.heading);
      return { position: [now.position[0] + f[0] * back, now.position[1] + f[1] * back], heading: now.heading, speed: now.speed };
    }
  }
  const at = (i: number): [number, number, number, number] => {
    const k = Math.min(n - 1, Math.max(0, i)) * 4;
    return [plan.root[k], plan.root[k + 1], plan.root[k + 2], plan.root[k + 3]];
  };
  const i = Math.floor(t);
  const u = t - i;
  const a = at(i);
  const b = at(i + 1);
  const speed = i < 0 || i >= n - 1 ? 0 : Math.hypot(b[0] - a[0], b[1] - a[1]) * TICKS_PER_SECOND;
  if (u === 0) return { position: [a[0], a[1]], heading: a[2], speed };
  return { position: [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], heading: a[2] + wrap(b[2] - a[2]) * u, speed };
}

// ---------------------------------------------------------------------------------------------------------------------
// The steps.

/** A plan whose first tick is faster than this (m/s) was made on the move; a start from standing is a hundredth of it there. */
const ON_THE_MOVE = 0.01;

const clampAngle = (h: number, around: number, limit: number): number => around + Math.max(-limit, Math.min(limit, wrap(h - around)));

/**
 * Plans a walk along `path` (its first point is where the root stands now) from the feet in `start`.
 *
 * The step timing follows the root's speed at each toe-off: a stride of `2 L(v) / v` with `L(v)` the step length at
 * that speed by the constant walk ratio, never slower than at `MIN_PACE` of the cruise speed; within it the swing is
 * `1 - stanceFraction` and each double support `stanceFraction - 0.5`. Each step lands where the root will stand
 * `OVER_FOOT` of a stride later, half a step width to its side, along the root's heading then, toed out; no foot
 * turns more than `MAX_FOOT_SPLAY` against the other or crosses it. Steps continue until the root has stopped and
 * both feet stand beside it.
 */
export function planWalk(path: readonly Vec2[], params: WalkParams, start: FootState, options: PlanOptions = {}): WalkPlan {
  if (!Array.isArray(path) || path.length === 0) throw new RangeError('planWalk: the path needs at least one point (where the root stands)');
  if (!path.every((p) => p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]))) throw new RangeError('planWalk: every path point must be two finite numbers [x, z]');
  const mass = options.rig ? 25 * options.rig.measurements.height ** 2 : REFERENCE_BODY_MASS;
  const hipHeight = options.rig ? options.rig.measurements.legLength : REFERENCE_HIP_HEIGHT;
  const timing = walkTiming(params, mass, hipHeight);
  const legLength = options.rig ? legLengthOf(options.rig) : REFERENCE_LEG_LENGTH;
  // The feet's mean direction (a circular mean, so feet facing about 180 degrees average to 180, not 0).
  const startHeading = options.heading ?? Math.atan2(Math.sin(start.l.heading) + Math.sin(start.r.heading), Math.cos(start.l.heading) + Math.cos(start.r.heading));
  // The steps keep every planted foot within the hip's turn by quicker strides; where even the quickest stride cannot
  // (a turn in place starting while both feet stand, or a turn on the move over a foot planted for the old way), the
  // turns in place are slowed, the first arc is laid wider and the walk planned again.
  let plan: WalkPlan | undefined;
  for (let stretch = 1, round = 0; ; stretch *= 1.25, round++) {
    const tl = timeline(path, timing.speed, startHeading, options.speed ?? 0, stretch);
    const plan0: WalkPlan = {
      params, timing, path: path.map((p) => [plus0(p[0]), plus0(p[1])] as Vec2), start, ...(options.before ? { before: options.before } : {}), root: tl.root, turns: tl.turns, steps: [], moveEnd: tl.moveEnd, end: tl.moveEnd, legLength, hipHeight,
    };
    const steps = scheduleSteps(plan0, options);
    const lastLand = steps.length > 0 ? steps[steps.length - 1].land : 0;
    plan = { ...plan0, steps, end: Math.ceil(Math.max(tl.moveEnd, lastLand) + SETTLE) };
    if ((tl.turns.length === 0 && !((options.speed ?? 0) > 1e-6)) || round >= 8 || stanceTwist(plan) <= HIP_TURN * DEG) return plan;
  }
}

/**
 * The most (radians) the root's heading turns away from a planted foot's own heading (its toe-out taken off) over that
 * foot's stance, for every stance of the plan, standing ones included: what the hip must take.
 */
export function stanceTwist(plan: WalkPlan): number {
  let worst = 0;
  const toe = plan.timing.toeOut;
  for (const side of ['l', 'r'] as const) {
    let place = plan.start[side];
    let from = 0;
    const check = (to: number): void => {
      const foot = place.heading - (side === 'l' ? 1 : -1) * toe;
      for (let t = from; t <= to; t += 2) worst = Math.max(worst, Math.abs(wrap(rootAt(plan, t).heading - foot)));
    };
    for (const st of plan.steps) {
      if (st.side !== side) continue;
      check(st.lift);
      place = st.to;
      from = st.land;
    }
    check(plan.end);
  }
  return worst;
}

/** The plan's steps: `planWalk(path, params, start, options).steps`. */
export function planSteps(path: readonly Vec2[], params: WalkParams, start: FootState, options: PlanOptions = {}): PlannedStep[] {
  return [...planWalk(path, params, start, options).steps];
}

/** The rig's leg, hip joint to ankle joint (the thigh and the shank). */
export function legLengthOf(r: RigInstance): number {
  const p = (j: JointName): Vec3 => {
    const o = JOINT_INDEX[j] * 12;
    return [r.restWorld[o + 9], r.restWorld[o + 10], r.restWorld[o + 11]];
  };
  const d = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  return d(p('thigh.l'), p('shin.l')) + d(p('shin.l'), p('foot.l'));
}

/** A step in the air with its landing no further than `reach` from where the root will be then: a body that slows down no longer gets over a foot sent out for its old speed. */
function landingNear(f: PlannedStep, root: Vec2, reach: number): PlannedStep {
  const d = dist2(f.to.position, root);
  if (d <= reach) return f;
  const k = reach / d;
  return { ...f, to: { ...f.to, position: [root[0] + (f.to.position[0] - root[0]) * k, root[1] + (f.to.position[1] - root[1]) * k] } };
}

function scheduleSteps(plan: WalkPlan, options: PlanOptions): PlannedStep[] {
  const t = plan.timing;
  const sf = t.stanceFraction;
  const ticksPerSecond = TICKS_PER_SECOND;
  /** The stride at root speed v, in ticks. */
  const stride = (v: number): number => {
    const ve = Math.max(v, MIN_PACE * t.speed);
    return ((2 * t.stepLength) / Math.sqrt(ve * t.speed)) * ticksPerSecond;
  };
  const final = rootAt(plan, plan.moveEnd + 1);
  const finalFeet = standingFeet(final.position, final.heading, t.stepWidth);
  const side0 = (s: Side): 1 | -1 => (s === 'l' ? 1 : -1);
  // The foot lands where the root will stand OVER_FOOT of a stride later, turned to the root's heading at the middle
  // of its stance, so a turn's stance spans the root's turn evenly on either side of the planted foot.
  const target = (side: Side, land: number, T: number): FootPlace => {
    const r = rootAt(plan, land + OVER_FOOT * T);
    if (land + OVER_FOOT * T > plan.moveEnd) return finalFeet[side];
    const l = leftOf(r.heading);
    const w = (t.stepWidth / 2) * side0(side);
    const mid = rootAt(plan, land + (sf * T) / 2).heading;
    return { position: [r.position[0] + l[0] * w, r.position[1] + l[1] * w], heading: mid + side0(side) * t.toeOut };
  };
  /** How far (radians) the root's heading turns away from its middle value over the ticks a to b. */
  const turnSpan = (a: number, b: number): number => {
    const mid = rootAt(plan, (a + b) / 2).heading;
    let m = 0;
    for (let x = a; x <= b; x += 2) m = Math.max(m, Math.abs(wrap(rootAt(plan, x).heading - mid)));
    return Math.max(m, Math.abs(wrap(rootAt(plan, b).heading - mid)));
  };
  const feet: Record<Side, FootPlace> = { l: plan.start.l, r: plan.start.r };
  const steps: PlannedStep[] = [];
  const at = (f: FootPlace, g: FootPlace): boolean => dist2(f.position, g.position) < 0.01 && Math.abs(wrap(f.heading - g.heading)) < 2 * DEG;

  // When the root first moves or turns.
  let go = -1;
  for (let n = 1; n * 4 < plan.root.length; n++) {
    const k = n * 4;
    if (plan.root[k] !== plan.root[k - 4] || plan.root[k + 1] !== plan.root[k - 3] || plan.root[k + 2] !== plan.root[k - 2]) {
      go = n - 1;
      break;
    }
  }
  let side: Side;
  if (options.recover) side = options.recover.side;
  else if (options.first) side = options.first;
  else if (plan.turns.length > 0 && plan.turns[0].from <= START_LEAD + SMOOTH) {
    const k = plan.turns[0].to * 4 + 2;
    side = wrap(plan.root[Math.min(k, plan.root.length - 2)] - plan.root[2]) > 0 ? 'l' : 'r';
  } else side = 'r';

  let nextLift: number;
  if (options.inFlight) {
    const body = rootAt(plan, options.inFlight.land);
    const share = LAND_REACH_STANDING + (LAND_REACH - LAND_REACH_STANDING) * Math.min(1, body.speed / t.speed);
    const f = landingNear(options.inFlight, body.position, share * plan.legLength);
    steps.push(f);
    feet[f.side] = f.to;
    if (!options.recover) side = f.side === 'l' ? 'r' : 'l';
    nextLift = options.recover ? options.lead ?? 0 : f.land + (sf - 0.5) * stride(rootAt(plan, f.land).speed);
  } else if (options.recover) {
    nextLift = options.lead ?? 0;
  } else {
    if (go < 0 && at(feet.l, finalFeet.l) && at(feet.r, finalFeet.r)) return steps;
    nextLift = (go < 0 ? 0 : go) + (options.lead ?? START_LEAD);
  }

  // When each foot last landed: a foot lifts again only after a short stance (a fifth of a stride at the slowest pace).
  const landedAt: Record<Side, number> = { l: -Infinity, r: -Infinity };
  for (const s of ['l', 'r'] as const) landedAt[s] = plan.before?.[s]?.land ?? -Infinity;
  if (options.inFlight) landedAt[options.inFlight.side] = options.inFlight.land;
  // A bound the walk's own length sets, never reached: every step takes at least half the shortest stride.
  const most = 400 + Math.ceil(plan.moveEnd / ((MIN_TURN_STRIDE * ticksPerSecond) / 2));
  for (let k = 0; k < most; k++) {
    const other: Side = side === 'l' ? 'r' : 'l';
    nextLift = Math.max(nextLift, landedAt[side] + 0.2 * stride(0));
    // The stride at the speed the root will have when the foot lands (a first estimate from the speed at toe-off).
    let T = stride(rootAt(plan, nextLift + (1 - sf) * stride(rootAt(plan, nextLift).speed)).speed);
    // In a turn, quicker steps: a planted foot cannot turn (it has no twist; the hip does it), so no stance may span more
    // of the root's turn than the hip's rotation allows either side of the foot. Two stances depend on this stride: the
    // one this foot starts when it lands, and the other foot's, which lasts until this step lands and the double support
    // after it ends.
    const otherFoot = feet[other].heading - side0(other) * t.toeOut;
    const otherSpan = (end: number): number => {
      let m = 0;
      for (let x = nextLift; x <= end; x += 2) m = Math.max(m, Math.abs(wrap(rootAt(plan, x).heading - otherFoot)));
      return Math.max(m, Math.abs(wrap(rootAt(plan, end).heading - otherFoot)));
    };
    // The other foot must also lift before the body has left it behind: until this step lands and the double support
    // ends, the root may get no further from it than `MAX_PLANT_REACH` of the leg. Long strides (a fast walk) and
    // slow ones (starting, stopping) both meet this by quicker steps, the cadence carrying the speed.
    const otherReach = (end: number): number => dist2(rootAt(plan, end).position, feet[other].position);
    for (let i = 0; i < 12 && T > MIN_TURN_STRIDE * ticksPerSecond; i++) {
      const landAt = nextLift + (1 - sf) * T;
      const lifts = landAt + (sf - 0.5) * T;
      if (turnSpan(landAt, landAt + sf * T) <= HIP_TURN * DEG && otherSpan(lifts) <= HIP_TURN * DEG && otherReach(lifts) <= MAX_PLANT_REACH * plan.legLength) break;
      T = Math.max(MIN_TURN_STRIDE * ticksPerSecond, T * 0.92);
    }
    const land = nextLift + (1 - sf) * T;
    const recovering = options.recover !== undefined && k === 0;
    let to: FootPlace;
    if (recovering) {
      // Under the extrapolated centre of mass (Hof 2008: the foot placed at the XcoM keeps the body recoverable),
      // with Hof, Gazendam and Sinke's frontal-plane pendulum, 1.34 times the trochanteric (hip) height.
      const r = rootAt(plan, nextLift);
      const xcom = extrapolatedCom(r.position, options.recover!.velocity, HOF_FRONTAL * plan.hipHeight);
      // No further from the root, where it will be at the landing, than a planted leg can hold the body: a shove of one
      // tick is a speed no step catches (0.3 m in a tick is 18 m/s, an extrapolated centre 6 m away), and a foot sent
      // there drags the pelvis after it.
      const body = rootAt(plan, land).position;
      const far = dist2(xcom, body);
      const near = Math.min(1, (MAX_PLANT_REACH * plan.legLength) / Math.max(far, 1e-9));
      const x: Vec2 = [body[0] + (xcom[0] - body[0]) * near, body[1] + (xcom[1] - body[1]) * near];
      const l = leftOf(r.heading);
      const w = (t.stepWidth / 2) * side0(side);
      to = { position: [x[0] + l[0] * w, x[1] + l[1] * w], heading: r.heading + side0(side) * t.toeOut };
    } else to = target(side, land, T);
    // The hips limit how far one foot turns against the other.
    const heading = clampAngle(to.heading, feet[other].heading, MAX_FOOT_SPLAY * DEG);
    // Never land across the other foot: keep at least 60 % of the step width to its own side, across the heading the
    // foot lands with (the other foot's own heading lags in a turn and would push the outer foot wide).
    const o = feet[other];
    const ol = leftOf(heading - side0(side) * t.toeOut);
    const rel: Vec2 = [to.position[0] - o.position[0], to.position[1] - o.position[1]];
    const lateral = (rel[0] * ol[0] + rel[1] * ol[1]) * side0(side);
    const minWidth = 0.6 * t.stepWidth;
    const position: Vec2 = lateral < minWidth ? [to.position[0] + ol[0] * side0(side) * (minWidth - lateral), to.position[1] + ol[1] * side0(side) * (minWidth - lateral)] : to.position;
    const placed: FootPlace = { position: [plus0(position[0]), plus0(position[1])], heading: plus0(heading) };
    const from = feet[side];
    // Once the root has stopped, a foot already beside the end needs no step.
    if (!recovering && land > plan.moveEnd && at(from, finalFeet[side]) && at(feet[other], finalFeet[other])) break;
    const turned = Math.abs(wrap(placed.heading - from.heading)) > 5 * DEG;
    const kind: StepKind = recovering ? 'recovery' : k === 0 && !options.inFlight ? 'start' : land > plan.moveEnd ? 'stop' : turned ? 'turn' : 'walk';
    const travelled = dist2(from.position, placed.position);
    steps.push({
      side,
      kind,
      from,
      to: placed,
      lift: plus0(nextLift),
      land: plus0(land),
      clearance: plus0(t.footClearance * Math.min(1, Math.max(0.35, travelled / (2 * t.stepLength)))),
    });
    feet[side] = placed;
    landedAt[side] = land;
    if (land > plan.moveEnd && at(feet.l, finalFeet.l) && at(feet.r, finalFeet.r)) break;
    nextLift = land + (sf - 0.5) * T;
    side = other;
  }
  return steps;
}

/**
 * Hof, Gazendam and Sinke, "The condition for dynamic stability", J Biomech 38(1), 2005, section 2.2: the inverted
 * pendulum equivalent to a standing person is 1.20-1.24 times the trochanteric height for fore-aft movement and 1.34
 * times for movement in the frontal plane (after Geurtsen et al. 1975 and Massen and Kodde 1979). The trochanteric
 * height is the plan's `hipHeight` (floor to the hip joint, the rig's `legLength` measurement). Used for the sway and
 * for recovery steps.
 */
export const HOF_FRONTAL = 1.34;
/** The same source's fore-aft factor (trunk moving with the legs). */
export const HOF_SAGITTAL = 1.24;

/** The pendulum's eigenfrequency for the frontal plane, sqrt(g / (1.34 h)) (1/s), h the trochanteric (hip) height. */
export function frontalOmega(hipHeight: number): number {
  return Math.sqrt(GRAVITY / (HOF_FRONTAL * hipHeight));
}

/**
 * The route the simulation's root follows for a path (the steering layer's smoothing: corners rounded by their arcs,
 * sharp corners kept as turning points), as points every `spacing` metres, the last one the path's end.
 */
export function walkRoute(path: readonly Vec2[], speed: number, spacing = 0.01): Vec2[] {
  const { legs } = buildLegs(path, speed);
  if (legs.length === 0) return [[path[0][0], path[0][1]]];
  const out: Vec2[] = [];
  for (const leg of legs) {
    for (let s = 0; s < leg.length; s += spacing) out.push(legAt(leg, s).position);
    out.push(legAt(leg, leg.length).position);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Foot locks.

/** Where a foot stands at tick `t`: its stance place with the ticks it landed and will lift, or its step in the air. */
export function footAt(plan: Pick<WalkPlan, 'start' | 'steps' | 'before'>, side: Side, t: number): { stance: FootPlace; land?: number; lift?: number; landed?: PlannedStep; next?: PlannedStep } | { swing: PlannedStep } {
  let place = plan.start[side];
  let landed: PlannedStep | undefined = plan.before?.[side];
  let land = landed?.land;
  for (const s of plan.steps) {
    if (s.side !== side) continue;
    if (t >= s.lift && t < s.land) return { swing: s };
    if (s.land <= t) {
      place = s.to;
      land = s.land;
      landed = s;
      continue;
    }
    // The next step of this foot is still ahead.
    return { stance: place, ...(land === undefined ? {} : { land }), lift: s.lift, ...(landed ? { landed } : {}), next: s };
  }
  return { stance: place, ...(land === undefined ? {} : { land }), ...(landed ? { landed } : {}) };
}

/** The feet locked at tick `t`: every foot in stance, held from its heel strike to its toe-off. */
export function locksAt(plan: WalkPlan, t: number): FootLock[] {
  const out: FootLock[] = [];
  for (const side of ['l', 'r'] as const) {
    const f = footAt(plan, side, t);
    if ('swing' in f) continue;
    out.push({ side, anchor: f.stance, ...(f.land === undefined ? {} : { since: f.land }), ...(f.lift === undefined ? {} : { until: f.lift }) });
  }
  return out;
}

/**
 * Whether a lock can be held: `undefined` while the leg from the hip joint to the locked ankle needs at most
 * `LOCK_REACH` (98 %) of its length and, when `turn` is given, while the body's heading stays within `LOCK_TWIST`
 * degrees of the planted foot's (its toe-out taken off: the foot cannot turn, the hip does). Otherwise the
 * `RECOVERY_STEP` diagnostic: for reach `measured` is the share of the length needed and `bound` 0.98; for a twist,
 * `measured` and `bound` are degrees. The lock must release with a recovery step rather than stretch the leg or turn
 * the foot on the ground.
 */
export function holdLock(lock: FootLock, hip: Readonly<Vec3>, ankle: Readonly<Vec3>, legLength: number, turn?: { readonly body: number; readonly toeOut: number }): Diagnostic | undefined {
  if (!(Number.isFinite(legLength) && legLength > 0)) throw new RangeError(`holdLock: the leg length ${legLength} must be a positive finite number`);
  const side = lock.side === 'l' ? 'left' : 'right';
  if (turn) {
    const foot = lock.anchor.heading - (lock.side === 'l' ? 1 : -1) * turn.toeOut;
    const twist = Math.abs(wrap(turn.body - foot)) / DEG;
    if (twist > LOCK_TWIST) {
      return {
        code: RECOVERY_STEP,
        measured: twist,
        bound: LOCK_TWIST,
        detail: `the body has turned ${twist.toFixed(1)} degrees over the ${side} foot's lock (the bound is ${LOCK_TWIST}): the hip cannot turn further and the foot cannot turn on the ground; it released and a recovery step was planned`,
        remedy: 'turn the body more slowly or with more steps',
      };
    }
  }
  const ratio = Math.hypot(hip[0] - ankle[0], hip[1] - ankle[1], hip[2] - ankle[2]) / legLength;
  if (ratio <= LOCK_REACH) return undefined;
  return {
    code: RECOVERY_STEP,
    measured: ratio,
    bound: LOCK_REACH,
    detail: `the ${side} foot's lock at [${lock.anchor.position.map((v) => v.toFixed(3)).join(', ')}] would need ${(ratio * 100).toFixed(1)} % of the leg's length (the bound is ${LOCK_REACH * 100} %); it released and a recovery step was planned`,
    remedy: 'move the body less far from its planted feet in one go, or plan a step before the move',
  };
}
