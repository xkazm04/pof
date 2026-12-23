/**
 * The named camera anchors of the phase 3 picture review (`standard/trials/phase3/review-views.json`,
 * ledger R6): each a point on the ground and a facing (`yaw` 0 looks toward +z, positive yaw turns toward
 * +x; `y` is the ground there), resolved deterministically from the planned world. The meanings are the
 * review set's words.
 *
 * A registry by the review set's `source`; an anchor whose source has no resolver is simply not resolved. The cook writes every resolved anchor into
 * `world.json` as a teleport with the anchor's id (`anchorTeleports`, generate.ts; revision 2 worlds only).
 *
 * `town` (only with a town plan; townPlan.ts chose the buildings and points):
 * - `square-centre`: the square's centre, facing the landmark. `mill-approach`: the plan's point on the
 *   approach road, facing the sight target on the landmark. `street-corner-1`: street 1's mouth, facing out
 *   along it. `street-1-mid`: halfway along street 1, facing the square.
 * - `storefront-1`, `doorway-1`, `room-threshold`: 0.15 m in front of the middle of the front wall (the door) of
 *   the plan's storefront, doorway and interior buildings, facing out of the building.
 * - `ring-lane-1`: the plan's point on the ring lane, looking along it.
 *
 * `terrain`:
 * - `cliff-rim`: at the `cliff-top` teleport's position, facing the nearest water (64 directions, 2 m steps
 *   out to 400 m; the teleport's own yaw when no water is that near).
 * - `skyline-1`: of the points 250 to 400 m from the town centre (10 m rings, 5 degree steps), inside the
 *   route margin, on dry open ground (slope under 0.2, off roads) from which the terrain does not hide the
 *   point 6 m above the square's centre, the highest; facing the square.
 * - `level-transition-1`: of the points on a 16 m lattice outside the town (20 m beyond its radius), nearest the
 *   town first, on dry open ground (slope under 0.15, off roads), the first with a direction (16, those
 *   pointing away from the town first) along which 300 m of ground stays in view from eye height (every 4 m
 *   sample at least as high in the view as all before it, within 0.002), the ray clear of the town and, with
 *   30 m behind the point, inside the route margin.
 *
 * `rocks` (only with `recipe.rocks`: the clusters of layout.rocks; a rock is a disc of its planner radius; its
 * edge in a direction is where that direction leaves its collision box, or its radius when it has none;
 * "sunward" is SUN_DIRECTION laid flat):
 * - `rock-cluster-1`: of the dominants of clusters with at least `ROCK_CLUSTER_MIN_ROCKS` (5) rocks, nearest the town centre first, the first on open stony ground
 *   (stony weight at least 0.5 at its centre, at its foot and 4 m out; slope under 0.35 at its foot; dry, off
 *   roads) with a direction (sunward first, then 15 degree steps out to 75 degrees either side) along which 4 m
 *   of ground from its foot stays 0.3 m clear of every other rock: at the foot (0.3 m beyond its edge along
 *   that direction), facing along it.
 * - `orbit-1`: of the dominants at least 150 m from the town centre, nearest first, the first on open ground
 *   (slope under 0.3, dry, off roads) whose ground shadow (away from the sun, from its radius out to where its
 *   box top's shadow falls on flat ground, as wide as the rock) every other rock keeps `SHADOW_PAD` clear of,
 *   with the 36 m orbit circle inside the route margin: at the rock's centre, facing down the sun's direction.
 *
 * `figure` (only with `recipe.figure`): `mannequin-square` and `mannequin-doorway` where the mill worker's two figures stand
 * (figures.ts), on the ground at their soles, facing the way the figure faces.
 *
 * `river` (only with `recipe.water`; the river frame `fn.river`, every metre of the river inside the grid):
 * - `river-bank-1`: of the points on the town's bank 1.5 m back from the water's edge (`|across| = waterHalfWidth +
 *   1.5`), inside the route margin, off roads and outside the bridge site, nearest the town first, the first where the
 *   bank is steep: the ground rises at least `BANK_RISE_MIN` (8 m) over the `BANK_RISE_METRES` (40 m) away from the
 *   water (the river's own bank is the same gentle profile everywhere, so what varies is the foot of the valley side);
 *   in a world where no bank rises that much, the point whose bank rises most;
 *   facing the river's centreline, across it.
 * - `river-bend-1`: of the bends (local maxima of the centreline's curvature, 2 m steps), the sharpest whose bank top
 *   on the outside of the bend (`|across| = bankHalfWidth`, the bank's highest point) is inside the route margin, off
 *   roads and outside the bridge site, with 150 m of river ahead of it inside the grid; facing downstream. The river is
 *   level, so downstream is a convention: the river frame's + s direction.
 * - `bridge-approach`: 12 m before the bridge's west end (the bridge point with the smaller x, where the west abutment
 *   stands) along the bridge's axis, which is the bridge road's centre line there; facing along the bridge.
 */
import type { World } from '@pof-std/contracts';
import { SUN_DIRECTION } from './bake.ts';
import { segmentDistSq, yawOf, type Vec2 } from './geometry2d.ts';
import type { Box, Layout } from './layout.ts';
import { stonyWeight } from './rockClusters.ts';
import type { Recipe } from './recipe.ts';
import type { WorldFn } from './worldFn.ts';

export interface Pose { x: number; y: number; z: number; yaw: number }

export interface AnchorWorld {
  recipe: Recipe;
  fn: WorldFn;
  layout: Layout;
  /** The world's teleports (`planRoutes`); `cliff-rim` stands at `cliff-top`. */
  teleports: World['teleports'];
}

export type AnchorSource = 'town' | 'terrain' | 'rocks' | 'river' | 'figure';
type Resolver = (w: AnchorWorld) => Map<string, Pose>;

const THRESHOLD = 0.15;
/** rock-cluster-1's cluster has at least this many rocks. */
export const ROCK_CLUSTER_MIN_ROCKS = 5;
/** river-bank-1 stands this far back from the water's edge. */
const BANK_BACK = 1.5;
/** A bank is steep when the ground rises at least BANK_RISE_MIN over the BANK_RISE_METRES from the point away from the water. */
export const BANK_RISE_METRES = 40;
export const BANK_RISE_MIN = 8;
/** bridge-approach stands this far before the bridge's west end. */
const APPROACH_BACK = 12;
/** river-bend-1 keeps this much river ahead of it inside the grid (the high view looks 150 m downstream). */
const BEND_VIEW = 150;
/** Metres another rock keeps from orbit-1's ground shadow. */
const SHADOW_PAD = 0.2;
const EYE = 1.7;

const pose = (fn: WorldFn, p: Vec2, look: Vec2): Pose => ({ x: p[0], y: fn.height(p[0], p[1]), z: p[1], yaw: yawOf(look[0], look[1]) });

function townAnchors({ fn, layout }: AnchorWorld): Map<string, Pose> {
  const out = new Map<string, Pose>();
  const plan = layout.town.plan;
  if (plan === undefined) return out;
  const { grid } = plan;
  const C = grid.centre;
  const lm = plan.lots[0];
  const s1 = grid.streets[0];
  const mill: Vec2 = [plan.millApproach[0], plan.millApproach[2]];
  const threshold = (i: number): Pose => {
    const l = plan.lots[i];
    const f: Vec2 = [Math.sin(l.yaw), Math.cos(l.yaw)];
    const mid: Vec2 = [(l.front[0][0] + l.front[1][0]) / 2 + f[0] * THRESHOLD, (l.front[0][1] + l.front[1][1]) / 2 + f[1] * THRESHOLD];
    return { ...pose(fn, mid, f), yaw: l.yaw };
  };
  out.set('square-centre', pose(fn, C, [lm.at[0] - C[0], lm.at[1] - C[1]]));
  out.set('mill-approach', pose(fn, mill, [plan.sightTarget[0] - mill[0], plan.sightTarget[2] - mill[1]]));
  out.set('street-corner-1', pose(fn, s1.mouth, grid.n));
  out.set('street-1-mid', pose(fn, [(s1.mouth[0] + s1.end[0]) / 2, (s1.mouth[1] + s1.end[1]) / 2], [-grid.n[0], -grid.n[1]]));
  out.set('storefront-1', threshold(plan.storefront));
  out.set('doorway-1', threshold(plan.doorway));
  out.set('ring-lane-1', { ...pose(fn, plan.ringLane.at, [0, 1]), yaw: plan.ringLane.yaw });
  out.set('room-threshold', threshold(plan.interior));
  return out;
}

/** Rise over run from the unit normal. */
function slopeAt(fn: WorldFn, x: number, z: number): number {
  const [nx, ny, nz] = fn.normal(x, z);
  return Math.hypot(nx, nz) / ny;
}

function terrainAnchors({ recipe, fn, teleports }: AnchorWorld): Map<string, Pose> {
  const out = new Map<string, Pose>();
  const g = recipe.grid;
  const L = g.cellsX * g.cellSize;
  const m = recipe.routes.margin;
  const inGrid = (x: number, z: number): boolean => x >= g.originX + m && x <= g.originX + L - m && z >= g.originZ + m && z <= g.originZ + g.cellsZ * g.cellSize - m;
  const [tx, tz] = recipe.town.centre;
  const R = recipe.town.radius;
  const open = (x: number, z: number, slope: number): boolean => fn.height(x, z) >= fn.waterline + 0.3 && fn.roadMask(x, z) < 0.5 && slopeAt(fn, x, z) < slope;

  /* -- cliff-rim */
  const cliff = teleports.find((t) => t.id === 'cliff-top');
  if (cliff !== undefined) {
    let best: { d: number; yaw: number } | undefined;
    for (let k = 0; k < 64; k++) {
      const a = (k / 64) * 2 * Math.PI;
      const dir: Vec2 = [Math.sin(a), Math.cos(a)];
      for (let d = 2; d <= 400 && (best === undefined || d < best.d); d += 2) {
        if (fn.height(cliff.x + dir[0] * d, cliff.z + dir[1] * d) < fn.waterline) {
          best = { d, yaw: yawOf(dir[0], dir[1]) };
          break;
        }
      }
    }
    out.set('cliff-rim', { x: cliff.x, y: fn.height(cliff.x, cliff.z), z: cliff.z, yaw: best?.yaw ?? cliff.yaw });
  }

  /* -- skyline-1 */
  const target: [number, number, number] = [tx, fn.height(tx, tz) + 6, tz];
  let sky: { p: Vec2; h: number } | undefined;
  for (let r = 250; r <= 400; r += 10) {
    for (let k = 0; k < 72; k++) {
      const a = (k / 72) * 2 * Math.PI;
      const p: Vec2 = [tx + Math.sin(a) * r, tz + Math.cos(a) * r];
      if (!inGrid(p[0], p[1]) || !open(p[0], p[1], 0.2)) continue;
      const h = fn.height(p[0], p[1]);
      if (sky !== undefined && h <= sky.h) continue;
      const eye = h + EYE;
      let seen = true;
      for (let d = 4; d < r - R && seen; d += 4) {
        const t = d / r;
        const ground = fn.height(p[0] + (tx - p[0]) * t, p[1] + (tz - p[1]) * t);
        if (ground > eye + (target[1] - eye) * t) seen = false;
      }
      if (seen) sky = { p, h };
    }
  }
  if (sky !== undefined) out.set('skyline-1', pose(fn, sky.p, [tx - sky.p[0], tz - sky.p[1]]));

  /* -- level-transition-1 */
  const cands: Vec2[] = [];
  for (let z = g.originZ + m; z <= g.originZ + g.cellsZ * g.cellSize - m; z += 16) {
    for (let x = g.originX + m; x <= g.originX + L - m; x += 16) if (Math.hypot(x - tx, z - tz) > R + 20) cands.push([x, z]);
  }
  cands.sort((p, q) => Math.hypot(p[0] - tx, p[1] - tz) - Math.hypot(q[0] - tx, q[1] - tz) || p[1] - q[1] || p[0] - q[0]);
  const viewOk = (p: Vec2, dir: Vec2): boolean => {
    const end: Vec2 = [p[0] + dir[0] * 300, p[1] + dir[1] * 300];
    const back: Vec2 = [p[0] - dir[0] * 30, p[1] - dir[1] * 30];
    if (!inGrid(end[0], end[1]) || !inGrid(back[0], back[1])) return false;
    const eye = fn.height(p[0], p[1]) + EYE;
    let horizon = -Infinity;
    for (let d = 4; d <= 300; d += 4) {
      const [x, z] = [p[0] + dir[0] * d, p[1] + dir[1] * d];
      if (Math.hypot(x - tx, z - tz) <= R) return false;
      const angle = (fn.height(x, z) - eye) / d;
      if (angle < horizon - 0.002) return false;
      horizon = Math.max(horizon, angle);
    }
    return true;
  };
  for (const p of cands) {
    if (!open(p[0], p[1], 0.15)) continue;
    const away = Math.atan2(p[0] - tx, p[1] - tz);
    const dirs = Array.from({ length: 16 }, (_, k) => away + (k % 2 === 0 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8));
    const yaw = dirs.find((a) => viewOk(p, [Math.sin(a), Math.cos(a)]));
    if (yaw !== undefined) {
      out.set('level-transition-1', pose(fn, p, [Math.sin(yaw), Math.cos(yaw)]));
      break;
    }
  }
  return out;
}

function rockAnchors({ recipe, fn, layout }: AnchorWorld): Map<string, Pose> {
  const out = new Map<string, Pose>();
  if (layout.rocks === undefined) return out;
  const [tx, tz] = recipe.town.centre;
  const boxOf = new Map<number, Box>();
  for (const list of layout.boxes.values()) for (const b of list) boxOf.set(b.entity, b);
  const siteOf = new Map(layout.sites.map((s) => [s.entity, s]));
  const rocks = layout.rocks.clusters.flatMap((c) => c.entities.map((e) => siteOf.get(e)!));
  const centreOf = (e: number): Vec2 => { const s = siteOf.get(e)!; return [s.t[0], s.t[2]]; };
  const radii = new Map(layout.rocks.clusters.flatMap((c) => c.entities.map((e, k): [number, number] => [e, c.radii[k]])));
  const radius = (e: number): number => radii.get(e)!;
  /** Distance from the rock's centre to its box edge along the unit direction d. */
  const edge = (e: number, d: Vec2): number => {
    const b = boxOf.get(e);
    if (b === undefined) return radius(e);
    const c = centreOf(e);
    const ex = Math.abs(d[0]) < 1e-9 ? Infinity : (d[0] > 0 ? b.max[0] - c[0] : c[0] - b.min[0]) / Math.abs(d[0]);
    const ez = Math.abs(d[1]) < 1e-9 ? Infinity : (d[1] > 0 ? b.max[2] - c[1] : c[1] - b.min[2]) / Math.abs(d[1]);
    return Math.min(ex, ez);
  };
  const clear = (self: number, a: Vec2, b: Vec2, pad: number): boolean =>
    rocks.every((s) => s.entity === self || Math.sqrt(segmentDistSq(s.t[0], s.t[2], a, b)) > radius(s.entity) + pad);
  const dry = (x: number, z: number): boolean => fn.height(x, z) >= fn.waterline + 0.3 && fn.roadMask(x, z) < 0.5;
  const sh = Math.hypot(SUN_DIRECTION[0], SUN_DIRECTION[2]);
  const sun: Vec2 = [SUN_DIRECTION[0] / sh, SUN_DIRECTION[2] / sh];
  const sunYaw = yawOf(sun[0], sun[1]);
  const dominants = layout.rocks.clusters.map((c) => c.entities[0]);
  const byDistance = (es: number[]): number[] => es.map((e) => ({ e, d: Math.hypot(centreOf(e)[0] - tx, centreOf(e)[1] - tz) })).sort((p, q) => p.d - q.d || p.e - q.e).map((o) => o.e);

  /* -- rock-cluster-1 */
  const offsets = [0, ...[1, 2, 3, 4, 5].flatMap((k) => [k, -k])].map((k) => (k * Math.PI) / 12);
  // A representative cluster for the material view (R28): at least ROCK_CLUSTER_MIN_ROCKS rocks.
  const big = layout.rocks.clusters.filter((c) => c.entities.length >= ROCK_CLUSTER_MIN_ROCKS).map((c) => c.entities[0]);
  found: for (const e of byDistance(big)) {
    const c = centreOf(e);
    if (stonyWeight(fn, c[0], c[1]) < 0.5) continue;
    for (const off of offsets) {
      const d: Vec2 = [Math.sin(sunYaw + off), Math.cos(sunYaw + off)];
      const foot: Vec2 = [c[0] + d[0] * (edge(e, d) + 0.3), c[1] + d[1] * (edge(e, d) + 0.3)];
      const end: Vec2 = [foot[0] + d[0] * 4, foot[1] + d[1] * 4];
      if (!dry(foot[0], foot[1]) || !dry(end[0], end[1]) || slopeAt(fn, foot[0], foot[1]) >= 0.35) continue;
      if (stonyWeight(fn, foot[0], foot[1]) < 0.5 || stonyWeight(fn, end[0], end[1]) < 0.5) continue;
      if (!clear(e, foot, end, 0.3)) continue;
      out.set('rock-cluster-1', pose(fn, foot, d));
      break found;
    }
  }

  /* -- orbit-1 */
  const g = recipe.grid;
  const m = recipe.routes.margin + 36;
  const tanE = SUN_DIRECTION[1] / sh;
  const shadow: Vec2 = [-sun[0], -sun[1]];
  for (const e of byDistance(dominants)) {
    const c = centreOf(e);
    if (Math.hypot(c[0] - tx, c[1] - tz) < 150) continue;
    if (c[0] - m < g.originX || c[0] + m > g.originX + g.cellsX * g.cellSize || c[1] - m < g.originZ || c[1] + m > g.originZ + g.cellsZ * g.cellSize) continue;
    if (!dry(c[0], c[1]) || slopeAt(fn, c[0], c[1]) >= 0.3) continue;
    const top = (boxOf.get(e)?.max[1] ?? siteOf.get(e)!.t[1] + 1) - fn.height(c[0], c[1]);
    // The ground shadow beyond the rock: along the shadow from the rock's radius to that plus top / tan(elevation),
    // as wide as the rock. Another rock's disc must stay SHADOW_PAD clear of that rectangle.
    const re = radius(e);
    const far = re + Math.max(0, top) / tanE;
    const blocked = rocks.some((s) => {
      if (s.entity === e) return false;
      const dx = s.t[0] - c[0], dz = s.t[2] - c[1];
      const a = dx * shadow[0] + dz * shadow[1], l = dx * shadow[1] - dz * shadow[0];
      const qa = Math.min(far, Math.max(re, a)), ql = Math.min(re, Math.max(-re, l));
      return Math.hypot(a - qa, l - ql) < radius(s.entity) + SHADOW_PAD;
    });
    if (blocked) continue;
    out.set('orbit-1', pose(fn, c, shadow));
    break;
  }
  return out;
}

/** The rise of the ground over the `BANK_RISE_METRES` from (x, z) straight away from the water (across the river). */
export function bankRise(fn: WorldFn, x: number, z: number): number {
  const river = fn.river;
  const [dx, dz] = river.direction(river.along(x, z));
  const side = Math.sign(river.across(x, z));
  // The direction across the river toward the point's side: the across distance grows along it.
  let [nx, nz] = [-dz, dx];
  if (river.across(x + nx, z + nz) * side < river.across(x, z) * side) [nx, nz] = [-nx, -nz];
  return fn.height(x + nx * BANK_RISE_METRES, z + nz * BANK_RISE_METRES) - fn.height(x, z);
}

/** The point at signed distance `target` across the river from its centreline at `s` (a few Newton steps on `across`). */
function acrossPoint(fn: WorldFn, s: number, target: number): Vec2 {
  const river = fn.river;
  const c = river.centre(s);
  const [dx, dz] = river.direction(s);
  let [nx, nz] = [-dz, dx];
  if (river.across(c[0] + nx, c[1] + nz) < river.across(c[0], c[1])) [nx, nz] = [-nx, -nz];
  let p: Vec2 = [c[0] + nx * target, c[1] + nz * target];
  for (let k = 0; k < 6; k++) {
    const e = target - river.across(p[0], p[1]);
    p = [p[0] + nx * e, p[1] + nz * e];
  }
  return p;
}

function riverAnchors({ recipe, fn, layout }: AnchorWorld): Map<string, Pose> {
  const out = new Map<string, Pose>();
  if (recipe.water === undefined) return out;
  const river = fn.river;
  const g = recipe.grid;
  const L = g.cellsX * g.cellSize;
  const m = recipe.routes.margin;
  const inGrid = (p: Vec2, pad = m): boolean =>
    p[0] >= g.originX + pad && p[0] <= g.originX + L - pad && p[1] >= g.originZ + pad && p[1] <= g.originZ + g.cellsZ * g.cellSize - pad;
  const b = layout.bridge;
  const offBridge = (p: Vec2): boolean => p[0] < b.min[0] || p[0] > b.max[0] || p[1] < b.min[2] || p[1] > b.max[2];
  const [tx, tz] = recipe.town.centre;
  const W = river.waterHalfWidth;
  // The river's stretch inside the grid, every metre along it. Far from the bridge the ground's river runs on straight
  // while `centre` keeps bending, up to 39 m away from it: only where the two agree is there a bend to stand at.
  const along: number[] = [];
  for (let s = -L; s <= L; s += 1) {
    const c = river.centre(s);
    if (inGrid(c, 0) && Math.abs(river.across(c[0], c[1])) < 0.5) along.push(s);
  }

  /* -- bridge-approach */
  const [west, east] = recipe.bridge.a[0] <= recipe.bridge.b[0] ? [recipe.bridge.a, recipe.bridge.b] : [recipe.bridge.b, recipe.bridge.a];
  const span = Math.hypot(east[0] - west[0], east[1] - west[1]);
  const u: Vec2 = [(east[0] - west[0]) / span, (east[1] - west[1]) / span];
  out.set('bridge-approach', pose(fn, [west[0] - u[0] * APPROACH_BACK, west[1] - u[1] * APPROACH_BACK], u));

  /* -- river-bank-1 */
  const side = Math.sign(river.across(tx, tz)) || 1;
  const shore = along.map((s) => acrossPoint(fn, s, side * (W + BANK_BACK)))
    .filter((p) => inGrid(p) && offBridge(p) && fn.roadMask(p[0], p[1]) < 0.5 && fn.height(p[0], p[1]) > fn.waterline)
    .sort((p, q) => Math.hypot(p[0] - tx, p[1] - tz) - Math.hypot(q[0] - tx, q[1] - tz));
  let steep = shore.find((p) => bankRise(fn, p[0], p[1]) >= BANK_RISE_MIN);
  if (steep === undefined) {
    let most = -Infinity;
    for (const p of shore) {
      const rise = bankRise(fn, p[0], p[1]);
      if (rise > most) [steep, most] = [p, rise];
    }
  }
  if (steep !== undefined) {
    const c = river.centre(river.along(steep[0], steep[1]));
    out.set('river-bank-1', pose(fn, steep, [c[0] - steep[0], c[1] - steep[1]]));
  }

  /* -- river-bend-1 */
  const curvature = (s: number): number => {
    const [ax, az] = river.direction(s - 1);
    const [bx, bz] = river.direction(s + 1);
    return (ax * bz - az * bx) / 2;
  };
  let best: { s: number; k: number; p: Vec2 } | undefined;
  for (let i = 2; i < along.length - 2; i += 2) {
    const s = along[i];
    const k = Math.abs(curvature(s));
    if (!(k >= Math.abs(curvature(s - 2)) && k > Math.abs(curvature(s + 2)))) continue;
    if (best !== undefined && k <= best.k) continue;
    // The outside of the bend: the side the centreline bulges toward.
    const c0 = river.centre(s - 20), c1 = river.centre(s + 20), c = river.centre(s);
    const bulge: Vec2 = [c[0] - (c0[0] + c1[0]) / 2, c[1] - (c0[1] + c1[1]) / 2];
    const plus = acrossPoint(fn, s, river.bankHalfWidth);
    const outer = (plus[0] - c[0]) * bulge[0] + (plus[1] - c[1]) * bulge[1] > 0 ? plus : acrossPoint(fn, s, -river.bankHalfWidth);
    const [dx, dz] = river.direction(s);
    const ahead: Vec2 = [outer[0] + dx * BEND_VIEW, outer[1] + dz * BEND_VIEW];
    if (!inGrid(outer) || !inGrid(ahead, 0) || !offBridge(outer) || fn.roadMask(outer[0], outer[1]) >= 0.5) continue;
    best = { s, k, p: outer };
  }
  if (best !== undefined) out.set('river-bend-1', pose(fn, best.p, river.direction(best.s)));
  return out;
}

/** `figure`: where each of the mill worker's figures stands (its soles' ground) and the way it faces (figures.ts). */
function figureAnchors({ layout }: AnchorWorld): Map<string, Pose> {
  return new Map((layout.figures ?? []).map((f) => [f.id, { x: f.at[0], y: f.y, z: f.at[1], yaw: f.yaw }]));
}

/** The resolvers by source; later tasks add theirs. */
export const ANCHOR_RESOLVERS: Partial<Record<AnchorSource, Resolver>> = { town: townAnchors, terrain: terrainAnchors, rocks: rockAnchors, river: riverAnchors, figure: figureAnchors };
const SOURCES: AnchorSource[] = ['town', 'terrain', 'rocks', 'river', 'figure'];

/** Every anchor the registered resolvers can place in this world, in source order. */
export function resolveAnchors(w: AnchorWorld): Map<string, Pose> {
  const out = new Map<string, Pose>();
  for (const s of SOURCES) for (const [id, p] of ANCHOR_RESOLVERS[s]?.(w) ?? []) out.set(id, p);
  return out;
}

/** The anchors as world teleports, each with the anchor's id. */
export function anchorTeleports(anchors: Map<string, Pose>): World['teleports'] {
  return [...anchors].map(([id, p]) => ({ id, x: p.x, y: p.y, z: p.z, yaw: p.yaw }));
}

/**
 * The teleports `world.json` gets: the routes' own, then, in a revision 2 world (a town plan), every resolved anchor.
 * The control world's recipe keeps its five.
 */
export function worldTeleports(w: AnchorWorld): World['teleports'] {
  if (w.recipe.town.plan === undefined) return w.teleports;
  return [...w.teleports, ...anchorTeleports(resolveAnchors(w))];
}
