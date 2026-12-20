/**
 * The humanoid rig: the joint list, the parents, the joint limits, the sockets and the landmarks, and `rigFor`,
 * which derives the rest skeleton from a body's measurements.
 *
 * Frame: right-handed, metres, +Y up; the figure faces +Z and its left is +X (as trial-world's mannequin); the soles
 * rest on y = 0. In the rest pose the figure stands upright with the arms hanging straight down, the palms facing the
 * thighs (thumbs forward), the fingers straight and the feet pointing forward. Every rest rotation is the identity, so
 * each joint's frame is parallel to the figure's and a rest local transform is a translation.
 *
 * Every rest position is a fraction of the stature or of a stated measurement; there is no absolute length anywhere,
 * so a body scaled by k gets a skeleton scaled by k. Numbers marked "published" carry their source; numbers marked
 * "design" are our choice for a plausible, stylised figure and are labelled so nobody mistakes them for data.
 */
import { affineCompose, affineInvert, QUAT_IDENTITY, type Vec3 } from './quat.ts';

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
 * A joint's range in degrees, `[min, max]` per axis, in anatomical terms:
 * - `flex`: positive is anatomical flexion (the knee and elbow bend, the hip and shoulder swing the limb forward, the
 *   spine and neck bend forward, the ankle dorsiflexes, the toes and fingers curl, the jaw opens, the eyes look down,
 *   the lids close). Negative is extension; a joint that cannot hyperextend has `min` 0.
 * - `abduct`: positive moves the far end away from the midline (the spine and neck lean toward the figure's left, the
 *   wrist deviates toward the thumb, the foot everts, the clavicle elevates).
 * - `twist`: rotation about the bone; positive is external rotation (supination for the forearm; the spine, neck,
 *   head and eyes turn toward the figure's left).
 * Task 2 maps these to quaternion axes per joint.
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
  eye: lim([-35, 45], NONE, [-45, 45]),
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
  /** Shoulder joint centre to wrist joint centre. */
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
  if (m.headScale < 0.8 || m.headScale > 1.3) refuse('headScale', m.headScale, 'must lie in 0.8..1.3');
  if (m.legLength >= m.pelvisHeight) refuse('legLength', m.legLength, `must be below pelvisHeight ${m.pelvisHeight}`);
  if (m.legLength <= WINTER.ankle * H * 2) refuse('legLength', m.legLength, 'leaves no room above the ankle');
  if (DESIGN.neckBase * H - m.pelvisHeight < 0.15 * H) refuse('pelvisHeight', m.pelvisHeight, 'leaves less than 0.15 H of spine below the neck');
  if ((WINTER.acromion - DESIGN.shoulderDrop) * H - m.armLength - m.handLength <= 0) refuse('armLength', m.armLength, 'puts the fingertips below the floor');
  if (m.shoulderWidth >= 0.5 * H) refuse('shoulderWidth', m.shoulderWidth, 'must be below half the height');
  if (m.hipWidth >= 0.4 * H) refuse('hipWidth', m.hipWidth, 'must be below 0.4 of the height');
  if (m.handLength >= 0.2 * H) refuse('handLength', m.handLength, 'must be below 0.2 of the height');
  if (m.handBreadth >= m.handLength) refuse('handBreadth', m.handBreadth, 'must be below handLength');
  if (m.footLength >= 0.3 * H) refuse('footLength', m.footLength, 'must be below 0.3 of the height');
}

/** Rest positions in the figure's frame, and the rest points of the sockets and landmarks. */
function restLayout(m: RigMeasurements): { joints: Map<JointName, Vec3>; points: Map<string, Vec3> } {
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

  // Arms, hanging straight down; the twist joints at the middle of their segments.
  const [cx, cy, cz] = DESIGN.clavicle;
  bothJoints(joints, 'clavicle', [cx * H, cy * H, cz * H]);
  bothJoints(joints, 'upperarm', [sx, shoulderY, 0]);
  bothJoints(joints, 'upperarm.twist', [sx, shoulderY - upper / 2, 0]);
  bothJoints(joints, 'forearm', [sx, shoulderY - upper, 0]);
  bothJoints(joints, 'forearm.twist', [sx, shoulderY - upper - fore / 2, 0]);
  const wristY = shoulderY - m.armLength;
  bothJoints(joints, 'hand', [sx, wristY, 0]);

  // Fingers: knuckles across the hand's breadth, front (index) to back (little finger), each ray straight down. The
  // middle finger's ray runs through the wrist joint, as the third metacarpal is the hand's axis.
  const rays = [['index', 0.25], ['middle', 0], ['ring', -0.23], ['pinky', -0.45]] as const;
  for (const [f, across] of rays) {
    const seg = BUCHHOLZ[f];
    let y = wristY - (CARPUS + seg[0]) * HL;
    for (let k = 1; k <= 3; k++) {
      bothJoints(joints, `${f}${k}`, [sx, y, across * hb]);
      y -= seg[k] * HL;
    }
  }
  // The thumb: from the carpus, forward and toward the palm (-x on the left hand), down and forward along its ray.
  const thumbDir: Vec3 = [-0.25, -0.85, 0.45];
  const tl = Math.hypot(...thumbDir);
  let thumb: Vec3 = [sx - 0.1 * hb, wristY - 0.08 * HL, 0.45 * hb];
  for (let k = 1; k <= 3; k++) {
    bothJoints(joints, `thumb${k}`, thumb);
    const len = BUCHHOLZ.thumb[k - 1] * HL;
    thumb = [thumb[0] + (thumbDir[0] / tl) * len, thumb[1] + (thumbDir[1] / tl) * len, thumb[2] + (thumbDir[2] / tl) * len];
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
  both(points, 'grip', [sx - 0.35 * hb, wristY - 0.5 * HL, 0]);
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
  both(points, 'olecranon', [sx, shoulderY - upper, -0.015 * H]);
  both(points, 'wrist', [sx, wristY, 0]);
  both(points, 'knuckle', joints.get('middle1.l')!);
  both(points, 'fingertip', [sx, wristY - HL, 0]);
  both(points, 'trochanter', [hx + 0.03 * H, m.legLength, 0]);
  both(points, 'patella', [hx, ankleY + shank, 0.025 * H]);
  both(points, 'malleolus', [hx + 0.012 * H, ankleY, 0]);
  both(points, 'heel', [hx, 0, FOOT.heel * FL]);
  both(points, 'ball', [hx, 0, FOOT.ball * FL]);
  both(points, 'toeTip', [hx, 0, FOOT.toeTip * FL]);
  return { joints, points };
}

function attach<N extends string>(table: Readonly<Record<N, JointName>>, points: Map<string, Vec3>, joints: Map<JointName, Vec3>): Record<N, Attachment> {
  const out = {} as Record<N, Attachment>;
  for (const name of Object.keys(table) as N[]) {
    const joint = table[name];
    const rest = points.get(name)!;
    const j = joints.get(joint)!;
    out[name] = Object.freeze({ joint, offset: [rest[0] - j[0], rest[1] - j[1], rest[2] - j[2]] as Vec3, rest });
  }
  return Object.freeze(out);
}

/** The rest skeleton for a body: rest local and world transforms, inverse binds, sockets and landmarks. */
export function rigFor(m: RigMeasurements): RigInstance {
  validate(m);
  const { joints, points } = restLayout(m);
  const n = JOINT_NAMES.length;
  const restLocal = new Float64Array(n * 12);
  const restWorld = new Float64Array(n * 12);
  const inverseBind = new Float64Array(n * 12);
  HUMANOID_RIG.joints.forEach((j, i) => {
    const p = joints.get(j.name)!;
    const q = j.parent === null ? [0, 0, 0] : joints.get(j.parent)!;
    affineCompose(restLocal, i * 12, QUAT_IDENTITY, [p[0] - q[0], p[1] - q[1], p[2] - q[2]]);
    affineCompose(restWorld, i * 12, QUAT_IDENTITY, p);
    affineInvert(inverseBind, i * 12, restWorld, i * 12);
  });
  return Object.freeze({
    rig: HUMANOID_RIG,
    measurements: Object.freeze(Object.fromEntries(RIG_KEYS.map((k) => [k, m[k]])) as unknown as RigMeasurements),
    restLocal,
    restWorld,
    inverseBind,
    sockets: attach(SOCKETS, points, joints),
    landmarks: attach(LANDMARKS, points, joints),
  });
}
