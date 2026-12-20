/**
 * `planTown`: the street town of world revision 2 (`recipe.town.plan`, plan P5): lots that share frontage
 * along the square, the streets and the ring lane, the landmark on the square, a tint per building, props
 * at doors and street corners, and the points the anchors and the routes need. A pure function of the
 * recipe, the world function made from it (its `town` grid) and the assets given.
 *
 * - The landmark (`plan.landmark.asset` at `plan.landmark.scale`) stands in the middle of the square's
 *   side 2, its front 0.5 m back from the square's edge, facing street 1 (the square's `n`). It is lot 0.
 * - `mill-approach`: walking out from the junction along the approach road (inside the town, 2 m short of
 *   its radius), the farthest point of the unbroken stretch from which the line to the landmark's front
 *   keeps over street 1's paving (at least 0.5 m inside its edges) where street 1 runs between buildings.
 *   Beyond the junction no lot comes within 0.3 m of that line, so the sightline is clear by construction
 *   and `townProperties.ts` checks it in three dimensions.
 * - Frontages, in the order they are filled: the square's sides (the edges between the street mouths, each
 *   kept 0.5 m clear, and the landmark's lot; side 2, 0, 1, 3), then the ring lane frontage chosen for
 *   `ring-lane-1` (the lane's inner side on the segment, clear of every road end, whose inner side faces the
 *   sun most), then each street's two sides from the square outward, then the other ring lane frontages, the
 *   inner sides first, those nearest a street's end first. A front stands 0.45 to 0.95 m (never more than
 *   `setbackMax`) back from the way's edge (the square's edge, a street's edge at `streetWidth / 2`, the lane's
 *   at the road half-width) and faces it (the asset's local +z, the door side).
 * - A square side never holds one asset twice (R48: two equal market buildings framed the street mouth behind the
 *   square's figure), so a side's later stretches choose among the assets its earlier ones did not take.
 * - A square side's stretch (between corners, mouths and the landmark) is filled as one run: of the sequences
 *   of one to three assets that fit, a tight one that takes the bag's next assets first (`fillSquare`), 0.3 to
 *   0.7 m apart, flush with the square's corner so the corners close (the slack goes to the street mouth).
 * - Streets and the lane are filled from their start: each lot 0.3 to 1.0 m after the last; where no asset fits (a road, another lot, the town's edge,
 *   the sight line) the frontage moves on 0.5 m and a new run starts. Every lot keeps 0.3 m from every
 *   other, off the road surface (`roadMask < 0.5` over its footprint every 0.5 m) and inside the town; the
 *   town stops at a seeded count within `recipe.town.buildings` (the landmark included).
 * - Assets: every building asset but the landmark's, from a seeded bag (each once per round; when the bag's
 *   next does not fit, the rest of the bag in order, then the others), never the same as the lot before on the
 *   same frontage.
 * - Tints: each building gets one of `TINT_PALETTE`, the first in a seeded order that no building within
 *   2 m already has.
 * - The interior's building: the first lot whose asset is a room host (`ROOM_HOSTS`); without one, the first lot after
 *   the landmark whose shorter side is at least 5 m, else the largest (never the landmark: the room is built for scale 1). `storefront-1`: a market building
 *   (Fruit_Market, then Bakery, then Tea_Inn) on a street, street 1 first; `doorway-1`: a dwelling (Cottage, then Country_House) on a
 *   street, neither the interior's nor the storefront's building.
 * - Props: the yard props of `YARD_PROP_KIT` (furniture), against the front wall: at the street-side end of
 *   the first and last lot of every street side (the street corners), and beside the door of every second
 *   other building (not the doorway's, where the figure stands later); each off every building, every door's
 *   approach and every other prop, and 1.2 m clear of every road's centreline. The yard props are the kit's
 *   furniture but its market wares (`SQUARE_WARES`).
 * - The square's wares (R48): one restrained group of everyday goods (`SQUARE_WARES` and a bale) against the front of
 *   one square building, on the side of its door away from the square's middle: the building whose front lies
 *   farthest from the sightline and from both places mannequin-square may take (figures.ts), each piece kept as
 *   the props above are. Prop k is entity
 *   `reservedEntityBase + PROP_OFFSET + k` (layout.ts), a range no building, interior, abutment, bridge span or
 *   terrain id reaches.
 */
import { SUN_DIRECTION } from './bake.ts';
import { placedRect, polygonDistance, rotate, segmentDistSq, segmentPolygonDistance, yawOf, type Vec2 } from './geometry2d.ts';
import { assetSize, type KitAsset } from './kits/kitTypes.ts';
import type { Recipe } from './recipe.ts';
import { rng } from './rng.ts';
import { townStreets } from './streets.ts';
import { LANDMARK_SIDE, sideFrame, sidePoint, type TownGrid } from './townGrid.ts';
import { roadHalfWidth, type WorldFn } from './worldFn.ts';

export type Rgba = [number, number, number, number];

/** The buildings' tints: near-white washes the base colour is multiplied by. */
export const TINT_PALETTE: readonly Rgba[] = [
  [255, 249, 238, 255], // cream
  [246, 240, 228, 255], // linen
  [236, 242, 247, 255], // cool white
  [255, 238, 228, 255], // blush
  [240, 246, 232, 255], // pale sage
  [250, 236, 212, 255], // ochre wash
  [230, 232, 236, 255], // stone grey
];
/** Prop k of the town is entity `reservedEntityBase + PROP_OFFSET + k`: after the bridge spans (4098 + 62), before the shard terrain (8192). */
export const PROP_OFFSET = 4160;
export const MAX_PROPS = 512;
/** The kit whose furniture is yard props (bales, bundled cane) rather than a room's furnishings. */
export const YARD_PROP_KIT = 'browser-strategy';
export const EYE_HEIGHT = 1.7;
/** The share of the landmark's height the sightline aims at: the middle of its upper half. */
const SIGHT_AIM = 0.75;
const SIGHT_CLEAR = 0.3;
const LOT_GAP = 0.3;
const GAP_MAX = 1.0;
const SQUARE_GAP_EXTRA = 0.4;
/** A square side's run takes, of the asset sequences that fit, one leaving at most this much more slack than the tightest. */
const SQUARE_SLACK_SPREAD = 1.5;
const SETBACK_MIN = 0.45;
const SETBACK_SPREAD = 0.5;
const LANDMARK_SETBACK = 0.5;
const MOUTH_CLEAR = 0.5;
const STEP = 0.5;
const TINT_NEIGHBOUR = 2;
const DOOR_HALF = 0.5;
const PROP_WALL_GAP = 0.05;
const PROP_ROAD_CLEAR = 1.2;
const MARKETS = ['Fruit_Market', 'Bakery', 'Tea_Inn'];
const DWELLINGS = ['Cottage', 'Country_House'];
/** The market wares that stand in one group on the square, never as yard props (browser-strategy wares.glb). */
export const SQUARE_WARES: readonly string[] = ['Barrels', 'Freight', 'Baskets'];
/** The yard prop that joins the wares' group (sacks of goods). */
const SQUARE_SACKS = 'Bales';
/** mannequin-square's distance from the square's centre (figures.ts SQUARE_OFFSET; a test keeps them equal). */
export const SQUARE_FIGURE_OFFSET = 5;
/** The wares' group stands in at most this many rows out from the wall. */
const WARES_ROWS = 2;
/**
 * The buildings the interior's room fits inside (R48): walls closed on four sides and the door in the middle of the
 * front, where the room's doorway is cut. Measured on the kit (task-12 content report): Country_House's inner walls
 * stand 2.70 m either side, 2.37 m in front and 2.36 m behind its centre, its ceiling 3.06 m up, its door at x -0.6..0.6.
 * Cottage's door is off-centre; Net_house, Boatwright and Storehouse are open-sided; the market buildings' fronts are
 * shop counters.
 */
export const ROOM_HOSTS: readonly string[] = ['Country_House'];

export interface Frontage {
  id: string;
  kind: 'square' | 'street' | 'lane';
  /** The way's edge, from where filling starts. */
  a: Vec2;
  b: Vec2;
  /** Unit: the way fronts face, toward the way. */
  facing: Vec2;
  /** Square frontages: the stretch of the side they cover, as offsets along it. */
  lo?: number;
  hi?: number;
}

export interface TownLot {
  asset: string;
  landmark: boolean;
  at: Vec2;
  /** The ground under `at`. */
  y: number;
  yaw: number;
  scale: number;
  /** Half the footprint, scaled: along local x (the front) and along local z. */
  half: Vec2;
  /** The mesh's height, scaled. */
  height: number;
  poly: Vec2[];
  /** The front edge's two corners (local +z face). */
  front: [Vec2, Vec2];
  /** The frontage it stands on, and the run of that frontage (a new run after every skip). */
  frontage: string;
  run: number;
  tint: Rgba;
}

export interface TownProp {
  asset: string;
  at: Vec2;
  y: number;
  yaw: number;
  poly: Vec2[];
  height: number;
  /** The lot it stands against. */
  lot: number;
}

export interface TownPlan {
  grid: TownGrid;
  setbackMax: number;
  /** Half the ring lane's surface (the road half-width). */
  laneHalf: number;
  frontages: Frontage[];
  /** Lot 0 is the landmark. */
  lots: TownLot[];
  props: TownProp[];
  /** The approach road, from its start beyond the town to the junction (`townStreets`). */
  approach: Vec2[];
  /** On the ground. */
  millApproach: [number, number, number];
  /** The middle of the upper half of the landmark's front. */
  sightTarget: [number, number, number];
  /** Lot indexes. */
  interior: number;
  storefront: number;
  doorway: number;
  /** A point on the ring lane's centreline beside the frontage `frontage`, looking along the lane. */
  ringLane: { at: Vec2; yaw: number; frontage: string };
}

const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
const add = (a: Vec2, b: Vec2, k = 1): Vec2 => [a[0] + b[0] * k, a[1] + b[1] * k];
const dot = (a: Vec2, b: Vec2): number => a[0] * b[0] + a[1] * b[1];
const unit = (v: Vec2): Vec2 => {
  const l = Math.hypot(v[0], v[1]);
  return [v[0] / l, v[1] / l];
};

/** The points of a footprint every 0.5 m (edges and inside). */
function footprintSamples(poly: Vec2[]): Vec2[] {
  const [a, b, , d] = poly;
  const ux = sub(b, a), uz = sub(d, a);
  const nx = Math.max(1, Math.ceil(Math.hypot(ux[0], ux[1]) / STEP)), nz = Math.max(1, Math.ceil(Math.hypot(uz[0], uz[1]) / STEP));
  const out: Vec2[] = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) out.push([a[0] + (ux[0] * i) / nx + (uz[0] * j) / nz, a[1] + (ux[1] * i) / nx + (uz[1] * j) / nz]);
  return out;
}

/** A building's lot at `at`, turned by `yaw`, at `scale`. */
function makeLot(fn: WorldFn, a: KitAsset, at: Vec2, yaw: number, scale: number, frontage: string, run: number, landmark = false): TownLot {
  const half: Vec2 = [a.footprint.max[0] * scale, a.footprint.max[1] * scale];
  const poly = placedRect(a.footprint.min, a.footprint.max, at, yaw, scale);
  return {
    asset: a.id, landmark, at, y: fn.height(at[0], at[1]), yaw, scale, half, height: assetSize(a)[1] * scale, poly,
    front: [poly[3], poly[2]], frontage, run, tint: TINT_PALETTE[0],
  };
}

/**
 * The assets for a square side of `len` metres: of the sequences of one to three (no asset twice in a row, 0.3 m
 * apart) that fit, those within `SQUARE_SLACK_SPREAD` of the tightest fit, and of those the one that takes the
 * bag's next assets first (`order`, then the rest in their given order).
 */
function fillSquare(len: number, order: KitAsset[], all: KitAsset[], width: (a: KitAsset) => number): KitAsset[] {
  const rankOf = (a: KitAsset): number => {
    const k = order.indexOf(a);
    return k >= 0 ? k : order.length + all.indexOf(a);
  };
  const seqs: { seq: KitAsset[]; slack: number }[] = [];
  const grow = (seq: KitAsset[], used: number): void => {
    for (const a of all) {
      if (seq.length > 0 && seq[seq.length - 1] === a) continue;
      const u = used + width(a) + (seq.length > 0 ? LOT_GAP : 0);
      if (u > len) continue;
      const next = [...seq, a];
      seqs.push({ seq: next, slack: len - u });
      if (next.length < 3) grow(next, u);
    }
  };
  grow([], 0);
  if (seqs.length === 0) return [];
  const tightest = Math.min(...seqs.map((q) => q.slack));
  const score = (q: KitAsset[]): number[] => q.map(rankOf).sort((x, y) => x - y);
  const better = (p: number[], q: number[]): boolean => {
    for (let i = 0; i < Math.min(p.length, q.length); i++) if (p[i] !== q[i]) return p[i] < q[i];
    return p.length > q.length;
  };
  let best: KitAsset[] | undefined;
  for (const q of seqs) if (q.slack <= tightest + SQUARE_SLACK_SPREAD && (best === undefined || better(score(q.seq), score(best)))) best = q.seq;
  return best ?? [];
}

export function planTown(recipe: Recipe, fn: WorldFn, assets: KitAsset[]): TownPlan {
  const plan = recipe.town.plan;
  const grid = fn.town;
  if (plan === undefined || grid === undefined) throw new Error('planTown: the recipe has no town plan');
  const R = recipe.town.radius;
  const C = grid.centre;
  const hw = grid.streetHalf;
  const laneHalf = roadHalfWidth(recipe);
  const landmarkAsset = assets.find((a) => a.id === plan.landmark.asset && a.kind === 'building');
  if (landmarkAsset === undefined) throw new Error(`planTown: the landmark ${plan.landmark.asset} is not among the building assets`);
  const ordinary = assets.filter((a) => a.kind === 'building' && a.id !== landmarkAsset.id);
  if (ordinary.length < 2) throw new Error('planTown: at least two building assets besides the landmark are needed');
  const yardProps = assets.filter((a) => a.kind === 'furniture' && a.provenance.kit === YARD_PROP_KIT && !SQUARE_WARES.includes(a.id));
  const wares = SQUARE_WARES.map((id) => assets.find((a) => a.id === id && a.kind === 'furniture')).filter((a): a is KitAsset => a !== undefined);
  const setback = rng(recipe.seed, 220);
  const setbackOf = (): number => Math.min(plan.setbackMax, SETBACK_MIN + SETBACK_SPREAD * setback());
  const [bmin, bmax] = recipe.town.buildings;
  const target = Math.min(bmax, bmin + Math.floor(rng(recipe.seed, 203)() * (bmax - bmin + 1)));

  /* -- the landmark, and the sight target on its front */
  const lmScale = plan.landmark.scale;
  const lmHalf = landmarkAsset.footprint.max[0] * lmScale;
  const lmStreet = grid.streets.find((s) => s.side === LANDMARK_SIDE);
  if (lmStreet !== undefined && lmHalf + MOUTH_CLEAR > Math.abs(lmStreet.offset) - hw) {
    throw new Error(`planTown: the landmark (${(2 * lmHalf).toFixed(2)} m wide) does not fit beside ${lmStreet.id} on the square's side ${LANDMARK_SIDE}`);
  }
  const lmFront = sidePoint(grid, LANDMARK_SIDE, 0, grid.half + LANDMARK_SETBACK);
  const lmAt = sidePoint(grid, LANDMARK_SIDE, 0, grid.half + LANDMARK_SETBACK + landmarkAsset.footprint.max[1] * lmScale);
  const landmark = makeLot(fn, landmarkAsset, lmAt, yawOf(grid.n[0], grid.n[1]), lmScale, `square-${LANDMARK_SIDE}-landmark`, 0, true);
  const sightTarget: [number, number, number] = [lmFront[0], landmark.y + SIGHT_AIM * landmark.height, lmFront[1]];

  /* -- mill-approach */
  const streets = townStreets(recipe, fn);
  const outward = [...streets.approach].reverse(); // junction first
  const junctionOut = dot(sub(grid.loop[grid.junction], C), grid.n);
  const lateralAt = (p: Vec2, out: number): number => {
    // The line p -> lmFront at the distance `out` along n from the centre: its offset along u.
    const po = dot(sub(p, C), grid.n), to = dot(sub(lmFront, C), grid.n);
    const t = (po - out) / (po - to);
    const q = add(p, sub(lmFront, p), t);
    return Math.abs(dot(sub(q, C), grid.u));
  };
  const sightOk = (p: Vec2): boolean => {
    if (Math.hypot(p[0] - C[0], p[1] - C[1]) > R - 2) return false;
    if (fn.height(p[0], p[1]) < fn.waterline + 0.5) return false;
    return lateralAt(p, grid.half) <= hw - 0.5 && lateralAt(p, Math.min(junctionOut, dot(sub(p, C), grid.n))) <= hw - 0.5;
  };
  let mill: Vec2 = outward[0];
  walk: for (let i = 1; i < outward.length; i++) {
    const [a, b] = [outward[i - 1], outward[i]];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / STEP));
    for (let k = 1; k <= n; k++) {
      const p: Vec2 = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
      if (!sightOk(p)) break walk;
      mill = p;
    }
  }
  const millApproach: [number, number, number] = [mill[0], fn.height(mill[0], mill[1]), mill[1]];

  /* -- frontages */
  const frontages: Frontage[] = [];
  for (const side of [LANDMARK_SIDE, 0, 1, 3]) {
    const f = sideFrame(grid, side);
    const blocked: [number, number][] = grid.streets.filter((s) => s.side === side).map((s) => [s.offset - hw - MOUTH_CLEAR, s.offset + hw + MOUTH_CLEAR]);
    if (side === LANDMARK_SIDE) blocked.push([-lmHalf - MOUTH_CLEAR, lmHalf + MOUTH_CLEAR]);
    blocked.sort((p, q) => p[0] - q[0]);
    let from = -grid.half;
    const pieces: [number, number][] = [];
    for (const [lo, hi] of blocked) {
      if (lo > from) pieces.push([from, lo]);
      from = Math.max(from, hi);
    }
    if (from < grid.half) pieces.push([from, grid.half]);
    pieces.forEach(([lo, hi], k) => frontages.push({
      id: `square-${side}-${k}`, kind: 'square', lo, hi,
      a: sidePoint(grid, side, lo, grid.half), b: sidePoint(grid, side, hi, grid.half), facing: [-f.normal[0], -f.normal[1]],
    }));
  }
  // The ring lane: per segment, the inner and the outer edge.
  const loop = grid.loop;
  const ends = new Set<number>(grid.streets.map((s) => s.vertex));
  for (const r of fn.roads) {
    if (r.closed || r.id.startsWith('street-')) continue;
    const k = loop.findIndex((v) => v[0] === r.points[0][0] && v[1] === r.points[0][1]);
    if (k >= 0) ends.add(k);
  }
  const sun = unit([SUN_DIRECTION[0], SUN_DIRECTION[2]]);
  const lane: (Frontage & { rank: number; sunward: number })[] = [];
  for (let i = 0; i < loop.length; i++) {
    const [p, q] = [loop[i], loop[(i + 1) % loop.length]];
    const t = unit(sub(q, p));
    let out: Vec2 = [t[1], -t[0]];
    if (dot(out, sub(add(p, sub(q, p), 0.5), C)) < 0) out = [-out[0], -out[1]];
    // How many segments from the nearest road end (0: the segment touches one).
    let rank = Infinity;
    for (const e of ends) {
      const d = Math.min((i - e + loop.length) % loop.length, (e - i - 1 + loop.length) % loop.length);
      rank = Math.min(rank, d);
    }
    for (const [name, side] of [['in', -1], ['out', 1]] as const) {
      const off: Vec2 = [out[0] * side * laneHalf, out[1] * side * laneHalf];
      // Fill from the end nearer a road end, so runs grow from the streets.
      const fromQ = [...ends].some((e) => e === (i + 1) % loop.length) && ![...ends].some((e) => e === i);
      const [a, b] = fromQ ? [add(q, off), add(p, off)] : [add(p, off), add(q, off)];
      lane.push({ id: `lane-${i}-${name}`, kind: 'lane', a, b, facing: [-out[0] * side, -out[1] * side], rank: rank + (name === 'out' ? 0.5 : 0), sunward: dot([-out[0] * side, -out[1] * side], sun) * -1 });
    }
  }
  // ring-lane-1's frontage: an inner side clear of every road end, whose buildings stand toward the sun.
  const sunny = lane.filter((l) => l.id.endsWith('-in') && l.rank >= 1).sort((p, q) => q.sunward - p.sunward)[0]
    ?? lane.filter((l) => l.rank >= 1).sort((p, q) => q.sunward - p.sunward)[0] ?? lane[0];
  frontages.push(sunny);
  for (const s of grid.streets) {
    const t = unit(sub(s.end, s.mouth));
    const left: Vec2 = [-t[1], t[0]];
    for (const [name, k] of [['left', 1], ['right', -1]] as const) {
      const off: Vec2 = [left[0] * k * hw, left[1] * k * hw];
      frontages.push({ id: `${s.id}-${name}`, kind: 'street', a: add(s.mouth, off), b: add(s.end, off), facing: [-left[0] * k, -left[1] * k] });
    }
  }
  frontages.push(...lane.filter((l) => l !== sunny).sort((p, q) => p.rank - q.rank));

  /* -- lots */
  const lots: TownLot[] = [landmark];
  const bag = rng(recipe.seed, 222);
  let pool: KitAsset[] = [];
  const draw = (prev: string | undefined): KitAsset[] => {
    if (pool.length === 0) {
      pool = [...ordinary];
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(bag() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
    }
    // The bag's assets in its order (never the previous one), then the assets already drawn this round, as fallbacks.
    return [...pool, ...ordinary.filter((a) => !pool.includes(a))].filter((a) => a.id !== prev);
  };
  const take = (a: KitAsset): void => {
    const k = pool.indexOf(a);
    if (k >= 0) pool.splice(k, 1);
  };
  const sideUsed = new Map<string, Set<string>>();
  const fits = (l: TownLot): boolean => {
    if (l.poly.some(([x, z]) => Math.hypot(x - C[0], z - C[1]) > R - 0.5)) return false;
    if (lots.some((o) => polygonDistance(o.poly, l.poly) < LOT_GAP)) return false;
    if (segmentPolygonDistance(mill, lmFront, l.poly) < SIGHT_CLEAR) return false;
    for (const [x, z] of footprintSamples(l.poly)) if (fn.roadMask(x, z) >= 0.5) return false;
    return true;
  };
  /** The lot of `a` whose front starts `p` metres along the frontage. */
  const lotAt = (fr: Frontage, a: KitAsset, p: number, sb: number, run: number): TownLot => {
    const t = unit(sub(fr.b, fr.a));
    const w = a.footprint.max[0] - a.footprint.min[0];
    const at = add(add(fr.a, t, p + w / 2), fr.facing, -(sb + a.footprint.max[1]));
    return makeLot(fn, a, at, yawOf(fr.facing[0], fr.facing[1]), 1, fr.id, run);
  };
  const width = (a: KitAsset): number => a.footprint.max[0] - a.footprint.min[0];
  const gapDraw = rng(recipe.seed, 223);
  for (const fr of frontages) {
    if (lots.length >= target) break;
    const len = Math.hypot(fr.b[0] - fr.a[0], fr.b[1] - fr.a[1]);
    let run = 0;
    if (fr.kind === 'square') {
      draw(undefined); // refills the bag when it is empty
      const side = fr.id.split('-').slice(0, 2).join('-');
      const used = sideUsed.get(side) ?? new Set<string>();
      sideUsed.set(side, used);
      const free = (a: KitAsset): boolean => !used.has(a.id);
      const chosen = fillSquare(len, pool.filter(free), ordinary.filter(free), width);
      chosen.forEach((a) => used.add(a.id));
      chosen.forEach(take);
      const filled = chosen.reduce((n, a) => n + width(a), 0);
      const slack = len - filled - LOT_GAP * (chosen.length - 1);
      const gap = chosen.length < 2 ? 0 : LOT_GAP + Math.min(SQUARE_GAP_EXTRA, slack / chosen.length);
      const total = filled + gap * (chosen.length - 1);
      // Flush with the square's corner, so the corners close; the slack goes to the street mouth.
      const atLo = (fr.lo ?? 0) <= -grid.half + 1e-9, atHi = (fr.hi ?? 0) >= grid.half - 1e-9;
      let p = atHi && !atLo ? len - total : atLo && !atHi ? 0 : (len - total) / 2;
      for (const a of chosen) {
        if (lots.length >= target) break;
        const l = lotAt(fr, a, p, setbackOf(), run);
        if (fits(l)) lots.push(l);
        else run++;
        p += width(a) + gap;
      }
      continue;
    }
    let p = 0;
    let prev: string | undefined;
    let broken = false;
    while (p < len && lots.length < target) {
      const sb = setbackOf();
      const placed = draw(prev).map((a) => lotAt(fr, a, p, sb, run)).find((l) => p + 2 * l.half[0] <= len && fits(l));
      if (placed === undefined) {
        p += STEP;
        if (!broken) run++;
        broken = true;
        continue;
      }
      broken = false;
      take(ordinary.find((a) => a.id === placed.asset)!);
      lots.push(placed);
      prev = placed.asset;
      p += 2 * placed.half[0] + LOT_GAP + (GAP_MAX - LOT_GAP) * gapDraw();
    }
  }
  if (lots.length < bmin) throw new Error(`planTown: only ${lots.length} buildings fit the town's frontages, at least ${bmin} are needed`);

  /* -- tints */
  lots.forEach((l, i) => {
    const r = rng(recipe.seed, 221, i);
    const order = TINT_PALETTE.map((c) => ({ c, k: r() })).sort((p, q) => p.k - q.k).map((o) => o.c);
    const near = new Set(lots.slice(0, i).filter((o) => polygonDistance(o.poly, l.poly) <= TINT_NEIGHBOUR).map((o) => o.tint.join(',')));
    l.tint = order.find((c) => !near.has(c.join(','))) ?? order[0];
  });

  /* -- the interior's, the storefront's and the doorway's buildings */
  const shorter = (l: TownLot): number => 2 * Math.min(l.half[0], l.half[1]);
  const area = (i: number): number => lots[i].half[0] * lots[i].half[1];
  const host = lots.findIndex((l) => !l.landmark && ROOM_HOSTS.includes(l.asset));
  const roomy = lots.findIndex((l, i) => i > 0 && shorter(l) >= 5);
  const interior = host > 0 ? host : roomy > 0 ? roomy : lots.slice(1).reduce((best, _, k) => (area(k + 1) > area(best) ? k + 1 : best), 1);
  const onStreet = lots.map((l, i) => i).filter((i) => lots[i].frontage.startsWith('street-')).sort((p, q) => {
    const s = (i: number): number => (lots[i].frontage.startsWith('street-1-') ? 0 : 1);
    return s(p) - s(q) || p - q;
  });
  if (onStreet.length < 2) throw new Error('planTown: fewer than two buildings stand on a street');
  const pickOf = (kinds: string[], not: number[]): number => {
    for (const k of kinds) {
      const i = onStreet.find((j) => lots[j].asset === k && !not.includes(j));
      if (i !== undefined) return i;
    }
    const any = onStreet.find((j) => !not.includes(j));
    if (any === undefined) throw new Error(`planTown: no building on a street is left for the ${kinds.join(' or ')} pick (${onStreet.length} stand on streets, ${not.length} taken)`);
    return any;
  };
  const storefront = pickOf(MARKETS, [interior]);
  const doorway = pickOf(DWELLINGS, [interior, storefront]);

  /* -- props */
  const props: TownProp[] = [];
  const doorZone = (l: TownLot): Vec2[] => placedRect([-DOOR_HALF - 0.3, l.half[1]], [DOOR_HALF + 0.3, l.half[1] + 1.2], l.at, l.yaw);
  const doors = lots.filter((l) => !l.landmark).map(doorZone);
  const roadSegs: [Vec2, Vec2][] = fn.roads.flatMap((r) => {
    const n = r.closed ? r.points.length : r.points.length - 1;
    return Array.from({ length: n }, (_, i): [Vec2, Vec2] => [r.points[i], r.points[(i + 1) % r.points.length]]);
  });
  /** Prop `a` against lot `lotIndex`'s front, `x` along it from the middle, `out` metres further from the wall; false when it does not fit. */
  const propAt = (lotIndex: number, a: KitAsset, x: number, out = 0): boolean => {
    if (props.length >= MAX_PROPS) return false;
    const l = lots[lotIndex];
    const at = add(l.at, rotate(x, l.half[1] + PROP_WALL_GAP + out + a.footprint.max[1], l.yaw));
    const poly = placedRect(a.footprint.min, a.footprint.max, at, l.yaw);
    if (poly.some(([px, pz]) => Math.hypot(px - C[0], pz - C[1]) > R - 0.5)) return false;
    if (lots.some((o) => polygonDistance(o.poly, poly) <= 0)) return false;
    if (doors.some((d) => polygonDistance(d, poly) <= 0)) return false;
    if (props.some((o) => polygonDistance(o.poly, poly) < 0.3)) return false;
    if (poly.some(([px, pz]) => roadSegs.some(([p, q]) => segmentDistSq(px, pz, p, q) < PROP_ROAD_CLEAR ** 2))) return false;
    props.push({ asset: a.id, at, y: fn.height(at[0], at[1]), yaw: l.yaw, poly, height: assetSize(a)[1], lot: lotIndex });
    return true;
  };
  if (yardProps.length > 0) {
    const pr = rng(recipe.seed, 224);
    const pickProp = (): KitAsset => yardProps[Math.min(yardProps.length - 1, Math.floor(pr() * yardProps.length))];
    // Street corners: the first and the last lot of every street side, at the end toward the square or the lane.
    for (const fr of frontages.filter((f) => f.kind === 'street')) {
      const on = lots.map((l, i) => i).filter((i) => lots[i].frontage === fr.id && i !== doorway);
      if (on.length === 0) continue;
      const t = unit(sub(fr.b, fr.a));
      for (const [i, toward] of [[on[0], -1], [on[on.length - 1], 1]] as const) {
        const a = pickProp();
        const l = lots[i];
        // Local +x runs along (cos yaw, -sin yaw); the end toward `t * toward`.
        const sx = Math.sign(dot([Math.cos(l.yaw), -Math.sin(l.yaw)], t) * toward) || 1;
        propAt(i, a, sx * (l.half[0] - a.footprint.max[0]));
      }
    }
    // Doors: every second other building (odd indices), on a seeded side of its door.
    lots.forEach((l, i) => {
      if (l.landmark || i === doorway || i % 2 !== 1) return;
      const a = pickProp();
      propAt(i, a, (pr() < 0.5 ? -1 : 1) * (DOOR_HALF + 0.4 + a.footprint.max[0]));
    });
  }

  /* -- the square's wares: one group against the square building farthest from the sightline and the figure's places */
  const sacks = assets.find((a) => a.id === SQUARE_SACKS && a.kind === 'furniture');
  if (wares.length > 0) {
    const spots = [1, -1].map((k): Vec2 => [C[0] + grid.u[0] * SQUARE_FIGURE_OFFSET * k, C[1] + grid.u[1] * SQUARE_FIGURE_OFFSET * k]);
    const frontMid = (l: TownLot): Vec2 => [(l.front[0][0] + l.front[1][0]) / 2, (l.front[0][1] + l.front[1][1]) / 2];
    const clearance = (p: Vec2): number => Math.min(Math.sqrt(segmentDistSq(p[0], p[1], mill, lmFront)), ...spots.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1])));
    const hosts = lots
      .map((l, i) => ({ l, i }))
      .filter(({ l, i }) => !l.landmark && l.frontage.startsWith('square-') && i !== interior && i !== storefront && i !== doorway)
      .sort((p, q) => clearance(frontMid(q.l)) - clearance(frontMid(p.l)) || p.i - q.i);
    const goods = [...wares, ...(sacks === undefined ? [] : [sacks])];
    // In up to two rows from the corner on the door's far side (the first as far as the door, the second, clear of its
    // approach, as far as the front's other corner); the first host that takes
    // at least three pieces keeps them.
    for (const { l, i } of hosts) {
      const before = props.length;
      // The door's side away from the square's middle: local +x runs along (cos yaw, -sin yaw).
      const away = dot([Math.cos(l.yaw), -Math.sin(l.yaw)], sub(l.at, C)) >= 0 ? 1 : -1;
      let left = [...goods], out = 0;
      for (let row = 0; row < WARES_ROWS && left.length > 0; row++) {
        let x = l.half[0], depth = 0;
        const next: KitAsset[] = [];
        for (const a of left) {
          const w = a.footprint.max[0];
          // Inside the door's approach (1.2 m out) a row stops at the door; beyond it, at the front's other corner.
          const limit = out < 1.2 ? DOOR_HALF + 0.4 : -l.half[0];
          if (x - 2 * w < limit || !propAt(i, a, away * (x - w), out)) {
            next.push(a);
            continue;
          }
          x -= 2 * w + 0.35;
          depth = Math.max(depth, 2 * a.footprint.max[1]);
        }
        left = next;
        out += depth + 0.4;
      }
      if (props.length - before >= 3) break;
      props.length = before;
    }
  }

  /* -- ring-lane-1: the middle of the sunny frontage's segment, on the centreline, looking along it */
  const seg = Number(sunny.id.split('-')[1]);
  const [p0, p1] = [loop[seg], loop[(seg + 1) % loop.length]];
  const ringLane = { at: [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2] as Vec2, yaw: yawOf(p1[0] - p0[0], p1[1] - p0[1]), frontage: sunny.id };

  return {
    grid, setbackMax: plan.setbackMax, laneHalf, frontages: frontages.map(({ id, kind, a, b, facing, lo, hi }) => ({ id, kind, a, b, facing, ...(lo === undefined ? {} : { lo }), ...(hi === undefined ? {} : { hi }) })),
    lots, props, approach: streets.approach, millApproach, sightTarget, interior, storefront, doorway, ringLane,
  };
}
