/**
 * Balance: the body's centre of mass from published segment masses, the support region under the feet, Hof's
 * extrapolated centre of mass, and the static pelvis adjustment that carries a load.
 *
 * Round 12, section 2C, binds the rule: a walking person's centre of mass legitimately travels outside the supporting
 * foot, and forcing it over that foot produces careful, shuffling movement. So two cases stay apart:
 * - **Standing work** (`balancePelvis`): the combined centre of mass of body and load is judged against the region
 *   under the planted feet, and the pelvis moves to keep it there.
 * - **Locomotion** (the step planner, Task 4): judged by `extrapolatedCom` (Hof 2008: the centre of mass plus its
 *   velocity over the pendulum's frequency) against a `supportRegion` that includes the next planned step. The walk
 *   never calls `balancePelvis`, and never pulls the centre of mass over the stance foot.
 *
 * Everything is in the world (the space `Pose.root` places the character in); the ground plane is (x, z).
 */
import type { Pose } from './pose.ts';
import { quatConjugate, quatMultiply, quatRotate, type Quat, type Vec3 } from './quat.ts';
import { JOINT_INDEX, type JointName, type RigInstance, type RigMeasurements, type SocketName } from './rig.ts';
import {
  attachmentPosition,
  CHAINS,
  clampJoint,
  jointPosition,
  jointRotation,
  solveTwoBone,
  worldJoints,
  type WorldJoints,
} from './solvers.ts';

/** A point on the ground plane: `[x, z]` in metres. */
export type Vec2 = [number, number];
/** A convex polygon on the ground plane, counter-clockwise in (x, z) (the signed area x1 z2 - x2 z1 is positive). */
export type Polygon = readonly Vec2[];

/** A carried load, a point mass held at a socket (the sack's weight bears on the shoulder socket it rests on). */
export interface Load {
  readonly massKg: number;
  readonly socket: SocketName;
}

/** Standard gravity, m/s^2. */
export const GRAVITY = 9.81;

/**
 * Body mass index used to derive a body's mass from its stature (kg/m^2; design, not data): 25 is the WHO boundary
 * between normal weight and overweight, a solid working build; it gives the miller 74 kg and the apprentice 69 kg.
 * The rig's measurements carry no girths, so stature is what there is; only the ratio of load to body matters here.
 */
export const BODY_MASS_INDEX = 25;

/** A body's mass in kilograms: `BODY_MASS_INDEX` times the stature squared. */
export function bodyMass(m: RigMeasurements): number {
  return BODY_MASS_INDEX * m.height * m.height;
}

/** Where a segment runs: from a joint (or the midpoint of the hips) to a joint (or the ear canal). */
type SegmentEnd = JointName | 'hips' | 'ear' | 'T12-L1' | 'L4-L5';

/**
 * One body segment: its fraction of the body's mass and where its centre lies, the fraction `at` of the way from
 * `from` to `to`.
 */
export interface Segment {
  readonly name: string;
  readonly mass: number;
  readonly from: SegmentEnd;
  readonly to: SegmentEnd;
  readonly at: number;
}

/**
 * The segments, after Winter, "Biomechanics and Motor Control of Human Movement" (4th ed., 2009), Table 4.1, Dempster's
 * (1955) cadaver data: segment mass as a fraction of body mass, and the centre of mass as a fraction of the segment's
 * length from its proximal end. The rig's joints stand in for Winter's landmarks: the neck joint for C7-T1, the hip
 * joint centres for the greater trochanters, the upper arm joint for the glenohumeral joint, the middle finger's
 * knuckle for knuckle II, the ball joint for the head of metatarsal II. T12-L1 and L4-L5 are points along the posed
 * spine (`SPINE_LEVELS`), not the rig's spine joints, which sit at design quarters. The head and neck's centre is at
 * the ear canal (Winter: 1.000 of C7-T1 to the ear canal). The fractions sum to 1.
 */
export const SEGMENTS: readonly Segment[] = Object.freeze(([
  { name: 'head and neck', mass: 0.081, from: 'neck', to: 'ear', at: 1 },
  { name: 'thorax', mass: 0.216, from: 'neck', to: 'T12-L1', at: 0.82 },
  { name: 'abdomen', mass: 0.139, from: 'T12-L1', to: 'L4-L5', at: 0.44 },
  { name: 'pelvis', mass: 0.142, from: 'L4-L5', to: 'hips', at: 0.105 },
  ...(['l', 'r'] as const).flatMap((s): Segment[] => [
    { name: `upper arm.${s}`, mass: 0.028, from: `upperarm.${s}`, to: `forearm.${s}`, at: 0.436 },
    { name: `forearm.${s}`, mass: 0.016, from: `forearm.${s}`, to: `hand.${s}`, at: 0.43 },
    { name: `hand.${s}`, mass: 0.006, from: `hand.${s}`, to: `middle1.${s}`, at: 0.506 },
    { name: `thigh.${s}`, mass: 0.1, from: `thigh.${s}`, to: `shin.${s}`, at: 0.433 },
    { name: `leg.${s}`, mass: 0.0465, from: `shin.${s}`, to: `foot.${s}`, at: 0.433 },
    { name: `foot.${s}`, mass: 0.0145, from: `foot.${s}`, to: `toe.${s}`, at: 0.5 },
  ]),
] satisfies Segment[]).map((g): Segment => Object.freeze(g)));

/**
 * The ear canal above the skull-base joint, as a fraction of head height (design): the canal sits a little below eye
 * level (the eyes are at 0.5 of the head's height, the skull-base joint at 0.3).
 */
const EAR_ABOVE_HEAD_JOINT = 0.15;
/** Adult head height as a fraction of stature (Winter, Fig. 4.1), as rig.ts uses it. */
const HEAD_HEIGHT = 0.13;

/**
 * Vertebral levels along the posed spine, as fractions of its length from C7-T1 (the neck joint) to the lumbosacral
 * joint (the rig's pelvis joint stands in for it, design), measured along the polyline neck, chest, spine2, spine1,
 * pelvis so they follow a bent back. From the adult male column of Gray's Anatomy (20th ed., 1918, "The Vertebral
 * Column"): thoracic part about 28 cm and lumbar part 18 cm, so T12-L1 lies 28 / 46 of the way down; L4-L5 one lumbar
 * vertebra above the sacrum, taking the five lumbar levels as equal (design), (28 + 18 x 4 / 5) / 46. On the miller
 * standing they come to 0.654 and 0.563 of the stature.
 */
export const SPINE_LEVELS = Object.freeze({ 'T12-L1': 28 / 46, 'L4-L5': (28 + (18 * 4) / 5) / 46 });
const SPINE_PATH = ['neck', 'chest', 'spine2', 'spine1', 'pelvis'] as const;

/** The point a fraction `t` of the way down the posed spine's polyline from the neck joint to the pelvis joint. */
function alongSpine(w: WorldJoints, t: number): Vec3 {
  const pts = SPINE_PATH.map((j) => jointPosition(w, j));
  const lens = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1], p[2] - pts[i][2]));
  let left = t * lens.reduce((a, b) => a + b, 0);
  for (let i = 0; i < lens.length; i++) {
    if (left <= lens[i] || i === lens.length - 1) return lerp3(pts[i], pts[i + 1], lens[i] > 0 ? Math.min(1, left / lens[i]) : 0);
    left -= lens[i];
  }
  return pts[pts.length - 1];
}

const sub3 = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function segmentEnd(w: WorldJoints, r: RigInstance, e: SegmentEnd): Vec3 {
  if (e === 'hips') return lerp3(jointPosition(w, 'thigh.l'), jointPosition(w, 'thigh.r'), 0.5);
  if (e === 'T12-L1' || e === 'L4-L5') return alongSpine(w, SPINE_LEVELS[e]);
  if (e === 'ear') {
    const hh = HEAD_HEIGHT * r.measurements.height * r.measurements.headScale;
    const p = jointPosition(w, 'head');
    const up = quatRotate(jointRotation(w, 'head'), [0, EAR_ABOVE_HEAD_JOINT * hh, 0]);
    return [p[0] + up[0], p[1] + up[1], p[2] + up[2]];
  }
  return jointPosition(w, e);
}

function checkLoad(load: Load | undefined, r: RigInstance): void {
  if (load === undefined) return;
  if (!(Number.isFinite(load.massKg) && load.massKg >= 0)) throw new RangeError(`balance: the load's mass ${load.massKg} kg must be a finite number of at least 0`);
  if (!r.sockets[load.socket]) throw new RangeError(`balance: the load names the socket '${load.socket}', which the rig does not have`);
}

function comFromWorld(w: WorldJoints, r: RigInstance, load?: Load): Vec3 {
  const M = bodyMass(r.measurements);
  const c: Vec3 = [0, 0, 0];
  for (const g of SEGMENTS) {
    const p = lerp3(segmentEnd(w, r, g.from), segmentEnd(w, r, g.to), g.at);
    for (let k = 0; k < 3; k++) c[k] += p[k] * g.mass * M;
  }
  let total = M;
  if (load && load.massKg > 0) {
    const p = attachmentPosition(w, r.sockets[load.socket]);
    for (let k = 0; k < 3; k++) c[k] += p[k] * load.massKg;
    total += load.massKg;
  }
  return [c[0] / total, c[1] / total, c[2] / total];
}

/** The centre of mass of the body (and the load, when given) in the world: the mass-weighted mean of `SEGMENTS`. */
export function centreOfMass(pose: Pose, r: RigInstance, load?: Load): Vec3 {
  checkLoad(load, r);
  return comFromWorld(worldJoints(pose, r), r, load);
}

/** Foot breadth as a fraction of stature: Winter (2009), Fig. 4.1 (0.055 H). */
const FOOT_BREADTH = 0.055;

/** A foot's sole as four world points: the heel and the toe tip, each widened by half the foot's breadth either side. */
function soleCorners(w: WorldJoints, r: RigInstance, side: 'l' | 'r'): Vec3[] {
  const heel = attachmentPosition(w, r.landmarks[`heel.${side}`]);
  const tip = attachmentPosition(w, r.landmarks[`toeTip.${side}`]);
  const across = quatRotate(jointRotation(w, `foot.${side}`), [1, 0, 0]);
  const flat = Math.hypot(across[0], across[2]);
  const half = (FOOT_BREADTH * r.measurements.height) / 2;
  const lx = flat > 1e-9 ? (across[0] / flat) * half : half;
  const lz = flat > 1e-9 ? (across[2] / flat) * half : 0;
  return [
    [heel[0] - lx, heel[1], heel[2] - lz],
    [heel[0] + lx, heel[1], heel[2] + lz],
    [tip[0] + lx, tip[1], tip[2] + lz],
    [tip[0] - lx, tip[1], tip[2] - lz],
  ];
}

/**
 * A foot's footprint on the ground: its sole (heel to toe tip, Winter's foot breadth of 0.055 of stature wide, a
 * rectangle in design) projected to (x, z), whether or not the foot is down. Which feet support is the caller's call.
 */
export function footprint(pose: Pose, r: RigInstance, side: 'l' | 'r'): Vec2[] {
  return soleCorners(worldJoints(pose, r), r, side).map((p): Vec2 => [p[0], p[2]]);
}

const cross2 = (o: Vec2, a: Vec2, b: Vec2): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

/**
 * The support region: the convex hull of the footprints given (Andrew's monotone chain), counter-clockwise. During
 * locomotion, pass the next planned footprint too (round 12, section 2C). Throws when no point is given.
 */
export function supportRegion(feet: readonly (readonly Vec2[])[]): Polygon {
  const pts = feet.flat().map((p): Vec2 => [p[0], p[1]]);
  if (pts.length === 0) throw new RangeError('supportRegion: no footprint point was given');
  if (!pts.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))) throw new RangeError('supportRegion: a footprint point is not finite');
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: Vec2[]): Vec2[] => {
    const out: Vec2[] = [];
    for (const p of list) {
      while (out.length >= 2 && cross2(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    return out;
  };
  const lower = half(pts);
  const upper = half([...pts].reverse());
  const hull = [...lower.slice(0, -1), ...upper.slice(0, -1)];
  return hull.length > 0 ? hull : [pts[0]];
}

/** The nearest point to `p` on the segment from `a` to `b`. */
function nearestOnSegment(p: Vec2, a: Vec2, b: Vec2): Vec2 {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)) : 0;
  return [a[0] + dx * t, a[1] + dz * t];
}

function nearestOnBoundary(p: Vec2, poly: Polygon): Vec2 {
  let best: Vec2 = poly[0];
  let bd = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const q = nearestOnSegment(p, poly[i], poly[(i + 1) % poly.length]);
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d < bd) {
      bd = d;
      best = q;
    }
  }
  return best;
}

const insideConvex = (p: Vec2, poly: Polygon): boolean => poly.length >= 3 && poly.every((a, i) => cross2(a, poly[(i + 1) % poly.length], p) >= 0);

/**
 * The signed distance from `p` to the edge of a convex polygon: positive inside (the margin of stability, Hof 2005,
 * when `p` is the extrapolated centre of mass), negative outside.
 */
export function stabilityMargin(p: Vec2, poly: Polygon): number {
  const q = nearestOnBoundary(p, poly);
  const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
  return insideConvex(p, poly) ? d : -d;
}

/**
 * Hof's extrapolated centre of mass: `com + velocity / omega0` with `omega0 = sqrt(g / l)`, the eigenfrequency of an
 * inverted pendulum of length `l`, the `legLength` passed (Hof models the body as a pendulum on the leg). A. L. Hof, "The 'extrapolated center of
 * mass' concept suggests a simple control of balance in walking", Human Movement Science 27(1), 2008, 112-125 (after
 * Hof, Gazendam and Sinke, "The condition for dynamic stability", J Biomech 38(1), 2005). Ground-plane (x, z) vectors.
 */
export function extrapolatedCom(com: Vec2, velocity: Vec2, legLength: number): Vec2 {
  if (!(Number.isFinite(legLength) && legLength > 0)) throw new RangeError(`extrapolatedCom: the leg length ${legLength} must be a positive finite number`);
  if (![...com, ...velocity].every(Number.isFinite)) throw new RangeError('extrapolatedCom: the centre of mass and the velocity must be finite');
  const w0 = Math.sqrt(GRAVITY / legLength);
  return [com[0] + velocity[0] / w0, com[1] + velocity[1] / w0];
}

/** The convex polygon shrunk by `margin` (each edge moved inward, half-plane clipping); empty when nothing is left. */
function inset(poly: Polygon, margin: number): Vec2[] {
  if (poly.length < 3) return [];
  let out: Vec2[] = poly.map((p): Vec2 => [p[0], p[1]]);
  for (let i = 0; i < poly.length && out.length > 0; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l === 0) continue;
    // Inside is to the left of a -> b; keep points at least `margin` inside that edge.
    const side = (p: Vec2): number => cross2(a, b, p) / l - margin;
    const next: Vec2[] = [];
    for (let k = 0; k < out.length; k++) {
      const p = out[k];
      const q = out[(k + 1) % out.length];
      const sp = side(p);
      const sq = side(q);
      if (sp >= 0) next.push(p);
      if (sp >= 0 !== sq >= 0) {
        const t = sp / (sp - sq);
        next.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    }
    out = next;
  }
  return out.length >= 3 ? out : [];
}

/** The margin `balancePelvis` keeps between the combined centre of mass and the edge of the support region (metres, design). */
export const BALANCE_MARGIN = 0.02;
/** A foot is down when its lowest sole point lies within this height of the lowest sole point of either foot (metres). */
const CONTACT_HEIGHT = 0.02;
/** The combined centre of mass is where it should be within this distance (metres). */
const BALANCE_TOLERANCE = 1e-4;

/**
 * Where `balancePelvis` puts the combined centre of mass (see there): on the feet's midline at the centre of mass's
 * own place along it, clamped to the midline's stretch inside the support region inset by `BALANCE_MARGIN`.
 */
function balanceGoal(w: WorldJoints, planted: readonly ('l' | 'r')[], region: Polygon, com: Vec2): Vec2 {
  const ankles = planted.map((s) => jointPosition(w, `foot.${s}`));
  const mid: Vec2 = [ankles.reduce((a, p) => a + p[0], 0) / ankles.length, ankles.reduce((a, p) => a + p[2], 0) / ankles.length];
  let fx = 0;
  let fz = 0;
  for (const s of planted) {
    const ahead = quatRotate(jointRotation(w, `foot.${s}`), [0, 0, 1]);
    const l = Math.hypot(ahead[0], ahead[2]) || 1;
    fx += ahead[0] / l;
    fz += ahead[2] / l;
  }
  const fl = Math.hypot(fx, fz);
  const f: Vec2 = fl > 1e-9 ? [fx / fl, fz / fl] : [0, 1];
  const safe = inset(region, BALANCE_MARGIN);
  if (safe.length < 3) return region.reduce((s, p): Vec2 => [s[0] + p[0] / region.length, s[1] + p[1] / region.length], [0, 0] as Vec2);
  // The stretch [lo, hi] of the line mid + f s inside the inset region: one half-plane per edge, left of a -> b.
  let lo = -Infinity;
  let hi = Infinity;
  for (let i = 0; i < safe.length; i++) {
    const a = safe[i];
    const b = safe[(i + 1) % safe.length];
    const c0 = cross2(a, b, mid);
    const c1 = (b[0] - a[0]) * f[1] - (b[1] - a[1]) * f[0];
    if (Math.abs(c1) < 1e-15) {
      if (c0 < 0) lo = Infinity;
    } else if (c1 > 0) lo = Math.max(lo, -c0 / c1);
    else hi = Math.min(hi, -c0 / c1);
  }
  if (!(lo <= hi)) return nearestOnBoundary(mid, safe);
  const along = Math.min(hi, Math.max(lo, (com[0] - mid[0]) * f[0] + (com[1] - mid[1]) * f[1]));
  return [mid[0] + f[0] * along, mid[1] + f[1] * along];
}

const copyPose = (p: Pose): Pose => ({ root: { position: [...p.root.position] as Vec3, rotation: [...p.root.rotation] as Quat }, local: p.local.slice() });

/**
 * The static case: the pelvis moved horizontally so the combined centre of mass of body and load stands over the
 * feet, for standing work (lifting, holding, carrying in place). Not for locomotion (see the file's comment).
 *
 * - The supporting feet are those whose lowest sole point lies within 2 cm of the lowest sole point of either foot
 *   (the lower foot always supports: there is no airborne case in standing work).
 * - The goal is set by the feet, so the function is a fixed point: applied to its own output it changes nothing
 *   (within 0.1 mm), and applied every tick it does not walk the root. Side to side, the weight is shared evenly: the
 *   goal lies on the feet's midline, the line through the middle of the supporting ankles along the feet's mean
 *   heading (for one foot, its own ankle line). Front to back the posture decides (a stoop over the forefoot stays
 *   there): the goal keeps the combined centre of mass's own place along that line, clamped to the stretch of the line
 *   at least `BALANCE_MARGIN` (2 cm) inside the support region. A midline that misses that inset region (feet far
 *   apart and staggered) uses the inset region's point nearest the middle of the ankles; a region too small to inset
 *   uses its centre.
 * - The pelvis moves by moving the root horizontally (joint translations are never posed; only the root moves), and
 *   the supporting legs are solved back onto their ankles (`solveTwoBone`, the knee toward the toes) with each foot
 *   kept at its world rotation within the ankle's limits. When a straight leg could no longer reach its ankle the
 *   root is lowered just enough (a leg is never stretched); it is never raised. A lifted foot travels with the body.
 * - The shift is found by a few secant steps until the combined centre of mass is within 0.1 mm of the goal.
 */
export function balancePelvis(pose: Pose, r: RigInstance, load?: Load): Pose {
  checkLoad(load, r);
  const w0 = worldJoints(pose, r);
  const soles = { l: soleCorners(w0, r, 'l'), r: soleCorners(w0, r, 'r') };
  const lowest = (s: 'l' | 'r'): number => Math.min(...soles[s].map((p) => p[1]));
  const floor = Math.min(lowest('l'), lowest('r'));
  const planted = (['l', 'r'] as const).filter((s) => lowest(s) <= floor + CONTACT_HEIGHT);
  const region = supportRegion(planted.map((s) => soles[s].map((p): Vec2 => [p[0], p[2]])));
  const combined0 = comFromWorld(w0, r, load);
  const goal = balanceGoal(w0, planted, region, [combined0[0], combined0[2]]);
  if (Math.hypot(combined0[0] - goal[0], combined0[2] - goal[1]) < BALANCE_TOLERANCE) return copyPose(pose);

  // What each supporting leg must keep: its ankle and the foot's world rotation. The pole lies ahead of the ankle along
  // the foot, so the knee's plane holds the foot's direction wherever the hip goes: the foot then needs no turn about
  // the vertical against the shin, which its range (0) would refuse.
  const legs = planted.map((s) => {
    const foot = `foot.${s}` as const;
    const footRot = jointRotation(w0, foot);
    const ahead = quatRotate(footRot, [0, 0, 1]);
    const ankle = jointPosition(w0, foot);
    const c = CHAINS[`leg.${s}`];
    return {
      side: s,
      ankle,
      footRot,
      pole: [ankle[0] + ahead[0], ankle[1] + ahead[1], ankle[2] + ahead[2]] as Vec3,
      hip: jointPosition(w0, c.upper),
      length: dist3(jointRest(r, c.upper), jointRest(r, c.middle)) + dist3(jointRest(r, c.middle), jointRest(r, c.end)),
    };
  });
  const p0 = pose.root.position;

  const shifted = (sx: number, sz: number): { pose: Pose; com: Vec3 } => {
    // Lower the root just enough for every supporting leg to reach its ankle from the shifted hip.
    let drop = 0;
    for (const leg of legs) {
      const hx = leg.hip[0] + sx - leg.ankle[0];
      const hz = leg.hip[2] + sz - leg.ankle[2];
      const flat2 = hx * hx + hz * hz;
      const L = leg.length * (1 - 1e-9);
      if (flat2 < L * L) drop = Math.max(drop, leg.hip[1] - leg.ankle[1] - Math.sqrt(L * L - flat2));
    }
    let p: Pose = { root: { position: [p0[0] + sx, p0[1] - drop, p0[2] + sz], rotation: [...pose.root.rotation] as Quat }, local: pose.local.slice() };
    for (const leg of legs) {
      p = solveTwoBone(p, r, `leg.${leg.side}`, leg.ankle, leg.pole).pose;
      const w = worldJoints(p, r);
      const foot = `foot.${leg.side}` as const;
      const local = quatMultiply(quatConjugate(jointRotation(w, `shin.${leg.side}`)), leg.footRot);
      p.local.set(clampJoint(r, foot, local).local, JOINT_INDEX[foot] * 4);
    }
    return { pose: p, com: comFromWorld(worldJoints(p, r), r, load) };
  };

  let sx = 0;
  let sz = 0;
  let com = combined0;
  let best = { pose: copyPose(pose), err: Infinity };
  // The share of a pelvis shift the combined centre of mass follows (the legs follow only in part); refined by secant.
  let gain = 0.85;
  for (let iter = 0; iter < 20; iter++) {
    const ex = goal[0] - com[0];
    const ez = goal[1] - com[2];
    const nx = sx + ex / gain;
    const nz = sz + ez / gain;
    const next = shifted(nx, nz);
    const moved = Math.hypot(next.com[0] - com[0], next.com[2] - com[2]);
    const step = Math.hypot(nx - sx, nz - sz);
    if (step > 1e-9 && moved > 1e-9) gain = Math.min(1.5, Math.max(0.3, moved / step));
    sx = nx;
    sz = nz;
    com = next.com;
    const err = Math.hypot(goal[0] - com[0], goal[1] - com[2]);
    if (err < best.err) best = { pose: next.pose, err };
    if (err < BALANCE_TOLERANCE) break;
  }
  return best.pose;
}

function jointRest(r: RigInstance, j: JointName): Vec3 {
  const o = JOINT_INDEX[j] * 12;
  return [r.restWorld[o + 9], r.restWorld[o + 10], r.restWorld[o + 11]];
}
const dist3 = (a: Vec3, b: Vec3): number => {
  const d = sub3(a, b);
  return Math.hypot(d[0], d[1], d[2]);
};
