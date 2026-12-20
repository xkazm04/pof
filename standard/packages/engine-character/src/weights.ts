/**
 * The body's skin weights, generated with the geometry rather than found afterwards (round 12, section 3): each cage
 * vertex knows its ring, its place along its limb and its angle round it, so its weights come from the joints of
 * that place only. A distance-to-the-nearest-bone rule would let a hand pull a thigh or the chest pull an upper arm;
 * here a region's joints are named (`LABEL_JOINTS`) and nothing outside them can move it.
 *
 * Along a limb, consecutive joints blend over a window round the joint; the window's width and centre vary round the
 * circumference (wider on the bending side, where the crease would otherwise fold, narrower on the outside, where a
 * wide blend cuts the corner and loses volume). Twist is spread along a segment by ramping from a joint to its twist
 * joint (`upperarm.twist`, `forearm.twist`), so the skin turns gradually and the wrist turns with the hand. The weights
 * are then carried through the subdivision with the position stencils, smoothed locally on the fine mesh (within each
 * vertex's allowed joints) and cut to the four largest, quantised to bytes totalling 255.
 *
 * Every number below marked "design" is our choice, tuned against the deformation tests (elbow 140, knee 130, forearm
 * twist 90, shoulder raised 150) and the pictures; none is data.
 */
import { DEFORMING_JOINTS, JOINT_INDEX, type JointName, type RigInstance, type Vec3 } from '@pof-std/engine-motion';
import { LABELS, type Label } from './topology.ts';

/** Palette slots: `DEFORMING_JOINTS` (the rig's joints without the root). */
export const PALETTE_SIZE = DEFORMING_JOINTS.length;
const slot = (j: JointName): number => JOINT_INDEX[j] - 1;

const sided = (names: readonly string[], s: 'l' | 'r'): JointName[] => names.map((n) => n.replace('.s', `.${s}`) as JointName);
const LIMB = {
  shoulder: ['spine2', 'chest', 'clavicle.s', 'upperarm.s', 'upperarm.twist.s'],
  upperarm: ['chest', 'clavicle.s', 'upperarm.s', 'upperarm.twist.s', 'forearm.s'],
  elbow: ['upperarm.s', 'upperarm.twist.s', 'forearm.s', 'forearm.twist.s'],
  forearm: ['upperarm.twist.s', 'forearm.s', 'forearm.twist.s', 'hand.s'],
  thigh: ['pelvis', 'spine1', 'thigh.l', 'thigh.r', 'shin.s'],
  knee: ['thigh.s', 'shin.s', 'foot.s'],
  shin: ['thigh.s', 'shin.s', 'foot.s'],
  'placeholder-hand': ['forearm.twist.s', 'hand.s'],
  'placeholder-foot': ['shin.s', 'foot.s', 'toe.s'],
} as const;

/**
 * The joints allowed to move each region. Neighbouring regions share the joints of their border (the chest may feel
 * the upper arms at the armpits, the inner thigh the other thigh at the crotch), but no region reaches a far limb.
 */
const TABLE: Record<string, readonly JointName[]> = {
  pelvis: ['pelvis', 'spine1', 'spine2', 'thigh.l', 'thigh.r'],
  abdomen: ['pelvis', 'spine1', 'spine2', 'chest'],
  chest: ['spine1', 'spine2', 'chest', 'neck', 'clavicle.l', 'clavicle.r', 'upperarm.l', 'upperarm.r'],
  neck: ['spine2', 'chest', 'neck', 'head', 'clavicle.l', 'clavicle.r'],
  'placeholder-head': ['chest', 'neck', 'head'],
  ...Object.fromEntries((['l', 'r'] as const).flatMap((s) => Object.entries(LIMB).map(([k, v]) => [`${k}.${s}`, [...new Set(sided(v, s))]]))),
};
for (const l of LABELS) if (!TABLE[l]) throw new Error(`weights: no allowed joints for the label ${l}`);
export const LABEL_JOINTS = Object.freeze(TABLE) as Readonly<Record<Label, readonly JointName[]>>;

/** C1 step from 0 (x <= -1) to 1 (x >= 1). */
export function smoothstep(x: number): number {
  if (x <= -1) return 0;
  if (x >= 1) return 1;
  const t = (x + 1) / 2;
  return t * t * (3 - 2 * t);
}
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/** The crease profile's shape: its slope at the middle against at the ends (design, see `hingeBlend`). */
const CREASE_SHAPE = 5.5;

/**
 * A hinge's blend from the parent (0) to the child (1) at axial distance `x` from the joint, for a vertex `crease`
 * of the way round toward the bending side (1 on the crease, 0 from the hinge's axis round to the outside).
 *
 * Why the crease needs its own profile: under linear blend skinning a crease vertex at distance r from the hinge axis
 * folds over when the blend's slope exceeds |e(w)|^2 / (r sin(theta)), where e(w) = (1 - w) + w R is the blended
 * rotation of the bone's direction (its length drops to 0.34 at w = 0.5 for a 140 degree bend, 0.26 at 150). The
 * blend must therefore be slow where w is near 0.5 and may be steep near 0 and 1, which is the profile
 * 0.5 + tan(atan(A/2) s) / A over s in -1..1. Integrating the bound gives the shortest fold-free crease: about 2.3 r
 * long at 130 degrees, 2.4 r at 140, 2.6 r at 150. Measured on the three bodies: the knee at 1.8 r folds nothing to
 * 140 degrees (24 triangles at its 150 limit); the elbow at 1.5 r folds nothing to 145 (1.45 r is the smallest clean
 * in steps of 0.05; ruling R15); the hip (`thighShare`) at 2.2 r folds nothing to the thigh's 120 limit. Linear
 * blending still pulls every crease vertex toward the axis, so the crease loses most of its volume near the joint (the
 * elbow about 85 % within 1.5 r at 140); keeping it needs a helper joint the rig does not have yet (ruling R16).
 * The outside keeps a narrow smoothstep, so the kneecap and the point of the elbow keep their shape and volume.
 */
export function hingeBlend(x: number, crease: number, outerHalf: number, innerHalf: number): number {
  const outer = smoothstep(x / outerHalf);
  const s = Math.min(1, Math.max(-1, x / innerHalf));
  const inner = 0.5 + Math.tan(Math.atan(CREASE_SHAPE / 2) * s) / CREASE_SHAPE;
  return outer + (inner - outer) * clamp01(crease);
}

/** Where the cage vertex sits, as `body.ts` placed it: what the weight rules read. */
export interface WeightSite {
  /** The rest position mirrored to the left (x >= 0) for a right-side vertex. */
  readonly p: Vec3;
  readonly side: 'l' | 'r';
  readonly ring: string;
  readonly index: number;
  /** For a limb ring, the angle round the bone in degrees (arm: from the lateral side toward the front; leg and foot: from the front toward the lateral side). */
  readonly angle: number;
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / l, a[1] / l, a[2] / l];
};
const D = Math.PI / 180;

/**
 * How far the skin lies from the hinge axis on the bending side, as the body generator built it: in front of the elbow
 * and behind the knee (the largest such radius over the blend, the calf's). The crease profiles scale with them.
 */
export interface Creases {
  readonly elbow: number;
  readonly knee: number;
  /** In front of the hip: the groin's distance from the hip's flexion (lateral) axis. */
  readonly hip: number;
}

/** Rest positions and frames of the left-side joints the rules read. */
function skeleton(rig: RigInstance, creases: Creases) {
  const at = (j: JointName): Vec3 => {
    const o = JOINT_INDEX[j] * 12;
    return [rig.restWorld[o + 9], rig.restWorld[o + 10], rig.restWorld[o + 11]];
  };
  const down = (j: JointName): Vec3 => {
    const o = JOINT_INDEX[j] * 12;
    return [-rig.restWorld[o + 3], -rig.restWorld[o + 4], -rig.restWorld[o + 5]];
  };
  const S = at('upperarm.l');
  const E = at('forearm.l');
  const W = at('hand.l');
  const du = down('upperarm.l');
  const df = down('forearm.l');
  return {
    H: rig.measurements.height,
    S, E, W, du, df, de: unit([du[0] + df[0], du[1] + df[1], du[2] + df[2]]),
    Lu: Math.hypot(...sub(E, S)), Lf: Math.hypot(...sub(W, E)),
    elbowCrease: creases.elbow, kneeCrease: creases.knee, hipCrease: creases.hip,
    K: at('shin.l'), A: at('foot.l'), hip: at('thigh.l'),
    y: {
      pelvis: at('pelvis')[1], spine1: at('spine1')[1], spine2: at('spine2')[1], chest: at('chest')[1], neck: at('neck')[1], head: at('head')[1],
    },
  };
}
type Skeleton = ReturnType<typeof skeleton>;

/** A sparse weight set: joint name to weight. */
type W = Map<JointName, number>;
const addTo = (w: W, j: JointName, v: number): void => {
  if (v > 0) w.set(j, (w.get(j) ?? 0) + v);
};
const scaleInto = (into: W, from: W, k: number): void => {
  for (const [j, v] of from) addTo(into, j, v * k);
};

/** The trunk by height: each joint owns its segment, neighbours cross-fade linearly between the levels below (design). */
function spine(k: Skeleton, y: number): W {
  const H = k.H;
  const levels: [number, JointName][] = [
    [k.y.pelvis + 0.01 * H, 'pelvis'],
    [(k.y.spine1 + k.y.spine2) / 2, 'spine1'],
    [(k.y.spine2 + k.y.chest) / 2, 'spine2'],
    [k.y.chest + 0.03 * H, 'chest'],
    [k.y.neck - 0.006 * H, 'chest'],
    [k.y.neck + 0.03 * H, 'neck'],
    [k.y.head - 0.025 * H, 'neck'],
    [k.y.head + 0.01 * H, 'head'],
  ];
  const w: W = new Map();
  if (y <= levels[0][0]) w.set(levels[0][1], 1);
  else if (y >= levels[levels.length - 1][0]) w.set(levels[levels.length - 1][1], 1);
  else {
    for (let i = 0; i + 1 < levels.length; i++) {
      const [y0, a] = levels[i];
      const [y1, b] = levels[i + 1];
      if (y < y0 || y > y1) continue;
      const t = (y - y0) / (y1 - y0);
      addTo(w, a, 1 - t);
      addTo(w, b, t);
      break;
    }
  }
  return w;
}

/**
 * The shoulder girdle on the torso: per ring and left column, the share of the clavicle and of the upper arm (design).
 * The rest of the vertex follows the spine. The clavicle carries the acromion, the trapezius and the top of the
 * scapula, so raising it raises the shoulder; the upper arm reaches into the armpit's walls, and over the front fold
 * (the pectoral's edge, columns 2-6 of t4-t6) far enough down the chest that a forward raise spreads its crease.
 */
const GIRDLE: Readonly<Record<string, Readonly<Record<number, readonly [number, number]>>>> = {
  t4: { 2: [0, 0.04], 3: [0, 0.1], 4: [0, 0.28], 5: [0, 0.28], 6: [0, 0.2], 7: [0, 0.1], 8: [0, 0.06] },
  t5: { 2: [0.03, 0.08], 3: [0.05, 0.25], 4: [0.12, 0.55], 5: [0.08, 0.62], 6: [0.1, 0.55], 7: [0.15, 0.4], 8: [0.2, 0.3], 9: [0.1, 0.08] },
  t6: { 1: [0.1, 0], 2: [0.25, 0.05], 3: [0.4, 0.2], 4: [0.45, 0.35], 8: [0.5, 0.3], 9: [0.4, 0.08], 10: [0.25, 0], 11: [0.1, 0] },
  t7: { 1: [0.35, 0], 2: [0.6, 0], 3: [0.75, 0.05], 4: [0.7, 0.2], 5: [0.7, 0.25], 6: [0.7, 0.25], 7: [0.7, 0.25], 8: [0.7, 0.2], 9: [0.6, 0], 10: [0.45, 0], 11: [0.25, 0] },
  t7b: { 2: [0.2, 0], 3: [0.35, 0], 4: [0.45, 0], 5: [0.45, 0], 6: [0.45, 0], 7: [0.45, 0], 8: [0.45, 0], 9: [0.35, 0], 10: [0.2, 0] },
  t8: { 4: [0.1, 0], 5: [0.1, 0], 6: [0.1, 0], 7: [0.1, 0], 8: [0.1, 0] },
};

/**
 * The thigh's share at the hip, against the pelvis, for a point `angle` degrees round from the front (0 front, 90 the
 * side, 180 behind; the trunk's columns and the leg's rings measure it alike). The hip flexes about its lateral axis,
 * so the groin in front is its crease: there the share follows the crease profile (`hingeBlend`) over 2.2 times the
 * groin's distance from that axis, centred 9 cm below the joint (at the thigh's first ring, so the lower belly takes
 * only a small share); behind, the buttock stretches over a flexing thigh and takes a 9 cm half-window (design, tuned
 * so one thigh flexing to its 120 limit, and both thighs in the crouching fixture, fold nothing). The crotch chain and
 * the midline split the share between the thighs (`ownThigh`).
 */
function thighShare(k: Skeleton, p: Vec3, angle: number): number {
  const scale = k.H / 1.72;
  const below = k.hip[1] - p[1] - 0.09 * scale;
  return hingeBlend(below, Math.max(0, Math.cos(angle * D)), 0.09 * scale, 2.2 * k.hipCrease);
}

/**
 * How much of a hip-share vertex's thigh share goes to its own side's thigh, the rest to the other: half on the
 * midline, all of it from the hip joint's distance outward, linear between. A vertex beside the crotch then moves with
 * its own thigh by about as much as its midline neighbour does, so one thigh flexing alone opens no step there.
 */
function ownThigh(k: Skeleton, p: Vec3): number {
  return Math.min(1, 0.5 + Math.abs(p[0]) / (2 * k.hip[0]));
}

function torsoWeights(k: Skeleton, site: WeightSite): W {
  const ring = site.ring.slice('torso:'.length);
  const col = site.index > 12 ? 24 - site.index : site.index;
  const s = site.side;
  const w = spine(k, site.p[1]);
  const out: W = new Map();
  // The hips follow the thighs (thighShare): the groin by the crease profile, the buttock by a narrower window.
  if (ring === 't0' || ring === 't1') {
    const phi = (360 * col) / 24;
    const share = thighShare(k, site.p, phi);
    // Across the front and back the share passes from one thigh to the other by the distance from the midline (half
    // each on it), so neither the midline nor its neighbours step.
    const own = ownThigh(k, site.p);
    scaleInto(out, w, 1 - share);
    addTo(out, `thigh.${s}`, share * own);
    addTo(out, `thigh.${s === 'l' ? 'r' : 'l'}`, share * (1 - own));
    return out;
  }
  const g = GIRDLE[ring]?.[col];
  if (!g) return w;
  scaleInto(out, w, 1 - g[0] - g[1]);
  addTo(out, `clavicle.${s}`, g[0]);
  addTo(out, `upperarm.${s}`, g[1]);
  return out;
}

/** The arm chain from the shoulder patch to the hand (design windows; see the module comment). */
function armWeights(k: Skeleton, site: WeightSite): W {
  const s = site.side;
  const ring = site.ring.split(':')[1];
  const psi = site.angle * D;
  const p = site.p;
  const H = k.H;
  const tu = dot(sub(p, k.S), k.du) / k.Lu;
  const se = dot(sub(p, k.E), k.de);
  const sf = dot(sub(p, k.E), k.df);
  const sw = dot(sub(p, k.W), k.df);
  // Shoulder: the share of the arm chain; the rest stays with the clavicle (on top) and the chest (in the armpit). It
  // ramps slowly over the top (0.22, 0.38, 0.66 at d0, d1, d2), the side a raised arm compresses, so the deltoid's cap
  // does not fold with the arm at 150 degrees even without the clavicle; faster under the arm; a little slower in front,
  // where a forward raise compresses the armpit's front fold (with the GIRDLE's front-fold shares, clean to 50 degrees
  // forward and at most 3 folded triangles to 90: the rest needs a helper joint).
  const medial = (1 - Math.cos(psi)) / 2;
  const bs = ring === 'd0' ? 0.22 + 0.33 * medial - 0.08 * Math.max(0, Math.sin(psi)) : ring === 'd1' ? 0.38 + 0.39 * medial - 0.05 * Math.max(0, Math.sin(psi)) : ring === 'd2' ? 0.66 + 0.32 * medial : 1;
  const ru = clamp01((tu - 0.3) / 0.5);
  // The elbow: a 3.5 cm half-window outside (scaled with the body), the crease profile in front (the inner crease,
  // where elbow flexion folds the skin), its radius the elbow's front radius; 1.5 r is clean to 145 (see hingeBlend).
  const be = hingeBlend(se, Math.max(0, Math.sin(psi)), 0.035 * (H / 1.72), 1.5 * k.elbowCrease);
  // The forearm's twist, spread linearly along the bone from the elbow's last bend ring (e3, 4 cm past the joint)
  // to the wrist ring (w, 0.95 of the forearm), so each ring turns by its share of forearm.twist's rotation.
  const rf = clamp01((sf - 0.04 * (H / 1.72)) / (0.95 * k.Lf - 0.04 * (H / 1.72)));
  const bw = ring.startsWith('p') || site.ring.endsWith(':cap') ? 1 : smoothstep((sw + 0.005 * (H / 1.72)) / (0.025 * (H / 1.72)));
  const w: W = new Map();
  addTo(w, `clavicle.${s}`, (1 - bs) * (1 + Math.cos(psi)) / 2);
  addTo(w, 'chest', (1 - bs) * medial);
  addTo(w, `upperarm.${s}`, bs * (1 - be) * (1 - ru));
  addTo(w, `upperarm.twist.${s}`, bs * (1 - be) * ru);
  addTo(w, `forearm.${s}`, bs * be * (1 - bw) * (1 - rf));
  addTo(w, `forearm.twist.${s}`, bs * be * (1 - bw) * rf);
  addTo(w, `hand.${s}`, bs * be * bw);
  return w;
}

/** The leg chain from the hip patch to the foot (design windows). */
function legWeights(k: Skeleton, site: WeightSite): W {
  const s = site.side;
  const ring = site.ring.split(':')[1];
  const th = site.angle * D;
  const p = site.p;
  const H = k.H;
  const hipPart = 1 - thighShare(k, p, site.angle);
  const own = ring === 'u1' ? ownThigh(k, p) : 1;
  const sk = k.K[1] - p[1];
  // The knee: a 5 cm half-window in front (the kneecap), the crease profile behind, its radius the calf's.
  const bk = hingeBlend(sk, Math.max(0, -Math.cos(th)), 0.05 * (H / 1.72), 1.8 * k.kneeCrease);
  const ba = foot(ring, site, k);
  const w: W = new Map();
  addTo(w, 'pelvis', hipPart);
  addTo(w, `thigh.${s}`, (1 - hipPart) * (1 - bk) * own);
  addTo(w, `thigh.${s === 'l' ? 'r' : 'l'}`, (1 - hipPart) * (1 - bk) * (1 - own));
  addTo(w, `shin.${s}`, (1 - hipPart) * bk * (1 - ba.foot));
  addTo(w, `foot.${s}`, (1 - hipPart) * bk * ba.foot * (1 - ba.toe));
  addTo(w, `toe.${s}`, (1 - hipPart) * bk * ba.foot * ba.toe);
  return w;
}

/** The ankle's and the toes' shares, by ring (design). */
function foot(ring: string, site: WeightSite, k: Skeleton): { foot: number; toe: number } {
  const byRing: Record<string, number> = { a1: 0, a2: 0.06, f1: 0.55, f2: 0.92, f3: 1, f4: 1, f5: 1, cap: 1 };
  const f = byRing[ring] ?? 0;
  // Toes: past the ball (the toe joint), by distance forward of it.
  const toe = ring === 'f5' ? 0.3 : ring === 'cap' ? smoothstep((site.p[2] - (k.A[2] + 0.12 * (k.H / 1.72))) / (0.04 * (k.H / 1.72))) : 0;
  return { foot: f, toe };
}

/** The cage's weights, `PALETTE_SIZE` per vertex (dense), summing to 1. */
export function cageWeights(rig: RigInstance, sites: readonly WeightSite[], creases: Creases): Float64Array {
  const k = skeleton(rig, creases);
  const out = new Float64Array(sites.length * PALETTE_SIZE);
  sites.forEach((site, v) => {
    const part = site.ring.split(':')[0].replace(/\.(l|r)$/, '');
    let w: W;
    if (part === 'torso') w = torsoWeights(k, site);
    else if (site.ring === 'crotch') {
      // The crotch chain (front, bottom, back) follows each thigh by 0.6 of the hip rule (the front by the groin's
      // crease profile, the back by the buttock's window, the bottom as the hip's side), up to half the vertex each.
      // The thighs meet here, so the crotch must sit between two cases: one thigh flexing alone moves it by 0.6 of
      // the share, both together by 1.2. From 0.5 to 0.7 both cases fold nothing to 120 degrees on every body (0.8
      // folds the apprentice's two thighs at 120); 0.6 is the middle (design).
      w = new Map();
      const each = Math.min(0.5, 0.6 * thighShare(k, site.p, [0, 90, 180][site.index]));
      w.set('pelvis', 1 - 2 * each);
      w.set('thigh.l', each);
      w.set('thigh.r', each);
    } else if (part === 'arm' || part === 'hand') w = armWeights(k, site);
    else if (part === 'leg' || part === 'foot') w = legWeights(k, site);
    else if (part === 'head') {
      w = new Map();
      const neck = site.ring === 'head:h1' ? 0.25 : 0;
      addTo(w, 'neck', neck);
      addTo(w, 'head', 1 - neck);
    } else throw new Error(`weights: no rule for ${site.ring}`);
    let total = 0;
    for (const x of w.values()) total += x;
    for (const [j, x] of w) out[v * PALETTE_SIZE + slot(j)] = x / total;
  });
  return out;
}

/**
 * The fine mesh's weights as bytes: `iterations` passes of local smoothing (each vertex moves `lambda` of the way to
 * its neighbours' mean, keeping only its region's joints), then the four largest, quantised to total 255 by largest
 * remainder.
 */
export function finishWeights(
  dense: Float64Array,
  labels: Uint8Array,
  neighbourStart: Uint32Array,
  neighbours: Uint32Array,
  options: { iterations: number; lambda: number },
): { joints: Uint8Array; weights: Uint8Array } {
  const V = labels.length;
  const P = PALETTE_SIZE;
  const allowed = LABELS.map((l) => {
    const mask = new Uint8Array(P);
    for (const j of LABEL_JOINTS[l]) mask[slot(j)] = 1;
    return mask;
  });
  let cur = dense.slice();
  const restrict = (w: Float64Array, v: number): void => {
    const mask = allowed[labels[v]];
    let total = 0;
    for (let j = 0; j < P; j++) {
      if (!mask[j]) w[v * P + j] = 0;
      total += w[v * P + j];
    }
    if (!(total > 0)) throw new Error(`weights: vertex ${v} (${LABELS[labels[v]]}) has no weight on its allowed joints`);
    for (let j = 0; j < P; j++) w[v * P + j] /= total;
  };
  for (let v = 0; v < V; v++) restrict(cur, v);
  for (let it = 0; it < options.iterations; it++) {
    const next = new Float64Array(cur.length);
    for (let v = 0; v < V; v++) {
      const n = neighbourStart[v + 1] - neighbourStart[v];
      for (let j = 0; j < P; j++) {
        let mean = 0;
        for (let e = neighbourStart[v]; e < neighbourStart[v + 1]; e++) mean += cur[neighbours[e] * P + j];
        next[v * P + j] = (1 - options.lambda) * cur[v * P + j] + (options.lambda * mean) / n;
      }
      restrict(next, v);
    }
    cur = next;
  }
  const joints = new Uint8Array(V * 4);
  const weights = new Uint8Array(V * 4);
  for (let v = 0; v < V; v++) {
    const top = Array.from({ length: P }, (_, j) => [j, cur[v * P + j]] as const)
      .filter(([, x]) => x > 0)
      .sort((a, b) => b[1] - a[1] || a[0] - b[0])
      .slice(0, 4);
    const total = top.reduce((s, [, x]) => s + x, 0);
    const exact = top.map(([j, x]) => [j, (x / total) * 255] as const);
    const q = exact.map(([j, x]) => [j, Math.floor(x), x - Math.floor(x)] as [number, number, number]);
    let left = 255 - q.reduce((s, [, x]) => s + x, 0);
    for (const e of [...q].sort((a, b) => b[2] - a[2] || a[0] - b[0])) {
      if (left <= 0) break;
      e[1]++;
      left--;
    }
    const kept = q.filter(([, x]) => x > 0).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    kept.forEach(([j, x], i) => {
      joints[v * 4 + i] = j;
      weights[v * 4 + i] = x;
    });
  }
  return { joints, weights };
}
