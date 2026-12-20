/**
 * The humanoid rig: the joint list, the parents, the joint limits, the sockets and the landmarks, and `rigFor`,
 * which derives the rest skeleton from a body's measurements.
 *
 * Frame: right-handed, metres, +Y up; the figure faces +Z and its left is +X (as trial-world's mannequin); the soles
 * rest on y = 0.
 *
 * Two poses matter. The anatomical **neutral** pose is the one joint angles and limits are measured from (as the AAOS
 * norms are): upright, arms hanging straight down, palms to the thighs (thumbs forward), elbows straight, fingers
 * straight, feet forward. The **rest** (bind) pose is the neutral pose plus `REST_ANGLES`: an A-pose with the arms
 * abducted 45 degrees and the elbows bent 15, so the generated body can build arm and torso apart (see `REST_ANGLES`).
 * Each joint has a frame. Limb bones run along the frame's -Y (the clavicle along its lateral X, the foot and toes
 * along +Z, the spine along +Y); the arm chain and the clavicles carry rest rotations so their frames follow their
 * bones, every other rest rotation is the identity. `JOINT_AXES` says, per joint, which axis of its neutral frame each
 * anatomical angle turns about, and `localRotation` turns anatomical angles into the joint's local rotation.
 *
 * Every rest position is a fraction of the stature or of a stated measurement; there is no absolute length anywhere,
 * so a body scaled by k gets a skeleton scaled by k. Numbers marked "published" carry their source; numbers marked
 * "design" are our choice for a plausible, stylised figure and are labelled so nobody mistakes them for data.
 */
import {
  affineCompose,
  affineInvert,
  QUAT_IDENTITY,
  quatConjugate,
  quatFromAxisAngle,
  quatFromTo,
  quatMultiply,
  quatRotate,
  swingTwist,
  type Quat,
  type Vec3,
} from './quat.ts';

export const JOINT_NAMES = [
  'root', 'pelvis', 'spine1', 'spine2', 'chest', 'neck', 'head',
  'jaw', 'eye.l', 'eye.r', 'lid.l', 'lid.r', 'brow.l', 'brow.r', 'mouth.l', 'mouth.r', 'cheek.l', 'cheek.r',
  'clavicle.l', 'upperarm.l', 'upperarm.twist.l', 'forearm.l', 'forearm.twist.l', 'hand.l',
  'clavicle.r', 'upperarm.r', 'upperarm.twist.r', 'forearm.r', 'forearm.twist.r', 'hand.r',
  'thumb1.l', 'thumb2.l', 'thumb3.l', 'index1.l', 'index2.l', 'index3.l', 'middle1.l', 'middle2.l', 'middle3.l',
  'ring1.l', 'ring2.l', 'ring3.l', 'pinky1.l', 'pinky2.l', 'pinky3.l',
  'thumb1.r', 'thumb2.r', 'thumb3.r', 'index1.r', 'index2.r', 'index3.r', 'middle1.r', 'middle2.r', 'middle3.r',
  'ring1.r', 'ring2.r', 'ring3.r', 'pinky1.r', 'pinky2.r', 'pinky3.r',
  'thigh.l', 'shin.l', 'foot.l', 'toe.l', 'thigh.r', 'shin.r', 'foot.r', 'toe.r',
  'apron.l', 'apron.r', 'apron.back',
] as const;
export type JointName = (typeof JOINT_NAMES)[number];

/** Each joint's index in `JOINT_NAMES`, the order of every per-joint array. */
export const JOINT_INDEX: Readonly<Record<JointName, number>> = Object.freeze(
  Object.fromEntries(JOINT_NAMES.map((n, i) => [n, i])) as Record<JointName, number>,
);

/**
 * A joint's range in degrees, `[min, max]` per axis, in anatomical terms, measured from the neutral pose:
 * - `flex`: positive is anatomical flexion (the knee and elbow bend, the hip and shoulder swing the limb forward, the
 *   spine and neck bend forward, the ankle dorsiflexes, the toes and fingers curl, the jaw opens, the lids close; for
 *   the eyes, the pitch: looking down). Negative is extension; a joint that cannot hyperextend has `min` 0.
 * - `abduct`: positive moves the far end away from the midline (the spine and neck lean toward the figure's left, the
 *   wrist deviates toward the thumb, the foot everts, the clavicle elevates; for the eyes, the yaw: both eyes turn
 *   toward the figure's left together).
 * - `twist`: rotation about the bone; positive is external rotation (supination for the forearm; the spine, neck and
 *   head turn toward the figure's left).
 * `JOINT_AXES` gives each angle's axis and sign; the `motion` text there names the positive direction per joint.
 */
export interface JointLimits {
  readonly flex: readonly [number, number];
  readonly abduct: readonly [number, number];
  readonly twist: readonly [number, number];
}

export interface JointDef {
  readonly name: JointName;
  readonly parent: JointName | null;
  readonly limits: JointLimits;
  readonly deforms: boolean;
}

export interface Rig {
  readonly joints: readonly JointDef[];
}

type Range = readonly [number, number];
const lim = (flex: Range, abduct: Range, twist: Range): JointLimits => Object.freeze({ flex, abduct, twist });
const NONE: Range = [0, 0];

/**
 * The limits, per joint name without its side (both sides share them).
 *
 * Published ranges, from the American Academy of Orthopaedic Surgeons, "Joint Motion: Method of Measuring and
 * Recording" (1965), the AAOS norms:
 * - shoulder flexion 180, extension 60, abduction 180, internal rotation 70, external rotation 90;
 * - elbow flexion 150, extension 0; forearm pronation 80, supination 80;
 * - wrist flexion 80, extension 70, radial deviation 20, ulnar deviation 30;
 * - finger MCP flexion 90, hyperextension 45; PIP flexion 100, extension 0; DIP flexion 90, hyperextension 10;
 * - thumb CMC flexion 15, extension 20, abduction 70; MP flexion 50; IP flexion 80, hyperextension 20;
 * - hip flexion 120, extension 30, abduction 45, adduction 30, internal and external rotation 45 each;
 * - ankle dorsiflexion 20, plantarflexion 50; foot inversion 35, eversion 15; great toe MTP flexion 45, extension 70;
 * - thoracolumbar spine flexion 80, extension 25, lateral bending 35, rotation 45;
 * - cervical spine flexion 45, extension 45, lateral bending 45, rotation 60.
 * The knee allows 0..150: AAOS (1965) lists 135, Kapandji ("The Physiology of the Joints", vol. 2) gives 140 active
 * with the hip flexed and 160 passive; 150 keeps a deep lifting squat inside the range with no hyperextension.
 *
 * How the totals are split (design): the shoulder's 180 is 150 at the upper arm plus 30 of clavicle elevation, after
 * Inman, Saunders and Abbott's 2:1 scapulohumeral rhythm (1944), since the rig has no scapula joint; the humerus's
 * rotation is halved between `upperarm` and `upperarm.twist`; pronation and supination live wholly in
 * `forearm.twist`, so the skin twists along the forearm and not at the elbow; the thoracolumbar totals are split over
 * spine1, spine2 and chest (the lumbar joint bends most and turns least), the cervical totals over neck and head (the
 * upper cervical joints carry half the rotation).
 *
 * Sternoclavicular ranges (approximate, from Ludewig et al. 2009, J Bone Joint Surg Am 91(2):378-389, and Kapandji
 * vol. 1): protraction and retraction about 15 each, elevation about 30 and depression about 10, posterior axial
 * rotation up to about 40. Eye rotation about 45 sideways and less upward than downward (Leigh and Zee, "The
 * Neurology of Eye Movements"). Finger abduction about 20 each way at the MCP (Kapandji vol. 1).
 *
 * Design bounds, not anatomical data: the pelvis relative to the root's facing (a posture bound), the jaw, lids,
 * brows, mouth corners and cheeks (small; Task 7 refines them) and the apron (Task 8 refines it).
 */
const LIMITS: Readonly<Record<string, JointLimits>> = {
  root: lim([-180, 180], [-180, 180], [-180, 180]),
  pelvis: lim([-30, 90], [-30, 30], [-90, 90]),
  spine1: lim([-10, 30], [-12, 12], [-8, 8]),
  spine2: lim([-8, 28], [-12, 12], [-17, 17]),
  chest: lim([-7, 22], [-11, 11], [-20, 20]),
  neck: lim([-30, 30], [-35, 35], [-30, 30]),
  head: lim([-15, 15], [-10, 10], [-30, 30]),
  jaw: lim([0, 30], [-5, 5], NONE),
  eye: lim([-35, 45], [-45, 45], NONE),
  lid: lim([-10, 45], NONE, NONE),
  brow: lim([-10, 10], [-10, 10], NONE),
  mouth: lim([-15, 15], [-15, 15], NONE),
  cheek: lim([-10, 10], [-10, 10], NONE),
  clavicle: lim([-15, 15], [-10, 30], [0, 40]),
  upperarm: lim([-60, 150], [-30, 150], [-35, 45]),
  'upperarm.twist': lim(NONE, NONE, [-35, 45]),
  forearm: lim([0, 150], NONE, NONE),
  'forearm.twist': lim(NONE, NONE, [-80, 80]),
  hand: lim([-70, 80], [-30, 20], NONE),
  thumb1: lim([-20, 15], [0, 70], [0, 45]),
  thumb2: lim([0, 50], NONE, NONE),
  thumb3: lim([-20, 80], NONE, NONE),
  ...Object.fromEntries(
    ['index', 'middle', 'ring', 'pinky'].flatMap((f) => [
      [`${f}1`, lim([-45, 90], [-20, 20], NONE)],
      [`${f}2`, lim([0, 100], NONE, NONE)],
      [`${f}3`, lim([-10, 90], NONE, NONE)],
    ]),
  ),
  thigh: lim([-30, 120], [-30, 45], [-45, 45]),
  shin: lim([0, 150], NONE, NONE),
  foot: lim([-50, 20], [-35, 15], NONE),
  toe: lim([-70, 45], NONE, NONE),
  apron: lim([-60, 60], [-30, 30], [-15, 15]),
};

/** A joint name without its side suffix: `upperarm.twist.l` -> `upperarm.twist`, `apron.back` -> `apron`. */
const baseName = (name: JointName): string => name.replace(/\.(l|r|back)$/, '');
const sideOf = (name: JointName): '.l' | '.r' | '' => (name.endsWith('.l') ? '.l' : name.endsWith('.r') ? '.r' : '');

/** Each joint's parent, by base name; a sided joint's parent takes its side. */
const PARENT: Readonly<Record<string, string | null>> = {
  root: null, pelvis: 'root', spine1: 'pelvis', spine2: 'spine1', chest: 'spine2', neck: 'chest', head: 'neck',
  jaw: 'head', eye: 'head', lid: 'head', brow: 'head', mouth: 'head', cheek: 'head',
  clavicle: 'chest', upperarm: 'clavicle', 'upperarm.twist': 'upperarm', forearm: 'upperarm.twist',
  'forearm.twist': 'forearm', hand: 'forearm.twist',
  ...Object.fromEntries(['thumb', 'index', 'middle', 'ring', 'pinky'].flatMap((f) => [[`${f}1`, 'hand'], [`${f}2`, `${f}1`], [`${f}3`, `${f}2`]])),
  thigh: 'pelvis', shin: 'thigh', foot: 'shin', toe: 'foot',
  apron: 'pelvis',
};
const SIDED_PARENTS = new Set(['clavicle', 'upperarm', 'upperarm.twist', 'forearm', 'forearm.twist', 'hand', 'thigh', 'shin', 'foot',
  ...['thumb', 'index', 'middle', 'ring', 'pinky'].flatMap((f) => [`${f}1`, `${f}2`])]);

function parentOf(name: JointName): JointName | null {
  const p = PARENT[baseName(name)];
  if (p === null) return null;
  return (SIDED_PARENTS.has(p) ? p + sideOf(name) : p) as JointName;
}

export const HUMANOID_RIG: Rig = Object.freeze({
  joints: Object.freeze(
    JOINT_NAMES.map((name): JointDef => Object.freeze({ name, parent: parentOf(name), limits: LIMITS[baseName(name)], deforms: name !== 'root' })),
  ),
});

/** Anatomical angles in degrees, `[flex, abduct, twist]`, in the sense `JointLimits` defines. */
export type AnatomicalAngles = readonly [number, number, number];

/**
 * The rest (bind) pose as anatomical angles from the neutral pose; joints not listed are at 0.
 *
 * Shoulder abduction 45 (design): halfway between the arm hanging (0) and horizontal (90), the bind angle most
 * character rigs use because it halves the worst deformation either way, and it is near the middle of the miller's
 * working range (arms hanging while he walks, raised to 55..126 degrees under the sack). It also clears the torso:
 * hanging at 0, the miller's upper arm, 0.185 m from the midline, overlaps his chest surface by about 4 cm.
 * Elbow flexion 15 (design): a relaxed arm is never locked straight, and a small bend gives the elbow's IK solve its
 * bending direction from the first frame; it is inside the elbow's 0..150 range.
 */
export const REST_ANGLES: Readonly<Partial<Record<JointName, AnatomicalAngles>>> = Object.freeze({
  'upperarm.l': Object.freeze([0, 45, 0] as const),
  'upperarm.r': Object.freeze([0, 45, 0] as const),
  'forearm.l': Object.freeze([15, 0, 0] as const),
  'forearm.r': Object.freeze([15, 0, 0] as const),
});

/**
 * One anatomical angle's rotation: the unit `axis` in the joint's neutral frame and the `sign`, so a positive angle
 * turns by `sign * angle` about `axis` (right-handed). `motion` names what the positive direction does for this joint.
 */
export interface JointAxis {
  readonly axis: Vec3;
  readonly sign: 1 | -1;
  readonly motion: string;
}
export interface JointAxes {
  readonly flex: JointAxis;
  readonly abduct: JointAxis;
  readonly twist: JointAxis;
}

const UP: Vec3 = [0, 1, 0];
const DOWN: Vec3 = [0, -1, 0];
const FWD: Vec3 = [0, 0, 1];
const BACK: Vec3 = [0, 0, -1];
/** The figure's left, the turning direction of the midline joints and of the eyes' yaw. */
const FIG_LEFT: Vec3 = [1, 0, 0];
const scale = (v: Vec3, k: number): Vec3 => [v[0] * k, v[1] * k, v[2] * k];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function unit(v: Vec3, what: string): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]);
  if (!(l > 1e-12)) throw new Error(`rig: ${what} has no direction`);
  return scale(v, 1 / l);
}

/**
 * The thumb's ray in the hand's frame for the left hand: toward the palm (-x, the left palm faces the midline), down
 * and forward (design; Task 7 refines the hand). The right hand's is its mirror.
 */
const THUMB_RAY_LEFT: Vec3 = [-0.25, -0.85, 0.45];

/**
 * How each angle turns, per joint, in its neutral frame. A channel is `[from, toward, motion]`: a positive angle turns
 * `from` toward `toward`, so the axis is `from x toward`. A twist channel names the same thing for a vector across the
 * `twistAbout` axis, and its axis is `twistAbout` with the sign that makes that turn. `twistAbout` is the bone for
 * every joint but the foot, whose long axis already carries eversion; there twist turns about the vertical. Every
 * joint's three axes are orthonormal (tested). `lat` is the side's outward direction
 * (+X on the left, -X on the right, the figure's left on the midline), so the right side comes out as the mirror of
 * the left: an axis (x, y, z) on the left is (x, -y, -z) on the right with the same sign. The eyes' yaw uses the
 * figure's left on both sides, so a positive yaw turns both eyes the same way.
 */
type Channel = readonly [from: Vec3, toward: Vec3, motion: string];
interface AxesSpec { readonly twistAbout: Vec3; readonly flex: Channel; readonly abduct: Channel; readonly twist: Channel }

function axesSpec(base: string, lat: Vec3): AxesSpec {
  const med = scale(lat, -1);
  const unused = (from: Vec3, toward: Vec3): Channel => [from, toward, 'unused (range 0)'];
  const spine: AxesSpec = {
    twistAbout: UP,
    flex: [UP, FWD, 'bend forward'],
    abduct: [UP, FIG_LEFT, "lean toward the figure's left"],
    twist: [FWD, FIG_LEFT, "turn toward the figure's left"],
  };
  const face = (flex: string, abduct: string): AxesSpec => ({
    twistAbout: FWD,
    flex: [FWD, DOWN, flex],
    abduct: abduct === '' ? unused(FWD, lat) : [FWD, lat, abduct],
    twist: unused(UP, lat),
  });
  const limb = (flex: string, abduct: string, twist: string): AxesSpec => ({
    twistAbout: DOWN,
    flex: flex === '' ? unused(DOWN, FWD) : [DOWN, FWD, flex],
    abduct: abduct === '' ? unused(DOWN, lat) : [DOWN, lat, abduct],
    twist: twist === '' ? unused(FWD, lat) : [FWD, lat, twist],
  });
  const finger = (spread: Vec3, abduct: string): AxesSpec => ({
    twistAbout: DOWN,
    flex: [DOWN, med, 'curl toward the palm'],
    abduct: [DOWN, spread, abduct],
    twist: unused(FWD, lat),
  });
  const thumbRay = unit([THUMB_RAY_LEFT[0] * lat[0], THUMB_RAY_LEFT[1], THUMB_RAY_LEFT[2]], 'the thumb ray');
  const digit = /^(index|middle|ring|pinky)[123]$/.exec(base)?.[1];
  if (digit === 'index' || digit === 'middle') return finger(FWD, digit === 'index' ? 'spread away from the middle finger' : 'toward the thumb');
  if (digit) return finger(BACK, 'spread away from the middle finger');
  switch (base) {
    case 'root': case 'pelvis': case 'spine1': case 'spine2': case 'chest': case 'neck': case 'head':
      return spine;
    case 'jaw':
      return { twistAbout: FWD, flex: [FWD, DOWN, 'open'], abduct: [FWD, FIG_LEFT, "chin toward the figure's left"], twist: unused(UP, FIG_LEFT) };
    case 'eye':
      return { twistAbout: FWD, flex: [FWD, DOWN, 'pitch: look down'], abduct: [FWD, FIG_LEFT, "yaw: look toward the figure's left, both eyes alike"], twist: unused(UP, FIG_LEFT) };
    case 'lid': return face('close', '');
    case 'brow': return face('lower', 'move outward');
    case 'mouth': return face('corner down', 'corner outward');
    case 'cheek': return face('down', 'outward');
    case 'clavicle':
      return { twistAbout: lat, flex: [lat, FWD, 'protraction: the lateral end forward'], abduct: [lat, UP, 'elevation'], twist: [UP, BACK, 'posterior axial rotation: the upper surface rolls back'] };
    case 'upperarm': return limb('swing the arm forward', 'raise the arm sideways', 'external rotation: the front turns outward');
    case 'upperarm.twist': return limb('', '', 'external rotation: the front turns outward');
    case 'forearm': return limb('bend the elbow', '', '');
    case 'forearm.twist': return limb('', '', 'supination: the thumb turns outward');
    case 'hand':
      return { twistAbout: DOWN, flex: [DOWN, med, 'flex the wrist toward the palm'], abduct: [DOWN, FWD, 'radial deviation: toward the thumb'], twist: unused(FWD, lat) };
    case 'thumb1': case 'thumb2': case 'thumb3':
      return { twistAbout: thumbRay, flex: [thumbRay, BACK, 'flex across the palm toward the little finger'], abduct: [thumbRay, med, 'palmar abduction: away from the palm'], twist: [med, BACK, 'opposition: the pad turns toward the fingers'] };
    case 'thigh': return limb('swing the leg forward', 'swing the leg outward', 'external rotation: the front turns outward');
    case 'shin':
      return { twistAbout: DOWN, flex: [DOWN, BACK, 'bend the knee'], abduct: unused(DOWN, lat), twist: unused(FWD, lat) };
    case 'foot':
      // The foot's long axis (+Z) carries eversion, so its twist turns about the leg's vertical instead: toe-out. Its
      // range is 0 by ruling: turning the whole foot in or out is the hip's rotation (thigh twist), and the midfoot's
      // small abduction and adduction are not modelled.
      return { twistAbout: UP, flex: [FWD, UP, 'dorsiflexion: the toes rise'], abduct: [DOWN, lat, 'eversion: the sole turns outward'], twist: [FWD, lat, 'toe-out: the toes turn outward (range 0: the hip does it)'] };
    case 'toe':
      return { twistAbout: FWD, flex: [FWD, DOWN, 'curl the toes down'], abduct: unused(FWD, lat), twist: unused(DOWN, lat) };
    case 'apron': return limb('swing forward', 'swing outward', 'turn outward');
    default:
      throw new Error(`rig: no axes for ${base}`);
  }
}

/** A signed axis as a frame axis and a sign when it is one, otherwise as itself with sign 1. */
function asJointAxis(signed: Vec3, motion: string): JointAxis {
  const k = signed.findIndex((v) => Math.abs(v) > 1 - 1e-12);
  if (k >= 0) {
    const axis: Vec3 = [0, 0, 0];
    axis[k] = 1;
    return Object.freeze({ axis: Object.freeze(axis) as Vec3, sign: signed[k] > 0 ? 1 : -1, motion });
  }
  return Object.freeze({ axis: Object.freeze(signed) as Vec3, sign: 1, motion });
}

function resolveAxes(name: string, s: AxesSpec): JointAxes {
  const about = unit(s.twistAbout, `${name} twist axis`);
  const flex = unit(cross(s.flex[0], s.flex[1]), `${name} flex`);
  // Abduction is made perpendicular to flexion, so the two never share a direction (only the thumb needs it).
  const a = unit(cross(s.abduct[0], s.abduct[1]), `${name} abduct`);
  const abduct = unit(sub(a, scale(flex, dot(a, flex))), `${name} abduct`);
  const turn = dot(cross(s.twist[0], s.twist[1]), about);
  if (Math.abs(turn) < 1e-9) throw new Error(`rig: ${name} twist channel does not turn about its axis`);
  const twist = turn > 0 ? about : scale(about, -1);
  // Three distinct, perpendicular axes, or the order abduct x flex x twist degenerates (two angles about one axis).
  if (Math.abs(dot(twist, flex)) > 1e-9 || Math.abs(dot(twist, abduct)) > 1e-9) throw new Error(`rig: ${name} twist axis is not perpendicular to flex and abduct`);
  return Object.freeze({
    flex: asJointAxis(flex, s.flex[2]),
    abduct: asJointAxis(abduct, s.abduct[2]),
    twist: asJointAxis(twist, s.twist[2]),
  });
}

/** Per joint, the axis and sign of each anatomical angle in the joint's neutral frame. */
export const JOINT_AXES: Readonly<Record<JointName, JointAxes>> = Object.freeze(
  Object.fromEntries(
    JOINT_NAMES.map((name) => [name, resolveAxes(name, axesSpec(baseName(name), sideOf(name) === '.r' ? [-1, 0, 0] : FIG_LEFT))]),
  ) as Record<JointName, JointAxes>,
);

const DEG = Math.PI / 180;

/**
 * The rotation anatomical angles make in a joint's neutral frame: twist first, then flex, then abduct, each about the
 * joint's fixed neutral axes (the mannequin's order). Twist comes first and turns about the bone (the foot: about the
 * vertical), so it changes no other angle's meaning. Abduction turns about the neutral frame's fixed abduction axis:
 * at flex 0 that moves the limb in the parent's frontal plane, but once the limb is flexed it carries the limb round
 * a cone about that axis instead, so "abduction in the frontal plane" holds only at flex 0.
 *
 * The order is singular at flex +-90 for every joint: there the twist axis has been turned onto the abduction axis,
 * and only abduct plus or minus twist is defined. Which joints reach it inside their limits:
 * - harmful (both abduct and twist have a range, so the split is ambiguous): `root` (all angles a full turn),
 *   `pelvis` (flex up to 90), `upperarm` (flex 90 is the arm straight forward, inside -60..150) and `thigh` (flex 90
 *   is the thigh horizontal, inside -30..120); Task 3's solvers have to handle these;
 * - harmless (abduct or twist has range 0, so the split is forced): the hinges `forearm`, `shin`, `index2`..`pinky2`
 *   and `index3`..`pinky3`, and the knuckles `index1`..`pinky1` (flex up to 90, twist range 0).
 * No other joint's flex range reaches +-90. `anatomicalAngles` states what it returns there.
 */
export function anatomicalRotation(joint: JointName, [flex, abduct, twist]: AnatomicalAngles): Quat {
  const a = JOINT_AXES[joint];
  const about = (c: JointAxis, deg: number): Quat => quatFromAxisAngle(c.axis, c.sign * deg * DEG);
  return quatMultiply(about(a.abduct, abduct), quatMultiply(about(a.flex, flex), about(a.twist, twist)));
}

/**
 * A joint's local rotation (in its parent's frame) for anatomical angles: the joint's neutral orientation in its
 * parent's frame, then the anatomical rotation. `localRotation(r, j, REST_ANGLES[j] ?? [0, 0, 0])` is the rest local
 * rotation.
 */
export function localRotation(r: RigInstance, joint: JointName, angles: AnatomicalAngles): Quat {
  const o = JOINT_INDEX[joint] * 4;
  const n = r.neutralLocal;
  return quatMultiply([n[o], n[o + 1], n[o + 2], n[o + 3]], anatomicalRotation(joint, angles));
}

/** Wraps degrees to (-180, 180]. */
function wrapDegrees(d: number): number {
  const w = ((((d + 180) % 360) + 360) % 360) - 180;
  return w === -180 ? 180 : w;
}

/** How far angles lie outside a joint's limits, summed over the three channels (0 inside). */
function outsideLimits(joint: JointName, angles: AnatomicalAngles): number {
  const l = HUMANOID_RIG.joints[JOINT_INDEX[joint]].limits;
  const ranges = [l.flex, l.abduct, l.twist];
  return angles.reduce((s, v, k) => s + Math.max(0, ranges[k][0] - v, v - ranges[k][1]), 0);
}

/**
 * The inverse of `localRotation`: the anatomical angles `[flex, abduct, twist]` in degrees that give `local` (a
 * joint's local rotation in its parent's frame) for this joint's order, twist then flex then abduct.
 *
 * Every rotation has two such triples away from the singularity: `(flex, abduct, twist)` with |flex| <= 90, and
 * `(+-180 - flex, abduct + 180, twist + 180)`. The one inside the joint's limits is returned, or else the one nearer to
 * them; when both are inside (only the root, whose ranges are full turns), the first. Angles are wrapped to
 * (-180, 180]. At the singularity, flex within 1e-9 radians of +-90, only abduct plus or minus twist is defined: twist
 * is returned as 0 and abduct carries the whole turn, which reproduces the rotation exactly (see `anatomicalRotation`
 * for the joints that reach it).
 */
export function anatomicalAngles(r: RigInstance, joint: JointName, local: Readonly<Quat>): [number, number, number] {
  const o = JOINT_INDEX[joint] * 4;
  const n = r.neutralLocal;
  const q = quatMultiply(quatConjugate([n[o], n[o + 1], n[o + 2], n[o + 3]]), local);
  const ax = JOINT_AXES[joint];
  const signedAxis = (c: JointAxis): Vec3 => scale(c.axis, c.sign);
  // The rotation's matrix in the basis (abduct, flex, twist) is Rx(abduct) Ry(flex) Rz(twist). A left-handed basis is
  // made right-handed by reversing the twist axis, which reverses the twist angle.
  const e1 = signedAxis(ax.abduct);
  const e2 = signedAxis(ax.flex);
  const hand = dot(cross(e1, e2), signedAxis(ax.twist)) < 0 ? -1 : 1;
  const e3 = scale(signedAxis(ax.twist), hand);
  const basis = [e1, e2, e3];
  const images = basis.map((e) => quatRotate(q, e));
  const m = (i: number, j: number): number => dot(basis[i], images[j]);
  const cosFlex = Math.hypot(m(0, 0), m(0, 1));
  const flex1 = Math.atan2(m(0, 2), cosFlex);
  if (cosFlex < 1e-9) {
    const s = m(0, 2) > 0 ? 1 : -1;
    return [wrapDegrees(flex1 / DEG), wrapDegrees(Math.atan2(s * m(1, 0), m(1, 1)) / DEG), 0];
  }
  const abduct1 = Math.atan2(-m(1, 2), m(2, 2));
  const twist1 = Math.atan2(-m(0, 1), m(0, 0));
  const first: AnatomicalAngles = [wrapDegrees(flex1 / DEG), wrapDegrees(abduct1 / DEG), wrapDegrees((hand * twist1) / DEG)];
  const flex2 = (flex1 >= 0 ? Math.PI : -Math.PI) - flex1;
  const second: AnatomicalAngles = [wrapDegrees(flex2 / DEG), wrapDegrees(abduct1 / DEG + 180), wrapDegrees((hand * twist1) / DEG + 180)];
  const pick = outsideLimits(joint, second) < outsideLimits(joint, first) ? second : first;
  return [pick[0], pick[1], pick[2]];
}

/**
 * The joints limited in swing-twist form: the pelvis, the upper arms and the thighs, whose angle order is singular
 * inside their ranges (flex +-90). Their region is a swing cone about the hanging (neutral) bone direction plus a
 * twist range about the bone, both continuous through flex +-90, instead of the box of angle readings. For these
 * joints `JointLimits` still gives the cone (below) and the twist range, and still bounds the angles a track may be
 * written in (motion.ts refuses a key outside either).
 */
const SWING_LIMITED = new Set(['pelvis', 'upperarm', 'thigh']);

/** Whether a joint is limited in swing-twist form (`swingCone`, `swingTwistAngles`) rather than by its angle box. */
export function isSwingLimited(joint: JointName): boolean {
  return SWING_LIMITED.has(baseName(joint));
}

/**
 * A swing cone: the largest swing in degrees from the hanging bone direction toward each of four sides, the
 * directions the bone moves under positive flex (`forward`), positive abduct (`lateral`), negative flex (`back`) and
 * negative abduct (`medial`), plus, for a shaped cone, `between`: further [azimuth, limit] points (degrees; azimuth 0
 * forward, 90 lateral, 180 back, -90 medial). The limit runs linearly with the swing's azimuth through all the points
 * (`swingLimit`), so it is continuous and every ray from the hanging bone leaves the cone once.
 *
 * The four sides are the joint's own flex and abduct ranges (`swingCone(limits)`), so a pure flex or a pure abduct
 * meets the AAOS bound of `LIMITS`. The points between are design, shaped by how the joints behave:
 * - The upper arm: forward 150, lateral 150, back 60, medial 30. Between, horizontal flexion (a swing of 90 at 45
 *   degrees past straight forward: 135 degrees from straight out across the chest, AAOS about 135) and horizontal
 *   extension (90 at azimuth 150: 60 behind the side, AAOS about 45) are kept, and the overhead cap is widened: 145 at
 *   20 degrees toward the midline and at 25 degrees behind the side, because an arm raised overhead reaches nearly the
 *   same elevation in every plane near the vertical (AAOS flexion and abduction both reach 180 with the clavicle), so
 *   an arm overhead tilted a little across or a little back is not refused.
 * - The thigh: forward 120, lateral 45, back 30, medial 30. Abduction capacity grows with flexion because the
 *   iliofemoral and pubofemoral ligaments that check abduction slacken in flexion (Kapandji, "The Physiology of the
 *   Joints", vol. 2, the hip's ligaments): a deep squat keeps its full 120 of flexion with the knees turned out or in
 *   up to 20 degrees, a thigh 45 degrees out from forward swings 112 (a sumo squat, thigh flexed 100 and spread 45, is
 *   inside), and the limit falls to 56 at 70 degrees out (the flexion-dependent bound that 45 of abduction at 0 flexion
 *   and the 120 flexion limit give, in the rig's frame) before the AAOS 45 at the side. Across the front, a thigh
 *   flexed to horizontal crosses 30 degrees (sitting cross-kneed), then the bound falls to the AAOS 30 at the side.
 * - The pelvis (a posture bound, design): forward 90, lateral 30, back 30, medial 30, unshaped.
 */
export interface SwingCone {
  readonly forward: number;
  readonly lateral: number;
  readonly back: number;
  readonly medial: number;
  readonly between?: readonly (readonly [azimuth: number, limit: number])[];
}

/** The design points of the shaped cones, for the rig's own limits (see `SwingCone`). */
const CONE_SHAPES: Readonly<Record<string, readonly (readonly [number, number])[]>> = {
  upperarm: [[-20, 145], [-45, 90], [115, 145], [150, 90]],
  thigh: [[-20, 120], [-30, 90], [20, 120], [45, 112], [70, 56]],
};

/**
 * The swing cone for `limits`: the four sides from its flex and abduct ranges and, when `joint` is a shaped one (the
 * upper arms, the thighs), its design points, lowered by as much as `limits` lowers the joint's own flex bound (the
 * solvers aim a hair inside).
 */
/** Cones built, per limits object and joint base name: the solvers ask for the same cone thousands of times. */
const CONES = new WeakMap<JointLimits, Map<string, SwingCone>>();

export function swingCone(limits: JointLimits, joint?: JointName): SwingCone {
  const key = joint === undefined ? '' : baseName(joint);
  let byJoint = CONES.get(limits);
  if (!byJoint) {
    byJoint = new Map();
    CONES.set(limits, byJoint);
  }
  const known = byJoint.get(key);
  if (known) return known;
  const built = buildCone(limits, joint);
  byJoint.set(key, built);
  return built;
}

function buildCone(limits: JointLimits, joint?: JointName): SwingCone {
  const sides = { forward: limits.flex[1], lateral: limits.abduct[1], back: -limits.flex[0], medial: -limits.abduct[0] };
  const shape = joint === undefined ? undefined : CONE_SHAPES[baseName(joint)];
  if (!shape) return sides;
  const lower = Math.max(0, HUMANOID_RIG.joints[JOINT_INDEX[joint!]].limits.flex[1] - limits.flex[1]);
  return { ...sides, between: shape.map(([az, lim]) => [az, lim - lower] as const) };
}

/**
 * The cone's limit in degrees at an azimuth in degrees (0 forward, 90 lateral, 180 back, -90 medial), linear between
 * neighbouring points. (An eased, kink-free version was tried: its flat slopes at the points made a stretch of reaching
 * swivels close faster than `findSwivel` smooths, so the plain line stays.)
 */
const wrap360 = (d: number): number => ((d % 360) + 360) % 360;
/** Each cone's points sorted by azimuth, built once per cone object (the closest-pose search asks thousands of times). */
const CONE_POINTS = new WeakMap<SwingCone, number[][]>();

export function swingLimit(c: SwingCone, azimuth: number): number {
  let pts = CONE_POINTS.get(c);
  if (!pts) {
    pts = [[0, c.forward], [90, c.lateral], [180, c.back], [270, c.medial], ...(c.between ?? []).map(([az, lim]) => [wrap360(az), lim])]
      .sort((p, q) => p[0] - q[0]);
    CONE_POINTS.set(c, pts);
  }
  const a = wrap360(azimuth);
  for (let i = 0; i < pts.length; i++) {
    const [a0, l0] = pts[i];
    const [a1, l1] = i + 1 < pts.length ? pts[i + 1] : [pts[0][0] + 360, pts[0][1]];
    if (a >= a0 && a <= a1) return a1 === a0 ? l0 : l0 + (l1 - l0) * ((a - a0) / (a1 - a0));
  }
  return pts[0][1];
}

/** A swing-limited joint's frame in its neutral frame: the hanging bone, the forward and lateral swing directions, the twist axis. */
export interface SwingFrame {
  readonly bone: Vec3;
  readonly forward: Vec3;
  readonly lateral: Vec3;
  readonly twistAxis: Vec3;
}

const FRAMES = new Map<JointName, SwingFrame>();

export function swingFrame(joint: JointName): SwingFrame {
  if (!isSwingLimited(joint)) throw new RangeError(`swingFrame: '${joint}' is not limited in swing-twist form`);
  const known = FRAMES.get(joint);
  if (known) return known;
  const built = buildFrame(joint);
  FRAMES.set(joint, built);
  return built;
}

function buildFrame(joint: JointName): SwingFrame {
  const ax = JOINT_AXES[joint];
  const bone: Vec3 = baseName(joint) === 'pelvis' ? UP : DOWN;
  const signed = (c: JointAxis): Vec3 => scale(c.axis, c.sign);
  // A small positive turn about an axis k moves the bone along k x bone.
  return { bone, forward: unit(cross(signed(ax.flex), bone), 'forward swing'), lateral: unit(cross(signed(ax.abduct), bone), 'lateral swing'), twistAxis: signed(ax.twist) };
}

/**
 * A swing-limited joint's anatomical rotation (in its neutral frame, as `anatomicalRotation` gives it) in swing-twist
 * form, degrees: `swing` the angle between the hanging and the posed bone direction (0..180), `azimuth` the side it
 * swung to (0 forward, 90 lateral, 180 back, -90 medial; 0 when the swing is 0), and `twist` the turn about the bone
 * after the shortest-arc swing is taken out (positive external, -180..180). For a pure flex or a pure abduct the twist
 * equals the angle reading's twist; combined, they differ by the swing's own turn about the bone (Codman's paradox).
 */
export function swingTwistAngles(joint: JointName, anatomical: Readonly<Quat>): { swing: number; azimuth: number; twist: number } {
  const f = swingFrame(joint);
  const d = quatRotate(anatomical, f.bone);
  const swing = Math.acos(Math.min(1, Math.max(-1, dot(d, f.bone)))) / DEG;
  const azimuth = swing < 1e-9 ? 0 : Math.atan2(dot(d, f.lateral), dot(d, f.forward)) / DEG;
  const { twist } = swingTwist(anatomical, f.twistAxis);
  return { swing, azimuth, twist: (2 * Math.atan2(dot([twist[0], twist[1], twist[2]], f.twistAxis), twist[3])) / DEG };
}

/**
 * Whether a swing-limited joint's anatomical rotation lies inside `limits` (the rig's when omitted) to `tolerance`
 * degrees: its swing inside the cone at its azimuth and its twist inside the twist range.
 */
export function insideSwingLimits(joint: JointName, anatomical: Readonly<Quat>, limits?: JointLimits, tolerance = 0.01): boolean {
  const l = limits ?? HUMANOID_RIG.joints[JOINT_INDEX[joint]].limits;
  const s = swingTwistAngles(joint, anatomical);
  return s.swing <= swingLimit(swingCone(l, joint), s.azimuth) + tolerance && s.twist >= l.twist[0] - tolerance && s.twist <= l.twist[1] + tolerance;
}

/** Where things attach, each carried by one joint: the hands' grips, the shoulder loads, the belly, the gaze origin. */
export const SOCKETS = Object.freeze({
  'grip.l': 'hand.l',
  'grip.r': 'hand.r',
  'shoulder.l': 'clavicle.l',
  'shoulder.r': 'clavicle.r',
  abdomen: 'spine1',
  gaze: 'head',
} as const satisfies Record<string, JointName>);
export type SocketName = keyof typeof SOCKETS;

/** Named anatomical points the body generator and pose inspection use, each carried by one joint. */
export const LANDMARKS = Object.freeze({
  crown: 'head', chin: 'head', c7: 'neck', sternum: 'chest', navel: 'spine1', crotch: 'pelvis',
  'acromion.l': 'clavicle.l', 'acromion.r': 'clavicle.r',
  'olecranon.l': 'forearm.l', 'olecranon.r': 'forearm.r',
  'wrist.l': 'hand.l', 'wrist.r': 'hand.r',
  'knuckle.l': 'middle1.l', 'knuckle.r': 'middle1.r',
  'fingertip.l': 'middle3.l', 'fingertip.r': 'middle3.r',
  'trochanter.l': 'thigh.l', 'trochanter.r': 'thigh.r',
  'patella.l': 'shin.l', 'patella.r': 'shin.r',
  'malleolus.l': 'foot.l', 'malleolus.r': 'foot.r',
  'heel.l': 'foot.l', 'heel.r': 'foot.r',
  'ball.l': 'toe.l', 'ball.r': 'toe.r',
  'toeTip.l': 'toe.l', 'toeTip.r': 'toe.r',
} as const satisfies Record<string, JointName>);
export type LandmarkName = keyof typeof LANDMARKS;

/** The skeletal measurements a rig is built from (metres, except `headScale`). engine-character's body adds girths. */
export interface RigMeasurements {
  /** Stature: sole to crown. */
  readonly height: number;
  /** Head size relative to adult proportion (1 = Winter's 0.130 H chin to crown). */
  readonly headScale: number;
  /** The pelvis joint above the floor. */
  readonly pelvisHeight: number;
  /** Hip joint centre to the floor. */
  readonly legLength: number;
  /** Shoulder joint centre to wrist joint centre along the bones (upper arm plus forearm, the arm straightened). */
  readonly armLength: number;
  /** Between the two shoulder joint centres. */
  readonly shoulderWidth: number;
  /** Between the two hip joint centres. */
  readonly hipWidth: number;
  /** Wrist joint to the tip of the middle finger. */
  readonly handLength: number;
  /** Across the knuckles. */
  readonly handBreadth: number;
  /** Heel to the tip of the longest toe. */
  readonly footLength: number;
}

/** A point carried by a joint: its offset in the joint's frame and where it lies in the rest pose. */
export interface Attachment {
  readonly joint: JointName;
  readonly offset: Vec3;
  readonly rest: Vec3;
}

export interface RigInstance {
  readonly rig: Rig;
  readonly measurements: Readonly<RigMeasurements>;
  /** Per joint in rig order, 12 floats each (4x3 affine): the joint in its parent's frame (the root's in the figure's). */
  readonly restLocal: Float64Array;
  /** Per joint in rig order, 12 floats each: the joint in the figure's frame. */
  readonly restWorld: Float64Array;
  /** Per joint in rig order, 12 floats each: the inverse of `restWorld`. A palette entry is world times inverse bind. */
  readonly inverseBind: Float64Array;
  /**
   * Per joint in rig order, 4 floats each (a quaternion): the joint's neutral orientation in its parent's frame.
   * The identity except for the clavicles (their frames follow the bone) and the upper arms (undoing the clavicle's).
   */
  readonly neutralLocal: Float64Array;
  readonly sockets: Readonly<Record<SocketName, Attachment>>;
  readonly landmarks: Readonly<Record<LandmarkName, Attachment>>;
}

/**
 * Published segment fractions of stature H: Winter, "Biomechanics and Motor Control of Human Movement" (4th ed.,
 * 2009), Fig. 4.1, after Drillis and Contini (1966).
 */
const WINTER = {
  /** Chin to crown. */
  head: 0.130,
  /** Acromion height above the floor. */
  acromion: 0.818,
  /** Upper arm and forearm lengths; together 0.332 H. They set the split of `armLength`. */
  upperArm: 0.186,
  forearm: 0.146,
  /** Thigh and shank lengths; they set the split of the leg above the ankle. */
  thigh: 0.245,
  shank: 0.246,
  /** Ankle height above the floor. */
  ankle: 0.039,
} as const;

/**
 * Published hand segment fractions of hand length: Buchholz, Armstrong and Goldstein, "Anthropometric data for
 * describing the kinematics of the human hand", Ergonomics 35(3), 1992. Per digit: metacarpal, proximal, middle,
 * distal (the thumb has no middle phalanx). The middle finger's chain is 0.928 of hand length; the remaining 0.072 is
 * the carpus between the wrist joint centre and the metacarpal bases.
 */
const BUCHHOLZ = {
  thumb: [0.251, 0.196, 0.158],
  index: [0.374, 0.265, 0.143, 0.097],
  middle: [0.373, 0.277, 0.170, 0.108],
  ring: [0.336, 0.259, 0.165, 0.107],
  pinky: [0.295, 0.206, 0.117, 0.093],
} as const;
const CARPUS = 1 - BUCHHOLZ.middle.reduce((s, v) => s + v, 0);

/** Design fractions of H (not data): placements the published tables do not give. */
const DESIGN = {
  /** Base of the neck (C7), a little above the acromion line. */
  neckBase: 0.830,
  /** The shoulder joint centre below the acromion. */
  shoulderDrop: 0.022,
  /** The sternoclavicular joint: height, distance from the midline, forward of the trunk's midplane. */
  clavicle: [0.012, 0.812, 0.040],
  /** The skull-base joint above the chin, as a fraction of head height. */
  headJoint: 0.3,
  /** The spine joints between the pelvis and the neck base, as fractions of that span: equal quarters. */
  spine: [0.25, 0.5, 0.75],
} as const;

/**
 * Facial placements as fractions of head height hh, from the chin up (y) and forward of the head joint (z), after the
 * classical canons (the eyes at half the head's height, the eyes one eye width apart); design values that Task 7
 * refines: [x, y, z].
 */
const FACE = {
  jaw: [0, 0.33, 0.12],
  eye: [0.135, 0.5, 0.36],
  brow: [0.14, 0.6, 0.42],
  mouth: [0.1, 0.22, 0.42],
  cheek: [0.22, 0.4, 0.36],
  crown: [0, 1, -0.05],
  chin: [0, 0, 0.38],
} as const;

/**
 * Foot placements as fractions of foot length FL, forward of the ankle (design, after the shoe-last convention of
 * the ball, the first metatarsophalangeal joint, at about 73 % of foot length from the heel): the heel, the ball, the
 * toe tip, and the height of the ball joint centre.
 */
const FOOT = { heel: -0.22, ball: 0.51, toeTip: 0.78, ballJointHeight: 0.08 } as const;

function refuse(field: string, value: number, why: string): never {
  throw new RangeError(`rigFor: ${field} ${value} ${why}`);
}

const RIG_KEYS = [
  'height', 'headScale', 'pelvisHeight', 'legLength', 'armLength', 'shoulderWidth', 'hipWidth', 'handLength', 'handBreadth', 'footLength',
] as const satisfies readonly (keyof RigMeasurements)[];

function validate(m: RigMeasurements): void {
  for (const k of RIG_KEYS) {
    if (!Number.isFinite(m[k]) || m[k] <= 0) refuse(k, m[k], 'must be a positive finite number');
  }
  const H = m.height;
  // The cap keeps the chin at least 0.014 H (2.4 cm on the miller) above the neck base: at 1.3 the neck would be
  // about 2 mm long.
  if (m.headScale < 0.8 || m.headScale > 1.2) refuse('headScale', m.headScale, 'must lie in 0.8..1.2');
  if (m.legLength >= m.pelvisHeight) refuse('legLength', m.legLength, `must be below pelvisHeight ${m.pelvisHeight}`);
  if (m.legLength <= WINTER.ankle * H * 2) refuse('legLength', m.legLength, 'leaves no room above the ankle');
  if (DESIGN.neckBase * H - m.pelvisHeight < 0.15 * H) refuse('pelvisHeight', m.pelvisHeight, 'leaves less than 0.15 H of spine below the neck');
  if ((WINTER.acromion - DESIGN.shoulderDrop) * H - m.armLength - m.handLength <= 0) refuse('armLength', m.armLength, 'puts the fingertips of a hanging arm below the floor');
  if (m.shoulderWidth >= 0.5 * H) refuse('shoulderWidth', m.shoulderWidth, 'must be below half the height');
  if (m.hipWidth >= 0.4 * H) refuse('hipWidth', m.hipWidth, 'must be below 0.4 of the height');
  if (m.handLength >= 0.2 * H) refuse('handLength', m.handLength, 'must be below 0.2 of the height');
  if (m.handBreadth >= m.handLength) refuse('handBreadth', m.handBreadth, 'must be below handLength');
  if (m.footLength >= 0.3 * H) refuse('footLength', m.footLength, 'must be below 0.3 of the height');
}

interface Layout {
  /** Rest positions in the figure's frame. */
  readonly joints: Map<JointName, Vec3>;
  /** Rest orientations in the figure's frame; a joint not listed has the identity. */
  readonly rotations: Map<JointName, Quat>;
  /** Neutral orientations in the parent's frame; a joint not listed has the identity. */
  readonly neutral: Map<JointName, Quat>;
  /** Rest points of the sockets and landmarks, in the figure's frame. */
  readonly points: Map<string, Vec3>;
}

function restLayout(m: RigMeasurements): Layout {
  const H = m.height;
  const hh = WINTER.head * H * m.headScale;
  const chinY = H - hh;
  const neckY = DESIGN.neckBase * H;
  const shoulderY = (WINTER.acromion - DESIGN.shoulderDrop) * H;
  const upper = (m.armLength * WINTER.upperArm) / (WINTER.upperArm + WINTER.forearm);
  const fore = m.armLength - upper;
  const ankleY = WINTER.ankle * H;
  const shank = ((m.legLength - ankleY) * WINTER.shank) / (WINTER.thigh + WINTER.shank);
  const HL = m.handLength;
  const hb = m.handBreadth;
  const FL = m.footLength;
  const sx = m.shoulderWidth / 2;
  const hx = m.hipWidth / 2;

  const joints = new Map<JointName, Vec3>();
  const rotations = new Map<JointName, Quat>();
  const neutral = new Map<JointName, Quat>();
  const points = new Map<string, Vec3>();
  /** Sets a left-side point and its mirror on the right (x negated). */
  const both = <K extends string>(into: Map<K, Vec3>, base: string, [x, y, z]: Vec3): void => {
    into.set(`${base}.l` as K, [x, y, z]);
    into.set(`${base}.r` as K, [-x, y, z]);
  };
  const bothJoints = both<JointName>;
  const face = (f: readonly [number, number, number]): Vec3 => [f[0] * hh, chinY + f[1] * hh, f[2] * hh];

  // Trunk and head.
  const spanY = neckY - m.pelvisHeight;
  joints.set('root', [0, 0, 0]);
  joints.set('pelvis', [0, m.pelvisHeight, 0]);
  joints.set('spine1', [0, m.pelvisHeight + DESIGN.spine[0] * spanY, 0]);
  joints.set('spine2', [0, m.pelvisHeight + DESIGN.spine[1] * spanY, 0]);
  joints.set('chest', [0, m.pelvisHeight + DESIGN.spine[2] * spanY, 0]);
  joints.set('neck', [0, neckY, 0]);
  joints.set('head', [0, chinY + DESIGN.headJoint * hh, 0]);

  // Face: rest positions only; the lids pivot at the eye centres.
  joints.set('jaw', face(FACE.jaw));
  for (const f of ['eye', 'lid', 'brow', 'mouth', 'cheek'] as const) bothJoints(joints, f, face(FACE[f === 'lid' ? 'eye' : f]));

  // Arms. The clavicle's frame follows its bone (lateral X along it). The arm chain starts from the hanging neutral
  // frame (the upper arm's neutral undoes the clavicle's rotation) and takes the rest angles, so every frame's -Y runs
  // along its bone. The twist joints sit at the middle of their segments. Hand points are written in the left hand's
  // frame and mirrored in x for the right, whose frame is the left's mirror.
  const [cx, cy, cz] = DESIGN.clavicle;
  for (const side of ['l', 'r'] as const) {
    const s = side === 'l' ? 1 : -1;
    const j = (base: string): JointName => `${base}.${side}` as JointName;
    const put = (base: string, p: Vec3, q: Quat): void => {
      joints.set(j(base), p);
      rotations.set(j(base), q);
    };
    const sc: Vec3 = [s * cx * H, cy * H, cz * H];
    const shoulder: Vec3 = [s * sx, shoulderY, 0];
    const clavicle = quatFromTo([s, 0, 0], sub(shoulder, sc));
    neutral.set(j('clavicle'), clavicle);
    neutral.set(j('upperarm'), quatConjugate(clavicle));
    const upperRot = anatomicalRotation(j('upperarm'), REST_ANGLES[j('upperarm')] ?? [0, 0, 0]);
    const foreRot = quatMultiply(upperRot, anatomicalRotation(j('forearm'), REST_ANGLES[j('forearm')] ?? [0, 0, 0]));
    const down = (from: Vec3, q: Quat, d: number): Vec3 => add(from, quatRotate(q, [0, -d, 0]));
    const elbow = down(shoulder, upperRot, upper);
    const wrist = down(elbow, foreRot, fore);
    put('clavicle', sc, clavicle);
    put('upperarm', shoulder, upperRot);
    put('upperarm.twist', down(shoulder, upperRot, upper / 2), upperRot);
    put('forearm', elbow, foreRot);
    put('forearm.twist', down(elbow, foreRot, fore / 2), foreRot);
    put('hand', wrist, foreRot);
    const inHand = (p: Vec3): Vec3 => add(wrist, quatRotate(foreRot, [s * p[0], p[1], p[2]]));

    // Fingers: knuckles across the hand's breadth, front (index) to back (little finger), each ray straight down the
    // hand. The middle finger's ray runs through the wrist joint, as the third metacarpal is the hand's axis.
    const rays = [['index', 0.25], ['middle', 0], ['ring', -0.23], ['pinky', -0.45]] as const;
    for (const [f, across] of rays) {
      const seg = BUCHHOLZ[f];
      let y = -(CARPUS + seg[0]) * HL;
      for (let k = 1; k <= 3; k++) {
        put(`${f}${k}`, inHand([0, y, across * hb]), foreRot);
        y -= seg[k] * HL;
      }
    }
    // The thumb: from the carpus, forward and toward the palm, along its ray.
    const ray = unit(THUMB_RAY_LEFT, 'the thumb ray');
    let thumb: Vec3 = [-0.1 * hb, -0.08 * HL, 0.45 * hb];
    for (let k = 1; k <= 3; k++) {
      put(`thumb${k}`, inHand(thumb), foreRot);
      thumb = add(thumb, scale(ray, BUCHHOLZ.thumb[k - 1] * HL));
    }

    points.set(j('grip'), inHand([-0.35 * hb, -0.5 * HL, 0]));
    points.set(j('olecranon'), add(elbow, quatRotate(foreRot, [0, 0, -0.015 * H])));
    points.set(j('wrist'), wrist);
    points.set(j('knuckle'), joints.get(j('middle1'))!);
    points.set(j('fingertip'), inHand([0, -HL, 0]));
  }

  // Legs.
  bothJoints(joints, 'thigh', [hx, m.legLength, 0]);
  bothJoints(joints, 'shin', [hx, ankleY + shank, 0]);
  bothJoints(joints, 'foot', [hx, ankleY, 0]);
  bothJoints(joints, 'toe', [hx, FOOT.ballJointHeight * FL, FOOT.ball * FL]);

  // Apron (design; Task 8 refines): the front corners and the back, at the waistband round the pelvis.
  joints.set('apron.l', [0.05 * H, m.pelvisHeight, 0.07 * H]);
  joints.set('apron.r', [-0.05 * H, m.pelvisHeight, 0.07 * H]);
  joints.set('apron.back', [0, m.pelvisHeight, -0.07 * H]);

  // Sockets (design placements on the skeleton; the surface-dependent ones use fractions of H until Task 6 measures
  // the generated body).
  const eye = face(FACE.eye);
  both(points, 'shoulder', [0.6 * sx, (WINTER.acromion + 0.02) * H, 0]);
  points.set('abdomen', [0, joints.get('spine1')![1], 0.07 * H]);
  points.set('gaze', [0, eye[1], eye[2]]);

  // Landmarks.
  points.set('crown', face(FACE.crown));
  points.set('chin', face(FACE.chin));
  points.set('c7', [0, neckY, -0.035 * H]);
  points.set('sternum', [0, cy * H, 0.05 * H]);
  points.set('navel', [0, joints.get('spine1')![1], 0.065 * H]);
  points.set('crotch', [0, m.legLength - 0.04 * H, 0]);
  both(points, 'acromion', [sx + 0.01 * H, WINTER.acromion * H, 0]);
  both(points, 'trochanter', [hx + 0.03 * H, m.legLength, 0]);
  both(points, 'patella', [hx, ankleY + shank, 0.025 * H]);
  both(points, 'malleolus', [hx + 0.012 * H, ankleY, 0]);
  both(points, 'heel', [hx, 0, FOOT.heel * FL]);
  both(points, 'ball', [hx, 0, FOOT.ball * FL]);
  both(points, 'toeTip', [hx, 0, FOOT.toeTip * FL]);
  return { joints, rotations, neutral, points };
}

const rotationOf = (layout: Layout, name: JointName): Quat => layout.rotations.get(name) ?? [...QUAT_IDENTITY] as Quat;

/** Each named point with its offset in its joint's frame. */
function attach<N extends string>(table: Readonly<Record<N, JointName>>, layout: Layout): Record<N, Attachment> {
  const out = {} as Record<N, Attachment>;
  for (const name of Object.keys(table) as N[]) {
    const joint = table[name];
    const rest = layout.points.get(name)!;
    const offset = quatRotate(quatConjugate(rotationOf(layout, joint)), sub(rest, layout.joints.get(joint)!));
    out[name] = Object.freeze({ joint, offset, rest });
  }
  return Object.freeze(out);
}

/** The rest skeleton for a body: rest local and world transforms, inverse binds, neutral orientations, sockets and landmarks. */
export function rigFor(m: RigMeasurements): RigInstance {
  validate(m);
  const layout = restLayout(m);
  const n = JOINT_NAMES.length;
  const restLocal = new Float64Array(n * 12);
  const restWorld = new Float64Array(n * 12);
  const inverseBind = new Float64Array(n * 12);
  const neutralLocal = new Float64Array(n * 4);
  HUMANOID_RIG.joints.forEach((j, i) => {
    const p = layout.joints.get(j.name)!;
    const q = rotationOf(layout, j.name);
    const pp: Vec3 = j.parent === null ? [0, 0, 0] : layout.joints.get(j.parent)!;
    const toParent = quatConjugate(j.parent === null ? [...QUAT_IDENTITY] as Quat : rotationOf(layout, j.parent));
    affineCompose(restLocal, i * 12, quatMultiply(toParent, q), quatRotate(toParent, sub(p, pp)));
    affineCompose(restWorld, i * 12, q, p);
    affineInvert(inverseBind, i * 12, restWorld, i * 12);
    neutralLocal.set(layout.neutral.get(j.name) ?? QUAT_IDENTITY, i * 4);
  });
  return Object.freeze({
    rig: HUMANOID_RIG,
    measurements: Object.freeze(Object.fromEntries(RIG_KEYS.map((k) => [k, m[k]])) as unknown as RigMeasurements),
    restLocal,
    restWorld,
    inverseBind,
    neutralLocal,
    sockets: attach(SOCKETS, layout),
    landmarks: attach(LANDMARKS, layout),
  });
}
