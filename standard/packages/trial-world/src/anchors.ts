/**
 * The named camera anchors of the phase 3 picture review (`standard/trials/phase3/review-views.json`,
 * ledger R6): each a point on the ground and a facing (`yaw` 0 looks toward +z, positive yaw turns toward
 * +x; `y` is the ground there), resolved deterministically from the planned world. The meanings are the
 * review set's words.
 *
 * A registry by the review set's `source`: a later task registers `rocks`, `river` or `figure`; an anchor
 * whose source has no resolver yet is simply not resolved. The cook writes every resolved anchor into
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
 */
import type { World } from '@pof-std/contracts';
import { yawOf, type Vec2 } from './geometry2d.ts';
import type { Layout } from './layout.ts';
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

/** The resolvers by source; later tasks add theirs. */
export const ANCHOR_RESOLVERS: Partial<Record<AnchorSource, Resolver>> = { town: townAnchors, terrain: terrainAnchors };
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
