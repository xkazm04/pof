/**
 * The world function: the pure definition of the trial world's ground. Every size is derived from the
 * grid's extent, its height range and the recipe's town and bridge, so the same code gives a 64 m
 * miniature and the 1024 m world.
 *
 * Height is composed, in order:
 *  1. hills: value-noise fBm (four octaves), terraced into cliffs where a low-frequency "cliff zone"
 *     noise is high (away from the river, the roads and the town), plus one fine detail octave;
 *  2. the river valley: a meandering river that crosses the bridge segment at its midpoint at right
 *     angles, a bed below the waterline, banks that reach `bank` metres above it exactly at the
 *     bridge ends, and valley sides that rise into the hills;
 *  3. the roads: a loop inside the town, a road from the loop over the bridge to the far edge, and
 *     spurs from the loop to the map's edges; the roads level their corridors to the low-frequency
 *     ground at their centrelines, lowered a little, blended over every nearby segment so the level
 *     is continuous at bends and junctions;
 *  4. the town: a flat disc at the low-frequency height of its centre, blended out beyond its radius.
 *
 * With a town plan (`recipe.town.plan`, world revision 2) the height is exactly the same and only the town
 * changes, inside its radius: the square and the streets of `townGrid.ts` join the road network as
 * `street-1` .. `street-N` (after the other roads; they do not shape the height), the road mask inside the
 * town is the paving of the square, the streets and every road (the loop is the ring lane), each feathered
 * over `PAVING_FEATHER`, blended with the plain road mask by the town mask; flagstone covers that paving only,
 * roads inside the town are flagstone rather than blacktop, and the rest of the town is yard ground: trodden
 * earth (most of it next to the paving) over the existing soil and grass. Outside the town radius the town mask
 * is 0 and every output is the one without a plan.
 *
 * With water (`recipe.water`, world revision 2) the ground weights near the river are broken up (R48: the plain
 * weights laid the banks out in bands of soil and gravel hundreds of metres long): inside the bank zone, from the
 * water's edge to a third of the valley beyond the bank tops, grass tongues reach down across the flow (a noise
 * stretched along the river) through the soil, the gravel, the sandstone and the bed's creep above the water; gravel patches of a few metres lie in the
 * soil between them; and now and then a small patch of stony ground, which the rock clusters read, so a few rock
 * groups stand on the banks. The height does not change, and without water every output is the one before.
 *
 * Cost: `height` does no allocation; the road network is indexed at construction in a coarse grid of
 * candidate segments; the river's meander is a precomputed table.
 */
import type { Recipe } from './recipe.ts';
import { hash2, rng, seedFrom } from './rng.ts';
import { townStreets } from './streets.ts';
import { gridPavedDistance, planTownGrid, type TownGrid } from './townGrid.ts';

/** The ground materials, in the fixed order of `weights`. Task 11 binds each to a tiling set. */
export const GROUND_MATERIALS = [
  'grass', 'soil', 'earth', 'rut', 'granite', 'stone', 'sandstone', 'arroyo', 'strata', 'wash', 'blacktop', 'flagstone',
] as const;
export type GroundMaterial = (typeof GROUND_MATERIALS)[number];

const GRASS = 0, SOIL = 1, EARTH = 2, RUT = 3, GRANITE = 4, STONE = 5, SANDSTONE = 6, ARROYO = 7, STRATA = 8, WASH = 9, BLACKTOP = 10, FLAGSTONE = 11;

/** With a town plan: the width over which the paving of the town fades into yard ground. */
export const PAVING_FEATHER = 0.75;
/** With a town plan: yard ground within this distance of the paving is mostly trodden earth. */
const YARD_WORN = 2.5;

/** Half the width of a road's surface, from the grid's size (3 m on the 1 km world). */
export function roadHalfWidth(recipe: Recipe): number {
  return Math.min(3, Math.max(0.75, 0.004 * recipe.grid.cellsX * recipe.grid.cellSize));
}

export interface RoadPolyline {
  /**
   * `loop` (the town loop), `bridge` (town to the bridge, across it and on to the far edge), `spur-<n>`, or with a
   * town plan `street-<n>` (a street of the town, `townGrid.ts`).
   */
  id: string;
  /** World x, z. A closed polyline does not repeat its first point. */
  points: [number, number][];
  closed: boolean;
}

/**
 * The river's frame (world revision 2 reads it: the water surface, the river anchors). The river is level: its water
 * lies at `waterline` along its whole length.
 */
export interface RiverFrame {
  /** Half the water's width: the bed lies below the waterline exactly where |across| < waterHalfWidth. */
  waterHalfWidth: number;
  /** The bank tops (the bridge ends, `bank` metres above the waterline) lie this far from the centreline. */
  bankHalfWidth: number;
  /** Signed distance across the river from its centreline (the one the height reads), + on bridge end b's side. */
  across(x: number, z: number): number;
  /** Position along the river, 0 at the bridge's midpoint, + along `direction`. */
  along(x: number, z: number): number;
  /** The centreline's point at `s` along the river (from the meander's formula, not the height's table). */
  centre(s: number): [number, number];
  /** The centreline's unit direction at `s`, toward + s. */
  direction(s: number): [number, number];
}

export interface WorldFn {
  /** Metres. */
  height(x: number, z: number): number;
  /** Unit, from central differences at 0.25 m. */
  normal(x: number, z: number): [number, number, number];
  /** One weight per ground material (`GROUND_MATERIALS` order), sum 1. Fills and returns `out` when given. */
  weights(x: number, z: number, out?: Float32Array): Float32Array;
  /** 1 on a road surface, 0 off it (and over the river, where the bridge carries the road). */
  roadMask(x: number, z: number): number;
  /** 1 inside the town, 0 outside. */
  townMask(x: number, z: number): number;
  waterline: number;
  /** The road network the terrain was shaped by, then (with a town plan) the town's streets. */
  roads: readonly RoadPolyline[];
  /** The street town's square and streets; present exactly when the recipe has a town plan. */
  town?: TownGrid;
  river: RiverFrame;
}

/* ------------------------------------------------------------------ helpers */

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** The banks' break-up scales (inverse metres): the tongues' noise along and across the river, gravel patches, stony spots. */
const BANK_TONGUE_ALONG = 1 / 11;
const BANK_TONGUE_ACROSS = 1 / 45;
const BANK_GRAVEL_INV = 1 / 7;
const BANK_STONY_INV = 1 / 24;

function smoothstep(e0: number, e1: number, v: number): number {
  const t = clamp01((v - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

const INV31 = 1 / 2147483648;

/** Value noise in [-1, 1] at lattice coordinates (x, z), quintic interpolation. */
function vnoise(seed: number, x: number, z: number): number {
  const fx = Math.floor(x);
  const fz = Math.floor(z);
  const tx = x - fx;
  const tz = z - fz;
  const ix = fx | 0;
  const iz = fz | 0;
  const sx = tx * tx * tx * (tx * (tx * 6 - 15) + 10);
  const sz = tz * tz * tz * (tz * (tz * 6 - 15) + 10);
  const a = hash2(seed, ix, iz) * INV31;
  const b = hash2(seed, ix + 1, iz) * INV31;
  const c = hash2(seed, ix, iz + 1) * INV31;
  const d = hash2(seed, ix + 1, iz + 1) * INV31;
  const ab = a + (b - a) * sx;
  const cd = c + (d - c) * sx;
  return ab + (cd - ab) * sz;
}

/* ------------------------------------------------------------- construction */

export function createWorldFn(recipe: Recipe): WorldFn {
  const g = recipe.grid;
  const seed = recipe.seed >>> 0;
  const L = g.cellsX * g.cellSize;
  const X0 = g.originX;
  const Z0 = g.originZ;
  const X1 = X0 + L;
  const Z1 = Z0 + L;
  const H = g.heightMax - g.heightMin;

  /* -- the river frame: s along the river, t across it (a -> b), origin at the bridge midpoint. */
  const [ax, az] = recipe.bridge.a;
  const [bx, bz] = recipe.bridge.b;
  const mx = (ax + bx) / 2;
  const mz = (az + bz) / 2;
  const span = Math.hypot(bx - ax, bz - az);
  const hb = span / 2; // the bridge ends sit exactly hb from the river's centreline
  const nx = (bx - ax) / span;
  const nz = (bz - az) / span;
  const dx = -nz;
  const dz = nx;

  const waterline = g.heightMin + 0.25 * H;
  const water = 0.4 * hb; // half-width of the water
  const depth = Math.min(0.25 * hb, 0.04 * H);
  const bank = Math.min(Math.max(1, 0.1 * hb), 0.05 * H); // bank height above the waterline at the bridge ends
  const valley = Math.max(2 * hb, 0.12 * L); // width of the valley sides beyond the banks
  const relief = Math.min(0.3 * H, 0.075 * L); // hill amplitude
  const step = Math.min(0.06 * H, 0.02 * L); // cliff (terrace) step height
  const detailAmp = Math.min(0.3, 0.004 * L);
  const detailInv = 1 / Math.max(L / 128, 8 * recipe.heightSpacing);
  const hillInv = 4 / L; // base wavelength L / 4
  const cliffInv = 4 / L;
  // Material selectors (weights only): read at a domain-warped position so outlines are irregular.
  const warpInv = 16 / L; // 64 m on the 1 km world
  const warpAmp = L / 48; // about 21 m
  const warpFineInv = 96 / L; // about 11 m
  const warpFineAmp = L / 256; // 4 m
  const patchInv = 40 / L; // 25.6 m, then octaves at x2.3 and x5.3
  const rockInv = 20 / L;
  const bandInv = 10 / L; // the valley bands wander over about 100 m

  const hillSeeds = [seedFrom(seed, 1, 0), seedFrom(seed, 1, 1), seedFrom(seed, 1, 2), seedFrom(seed, 1, 3)];
  const detailSeed = seedFrom(seed, 2);
  const cliffSeed = seedFrom(seed, 3);
  const patchSeed = seedFrom(seed, 4);
  const rockSeed = seedFrom(seed, 5);
  const warpSeeds = [seedFrom(seed, 8, 0), seedFrom(seed, 8, 1), seedFrom(seed, 8, 2), seedFrom(seed, 8, 3)];
  const patchSeeds = [patchSeed, seedFrom(seed, 4, 1), seedFrom(seed, 4, 2)];
  const rockSeeds = [rockSeed, seedFrom(seed, 5, 1), seedFrom(seed, 5, 2)];
  const bandSeeds = [seedFrom(seed, 9, 0), seedFrom(seed, 9, 1)];
  // The banks' break-up (with water only): tongues, gravel patches, stony spots.
  const banks = recipe.water !== undefined;
  const bankSeeds = [seedFrom(seed, 10, 0), seedFrom(seed, 10, 1), seedFrom(seed, 10, 2)];
  const gravelSeeds = [seedFrom(seed, 10, 3), seedFrom(seed, 10, 4), seedFrom(seed, 10, 5)];

  /* -- the meander: tc(s) = A1 (1 - cos k1 s) - A2 (1 - cos k2 s): zero offset and zero slope at the
   *    bridge, so the river crosses the bridge segment at its midpoint at right angles. Tabulated. */
  const mr = rng(seed, 6);
  const A1 = 0.025 * L * (0.6 + 0.4 * mr());
  const k1 = (2 * Math.PI) / (L * (0.45 + 0.2 * mr()));
  const A2 = 0.008 * L * (0.6 + 0.4 * mr());
  const k2 = (2 * Math.PI) / (L * (0.2 + 0.1 * mr()));
  const sFlip = mr() < 0.5 ? 1 : -1;
  const TABLE = 2048;
  const sMin = -0.75 * L;
  const sStep = (1.5 * L) / TABLE;
  const sInv = 1 / sStep;
  const tcTable = new Float64Array(TABLE + 1);
  const scaleTable = new Float64Array(TABLE + 1); // 1 / sqrt(1 + tc'(s)^2): perpendicular distance from |t - tc|
  for (let i = 0; i <= TABLE; i++) {
    const s = sMin + i * sStep;
    tcTable[i] = sFlip * (A1 * (1 - Math.cos(k1 * s)) - A2 * (1 - Math.cos(k2 * s)));
    const slope = sFlip * (A1 * k1 * Math.sin(k1 * s) - A2 * k2 * Math.sin(k2 * s));
    scaleTable[i] = 1 / Math.sqrt(1 + slope * slope);
  }

  // Outputs of riverAt, read right after the call (no allocation).
  let rvSigned = 0; // signed distance across the river, + on b's side
  let rvDist = 0;
  function riverAt(x: number, z: number): void {
    const px = x - mx;
    const pz = z - mz;
    const s = px * dx + pz * dz;
    const t = px * nx + pz * nz;
    let f = (s - sMin) * sInv;
    if (f < 0) f = 0;
    else if (f > TABLE) f = TABLE;
    let i = Math.floor(f);
    if (i >= TABLE) i = TABLE - 1;
    const u = f - i;
    const tc = tcTable[i] + (tcTable[i + 1] - tcTable[i]) * u;
    const sc = scaleTable[i] + (scaleTable[i + 1] - scaleTable[i]) * u;
    rvSigned = (t - tc) * sc;
    rvDist = rvSigned < 0 ? -rvSigned : rvSigned;
  }

  /** 0 on the banks, rising to 1 at the top of the valley sides. */
  const valleyT = (r: number): number => smoothstep(hb, hb + valley, r);

  /** The river's own profile for r < hb: the bed below the waterline, then the bank. */
  function riverProfile(r: number): number {
    if (r < water) {
      const q = r / water;
      return waterline - depth * (1 - q * q);
    }
    return waterline + bank * smoothstep(water, hb, r);
  }

  /** Hill height above the bank level, from the three lowest octaves (u in [0, 1]) or all four. */
  function hillsU(x: number, z: number, octaves: number): number {
    const sx = x * hillInv;
    const sz = z * hillInv;
    let sum = vnoise(hillSeeds[0], sx, sz) * 0.5333;
    sum += vnoise(hillSeeds[1], sx * 2, sz * 2) * 0.2667;
    sum += vnoise(hillSeeds[2], sx * 4, sz * 4) * 0.1333;
    if (octaves > 3) sum += vnoise(hillSeeds[3], sx * 8, sz * 8) * 0.0667;
    return 0.5 + 0.5 * sum;
  }
  const hillsOf = (u: number): number => relief * (0.15 + 1.4 * u * u);

  /** The smooth ground: river, valley and the three low hill octaves; no terraces, roads or town. */
  function lowFreq(x: number, z: number): number {
    riverAt(x, z);
    const r = rvDist;
    if (r < hb) return riverProfile(r);
    return waterline + bank + valleyT(r) * hillsOf(hillsU(x, z, 3));
  }

  /* -- the town. */
  const [tcx, tcz] = recipe.town.centre;
  const townR = recipe.town.radius;
  const townLevel = lowFreq(tcx, tcz);
  riverAt(tcx, tcz);
  const townSide = rvSigned > 0 ? 1 : -1; // which bank the town is on

  /* -- the road network. */
  const roadHalf = roadHalfWidth(recipe); // half-width of the surface
  const roadReach = 12 * roadHalf; // farthest distance any road effect reaches
  const roadLower = 0.05 * roadHalf;
  const roads = planRoads();

  // Segments, flat.
  const segs: number[] = [];
  for (const road of roads) {
    const p = road.points;
    const n = road.closed ? p.length : p.length - 1;
    for (let i = 0; i < n; i++) {
      const q = p[(i + 1) % p.length];
      segs.push(p[i][0], p[i][1], q[0], q[1]);
    }
  }
  const segCount = segs.length / 4;
  const segA = new Float64Array(segs);
  // Coarse bins of candidate segments: every segment that comes within roadReach of a bin (plus a margin).
  const bins = 64;
  const binSize = L / bins;
  const binInv = 1 / binSize;
  const binStart = new Int32Array(bins * bins + 1);
  const binList: number[] = [];
  const reachSq = (roadReach + binSize * 1.5) ** 2;
  for (let bj = 0; bj < bins; bj++) {
    for (let bi = 0; bi < bins; bi++) {
      binStart[bj * bins + bi] = binList.length;
      const cx = X0 + (bi + 0.5) * binSize;
      const cz = Z0 + (bj + 0.5) * binSize;
      for (let k = 0; k < segCount; k++) {
        if (segmentDistSq(cx, cz, segA[k * 4], segA[k * 4 + 1], segA[k * 4 + 2], segA[k * 4 + 3]) <= reachSq) binList.push(k);
      }
    }
  }
  binStart[bins * bins] = binList.length;
  const binSegs = new Int32Array(binList);

  /** The bin of candidate segments for (x, z), clamped to the grid. */
  function binOf(x: number, z: number): number {
    let bi = Math.floor((x - X0) * binInv);
    let bj = Math.floor((z - Z0) * binInv);
    if (bi < 0) bi = 0;
    else if (bi >= bins) bi = bins - 1;
    if (bj < 0) bj = 0;
    else if (bj >= bins) bj = bins - 1;
    return bj * bins + bi;
  }

  // Output of roadAt: the distance to the nearest road centreline.
  let rdDist = Infinity;
  function roadAt(x: number, z: number): void {
    const b = binOf(x, z);
    let best = Infinity;
    for (let k = binStart[b], end = binStart[b + 1]; k < end; k++) {
      const o = binSegs[k] * 4;
      const sx = segA[o], sz = segA[o + 1];
      const ex = segA[o + 2] - sx, ez = segA[o + 3] - sz;
      const len2 = ex * ex + ez * ez;
      let t = len2 > 0 ? ((x - sx) * ex + (z - sz) * ez) / len2 : 0;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const px = sx + ex * t, pz = sz + ez * t;
      const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
      if (d2 < best) best = d2;
    }
    rdDist = best === Infinity ? Infinity : Math.sqrt(best);
  }

  /**
   * The level the roads give (x, z): every segment within 3 half-widths proposes the smooth ground at
   * its own nearest centreline point (lowered a little), weighted by 1 - smoothstep(half, 3 half, d).
   * Each proposal and weight is continuous in (x, z), so the blend is too; taking only the nearest
   * segment's level would jump along the bisector on the inside of a bend. Outputs: rlLevel, rlWeight
   * (the largest weight, the share the roads take of the height).
   */
  let rlLevel = 0;
  let rlWeight = 0;
  function roadLevel(x: number, z: number): void {
    const b = binOf(x, z);
    const reach = 3 * roadHalf;
    let sumW = 0;
    let sumL = 0;
    let maxW = 0;
    for (let k = binStart[b], end = binStart[b + 1]; k < end; k++) {
      const o = binSegs[k] * 4;
      const sx = segA[o], sz = segA[o + 1];
      const ex = segA[o + 2] - sx, ez = segA[o + 3] - sz;
      const len2 = ex * ex + ez * ez;
      let t = len2 > 0 ? ((x - sx) * ex + (z - sz) * ez) / len2 : 0;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const px = sx + ex * t, pz = sz + ez * t;
      const d = Math.sqrt((x - px) * (x - px) + (z - pz) * (z - pz));
      if (d >= reach) continue;
      const w = 1 - smoothstep(roadHalf, reach, d);
      if (w <= 0) continue;
      sumW += w;
      sumL += w * (lowFreq(px, pz) - roadLower);
      if (w > maxW) maxW = w;
    }
    rlWeight = maxW;
    rlLevel = sumW > 0 ? sumL / sumW : 0;
  }

  /** 1 where the road surface lies, before the river cut-out. */
  const surface = (d: number): number => 1 - smoothstep(roadHalf, roadHalf * 1.5, d);
  /** Roads do not touch the river corridor: the bridge carries them over it. */
  const overLand = (r: number): number => smoothstep(0.8 * hb, 0.95 * hb, r);
  const townAt = (dt: number): number => 1 - smoothstep(0.9 * townR, townR, dt);

  /* ----------------------------------------------------------------- height */

  // State of the last evalHeight, read by weights.
  let stR = 0;
  let stT = 0;
  let stCliff = 0;
  let stRoadD = Infinity;
  let stTownD = 0;
  let stH = 0;

  function evalHeight(x: number, z: number): number {
    riverAt(x, z);
    const r = rvDist;
    roadAt(x, z);
    const rd = rdDist;
    const tdx = x - tcx, tdz = z - tcz;
    const td = Math.sqrt(tdx * tdx + tdz * tdz);
    let h: number;
    let tv = 0;
    let cz = 0;
    if (r < hb) {
      h = riverProfile(r);
    } else {
      tv = valleyT(r);
      h = waterline + bank;
      if (tv > 0) {
        let hills = hillsOf(hillsU(x, z, 4));
        // Cliff zones: away from the valley floor, the roads and the town; only then is the noise read.
        const allowed = smoothstep(0.4, 0.8, tv) * smoothstep(3 * roadHalf, roadReach, rd) * smoothstep(1.2 * townR, 2 * townR, td);
        if (allowed > 0) cz = allowed * smoothstep(0.15, 0.35, vnoise(cliffSeed, x * cliffInv, z * cliffInv));
        if (cz > 0) {
          const q = hills / step;
          const fl = Math.floor(q);
          const terraced = (fl + smoothstep(0.88, 1, q - fl)) * step;
          hills += (terraced - hills) * cz;
        }
        h += tv * (hills + detailAmp * vnoise(detailSeed, x * detailInv, z * detailInv));
      }
    }
    // Roads level their corridor to the smooth ground at the centreline, a little lower.
    if (rd < 3 * roadHalf) {
      const land = overLand(r);
      if (land > 0) {
        roadLevel(x, z);
        const k = rlWeight * land;
        if (k > 0) h += (rlLevel - h) * k;
      }
    }
    // The town is a flat disc, blended out to 1.6 radii, never into the river.
    if (td < 1.6 * townR) {
      const k = (1 - smoothstep(townR, 1.6 * townR, td)) * smoothstep(hb, hb + 0.5 * valley, r);
      h += (townLevel - h) * k;
    }
    if (h < g.heightMin) h = g.heightMin;
    else if (h > g.heightMax) h = g.heightMax;
    stR = r;
    stT = tv;
    stCliff = cz;
    stRoadD = rd;
    stTownD = td;
    stH = h;
    return h;
  }

  const E = 0.25;
  // Outputs of normalAt.
  let nX = 0, nY = 1, nZ = 0;
  function normalAt(x: number, z: number): void {
    const hl = evalHeight(x - E, z);
    const hr = evalHeight(x + E, z);
    const hd = evalHeight(x, z - E);
    const hu = evalHeight(x, z + E);
    const gx = (hl - hr) / (2 * E);
    const gz = (hd - hu) / (2 * E);
    const len = Math.sqrt(gx * gx + 1 + gz * gz);
    nX = gx / len;
    nY = 1 / len;
    nZ = gz / len;
  }

  /* ---------------------------------------------------------------- weights */

  const cover = new Float64Array(GROUND_MATERIALS.length);
  // Top layer first: each layer takes its coverage of what the layers above left over; grass gets the rest.
  const ORDER = [BLACKTOP, FLAGSTONE, RUT, ARROYO, WASH, STRATA, GRANITE, STONE, SANDSTONE, SOIL, EARTH];

  /** Three octaves at non-power-of-two ratios (1, 2.3, 5.3) at the warped position; about [-1, 1]. */
  function patchNoise(seeds: number[], inv: number, wx: number, wz: number): number {
    return 0.6 * vnoise(seeds[0], wx * inv, wz * inv)
      + 0.28 * vnoise(seeds[1], wx * inv * 2.3 + 17.1, wz * inv * 2.3 - 5.7)
      + 0.12 * vnoise(seeds[2], wx * inv * 5.3 - 3.3, wz * inv * 5.3 + 11.9);
  }

  function weights(x: number, z: number, out?: Float32Array): Float32Array {
    const w = out ?? new Float32Array(GROUND_MATERIALS.length);
    normalAt(x, z);
    evalHeight(x, z);
    const slope = Math.sqrt(nX * nX + nZ * nZ) / nY;
    const steep = smoothstep(1.0, 1.6, slope);
    const r = stR;
    const tv = stT;
    const land = overLand(r);
    const town = townAt(stTownD);
    const road = surface(stRoadD) * land;
    const above = stH - waterline - bank; // metres above the bank level
    const cliffy = smoothstep(0.05, 0.3, stCliff);
    // The warped position the selectors read: a coarse and a fine displacement.
    const wx = x + warpAmp * vnoise(warpSeeds[0], x * warpInv, z * warpInv)
      + warpFineAmp * vnoise(warpSeeds[2], x * warpFineInv, z * warpFineInv);
    const wz = z + warpAmp * vnoise(warpSeeds[1], x * warpInv + 7.3, z * warpInv - 2.9)
      + warpFineAmp * vnoise(warpSeeds[3], x * warpFineInv - 4.1, z * warpFineInv + 8.6);
    // Two noises that move the valley bands' edges along and across the flow.
    const nb = vnoise(bandSeeds[0], wx * bandInv, wz * bandInv);
    const nb2 = vnoise(bandSeeds[1], wx * bandInv * 2.7 + 3.1, wz * bandInv * 2.7 - 6.2);
    // Value noise sits mostly within +-0.5, so the mixes are doubled and clamped to use the full range.
    const bandA = Math.max(-1, Math.min(1, 2 * (0.65 * nb + 0.35 * nb2)));
    const bandB = Math.max(-1, Math.min(1, 2 * (0.65 * nb2 - 0.35 * nb)));

    cover[BLACKTOP] = road;
    cover[FLAGSTONE] = town;
    cover[RUT] = (1 - smoothstep(roadHalf * 1.5, roadHalf * 2.5, stRoadD)) * land * (1 - town);
    // The bed is arroyo everywhere below the waterline; in places it creeps a little up the bank.
    const creep = smoothstep(0, 0.8, bandB) * 0.6 * bank;
    cover[ARROYO] = smoothstep(0, 0.3 * depth, waterline + creep - stH);
    // Gravel bars whose outer edge wanders between a tenth and nine tenths of the bank.
    const washOut = water + (0.5 + 0.4 * bandA) * (hb - water);
    cover[WASH] = smoothstep(0.8 * water, water, r) * (1 - smoothstep(washOut - 0.15 * (hb - water), washOut + 0.15 * (hb - water), r));
    // Cliff faces are layered by height: strata in the upper part of every half step, granite between.
    const band = stH / (0.5 * step) - Math.floor(stH / (0.5 * step));
    cover[STRATA] = steep * cliffy * smoothstep(0.25, 0.4, band);
    // Steep faces (what strata left of a cliff, and every steep face outside the cliff zones), and the
    // bare tops of the highest hills.
    cover[GRANITE] = Math.max(steep, smoothstep(0.92, 1.05, above / (1.2 * relief)));
    // Scree and rocky ground: moderate slopes below the faces, and rocky patches high on the hills.
    const scree = smoothstep(0.45, 0.8, slope) * (1 - steep);
    const high = smoothstep(0.35, 0.6, above / (1.2 * relief));
    const rocky = high > 0 ? smoothstep(0.3, 0.5, patchNoise(rockSeeds, rockInv, wx, wz)) * high : 0;
    cover[STONE] = Math.max(scree, rocky);
    // The valley sides: both edges of the sandstone band wander.
    const sLo = 0.14 + 0.1 * bandA;
    const sHi = 0.78 + 0.12 * bandB;
    cover[SANDSTONE] = smoothstep(sLo - 0.06, sLo + 0.06, tv) * (1 - smoothstep(sHi - 0.08, sHi + 0.08, tv)) * (1 - steep) * 0.95;
    // Damp ground whose reach from the river varies from a fifth to nearly twice its mean along the flow.
    const soilOut = hb + 0.35 * valley * (1 + 0.8 * bandB);
    cover[SOIL] = (1 - smoothstep(soilOut - 0.1 * valley, soilOut + 0.1 * valley, r)) * smoothstep(0.9 * water, water * 1.1, r) * 0.95;
    cover[EARTH] = smoothstep(0.15, 0.4, patchNoise(patchSeeds, patchInv, wx, wz)) * 0.9;
    if (banks) {
      const zone = smoothstep(0.9 * water, water, r) * (1 - smoothstep(hb + 0.3 * valley, hb + 0.4 * valley, r));
      if (zone > 0) {
        const along = (x - mx) * dx + (z - mz) * dz;
        // Tongues: two octaves of a noise stretched across the flow (about 11 and 5 m along, 45 and 20 m across), the
        // edges roughened by a fine one. The noise is in -1..1.
        const t = vnoise(bankSeeds[0], along * BANK_TONGUE_ALONG, r * BANK_TONGUE_ACROSS)
          + 0.6 * vnoise(bankSeeds[0] ^ 0x5bd1e995, along * BANK_TONGUE_ALONG * 2.3, r * BANK_TONGUE_ACROSS * 2.3)
          + 0.3 * vnoise(bankSeeds[1], wx * 0.2, wz * 0.2);
        const tongue = zone * smoothstep(-0.2, 0.0, t);
        const gravel = zone * (1 - tongue) * smoothstep(0.3, 0.45, patchNoise(gravelSeeds, BANK_GRAVEL_INV, wx, wz));
        const stony = zone * smoothstep(0.72, 0.82, vnoise(bankSeeds[2], wx * BANK_STONY_INV, wz * BANK_STONY_INV));
        cover[WASH] = Math.max(cover[WASH] * (1 - 0.9 * tongue), gravel);
        // The bed's creep up the bank (the orange strip at the water's edge) is broken too, never the bed under water.
        if (stH > waterline) cover[ARROYO] *= 1 - 0.8 * tongue;
        cover[SOIL] *= 1 - tongue;
        cover[SANDSTONE] *= 1 - 0.8 * tongue;
        cover[STONE] = Math.max(cover[STONE], stony);
      }
    }
    if (grid !== undefined && town > 0) {
      // The street town: paving where people walk, flagstone; blacktop stops at the town; the rest is yards.
      const edge = Math.min(gridPavedDistance(grid, x, z), stRoadD - roadHalf);
      cover[BLACKTOP] = road * (1 - town);
      cover[FLAGSTONE] = town * (1 - smoothstep(0, PAVING_FEATHER, edge)) * land;
      const worn = 1 - smoothstep(0, YARD_WORN, edge);
      const yard = 0.35 + 0.3 * smoothstep(-0.2, 0.3, patchNoise(patchSeeds, patchInv, wx, wz)) + 0.25 * worn;
      cover[EARTH] = Math.max(cover[EARTH], town * yard);
    }

    let rest = 1;
    for (const m of ORDER) {
      const c = cover[m] * rest;
      w[m] = c;
      rest -= c;
    }
    w[GRASS] = rest;
    return w;
  }

  // The street town's grid; set after the plain world below exists, because the junction is found on it.
  let grid: TownGrid | undefined;
  const fn: WorldFn = {
    height: evalHeight,
    normal(x, z) {
      normalAt(x, z);
      return [nX, nY, nZ];
    },
    weights,
    roadMask(x, z) {
      riverAt(x, z);
      const r = rvDist;
      roadAt(x, z);
      const plain = surface(rdDist) * overLand(r);
      if (grid === undefined) return plain;
      const town = townAt(Math.hypot(x - tcx, z - tcz));
      if (town <= 0) return plain;
      const paved = (1 - smoothstep(0, PAVING_FEATHER, Math.min(gridPavedDistance(grid, x, z), rdDist - roadHalf))) * overLand(r);
      return plain * (1 - town) + paved * town;
    },
    townMask(x, z) {
      return townAt(Math.hypot(x - tcx, z - tcz));
    },
    waterline,
    roads,
    river: {
      waterHalfWidth: water,
      bankHalfWidth: hb,
      across(x, z) {
        riverAt(x, z);
        return rvSigned;
      },
      along: (x, z) => (x - mx) * dx + (z - mz) * dz,
      centre(s) {
        const tc = sFlip * (A1 * (1 - Math.cos(k1 * s)) - A2 * (1 - Math.cos(k2 * s)));
        return [mx + dx * s + nx * tc, mz + dz * s + nz * tc];
      },
      direction(s) {
        const slope = sFlip * (A1 * k1 * Math.sin(k1 * s) - A2 * k2 * Math.sin(k2 * s));
        const l = Math.hypot(1, slope);
        return [(dx + nx * slope) / l, (dz + nz * slope) / l];
      },
    },
  };
  const plan = recipe.town.plan;
  if (plan === undefined) return fn;
  const st = townStreets(recipe, fn);
  grid = planTownGrid(st.centre, plan, st.loop, st.junction);
  fn.town = grid;
  fn.roads = [...roads, ...grid.streets.map((s): RoadPolyline => ({ id: s.id, points: [s.mouth, s.end], closed: false }))];
  return fn;

  /* ------------------------------------------------------------- road plan */

  function planRoads(): RoadPolyline[] {
    const pr = rng(seed, 7);
    const out: RoadPolyline[] = [];
    const inside = (x: number, z: number): [number, number] => [
      Math.min(X1, Math.max(X0, x)),
      Math.min(Z1, Math.max(Z0, z)),
    ];

    // The loop: twelve points at 0.6 radii, jittered, inside the town.
    const loop: [number, number][] = [];
    const N = 12;
    for (let i = 0; i < N; i++) {
      const a = ((i + (pr() - 0.5) * 0.4) / N) * Math.PI * 2;
      const rad = townR * 0.6 * (0.9 + 0.2 * pr());
      loop.push([tcx + Math.cos(a) * rad, tcz + Math.sin(a) * rad]);
    }
    out.push({ id: 'loop', points: loop, closed: true });
    const nearestLoop = (x: number, z: number): [number, number] => {
      let best = loop[0];
      let bd = Infinity;
      for (const p of loop) {
        const d = (p[0] - x) ** 2 + (p[1] - z) ** 2;
        if (d < bd) { bd = d; best = p; }
      }
      return best;
    };

    /** Whether the straight path p -> q stays on `side` of the river, at least `clear` from it. */
    const clearOf = (p: [number, number], q: [number, number], side: number, clear: number): boolean => {
      const n = Math.max(2, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / Math.max(1, L / 256)));
      for (let i = 0; i <= n; i++) {
        riverAt(p[0] + ((q[0] - p[0]) * i) / n, p[1] + ((q[1] - p[1]) * i) / n);
        if (rvSigned * side < clear) return false;
      }
      return true;
    };
    /** p -> two jittered intermediate points -> q, keeping clear of the river (straight if the jitter is not). */
    const wander = (p: [number, number], q: [number, number], side: number, clear: number): [number, number][] => {
      const ex = q[0] - p[0], ez = q[1] - p[1];
      const len = Math.hypot(ex, ez);
      const px = -ez / (len || 1), pz = ex / (len || 1);
      const j1 = (pr() - 0.5) * 0.16 * len;
      const j2 = (pr() - 0.5) * 0.16 * len;
      const m1 = inside(p[0] + ex / 3 + px * j1, p[1] + ez / 3 + pz * j1);
      const m2 = inside(p[0] + (2 * ex) / 3 + px * j2, p[1] + (2 * ez) / 3 + pz * j2);
      if (clearOf(p, m1, side, clear) && clearOf(m1, m2, side, clear) && clearOf(m2, q, side, clear)) return [m1, m2];
      return [];
    };
    /** Where the ray from p along (ux, uz) leaves the grid. */
    const toEdge = (p: [number, number], ux: number, uz: number): [number, number] => {
      let t = Infinity;
      if (ux > 0) t = Math.min(t, (X1 - p[0]) / ux);
      if (ux < 0) t = Math.min(t, (X0 - p[0]) / ux);
      if (uz > 0) t = Math.min(t, (Z1 - p[1]) / uz);
      if (uz < 0) t = Math.min(t, (Z0 - p[1]) / uz);
      const e = inside(p[0] + ux * t, p[1] + uz * t);
      // Snap the coordinate that reached the edge exactly onto it.
      const dxs = [Math.abs(e[0] - X0), Math.abs(e[0] - X1)];
      const dzs = [Math.abs(e[1] - Z0), Math.abs(e[1] - Z1)];
      if (Math.min(...dxs) <= Math.min(...dzs)) e[0] = dxs[0] <= dxs[1] ? X0 : X1;
      else e[1] = dzs[0] <= dzs[1] ? Z0 : Z1;
      return e;
    };

    // The bridge road: loop -> approach -> town-side end -> far end -> exit -> the far edge.
    const near: [number, number] = townSide > 0 ? [bx, bz] : [ax, az];
    const far: [number, number] = townSide > 0 ? [ax, az] : [bx, bz];
    const ux = (far[0] - near[0]) / span, uz = (far[1] - near[1]) / span;
    const reach = Math.max(hb, 4 * roadHalf);
    const approach = inside(near[0] - ux * reach, near[1] - uz * reach);
    const exit = inside(far[0] + ux * reach, far[1] + uz * reach);
    const start = nearestLoop(approach[0], approach[1]);
    const bridgeRoad: [number, number][] = [start, ...wander(start, approach, townSide, hb), approach, near, far, exit];
    const edge = toEdge(exit, ux, uz);
    if (edge[0] !== exit[0] || edge[1] !== exit[1]) bridgeRoad.push(...wander(exit, edge, -townSide, hb), edge);
    out.push({ id: 'bridge', points: bridgeRoad, closed: false });

    // Spurs: from the loop to up to two edges on the town's side of the river, clear of the valley.
    const candidates: [number, number, number][] = []; // x, z, edge index
    for (let e = 0; e < 4; e++) {
      for (const f of [0.2, 0.35, 0.5, 0.65, 0.8]) {
        const along = e < 2 ? Z0 + f * L : X0 + f * L;
        candidates.push(e === 0 ? [X0, along, e] : e === 1 ? [X1, along, e] : e === 2 ? [along, Z0, e] : [along, Z1, e]);
      }
    }
    // A seeded order (Fisher-Yates) so the spurs differ per seed.
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(pr() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }
    const used = new Set<number>();
    const bridgeEdge = edge[0] === X0 ? 0 : edge[0] === X1 ? 1 : edge[1] === Z0 ? 2 : 3;
    used.add(bridgeEdge);
    let spurN = 0;
    for (const clear of [hb + 0.5 * valley, hb + 2 * roadHalf]) {
      for (const [cx, cz, e] of candidates) {
        if (spurN >= 2) break;
        if (used.has(e)) continue;
        const end: [number, number] = [cx, cz];
        const from = nearestLoop(cx, cz);
        if (!clearOf(from, end, townSide, clear)) continue;
        used.add(e);
        out.push({ id: `spur-${spurN++}`, points: [from, ...wander(from, end, townSide, clear), end], closed: false });
      }
    }
    return out;
  }
}

function segmentDistSq(x: number, z: number, sx: number, sz: number, ex: number, ez: number): number {
  const vx = ex - sx, vz = ez - sz;
  const len2 = vx * vx + vz * vz;
  let t = len2 > 0 ? ((x - sx) * vx + (z - sz) * vz) / len2 : 0;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const px = sx + vx * t - x, pz = sz + vz * t - z;
  return px * px + pz * pz;
}
