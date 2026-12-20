/**
 * The painted relief (world revision 2, plan P7, Task 4 ruling 7): pebbles and rock fragments too small to be
 * worth geometry, painted into the terrain's maps from ONE height profile.
 *
 * The profile (`reliefProfile`) is a function of world position and the stony ground weight: two octaves of
 * stones on jittered lattices (fragments on a `fragment` lattice, pebbles on a `pebble` lattice), each lattice
 * cell holding at most one stone, present with a probability that rises with the stony weight (0 where there is
 * none): a superellipse outline (exponent `SHAPE_P`) of seeded size, aspect and angle, flat-topped and steep at
 * the edge (`H (1 - q^4)`), its height up to `heightMax` and lower for a smaller stone.
 * Where stones overlap the higher one wins. Every number comes from a hash of the stone's lattice cell, so the
 * profile is the same in every region and every worker.
 *
 * Its four contributions (`reliefSample`), all zero where there is no stony ground:
 * - base colour: a multiplier per linear channel: darker in the gaps between stones, from darker rims to lighter
 *   worn tops on a stone, a lighter or darker stone now and then and a slight warm or cool shift per stone (the
 *   effects are full at a stone `heightMax` high, weaker on lower stones). No light enters it: nothing depends on the sun;
 * - roughness: smoother worn tops, rougher gaps (added to the map's roughness);
 * - occlusion: a modest darkening in the gaps and at the stones' feet (a multiplier on the sky occlusion);
 * - normal: the profile's gradient, added to the terrain's height slopes.
 *
 * Colour, roughness and occlusion read a stone's height as a share of `heightMax`, so `heightMax` scales the normal
 * alone: halving it (0.12 to 0.06 m, R48: the stones' steep edges read as little black cuts in mat-rock-contact) keeps
 * every stone where it was and the colour it paints, and halves its slope.
 *
 * Filtering by the texel's size `m` (metres): at most `FINE` the profile is sampled at the texel's centre. Above it
 * the colour and roughness are the mean over the texel (an S x S grid of samples, S up to 8) and, from `MEAN_FROM`
 * on, the profile's mean over a large patch at that stony weight (a table of 17 weights), so stony ground keeps its
 * average colour and roughness when the stones are smaller than a texel. The normal and occlusion fade out between
 * `FADE_FROM` and `FADE_TO`: a coarse texel carries no stone shading.
 */
import { hash2 } from './rng.ts';

export interface ReliefParams {
  seed: number;
  /** The highest a stone stands (metres). */
  heightMax: number;
  /** Lattice step of the fragments' octave and of the pebbles' octave (metres). */
  fragment: number;
  pebble: number;
}

/** The relief of a revision 2 world: stones up to 6 cm, fragments on a 0.3 m lattice, pebbles on 0.16 m. */
export function defaultRelief(seed: number): ReliefParams {
  return { seed: seed >>> 0, heightMax: 0.06, fragment: 0.3, pebble: 0.16 };
}

export const FINE = 0.03;
export const MEAN_FROM = 1;
export const FADE_FROM = 0.03;
export const FADE_TO = 0.15;
const SUPER_STEP = 0.03;
const SUPER_MAX = 8;

/** Per octave: presence at full stony weight, height share of `heightMax`, seed salt. */
const OCTAVES = [
  { lattice: 'fragment' as const, presence: 0.5, height: 1, salt: 0x3c6ef372 },
  { lattice: 'pebble' as const, presence: 0.5, height: 0.35, salt: 0x1b873593 },
];
/** The stones' outline: a superellipse of this exponent (rounded corners, flat sides: a fragment, not an egg). */
const SHAPE_P = 2.6;

const INV32 = 1 / 4294967296;
const u01 = (h: number): number => (h >>> 0) * INV32;

/** Stone presence from the stony weight: 0 below 0.1, full above 0.9. */
function coverage(stony: number): number {
  const t = stony <= 0.1 ? 0 : stony >= 0.9 ? 1 : (stony - 0.1) / 0.8;
  return t * t * (3 - 2 * t);
}

export interface ProfilePoint {
  /** Height above the ground (metres). */
  h: number;
  /** dh/dx, dh/dz. */
  gx: number;
  gz: number;
  /** The stone under the point, a hash in [0, 1); -1 in a gap. */
  stone: number;
}

/** The height profile at (x, z) for the stony weight (see the header). */
export function reliefProfile(p: ReliefParams, x: number, z: number, stony: number, out: ProfilePoint = { h: 0, gx: 0, gz: 0, stone: -1 }): ProfilePoint {
  out.h = 0;
  out.gx = 0;
  out.gz = 0;
  out.stone = -1;
  const cov = coverage(stony);
  if (cov <= 0) return out;
  for (const o of OCTAVES) {
    const c = p[o.lattice];
    const seed = (p.seed ^ o.salt) | 0;
    const fx = x / c, fz = z / c;
    const ix = Math.floor(fx), iz = Math.floor(fz);
    const tx = fx - ix, tz = fz - iz;
    // A stone's centre lies 0.2..0.8 into its cell and its semi-axis is at most 0.5 c: it reaches 0.3 c into a neighbour.
    // The cells a stone could reach this point from: this one, and a neighbour only when the point is near that side.
    const i0 = tx < 0.3 ? ix - 1 : ix, i1 = tx > 0.7 ? ix + 1 : ix;
    const j0 = tz < 0.3 ? iz - 1 : iz, j1 = tz > 0.7 ? iz + 1 : iz;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const h0 = hash2(seed, i, j);
        if (u01(h0) >= o.presence * cov) continue;
        const cx = (i + 0.2 + 0.6 * u01(hash2(h0, 1, 0))) * c;
        const cz = (j + 0.2 + 0.6 * u01(hash2(h0, 2, 0))) * c;
        const size = u01(hash2(h0, 3, 0));
        const a = c * (0.2 + 0.3 * size);
        const b = a * (0.5 + 0.5 * u01(hash2(h0, 4, 0)));
        const th = u01(hash2(h0, 5, 0)) * Math.PI;
        const cs = Math.cos(th), sn = Math.sin(th);
        const dx = x - cx, dz = z - cz;
        const u = (dx * cs + dz * sn) / a, v = (-dx * sn + dz * cs) / b;
        const au = Math.abs(u), av = Math.abs(v);
        if (au >= 1 || av >= 1) continue;
        const qp = au ** SHAPE_P + av ** SHAPE_P;
        if (qp >= 1) continue;
        const q = qp ** (1 / SHAPE_P);
        // A worn fragment: flat on top, falling steeply at its edge; smaller stones stand lower.
        const H = p.heightMax * o.height * (0.4 + 0.6 * size) * (0.7 + 0.3 * u01(hash2(h0, 6, 0)));
        const q4 = qp ** (4 / SHAPE_P);
        const h = H * (1 - q4);
        if (h <= out.h) continue;
        // dh/dq = -4 H q^3, dq/du = sign(u) |u|^(P-1) q^(1-P); u is in units of a, v of b; back to world axes.
        let du = 0, dv = 0;
        if (q > 1e-9) {
          const k = -4 * H * q ** (4 - SHAPE_P);
          du = (k * Math.sign(u) * au ** (SHAPE_P - 1)) / a;
          dv = (k * Math.sign(v) * av ** (SHAPE_P - 1)) / b;
        }
        out.h = h;
        out.gx = du * cs - dv * sn;
        out.gz = du * sn + dv * cs;
        out.stone = u01(hash2(h0, 7, 0));
      }
    }
  }
  return out;
}

export interface ReliefSample {
  /** Multipliers minus 1 for linear r, g, b. */
  r: number;
  g: number;
  b: number;
  /** Added to roughness. */
  rough: number;
  /** Multiplier minus 1 for the sky occlusion (0 or negative). */
  occ: number;
  /** Added to the height slopes dh/dx, dh/dz. */
  sx: number;
  sz: number;
}

/** The fine (unfiltered) contributions at one point, into `s`. */
function fineSample(p: ReliefParams, x: number, z: number, stony: number, s: ReliefSample, pt: ProfilePoint): void {
  reliefProfile(p, x, z, stony, pt);
  const cov = coverage(stony);
  if (pt.stone < 0) {
    s.r = s.g = s.b = -0.14 * cov;
    s.rough = 0.05 * cov;
    s.occ = -0.18 * cov;
  } else {
    // The stone's height as a share of the tallest a stone may stand: lower stones show less.
    const hn = pt.h / p.heightMax;
    const shade = 0.3 * (((pt.stone * 7.31) % 1) - 0.5);
    const lift = -0.12 + 0.28 * Math.min(1, hn / 0.8) + shade;
    const hue = 0.12 * (pt.stone - 0.5);
    s.r = lift + hue;
    s.g = lift + 0.2 * hue;
    s.b = lift - 0.8 * hue;
    s.rough = -0.12 * Math.min(1, hn / 0.8);
    const foot = 1 - Math.min(1, hn / 0.3);
    s.occ = -0.18 * foot * foot;
  }
  s.sx = pt.gx;
  s.sz = pt.gz;
}

const tables = new Map<string, Float64Array>();
/** The profile's mean colour and roughness at stony weights k / 16, over a 4 m patch at 2.5 cm: r, g, b, rough per weight. */
function meanTable(p: ReliefParams): Float64Array {
  const key = `${p.seed},${p.heightMax},${p.fragment},${p.pebble}`;
  let t = tables.get(key);
  if (t) return t;
  t = new Float64Array(17 * 4);
  const s: ReliefSample = { r: 0, g: 0, b: 0, rough: 0, occ: 0, sx: 0, sz: 0 };
  const pt: ProfilePoint = { h: 0, gx: 0, gz: 0, stone: -1 };
  const N = 160;
  for (let k = 0; k <= 16; k++) {
    let r = 0, g = 0, b = 0, ro = 0;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        fineSample(p, 1000.0125 + i * 0.025, -2000.0125 + j * 0.025, k / 16, s, pt);
        r += s.r; g += s.g; b += s.b; ro += s.rough;
      }
    }
    const n = N * N;
    t.set([r / n, g / n, b / n, ro / n], k * 4);
  }
  tables.set(key, t);
  return t;
}

/** The four contributions for a texel of side `m` metres centred at (x, z) (see the header for the filtering). */
export function reliefSample(p: ReliefParams, x: number, z: number, stony: number, m: number, s: ReliefSample = { r: 0, g: 0, b: 0, rough: 0, occ: 0, sx: 0, sz: 0 }): ReliefSample {
  const pt: ProfilePoint = { h: 0, gx: 0, gz: 0, stone: -1 };
  if (coverage(stony) <= 0) {
    s.r = s.g = s.b = s.rough = s.occ = s.sx = s.sz = 0;
    return s;
  }
  if (m <= FINE) {
    fineSample(p, x, z, stony, s, pt);
    return s;
  }
  const fade = m >= FADE_TO ? 0 : 1 - smooth((m - FADE_FROM) / (FADE_TO - FADE_FROM));
  if (m >= MEAN_FROM) {
    const t = meanTable(p);
    const f = Math.min(16, Math.max(0, stony * 16));
    const k = Math.min(15, Math.floor(f));
    const w = f - k;
    s.r = t[k * 4] * (1 - w) + t[k * 4 + 4] * w;
    s.g = t[k * 4 + 1] * (1 - w) + t[k * 4 + 5] * w;
    s.b = t[k * 4 + 2] * (1 - w) + t[k * 4 + 6] * w;
    s.rough = t[k * 4 + 3] * (1 - w) + t[k * 4 + 7] * w;
    s.occ = s.sx = s.sz = 0;
    return s;
  }
  const S = Math.min(SUPER_MAX, Math.ceil(m / SUPER_STEP));
  const one: ReliefSample = { r: 0, g: 0, b: 0, rough: 0, occ: 0, sx: 0, sz: 0 };
  let r = 0, g = 0, b = 0, ro = 0, oc = 0, sx = 0, sz = 0;
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      fineSample(p, x + ((i + 0.5) / S - 0.5) * m, z + ((j + 0.5) / S - 0.5) * m, stony, one, pt);
      r += one.r; g += one.g; b += one.b; ro += one.rough; oc += one.occ; sx += one.sx; sz += one.sz;
    }
  }
  const n = S * S;
  s.r = r / n;
  s.g = g / n;
  s.b = b / n;
  s.rough = ro / n;
  s.occ = fade === 0 ? 0 : (oc / n) * fade;
  s.sx = fade === 0 ? 0 : (sx / n) * fade;
  s.sz = fade === 0 ? 0 : (sz / n) * fade;
  return s;
}

function smooth(t: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}
