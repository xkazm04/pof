/**
 * Rock clusters (world revision 2, plan P6, Task 4 rulings 2 and 3): rocks read as geology, groups with one
 * dominant boulder and clearings between, instead of revision 1's even scatter. Used only when the recipe has
 * `rocks`.
 *
 * - Centres: a seeded Poisson-disc set at `clusterSpacing` (12 m in the r2 recipes, so kept clusters can stand
 *   close enough to read as one outcrop), each kept with probability equal to the stony ground weight times a
 *   low-frequency, high-contrast density field (`clusterDensity`: two octaves of value noise at
 *   `DENSITY_WAVELENGTH` and half of it, 0 over a bit more than half of the land, rising over a smooth ramp, not a
 *   hard edge, to `DENSITY_MAX`), so stony ground is either gathered into outcrops or left as a clearing (ledger
 *   R26: density variation before the count); never in the town, on a road, below `waterline + 0.2` or in the
 *   bridge site.
 * - Worked stone (`WORKED_STONE`, asset ids: the carved `waystone`) is man-made: never a dominant, never scaled
 *   above `WORKED_STONE_SCALE_MAX`.
 * - Each kept centre gets `clusterRocks[0]..[1]` rocks: the share u^(1 / density) of the range for a seeded
 *   uniform u, so clusters grow where the field is dense and shrink toward a clearing. The first is the DOMINANT, at the
 *   centre, scale 1.6 to `dominantScaleMax`. The others take scales 0.4 + 0.7 u^1.6 (most between 0.4 and
 *   1.1), largest first, and each is set against an earlier rock of the cluster (the dominant for six in
 *   ten, else a random earlier one) at 0.7 to 1.0 of the sum of their radii, in a seeded direction, so it
 *   touches or nearly touches that rock; a spot nearer another rock than 0.65 of the sum of their radii, or
 *   excluded, is tried again (12 tries, then the rock is skipped). The dominants are placed first, for every
 *   cluster, and the other rocks then keep that spacing from every dominant and from every rock placed before
 *   them, of any cluster, so neighbouring clusters touch but do not interpenetrate.
 * - A rock's radius is half the mean of its footprint's sides, scaled. Every rock stands with its whole footprint
 *   (at any yaw) 1 m inside the grid, so the ground under it exists. Every rock gets a seeded yaw and a
 *   burial share within `burial`.
 *
 * `placeRockClusters` grounds every planned rock (`groundRock`), drops a refused rock and every rock set
 * against it (so no rock is left floating away from its group) and drops a cluster whose dominant is refused or
 * that keeps fewer than `clusterRocks[0]` rocks.
 * Then the per-cell cap: clusters in order, a cluster is dropped whole when any of its rocks would take its
 * cell past `CLUSTER_ROCKS_PER_CELL`; rock k of a cell is entity `cellEntityId(grid, x, z, 1 + k)`.
 */
import { cellAt, cellEntityId, cellIndex } from '@pof-std/engine-world';
import type { Vec2 } from './geometry2d.ts';
import { groundRock, rockBox, rockGround, type GroundedRock, type RockGround } from './grounding.ts';
import { assetSize, type KitAsset } from './kits/kitTypes.ts';
import { poissonDisc } from './poisson.ts';
import type { Recipe, RockRecipe } from './recipe.ts';
import { hash2, rng, seedFrom } from './rng.ts';
import { GROUND_MATERIALS, type WorldFn } from './worldFn.ts';

/**
 * Rocks a cell may hold in a revision 2 world. A cell has 2048 local entity ids (engine-world's
 * `ENTITIES_PER_CELL`); local 0 is the cell's terrain and nothing else takes a local id, so 1..64 are free.
 */
export const CLUSTER_ROCKS_PER_CELL = 64;
/** Metres: the density field's longer wavelength. */
export const DENSITY_WAVELENGTH = 200;
/** The density field's largest value: where it is above 1, partly stony ground keeps more centres than its weight alone. */
export const DENSITY_MAX = 1.5;
/** The field's noise value (about -0.6..0.6, median 0) where the ramp starts and where it reaches DENSITY_MAX. */
const DENSITY_FROM = -0.05;
const DENSITY_TO = 0.2;
/** Rock assets that are worked stone (man-made), by id: never a dominant, never scaled above WORKED_STONE_SCALE_MAX. */
export const WORKED_STONE: ReadonlySet<string> = new Set(['waystone']);
export const WORKED_STONE_SCALE_MAX = 1.2;
/** The dominant's least scale. */
export const DOMINANT_SCALE_MIN = 1.6;
const SATELLITE_MIN = 0.4;
const SATELLITE_SPAN = 0.7;
const TRIES = 12;
const STONY = (['granite', 'stone', 'sandstone', 'strata'] as const).map((m) => GROUND_MATERIALS.indexOf(m));

/** The stony ground weight (granite, stone, sandstone, strata) at (x, z). */
export function stonyWeight(fn: WorldFn, x: number, z: number, w = new Float32Array(GROUND_MATERIALS.length)): number {
  fn.weights(x, z, w);
  return STONY.reduce((sum, m) => sum + w[m], 0);
}

const INV31 = 1 / 2147483648;
function vnoise(seed: number, x: number, z: number): number {
  const fx = Math.floor(x), fz = Math.floor(z);
  const tx = x - fx, tz = z - fz;
  const sx = tx * tx * (3 - 2 * tx), sz = tz * tz * (3 - 2 * tz);
  const a = hash2(seed, fx, fz) * INV31, b = hash2(seed, fx + 1, fz) * INV31;
  const c = hash2(seed, fx, fz + 1) * INV31, d = hash2(seed, fx + 1, fz + 1) * INV31;
  const ab = a + (b - a) * sx, cd = c + (d - c) * sx;
  return ab + (cd - ab) * sz;
}

/** The cluster density field at (x, z): 0 in a clearing, up to `DENSITY_MAX` where clusters gather. */
export function clusterDensity(seed: number, x: number, z: number): number {
  const s = seedFrom(seed, 231);
  const n = 0.75 * vnoise(s, x / DENSITY_WAVELENGTH, z / DENSITY_WAVELENGTH) + 0.25 * vnoise(s ^ 0x5bd1e995, (2 * x) / DENSITY_WAVELENGTH, (2 * z) / DENSITY_WAVELENGTH);
  const t = Math.min(1, Math.max(0, (n - DENSITY_FROM) / (DENSITY_TO - DENSITY_FROM)));
  return DENSITY_MAX * t * t * (3 - 2 * t);
}

export interface PlannedRock {
  asset: KitAsset;
  at: Vec2;
  yaw: number;
  scale: number;
  burial: number;
  radius: number;
  /** The index (in the cluster) of the rock it was set against; -1 for the dominant. */
  against: number;
}

export interface RockCluster {
  centre: Vec2;
  /** The dominant first. */
  rocks: PlannedRock[];
}

/** The farthest a rock's footprint corner reaches from its centre, at any yaw. */
const reachOf = (a: KitAsset, s: number): number => Math.hypot(Math.max(-a.footprint.min[0], a.footprint.max[0]), Math.max(-a.footprint.min[1], a.footprint.max[1])) * s;
const radiusOf = (a: KitAsset, s: number): number => ((a.footprint.max[0] - a.footprint.min[0] + a.footprint.max[1] - a.footprint.min[1]) / 4) * s;

/** The clusters before grounding (see the header). `excluded` says where no rock may stand. */
export function planRockClusters(recipe: Recipe, fn: WorldFn, assets: KitAsset[], excluded: (x: number, z: number) => boolean): RockCluster[] {
  const rocks = recipe.rocks as RockRecipe;
  const g = recipe.grid;
  const rand = rng(recipe.seed, 230);
  const points = poissonDisc(g.originX, g.originZ, g.originX + g.cellsX * g.cellSize, g.originZ + g.cellsZ * g.cellSize, rocks.clusterSpacing, rand);
  const w = new Float32Array(GROUND_MATERIALS.length);
  const out: RockCluster[] = [];
  const pick = (r: number): KitAsset => assets[Math.min(assets.length - 1, Math.floor(r * assets.length))];
  const natural = assets.filter((a) => !WORKED_STONE.has(a.id));
  if (natural.length === 0) throw new Error('planRockClusters: every rock asset is worked stone; a dominant needs a natural rock');
  const pickNatural = (r: number): KitAsset => natural[Math.min(natural.length - 1, Math.floor(r * natural.length))];
  // Every rock of the clusters planned so far, bucketed by BUCKET metres, for the spacing between clusters.
  const BUCKET = 16;
  const buckets = new Map<string, PlannedRock[]>();
  const crowded = (p: Vec2, rad: number, skip: PlannedRock | undefined): boolean => {
    const bx = Math.floor(p[0] / BUCKET), bz = Math.floor(p[1] / BUCKET);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (const q of buckets.get(`${bx + dx},${bz + dz}`) ?? []) if (q !== skip && Math.hypot(q.at[0] - p[0], q.at[1] - p[1]) < 0.65 * (q.radius + rad)) return true;
      }
    }
    return false;
  };
  const [nMin, nMax] = rocks.clusterRocks;
  const [b0, b1] = rocks.burial;
  const [gx0, gz0] = [g.originX, g.originZ];
  const [gx1, gz1] = [g.originX + g.cellsX * g.cellSize, g.originZ + g.cellsZ * g.cellSize];
  // Inside the grid with its whole footprint (a tilted rock leans a little further: 1 m more).
  const inGrid = (x: number, z: number, reach: number): boolean => x - reach - 1 >= gx0 && x + reach + 1 <= gx1 && z - reach - 1 >= gz0 && z + reach + 1 <= gz1;
  const add = (q: PlannedRock): void => {
    const key = `${Math.floor(q.at[0] / BUCKET)},${Math.floor(q.at[1] / BUCKET)}`;
    buckets.set(key, [...(buckets.get(key) ?? []), q]);
  };
  // Pass 1: the kept centres and their dominants (Poisson-spaced, so no two dominants crowd each other).
  const pending: { centre: Vec2; r: () => number; n: number; placed: PlannedRock[] }[] = [];
  points.forEach(([x, z], i) => {
    const keep = rand();
    if (excluded(x, z)) return;
    const density = clusterDensity(recipe.seed, x, z);
    if (keep >= stonyWeight(fn, x, z, w) * density) return;
    const r = rng(recipe.seed, 232, i);
    const n = nMin + Math.min(nMax - nMin, Math.floor(r() ** (1 / Math.max(0.5, density)) * (nMax - nMin + 1)));
    const dom = pickNatural(r());
    const domScale = DOMINANT_SCALE_MIN + r() * Math.max(0, rocks.dominantScaleMax - DOMINANT_SCALE_MIN);
    if (!inGrid(x, z, reachOf(dom, domScale))) return;
    const d: PlannedRock = { asset: dom, at: [x, z], yaw: (r() * 2 - 1) * Math.PI, scale: domScale, burial: b0 + r() * (b1 - b0), radius: radiusOf(dom, domScale), against: -1 };
    add(d);
    pending.push({ centre: [x, z], r, n, placed: [d] });
  });
  // Pass 2: each cluster's other rocks, kept apart from every dominant and every rock placed before them.
  for (const { centre, r, n, placed } of pending) {
    const scales = Array.from({ length: n - 1 }, () => SATELLITE_MIN + SATELLITE_SPAN * r() ** 1.6).sort((p, q) => q - p);
    for (const s of scales) {
      const a = pick(r());
      const sc = WORKED_STONE.has(a.id) ? Math.min(s, WORKED_STONE_SCALE_MAX) : s;
      const rad = radiusOf(a, sc);
      const yaw = (r() * 2 - 1) * Math.PI, burial = b0 + r() * (b1 - b0);
      for (let t = 0; t < TRIES; t++) {
        const against = r() < 0.6 ? 0 : Math.floor(r() * placed.length);
        const o = placed[against];
        const angle = r() * 2 * Math.PI;
        const d = (o.radius + rad) * (0.7 + 0.3 * r());
        const p: Vec2 = [o.at[0] + Math.cos(angle) * d, o.at[1] + Math.sin(angle) * d];
        if (excluded(p[0], p[1]) || !inGrid(p[0], p[1], reachOf(a, sc))) continue;
        if (crowded(p, rad, o)) continue;
        const q: PlannedRock = { asset: a, at: p, yaw, scale: sc, burial, radius: rad, against };
        placed.push(q);
        add(q);
        break;
      }
    }
    out.push({ centre, rocks: placed });
  }
  return out;
}

export interface PlacedRock {
  /** The layout's site fields. */
  entity: number;
  asset: string;
  t: [number, number, number];
  r: [number, number, number, number];
  s: number;
  cell: { x: number; z: number };
  dominant: boolean;
  grounded: GroundedRock;
  box: { min: [number, number, number]; max: [number, number, number] };
  /** The scaled height, and the radius the planner spaced it by. */
  height: number;
  radius: number;
}

export interface PlacedClusters {
  /** Per kept cluster: its centre and its rocks, the dominant first. */
  clusters: { centre: Vec2; rocks: PlacedRock[] }[];
  /** Rocks refused by the burial rule, and rocks dropped with them (set against a refused rock). */
  refused: number;
  dropped: number;
  /** Clusters dropped whole: their dominant refused or fewer than `clusterRocks[0]` rocks left (`refused`), or a cell's cap. */
  droppedClusters: { refused: number; cap: number };
  ground: RockGround;
}

/** Plans, grounds and numbers the clusters (see the header). */
export function placeRockClusters(recipe: Recipe, fn: WorldFn, assets: KitAsset[], excluded: (x: number, z: number) => boolean): PlacedClusters {
  const rocks = recipe.rocks as RockRecipe;
  const g = recipe.grid;
  const ground = rockGround(fn, recipe);
  const perCell = new Map<number, number>();
  const out: PlacedClusters = { clusters: [], refused: 0, dropped: 0, droppedClusters: { refused: 0, cap: 0 }, ground };
  for (const c of planRockClusters(recipe, fn, assets, excluded)) {
    const kept: (GroundedRock | undefined)[] = [];
    c.rocks.forEach((p, k) => {
      if (k > 0 && kept[p.against] === undefined) {
        kept.push(undefined);
        out.dropped++;
        return;
      }
      const gr = groundRock(p.asset, { x: p.at[0], z: p.at[1], yaw: p.yaw, scale: p.scale, burial: p.burial }, ground, rocks.tiltMaxDegrees);
      if (gr.refused) out.refused++;
      kept.push(gr.refused ? undefined : gr);
    });
    if (kept[0] === undefined || kept.filter((k) => k !== undefined).length < rocks.clusterRocks[0]) {
      out.droppedClusters.refused++;
      continue;
    }
    const cells = c.rocks.map((p) => cellAt(g, p.at[0], p.at[1]));
    if (cells.some((q, k) => kept[k] !== undefined && q === undefined)) continue;
    const need = new Map<number, number>();
    kept.forEach((gr, k) => {
      if (gr === undefined) return;
      const ci = cellIndex(g, cells[k]!.x, cells[k]!.z);
      need.set(ci, (need.get(ci) ?? 0) + 1);
    });
    if ([...need].some(([ci, n]) => (perCell.get(ci) ?? 0) + n > CLUSTER_ROCKS_PER_CELL)) {
      out.droppedClusters.cap++;
      continue;
    }
    const placed: PlacedRock[] = [];
    kept.forEach((gr, k) => {
      if (gr === undefined) return;
      const p = c.rocks[k];
      const cell = cells[k]!;
      const ci = cellIndex(g, cell.x, cell.z);
      const local = perCell.get(ci) ?? 0;
      perCell.set(ci, local + 1);
      placed.push({
        entity: cellEntityId(g, cell.x, cell.z, 1 + local), asset: p.asset.id, t: gr.t, r: gr.r, s: p.scale, cell, dominant: k === 0,
        grounded: gr, box: rockBox(p.asset, gr.t, gr.r, p.scale, ground), height: assetSize(p.asset)[1] * p.scale, radius: p.radius,
      });
    });
    out.clusters.push({ centre: c.centre, rocks: placed });
  }
  return out;
}

