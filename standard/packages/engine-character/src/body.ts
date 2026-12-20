/**
 * The bare body: `buildBody(measurements, rig)` places the fixed cage (topology.ts) from the skeleton's landmarks and
 * the body's girths, subdivides it once (Catmull-Clark), generates the weights with it and returns the skinned mesh in
 * the rest (A-) pose. The head, the hands and the feet are placeholders (simple closures on the declared openings) that
 * Tasks 7 and 8 replace.
 *
 * Order (round 12, section 3): landmarks first (joint positions and frames from `rigFor`), then the rings of the
 * torso, the arms and the legs, the designed patches (the shoulder girdle ring over clavicle and acromion, the armpit,
 * the hip 16-gons and the crotch), the extra bend rings at the shoulder, elbow and knee, one smoothing subdivision that
 * carries labels and weights, and the weights' local smoothing and normalisation to four.
 *
 * Every length is a fraction of the stature, of a girth or of a skeletal measurement, so a body scaled by k is the same
 * mesh scaled by k. Ratios marked "design" are our choice for a plausible stylised figure; the girths are the body's
 * own (chest, waist and hip are fitted on the subdivided surface to within a fraction of a percent, as a tape would
 * read them); the limb girths, which the measurements do not give, are design fractions of the chest and hip girths.
 * Only the left side and the midline are computed; the right side is its exact mirror.
 */
import { JOINT_INDEX, type Attachment, type JointName, type LandmarkName, type RigInstance, type SocketName, type Vec3 } from '@pof-std/engine-motion';
import type { BodyMeasurements } from './measurements.ts';
import type { SkinnedMesh } from './skinnedMesh.ts';
import { subdivide } from './subdivide.ts';
import { ARM_SIDES, BODY_TOPOLOGY, GROUP_NAMES, LABELS, LEG_SIDES, TORSO_SIDES, type Cap } from './topology.ts';
import { PALETTE_SIZE, cageWeights, finishWeights, type WeightSite } from './weights.ts';

const D = Math.PI / 180;
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const unit = (a: Vec3): Vec3 => mul(a, 1 / Math.hypot(a[0], a[1], a[2]));
const mirrorX = (p: Vec3): Vec3 => [p[0] === 0 ? 0 : -p[0], p[1], p[2]];
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
/** The superellipse's signed power: exponent 2 is an ellipse, larger is boxier. */
const sp = (t: number, n: number): number => Math.sign(t) * Math.abs(t) ** (2 / n);
const bump = (phi: number, centre: number, width: number): number => Math.exp(-(((phi - centre) / width) ** 2));

/* ------------------------------------------------------------------------------------------------ landmarks */

interface Frame {
  readonly o: Vec3;
  readonly x: Vec3;
  readonly y: Vec3;
  readonly z: Vec3;
}

/** What the rings are built from: the skeleton's rest landmarks and the body's measurements. */
interface Dims {
  readonly m: BodyMeasurements;
  readonly rig: RigInstance;
  readonly H: number;
  /** Belly index: 0 for a waist well under the chest (the apprentice), 1 for a waist near it (the miller). */
  readonly beta: number;
  readonly hh: number;
  readonly chinY: number;
  readonly frame: (j: JointName) => Frame;
  readonly at: (j: JointName) => Vec3;
  readonly lm: (n: LandmarkName) => Vec3;
}

function dims(m: BodyMeasurements, rig: RigInstance): Dims {
  const frame = (j: JointName): Frame => {
    const o = JOINT_INDEX[j] * 12;
    const w = rig.restWorld;
    return { o: [w[o + 9], w[o + 10], w[o + 11]], x: [w[o], w[o + 1], w[o + 2]], y: [w[o + 3], w[o + 4], w[o + 5]], z: [w[o + 6], w[o + 7], w[o + 8]] };
  };
  const lm = (n: LandmarkName): Vec3 => [...rig.landmarks[n].rest] as Vec3;
  const crown = lm('crown');
  const chin = lm('chin');
  return {
    m, rig, H: m.height,
    beta: clamp01((m.waistGirth / m.chestGirth - 0.84) / 0.14),
    hh: crown[1] - chin[1],
    chinY: chin[1],
    frame, at: (j) => frame(j).o, lm,
  };
}

/** The heights the chest, waist and hip girths are measured at (the levels of the rings `t4`, `t2` and `t0`). */
export function girthLevels(rig: RigInstance): { chest: number; waist: number; hip: number } {
  const H = rig.measurements.height;
  const y = (j: JointName): number => rig.restWorld[JOINT_INDEX[j] * 12 + 10];
  return { chest: y('upperarm.l') - 0.072 * H, waist: y('spine1') + 0.007 * H, hip: y('thigh.l') - 0.006 * H };
}

/* ------------------------------------------------------------------------------------------------ torso */

/**
 * Girths the measurements do not give, as design fractions: the upper arm 0.31 and the forearm 0.275 of the chest's
 * girth, the wrist 1.75 hand breadths, the neck 0.36 of the chest's plus 3.5 cm (0.42 m for the miller, 0.35 m for the
 * apprentice).
 */
const GIRTH = { upperArm: 0.31, forearm: 0.275, wrist: 1.75, neck: [0.36, 0.035] } as const;
const radiusOf = (girth: number): number => girth / (2 * Math.PI);

/** A horizontal (or tilted) superellipse section round the trunk: half-width `a`, front depth `f`, back depth `b`. */
interface Section {
  y: number;
  a: number;
  f: number;
  b: number;
  cz: number;
  n: number;
  /** Added to y times cos(phi): negative puts the front lower than the back. */
  tilt: number;
}
const section = (y: number, a: number, f: number, b: number, n: number, cz = 0, tilt = 0): Section => ({ y, a, f, b, cz, n, tilt });

function sectionPoint(s: Section, phiDeg: number): Vec3 {
  const si = Math.sin(phiDeg * D);
  const co = Math.cos(phiDeg * D);
  return [s.a * sp(si, s.n), s.y + s.tilt * co, s.cz + (co >= 0 ? s.f : s.b) * sp(co, s.n)];
}

/** The perimeter of a section with half-width 1 and the given depth ratios. */
function unitPerimeter(fa: number, ba: number, n: number): number {
  const s = section(0, 1, fa, ba, n);
  let per = 0;
  let prev = sectionPoint(s, 0);
  for (let i = 1; i <= 720; i++) {
    const p = sectionPoint(s, i / 2);
    per += Math.hypot(p[0] - prev[0], p[2] - prev[2]);
    prev = p;
  }
  return per;
}
const sectionForGirth = (y: number, girth: number, fa: number, ba: number, n: number): Section => {
  const a = girth / unitPerimeter(fa, ba, n);
  return section(y, a, fa * a, ba * a, n);
};

/** How much each fitted girth's section is scaled so the subdivided surface measures the girth. */
interface Fit {
  hip: number;
  waist: number;
  chest: number;
}

/** The trunk's sections `t0`-`t6` (design shapes; girths from the measurements, scaled by the fit). */
function trunkSections(d: Dims, fit: Fit): Record<'t0' | 't1' | 't2' | 't3' | 't4' | 't5' | 't6', Section> {
  const { m, H, beta } = d;
  const lv = girthLevels(d.rig);
  const shoulderY = d.at('upperarm.l')[1];
  // Depth ratios (front and back depth over half-width) give the profile: buttocks behind the hips, the lumbar curve
  // (the back nearest the spine at the waist), a belly in front for a heavy waist, a deep barrel chest.
  const t0 = sectionForGirth(lv.hip, m.hipGirth * fit.hip, 0.56 + 0.08 * beta, 0.86, 2.2);
  const t1 = sectionForGirth(d.at('pelvis')[1] + 0.012 * H, lerp(m.hipGirth * fit.hip, m.waistGirth * fit.waist, 0.6), 0.66 + 0.24 * beta, 0.66, 2.2);
  const t2 = sectionForGirth(lv.waist, m.waistGirth * fit.waist, 0.9 + 0.14 * beta, 0.52 + 0.06 * beta, 2.1);
  const t3 = sectionForGirth(d.at('spine2')[1], lerp(m.waistGirth * fit.waist, m.chestGirth * fit.chest, 0.55), 0.84 + 0.08 * beta, 0.64 + 0.05 * beta, 2.2);
  const t4 = sectionForGirth(lv.chest, m.chestGirth * fit.chest, 0.8 + 0.06 * beta, 0.7 + 0.06 * beta, 2.3);
  const t5 = section(shoulderY - 0.042 * H, 0.95 * t4.a, 0.93 * t4.f, t4.b, 2.3);
  const t6 = section(shoulderY + 0.004 * H, 0.84 * t4.a, 0.78 * t4.f, 0.95 * t4.b, 2.4);
  return { t0, t1, t2, t3, t4, t5, t6 };
}

/** Column j's angle round the trunk, degrees from the front toward the figure's left. */
const columnAngle = (j: number): number => (360 * j) / TORSO_SIDES;

/** Fills a 24-column ring from its left half and midline (columns 0-12), mirrored. */
function mirrored24(left: (j: number) => Vec3): Vec3[] {
  const half = Array.from({ length: 13 }, (_, j) => {
    const p = left(j);
    return j === 0 || j === 12 ? ([0, p[1], p[2]] as Vec3) : p;
  });
  return Array.from({ length: TORSO_SIDES }, (_, j) => (j <= 12 ? half[j] : mirrorX(half[TORSO_SIDES - j])));
}

/** The torso's rings, the shoulder girdle and the neck. */
function torsoRings(d: Dims, fit: Fit): Map<string, Vec3[]> {
  const { H, hh, chinY } = d;
  const sec = trunkSections(d, fit);
  const out = new Map<string, Vec3[]>();
  const shoulder = d.at('upperarm.l');
  const sx = shoulder[0];
  const ua = radiusOf(GIRTH.upperArm * d.m.chestGirth);

  /** A section ring with the trunk's surface features (design): buttocks and cleft, spine groove, scapulae. */
  const trunk = (name: keyof typeof sec): Vec3[] =>
    mirrored24((j) => {
      const s = sec[name];
      const phi = columnAngle(j);
      const p = sectionPoint(s, phi);
      if (name === 't0') p[2] += s.b * (-0.08 * bump(phi, 145, 30) + 0.06 * bump(phi, 180, 12));
      else p[2] += s.b * 0.03 * bump(phi, 180, 14);
      if (name === 't5' || name === 't6') p[2] -= s.b * 0.04 * bump(phi, 140, 25);
      if (name === 't4') p[2] -= s.f * 0.02 * bump(phi, 0, 12);
      return p;
    });
  for (const name of ['t0', 't1', 't2', 't3', 't4'] as const) out.set(`torso:${name}`, trunk(name));

  // The armpit (t5, columns 4-8 of the hole's lower edge): the apex tucked in under the shoulder, the front and back
  // walls between it and the axillary folds (design).
  const t5 = trunk('t5');
  const s5 = sec.t5;
  const fix5 = (j: number, p: Vec3): void => {
    t5[j] = p;
    t5[TORSO_SIDES - j] = mirrorX(p);
  };
  fix5(6, [Math.min(0.84 * s5.a, sx - 0.2 * ua), s5.y + 0.012 * H, 0]);
  fix5(5, [0.9 * s5.a, s5.y + 0.006 * H, 0.42 * s5.f]);
  fix5(7, [0.92 * s5.a, s5.y + 0.006 * H, -0.42 * s5.b]);
  // The axillary folds (the pectoral's and the latissimus's edges) lifted toward the arm and drawn in toward its depth.
  fix5(4, [1.03 * t5[4][0], s5.y + 0.006 * H, 0.8 * t5[4][2]]);
  fix5(8, [1.03 * t5[8][0], s5.y + 0.006 * H, 0.82 * t5[8][2]]);
  out.set('torso:t5', t5);

  // t6 (beside the hole): the front and back of the shoulder at the joint's height, out at the joint.
  const t6 = trunk('t6');
  const s6 = sec.t6;
  const fix6 = (j: number, p: Vec3): void => {
    t6[j] = p;
    t6[TORSO_SIDES - j] = mirrorX(p);
  };
  fix6(4, [0.97 * sx, s6.y, 0.5 * s6.f]);
  fix6(8, [0.97 * sx, s6.y, -0.5 * s6.b]);
  fix6(3, [Math.max(t6[3][0], 0.78 * sx), s6.y, t6[3][2]]);
  fix6(9, [Math.max(t6[9][0], 0.78 * sx), s6.y, t6[9][2]]);
  out.set('torso:t6', t6);

  // t7: the shoulder girdle line. Over the sternal notch, along the clavicle (its medial part bowed forward), over the
  // acromion, back along the scapular spine to the upper back (design offsets from the rig's landmarks).
  const sc = d.at('clavicle.l');
  const acr = d.lm('acromion.l');
  const notch: Vec3 = [0, sc[1] + 0.006 * H, sc[2] - 0.006 * H];
  const backMid: Vec3 = [0, sc[1] - 0.004 * H, -0.96 * s6.b];
  // The clavicle's skin line: from its forward-bowed medial head back to the acromion, its depth falling steadily.
  const clav = (s: number, up: number): Vec3 => {
    const p = lerp3(sc, acr, s);
    return [p[0], p[1] + up * H, sc[2] * (1 - s) ** 0.8 + 0.018 * H * s + 0.008 * H * (1 - s)];
  };
  const scap = (s: number, back: number): Vec3 => add(lerp3(acr, backMid, s), [0, 0.004 * H * (1 - s), -back * H]);
  const t7Left: Vec3[] = [
    notch,
    clav(0.15, 0.008),
    clav(0.45, 0.006),
    clav(0.75, 0.005),
    add(acr, [-0.004 * H, 0.002 * H, 0.018 * H]),
    add(acr, [0.004 * H, 0.006 * H, 0.009 * H]),
    add(acr, [0.006 * H, 0.008 * H, 0]),
    add(acr, [0.004 * H, 0.006 * H, -0.012 * H]),
    add(acr, [-0.006 * H, 0, -0.026 * H]),
    scap(0.35, 0.012),
    scap(0.62, 0.01),
    scap(0.85, 0.006),
    backMid,
  ];
  out.set('torso:t7', mirrored24((j) => t7Left[j]));

  // The neck: girth a design fraction of the chest's; leaning forward a little; the base flares into the trapezius.
  const neckY = d.at('neck')[1];
  const headY = d.at('head')[1];
  const rn = radiusOf(GIRTH.neck[0] * d.m.chestGirth + GIRTH.neck[1] * d.H / 1.72);
  const t8 = section(neckY + 0.014 * H, 1.12 * rn, 1.0 * rn, 1.05 * rn, 2.2, 0, -0.008 * H);
  const n1 = section(neckY + 0.032 * H, 0.98 * rn, 0.95 * rn, 1.0 * rn, 2.1, 0.0046 * H, -0.008 * H);
  const n2Front = chinY + 0.012 * H;
  const n2Back = headY - 0.005 * H;
  const n2 = section((n2Front + n2Back) / 2, 0.97 * rn, 1.0 * rn, 1.0 * rn, 2.1, 0.007 * H, (n2Front - n2Back) / 2);
  // The neck base rises at the sides, where the trapezius climbs the neck.
  const t8Ring = mirrored24((j) => add(sectionPoint(t8, columnAngle(j)), [0, 0.008 * H * Math.sin(columnAngle(j) * D) ** 2, 0]));
  out.set('torso:t8', t8Ring);
  out.set('torso:n1', mirrored24((j) => sectionPoint(n1, columnAngle(j))));
  out.set('torso:n2', mirrored24((j) => sectionPoint(n2, columnAngle(j))));
  // t7b: the trapezius between the girdle line and the neck base, convex over the shoulders, fuller over the back.
  const t7 = out.get('torso:t7')!;
  out.set('torso:t7b', mirrored24((j) => {
    const phi = columnAngle(j);
    const s = Math.sin(phi * D);
    const c = Math.cos(phi * D);
    const p = lerp3(t7[j], t8Ring[j], 0.45);
    return [p[0], p[1] + 0.02 * H * s * s, p[2] - (c < 0 ? 0.012 * H * c * c : 0)];
  }));

  // The head placeholder: four tilted sections (jaw line, cheekbones, forehead, top) closed by the grid cap.
  const hs = (fy: number, a: number, f: number, b: number, cz: number, tilt: number): Section =>
    section(chinY + fy * hh, a * hh, f * hh, b * hh, 2.2, cz * hh, tilt * hh);
  const heads: [string, Section][] = [
    ['h1', hs(0.225, 0.27, 0.4, 0.3, 0.04, -0.195)],
    ['h2', hs(0.52, 0.35, 0.42, 0.44, 0, -0.02)],
    ['h3', hs(0.76, 0.34, 0.36, 0.44, -0.01, 0)],
    ['h4', hs(0.92, 0.24, 0.25, 0.32, -0.03, 0)],
  ];
  for (const [name, s] of heads) out.set(`head:${name}`, mirrored24((j) => sectionPoint(s, columnAngle(j))));
  return out;
}

/* ------------------------------------------------------------------------------------------------ limbs */

/**
 * One point of a limb ring: angle `deg` round the bone from `u` toward `v`, with radii per quarter (`ru` toward u,
 * `rv` toward v, `rnu` toward -u, `rnv` toward -v).
 */
function limbPoint(c: Vec3, u: Vec3, v: Vec3, deg: number, ru: number, rv: number, rnu: number, rnv: number, n = 2.2): Vec3 {
  const cu = Math.cos(deg * D);
  const sv = Math.sin(deg * D);
  return add(c, add(mul(u, (cu >= 0 ? ru : rnu) * sp(cu, n)), mul(v, (sv >= 0 ? rv : rnv) * sp(sv, n))));
}
const ARM_ANGLES = Array.from({ length: ARM_SIDES }, (_, k) => (360 * k) / ARM_SIDES);

/**
 * The left arm and hand. Angles from the lateral side (the top in the A-pose) toward the front. `hole` is the shoulder
 * patch's edge on the torso, in the same order, which the first ring `d0` bridges to the deltoid ring `d1`.
 */
function armRings(d: Dims, hole: readonly Vec3[]): Map<string, Vec3[]> {
  const { m, H } = d;
  const out = new Map<string, Vec3[]>();
  const fu = d.frame('upperarm.l');
  const ff = d.frame('forearm.l');
  const S = fu.o;
  const E = ff.o;
  const W = d.at('hand.l');
  const du = mul(fu.y, -1);
  const df = mul(ff.y, -1);
  const Lu = Math.hypot(...sub(E, S));
  const Lf = Math.hypot(...sub(W, E));
  const k = H / 1.72;
  const ra = radiusOf(GIRTH.upperArm * m.chestGirth);
  const rfa = radiusOf(GIRTH.forearm * m.chestGirth);
  const rw = radiusOf(GIRTH.wrist * m.handBreadth);
  const re = 0.86 * ra;
  const medial = (deg: number): number => (1 - Math.cos(deg * D)) / 2;
  const ring = (name: string, centre: (deg: number) => Vec3, u: Vec3, v: Vec3, r: number, q: readonly [number, number, number, number]): void => {
    out.set(`arm.l:${name}`, ARM_ANGLES.map((a) => limbPoint(centre(a), u, v, a, q[0] * r, q[1] * r, q[2] * r, q[3] * r)));
  };
  const upper = (t: number): Vec3 => add(S, mul(du, t * Lu));
  const fore = (t: number): Vec3 => add(E, mul(df, t * Lf));
  // [lateral, front, medial, back] radii as fractions (design): the deltoid over the top, biceps in front, triceps
  // behind, the olecranon behind the elbow, the forearm and wrist broader front to back (radius and ulna side by side).
  ring('d1', (a) => upper(0.1 + 0.22 * medial(a)), fu.x, fu.z, ra, [1.3, 1.16, 0.9, 1.14]);
  ring('d2', (a) => upper(0.3 + 0.16 * medial(a)), fu.x, fu.z, ra, [1.2, 1.1, 0.95, 1.1]);
  // d0: halfway from the patch's edge to the deltoid ring, pushed out from the bone so the shoulder's cap stays round
  // (a straight blend would flatten it); not at all in the armpit, whose hollow stays tight (design).
  const d1 = out.get('arm.l:d1')!;
  out.set('arm.l:d0', hole.map((h, k) => {
    const p = lerp3(h, d1[k], 0.5);
    const rel = sub(p, S);
    const radial = sub(rel, mul(du, dot(rel, du)));
    return add(p, mul(unit(radial), 0.12 * ra * (1 - medial(ARM_ANGLES[k]))));
  }));
  ring('m1', () => upper(0.54), fu.x, fu.z, ra, [0.96, 1.07, 0.93, 1.04]);
  ring('m2', () => upper(0.76), fu.x, fu.z, ra, [0.9, 1.0, 0.86, 0.97]);
  ring('e1', () => sub(E, mul(du, 0.04 * k)), fu.x, fu.z, re, [1.0, 0.98, 1.0, 1.02]);
  ring('e2', () => E, fu.x, unit(add(fu.z, ff.z)), re, [1.02, 0.92, 1.04, 1.12]);
  ring('e3', () => add(E, mul(df, 0.04 * k)), ff.x, ff.z, (re + rfa) / 2, [1.0, 1.0, 1.0, 1.0]);
  ring('f1', () => fore(0.22), ff.x, ff.z, rfa, [0.94, 1.08, 0.92, 1.06]);
  ring('f2', () => fore(0.5), ff.x, ff.z, lerp(rfa, rw, 0.4), [0.88, 1.08, 0.88, 1.08]);
  ring('f3', () => fore(0.76), ff.x, ff.z, lerp(rfa, rw, 0.78), [0.8, 1.15, 0.8, 1.12]);
  ring('w', () => fore(0.95), ff.x, ff.z, rw, [0.74, 1.26, 0.74, 1.22]);

  // The mitten placeholder, in the hand's frame: the back of the hand lateral (+x), the thumb side in front (+z).
  const fh = d.frame('hand.l');
  const dh = mul(fh.y, -1);
  const HL = m.handLength;
  const hb = m.handBreadth;
  const hand = (name: string, t: number, palmShift: number, q: readonly [number, number, number, number]): void => {
    const c = add(add(W, mul(dh, t * HL)), mul(fh.x, -palmShift * hb));
    out.set(`hand.l:${name}`, ARM_ANGLES.map((a) => limbPoint(c, fh.x, fh.z, a, q[0] * hb, q[1] * hb, q[2] * hb, q[3] * hb, 2.6)));
  };
  hand('p1', 0.16, 0, [0.19, 0.5, 0.22, 0.46]);
  hand('p2', 0.42, 0, [0.15, 0.52, 0.17, 0.48]);
  hand('p3', 0.72, 0.04, [0.12, 0.46, 0.13, 0.42]);
  return out;
}

/** The hand cap's apex: the fingertips, a little toward the palm. */
function handApex(d: Dims): Vec3 {
  const fh = d.frame('hand.l');
  return add(add(d.at('hand.l'), mul(fh.y, -0.98 * d.m.handLength)), mul(fh.x, -0.06 * d.m.handBreadth));
}

/**
 * The left leg and foot. Angles from the front toward the lateral side. The first ring takes the angles of the hip
 * 16-gon above it, the next blends halfway to even spacing, the rest are even.
 */
function legRings(d: Dims, hipGon: readonly Vec3[]): { rings: Map<string, Vec3[]>; angles: number[] } {
  const { m, H } = d;
  const out = new Map<string, Vec3[]>();
  const hip = d.at('thigh.l');
  const knee = d.at('shin.l');
  const ankle = d.at('foot.l');
  const crotchY = d.lm('crotch')[1];
  const shank = knee[1] - ankle[1];
  const X: Vec3 = [1, 0, 0];
  const Z: Vec3 = [0, 0, 1];
  const r = (g: number): number => (g * m.hipGirth) / (2 * Math.PI);
  const u1y = crotchY - 0.012 * H;
  const u1c: Vec3 = [hip[0] + 0.008 * H, u1y, -0.006 * H];
  // The hip 16-gon's angles about the first ring's centre, unwrapped to rise from the front.
  const hipAngles: number[] = [];
  for (const p of hipGon) {
    let a = Math.atan2(p[0] - u1c[0], p[2] - u1c[2]) / D;
    while (hipAngles.length > 0 && a < hipAngles[hipAngles.length - 1]) a += 360;
    hipAngles.push(a);
  }
  let sx = 0;
  let sy = 0;
  hipAngles.forEach((a, k) => {
    sx += Math.cos((a - 22.5 * k) * D);
    sy += Math.sin((a - 22.5 * k) * D);
  });
  const start = Math.atan2(sy, sx) / D;
  const even = Array.from({ length: LEG_SIDES }, (_, k) => start + 22.5 * k);
  // Bring the hip angles into the even ones' turn, so a blend of the two never sweeps round.
  const hipNear = hipAngles.map((a, k) => a - 360 * Math.round((a - even[k]) / 360));
  const ring = (name: string, angles: readonly number[], c: Vec3, g: number, q: readonly [number, number, number, number]): void => {
    const rr = r(g);
    // [front, lateral, back, medial] radii as fractions (design).
    out.set(`leg.l:${name}`, angles.map((a) => limbPoint(c, Z, X, a, q[0] * rr, q[1] * rr, q[2] * rr, q[3] * rr)));
  };
  const at = (y: number, dx: number, dz = 0): Vec3 => [hip[0] + dx * H, y, dz * H];
  ring('u1', hipNear, u1c, 0.6, [1.0, 0.94, 1.14, 0.86]);
  ring('u2', hipNear.map((a, k) => (a + even[k]) / 2), at(lerp(u1y, knee[1], 0.4), 0.006, -0.003), 0.54, [1.06, 0.98, 1.04, 0.92]);
  ring('u3', even, at(lerp(u1y, knee[1], 0.75), 0.003), 0.47, [1.06, 0.98, 0.98, 1.02]);
  // The knee's bend rings: above, at and below the joint; the kneecap in front.
  ring('k1', even, at(knee[1] + 0.026 * H, 0), 0.385, [1.02, 0.98, 0.96, 1.06]);
  ring('k2', even, at(knee[1], 0, 0.002), 0.37, [1.16, 1.0, 0.94, 1.02]);
  ring('k3', even, at(knee[1] - 0.026 * H, 0), 0.355, [1.04, 0.98, 1.0, 1.0]);
  // The calf behind and to the inside, the shin's edge in front.
  ring('c1', even, at(knee[1] - 0.22 * shank, 0, -0.004), 0.36, [0.88, 0.98, 1.22, 1.08]);
  ring('c2', even, at(knee[1] - 0.38 * shank, 0, -0.005), 0.37, [0.8, 0.98, 1.32, 1.16]);
  ring('c3', even, at(knee[1] - 0.6 * shank, 0, -0.004), 0.29, [0.88, 0.96, 1.18, 1.06]);
  ring('a1', even, at(knee[1] - 0.8 * shank, 0, -0.002), 0.225, [0.95, 1.0, 1.08, 1.0]);
  // The ankle opening, above the malleoli, wider side to side.
  ring('a2', even, at(ankle[1] + 0.025 * H, 0, -0.003), 0.225, [0.92, 1.1, 1.0, 1.1]);

  // The foot placeholder: a tube bent forward through a quarter circle from the ankle, its back corner the heel, then
  // straight to the ball; radii as fractions of the foot's length (design).
  const FL = m.footLength;
  const y0 = ankle[1] + 0.075 * FL;
  const R = y0 - 0.12 * FL;
  const bent = (name: string, beta: number, q: readonly [number, number, number, number]): void => {
    const b = beta * D;
    const c: Vec3 = [hip[0], y0 - R * Math.sin(b), ankle[2] + R - R * Math.cos(b)];
    const u: Vec3 = [0, Math.sin(b), Math.cos(b)];
    out.set(`foot.l:${name}`, even.map((a) => limbPoint(c, u, X, a, q[0] * FL, q[1] * FL, q[2] * FL, q[3] * FL)));
  };
  // [instep, lateral, heel or sole, medial].
  bent('f1', 10, [0.15, 0.15, 0.19, 0.16]);
  bent('f2', 35, [0.16, 0.16, 0.28, 0.17]);
  bent('f3', 65, [0.15, 0.17, 0.15, 0.18]);
  bent('f4', 90, [0.15, 0.18, 0.12, 0.18]);
  const ball: Vec3 = [hip[0] + 0.01 * FL, 0.09 * FL, ankle[2] + 0.51 * FL];
  out.set('foot.l:f5', even.map((a) => limbPoint(ball, [0, 1, 0], X, a, 0.085 * FL, 0.2 * FL, 0.09 * FL, 0.19 * FL)));
  return { rings: out, angles: even };
}

/* ------------------------------------------------------------------------------------------------ caps */

/**
 * A cap's interior: a Coons patch through its border, lifted toward `apex` by ((1 - a^2)(1 - b^2))^0.6 with a, b the
 * cell's place across the grid in -1..1 (0 on the border, 1 at the centre), so the cap domes smoothly from its ring.
 */
function capInterior(cap: Cap, pos: Vec3[], apex: Vec3, symmetric: boolean): void {
  const n = cap.m + 1;
  const g = (r: number, c: number): Vec3 => pos[cap.grid[r * n + c]];
  let centre: Vec3 = [0, 0, 0];
  const ring = BODY_TOPOLOGY.rings.get(cap.ring)!;
  for (const v of ring) centre = add(centre, mul(pos[v], 1 / ring.length));
  const lift = sub(apex, centre);
  const m = cap.m;
  for (let r = 1; r < m; r++) {
    for (let c = 1; c < m; c++) {
      if (symmetric && c > m / 2) continue;
      const u = c / m;
      const v = r / m;
      const coons = sub(
        add(add(mul(g(0, c), 1 - v), mul(g(m, c), v)), add(mul(g(r, 0), 1 - u), mul(g(r, m), u))),
        add(add(mul(g(0, 0), (1 - u) * (1 - v)), mul(g(0, m), u * (1 - v))), add(mul(g(m, 0), (1 - u) * v), mul(g(m, m), u * v))),
      );
      const a = 2 * u - 1;
      const b = 2 * v - 1;
      const p = add(coons, mul(lift, ((1 - a * a) * (1 - b * b)) ** 0.6));
      if (symmetric && 2 * c === m) p[0] = 0;
      pos[cap.grid[r * n + c]] = p;
    }
  }
  if (symmetric) for (let r = 1; r < m; r++) for (let c = Math.floor(m / 2) + 1; c < m; c++) pos[cap.grid[r * n + c]] = mirrorX(pos[cap.grid[r * n + (m - c)]]);
}

/* ------------------------------------------------------------------------------------------------ the cage */

interface Cage {
  positions: Vec3[];
  /** Per cage vertex, the angle round its limb (degrees) where it has one. */
  angles: number[];
}

function cage(d: Dims, fit: Fit): Cage {
  const T = BODY_TOPOLOGY;
  const pos: Vec3[] = new Array(T.vertices.length);
  const angles = new Array<number>(T.vertices.length).fill(0);
  const place = (name: string, pts: readonly Vec3[]): void => {
    const ids = T.rings.get(name)!;
    ids.forEach((v, k) => {
      if (v >= 0) pos[v] = pts[k];
    });
  };
  const torso = torsoRings(d, fit);
  for (const [name, pts] of torso) place(name, pts);
  // The crotch: the front below the pubis, the bottom, the back below the gluteal cleft (design).
  const H = d.H;
  const crotchY = d.lm('crotch')[1];
  const t0 = torso.get('torso:t0')!;
  place('crotch', [[0, crotchY + 0.018 * H, 0.55 * t0[0][2]], [0, crotchY, -0.006 * H], [0, crotchY + 0.02 * H, 0.6 * t0[12][2]]]);
  const hipGon = T.rings.get('leg.l:hip')!.map((v) => pos[v]);
  const legs = legRings(d, hipGon);
  const arms = armRings(d, T.rings.get('arm.l:hole')!.map((v) => pos[v]));
  for (const [name, pts] of [...arms, ...legs.rings]) {
    place(name, pts);
    place(name.replace('.l:', '.r:'), pts.map(mirrorX));
    const deg = name.startsWith('arm') || name.startsWith('hand') ? ARM_ANGLES : legs.angles;
    for (const side of ['.l:', '.r:']) T.rings.get(name.replace('.l:', side))!.forEach((v, k) => (angles[v] = deg[k]));
  }
  for (const c of T.caps) {
    if (c.name === 'head:cap') capInterior(c, pos, d.lm('crown'), true);
    else if (c.name.includes('.l:')) {
      const apex = c.name.startsWith('hand') ? handApex(d) : ([d.at('thigh.l')[0] - 0.01 * d.m.footLength, 0.07 * d.m.footLength, d.at('foot.l')[2] + 0.78 * d.m.footLength] as Vec3);
      capInterior(c, pos, apex, false);
      const twin = T.caps.find((x) => x.name === c.name.replace('.l:', '.r:'))!;
      c.grid.forEach((v, i) => {
        pos[twin.grid[i]] = mirrorX(pos[v]);
        angles[twin.grid[i]] = angles[v];
      });
    }
  }
  pos.forEach((p, i) => {
    if (!p) throw new Error(`buildBody: cage vertex ${i} (${T.vertices[i].ring} ${T.vertices[i].index}) was not placed`);
  });
  return { positions: pos, angles };
}

const flat = (pts: readonly Vec3[]): Float64Array => {
  const out = new Float64Array(pts.length * 3);
  pts.forEach((p, i) => out.set(p, i * 3));
  return out;
};

/** The tape-measure girth of the quads with the given labels at height h: the convex hull of the cut, round x-z. */
export function sliceGirth(positions: ArrayLike<number>, quads: Uint32Array, quadLabels: Uint8Array, labels: readonly number[], h: number): number {
  const pts: [number, number][] = [];
  for (let f = 0; f < quads.length / 4; f++) {
    if (!labels.includes(quadLabels[f])) continue;
    for (let k = 0; k < 4; k++) {
      const a = quads[f * 4 + k] * 3;
      const b = quads[f * 4 + ((k + 1) % 4)] * 3;
      const ya = positions[a + 1] - h;
      const yb = positions[b + 1] - h;
      if ((ya < 0) === (yb < 0)) continue;
      const s = ya / (ya - yb);
      pts.push([positions[a] + s * (positions[b] - positions[a]), positions[a + 2] + s * (positions[b + 2] - positions[a + 2])]);
    }
  }
  pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const turn = (o: [number, number], a: [number, number], b: [number, number]): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const hull: [number, number][] = [];
  for (const pass of [pts, [...pts].reverse()]) {
    const base = hull.length;
    for (const p of pass) {
      while (hull.length >= base + 2 && turn(hull[hull.length - 2], hull[hull.length - 1], p) <= 0) hull.pop();
      hull.push(p);
    }
    hull.pop();
  }
  let per = 0;
  for (let i = 0; i < hull.length; i++) per += Math.hypot(hull[i][0] - hull[(i + 1) % hull.length][0], hull[i][1] - hull[(i + 1) % hull.length][1]);
  return per;
}

const TRUNK_LABELS = ['pelvis', 'abdomen', 'chest'].map((l) => LABELS.indexOf(l as (typeof LABELS)[number]));
/** The trunk with both thighs: a tape round the hips passes over the tops of the thighs below the hip ring. */
const HIP_LABELS = ['pelvis', 'thigh.l', 'thigh.r'].map((l) => LABELS.indexOf(l as (typeof LABELS)[number]));

/**
 * The hip girth as a tape takes it, at the widest of the buttocks: the largest girth round the trunk and both thighs
 * over 12 levels from the crotch up to the hip ring `t0`.
 */
export function hipGirthOf(positions: ArrayLike<number>, quads: Uint32Array, quadLabels: Uint8Array, rig: RigInstance): number {
  const lo = rig.landmarks.crotch.rest[1];
  const hi = girthLevels(rig).hip;
  let most = 0;
  for (let i = 0; i <= 11; i++) most = Math.max(most, sliceGirth(positions, quads, quadLabels, HIP_LABELS, lo + ((hi - lo) * (i + 0.5)) / 12));
  return most;
}

/** How many times the girth fit re-measures the subdivided surface (each pass brings the error down about tenfold). */
const FIT_PASSES = 3;

/* ------------------------------------------------------------------------------------------------ buildBody */

/** The bare body in the rest pose, skinned to the rig, from the body's measurements. */
export function buildBody(m: BodyMeasurements, rig: RigInstance): SkinnedMesh {
  if (Math.abs(rig.measurements.height - m.height) > 1e-9 || Math.abs(rig.measurements.shoulderWidth - m.shoulderWidth) > 1e-9) {
    throw new RangeError('buildBody: the rig was not built from these measurements (rigFor(m))');
  }
  const d = dims(m, rig);
  const T = BODY_TOPOLOGY;
  const vertexLabels = Uint8Array.from(T.vertices, (v) => v.label);
  // Fit the trunk's three girths on the subdivided surface.
  const fit: Fit = { hip: 1, waist: 1, chest: 1 };
  const lv = girthLevels(rig);
  for (let pass = 0; pass < FIT_PASSES; pass++) {
    const fine = subdivide({ positions: flat(cage(d, fit).positions), quads: T.quads, vertexLabels, quadLabels: T.quadLabels });
    for (const key of ['hip', 'waist', 'chest'] as const) {
      const g = key === 'hip' ? hipGirthOf(fine.positions, fine.quads, fine.quadLabels, rig) : sliceGirth(fine.positions, fine.quads, fine.quadLabels, TRUNK_LABELS, lv[key]);
      fit[key] *= m[`${key}Girth`] / g;
    }
  }
  const c = cage(d, fit);
  const sites: WeightSite[] = T.vertices.map((v, i) => {
    const p = c.positions[i];
    const right = p[0] < 0 && T.mirror[i] !== i;
    return { p: right ? mirrorX(p) : p, side: right || /\.r:/.test(v.ring) ? 'r' : 'l', ring: v.ring, index: v.index, angle: c.angles[i] };
  });
  // The crease radii the hinge profiles scale with, measured on the cage: the elbow's front (ring e2 at 90 degrees)
  // and the calf's back (ring c1 at 180 degrees), each from its joint's axis.
  const axisDistance = (ring: string, k: number, joint: JointName): number => {
    const p = c.positions[T.rings.get(ring)![k]];
    const f = d.frame(joint);
    const rel = sub(p, f.o);
    return Math.hypot(...sub(rel, mul(f.y, dot(rel, f.y))));
  };
  // The hip flexes about its lateral axis; the groin's radius is the front of the hip ring t0 (column 2) from it.
  const groin = sub(c.positions[T.rings.get('torso:t0')![2]], d.at('thigh.l'));
  const weights = cageWeights(rig, sites, {
    elbow: axisDistance('arm.l:e2', 3, 'forearm.l'),
    knee: axisDistance('leg.l:c1', 8, 'shin.l'),
    hip: Math.hypot(groin[1], groin[2]),
  });
  const fine = subdivide({ positions: flat(c.positions), quads: T.quads, vertexLabels, quadLabels: T.quadLabels, smooth: { data: weights, stride: PALETTE_SIZE } });
  const { joints, weights: bytes } = finishWeights(fine.smooth!, fine.vertexLabels, fine.neighbourStart, fine.neighbours, { iterations: 2, lambda: 0.5 });

  const nq = fine.quads.length / 4;
  const indices = new Uint32Array(nq * 6);
  for (let f = 0; f < nq; f++) {
    const [a, b, cc, dd] = fine.quads.subarray(f * 4, f * 4 + 4);
    indices.set([a, b, cc, a, cc, dd], f * 6);
  }
  const groups = GROUP_NAMES.map((name, gi) => {
    let first = -1;
    let count = 0;
    T.quadGroups.forEach((g, q) => {
      if (g !== gi) return;
      if (first < 0) first = q * 24;
      count += 24;
    });
    return { name, first, count };
  });
  const positions = Float32Array.from(fine.positions);
  return {
    positions,
    normals: vertexNormals(fine.positions, indices),
    uvs: provisionalUvs(fine.positions, fine.vertexLabels),
    joints,
    weights: bytes,
    indices,
    groups,
    labels: fine.vertexLabels,
  };
}

/** Area-weighted vertex normals. */
function vertexNormals(P: Float64Array, indices: Uint32Array): Float32Array {
  const n = new Float64Array(P.length);
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [indices[t] * 3, indices[t + 1] * 3, indices[t + 2] * 3];
    const e1: Vec3 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]];
    const e2: Vec3 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
    const f: Vec3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) n[v + k] += f[k];
  }
  const out = new Float32Array(P.length);
  for (let v = 0; v < P.length; v += 3) {
    const l = Math.hypot(n[v], n[v + 1], n[v + 2]) || 1;
    out[v] = n[v] / l;
    out[v + 1] = n[v + 1] / l;
    out[v + 2] = n[v + 2] / l;
  }
  return out;
}

/**
 * Provisional uvs: per region, a cell of a 6 x 4 atlas, inside it the angle round the region's vertical axis and the
 * height. Enough for a flat skin colour; Task 8's costume template owns the real sewing-pattern islands.
 */
function provisionalUvs(P: Float64Array, labels: Uint8Array): Float32Array {
  const V = labels.length;
  const box = LABELS.map(() => ({ x: 0, z: 0, n: 0, lo: Infinity, hi: -Infinity }));
  for (let v = 0; v < V; v++) {
    const b = box[labels[v]];
    b.x += P[v * 3];
    b.z += P[v * 3 + 2];
    b.n++;
    b.lo = Math.min(b.lo, P[v * 3 + 1]);
    b.hi = Math.max(b.hi, P[v * 3 + 1]);
  }
  const uv = new Float32Array(V * 2);
  for (let v = 0; v < V; v++) {
    const l = labels[v];
    const b = box[l];
    const u = 0.5 + Math.atan2(P[v * 3] - b.x / b.n, P[v * 3 + 2] - b.z / b.n) / (2 * Math.PI);
    const t = b.hi > b.lo ? (P[v * 3 + 1] - b.lo) / (b.hi - b.lo) : 0;
    uv[v * 2] = ((l % 6) + 0.05 + 0.9 * u) / 6;
    uv[v * 2 + 1] = (Math.floor(l / 6) + 0.05 + 0.9 * (1 - t)) / 4;
  }
  return uv;
}

/* ------------------------------------------------------------------------------------------------ anchors */

/** The first crossing of the ray from `o` along `dir` with the triangles of the named groups, or null. */
function cast(mesh: SkinnedMesh, groups: readonly string[], o: Vec3, dir: Vec3): Vec3 | null {
  const P = mesh.positions;
  let best = Infinity;
  for (const g of mesh.groups) {
    if (!groups.includes(g.name)) continue;
    for (let i = g.first; i < g.first + g.count; i += 3) {
      const [a, b, c] = [mesh.indices[i] * 3, mesh.indices[i + 1] * 3, mesh.indices[i + 2] * 3];
      const e1: Vec3 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]];
      const e2: Vec3 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
      const pv: Vec3 = [dir[1] * e2[2] - dir[2] * e2[1], dir[2] * e2[0] - dir[0] * e2[2], dir[0] * e2[1] - dir[1] * e2[0]];
      const det = dot(e1, pv);
      if (Math.abs(det) < 1e-14) continue;
      const tv: Vec3 = [o[0] - P[a], o[1] - P[a + 1], o[2] - P[a + 2]];
      const u = dot(tv, pv) / det;
      if (u < 0 || u > 1) continue;
      const qv: Vec3 = [tv[1] * e1[2] - tv[2] * e1[1], tv[2] * e1[0] - tv[0] * e1[2], tv[0] * e1[1] - tv[1] * e1[0]];
      const v = dot(dir, qv) / det;
      if (v < 0 || u + v > 1) continue;
      const t = dot(e2, qv) / det;
      if (t > 0 && t < best) best = t;
    }
  }
  return best < Infinity ? add(o, mul(dir, best)) : null;
}

/**
 * The rig's sockets and landmarks with the surface-dependent ones moved onto this body's generated surface: the
 * `abdomen` socket and the `navel` and `sternum` landmarks onto the front midline, `c7` onto the back of the neck, each
 * at the rig's height and carried by the rig's joint. The rig stays the owner of the names and joints (engine-motion);
 * this only measures where the skin is, which `rigFor` cannot know (Task 1 estimated the belly 0.12 m forward of the
 * spine; the miller's generated belly is further out). Every other attachment is the rig's own object.
 */
export function surfaceAttachments(mesh: SkinnedMesh, rig: RigInstance): { sockets: Readonly<Record<SocketName, Attachment>>; landmarks: Readonly<Record<LandmarkName, Attachment>> } {
  const onSkin = (a: Attachment, dir: Vec3): Attachment => {
    const hit = cast(mesh, ['skin'], [0, a.rest[1], 0], dir);
    if (!hit) throw new Error(`surfaceAttachments: no skin along ${dir.join(',')} at height ${a.rest[1]}`);
    const rest: Vec3 = [0, a.rest[1], hit[2]];
    const o = JOINT_INDEX[a.joint] * 12;
    const w = rig.restWorld;
    const rel = sub(rest, [w[o + 9], w[o + 10], w[o + 11]]);
    // The joint's rest rotation is orthonormal: its transpose takes the figure's frame into the joint's.
    const offset: Vec3 = [dot(rel, [w[o], w[o + 1], w[o + 2]]), dot(rel, [w[o + 3], w[o + 4], w[o + 5]]), dot(rel, [w[o + 6], w[o + 7], w[o + 8]])];
    return Object.freeze({ joint: a.joint, offset, rest });
  };
  const front: Vec3 = [0, 0, 1];
  const back: Vec3 = [0, 0, -1];
  return {
    sockets: Object.freeze({ ...rig.sockets, abdomen: onSkin(rig.sockets.abdomen, front) }),
    landmarks: Object.freeze({
      ...rig.landmarks,
      navel: onSkin(rig.landmarks.navel, front),
      sternum: onSkin(rig.landmarks.sternum, front),
      c7: onSkin(rig.landmarks.c7, back),
    }),
  };
}
