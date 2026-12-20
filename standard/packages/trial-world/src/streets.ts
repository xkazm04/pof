/**
 * The town's streets as the planners use them: the loop, the road the scripted approach comes in
 * on, and the avenue through the centre (junction -> centre -> a loop vertex across the town). The
 * layout keeps building lots off the avenue (and chooses its far vertex) and `town-approach` drives
 * along it, so both read it here.
 *
 * The approach stays on dry road surface: the bridge has no spans until a later phase, so a road is
 * followed out from the loop only while `height >= waterline + 0.5` and `roadMask >= 0.5`. The first
 * road (in the world's order) whose dry stretch gets `approachMetres` beyond the town's edge is
 * used, starting there; when none does, the road whose dry stretch gets farthest, starting 2 m short
 * of where it stops being dry. A street town's own streets (`street-<n>`) are never an approach.
 */
import type { Recipe } from './recipe.ts';
import type { Vec2 } from './geometry2d.ts';
import type { WorldFn } from './worldFn.ts';

export interface TownStreets {
  centre: Vec2;
  /** The loop's vertices (closed, the first point not repeated). */
  loop: Vec2[];
  /** The loop vertex where the approach road leaves the loop. */
  junction: number;
  /** The loop vertex the avenue runs on to. */
  cross: number;
  /** The approach: its start back along the road to the junction. */
  approach: Vec2[];
  /** junction -> centre -> cross. */
  avenue: Vec2[];
}

const dist = (a: Vec2, b: Vec2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const STEP = 0.5;
const DRY_PAD = 0.5;
const BACK = 2;

/** Walks a road out from its first point; where its dry stretch first gets `target` from `c`, or where that stretch ends. */
function walk(fn: WorldFn, pts: Vec2[], c: Vec2, target: number): { at: Vec2; before: number; reached: boolean } {
  const good = (p: Vec2): boolean => fn.height(p[0], p[1]) >= fn.waterline + DRY_PAD && fn.roadMask(p[0], p[1]) >= 0.5;
  const trail: { at: Vec2; before: number }[] = [{ at: pts[0], before: 1 }];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const n = Math.max(1, Math.ceil(dist(a, b) / STEP));
    for (let k = 1; k <= n; k++) {
      const p: Vec2 = k === n ? b : [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
      if (!good(p)) {
        const back = trail[Math.max(0, trail.length - 1 - Math.round(BACK / STEP))];
        return { ...back, reached: false };
      }
      // A point on segment i (or its end, b) has vertices 0..i-1 behind it.
      trail.push({ at: p, before: i });
      if (dist(p, c) >= target) return { at: p, before: i, reached: true };
    }
  }
  return { ...trail[trail.length - 1], reached: false };
}

/** The streets; `cross` picks the avenue's far vertex (default: the one opposite the junction). */
export function townStreets(recipe: Recipe, fn: WorldFn, cross?: number): TownStreets {
  const centre: Vec2 = [recipe.town.centre[0], recipe.town.centre[1]];
  const loopRoad = fn.roads.find((r) => r.closed);
  if (loopRoad === undefined) throw new Error('townStreets: the world has no closed road loop');
  const loop = loopRoad.points.map((p): Vec2 => [p[0], p[1]]);
  const loopIndex = (p: Vec2): number => {
    let best = 0;
    for (let i = 1; i < loop.length; i++) if (dist(loop[i], p) < dist(loop[best], p)) best = i;
    return best;
  };
  const target = recipe.town.radius + recipe.routes.approachMetres;
  const open = fn.roads.filter((r) => !r.closed && r.points.length >= 2 && !r.id.startsWith('street-')).map((r) => r.points.map((p): Vec2 => [p[0], p[1]]));
  if (open.length === 0) throw new Error('townStreets: no road leaves the town loop');
  let chosen: { pts: Vec2[]; at: Vec2; before: number } | undefined;
  let farthest: { pts: Vec2[]; at: Vec2; before: number; d: number } | undefined;
  for (const pts of open) {
    const w = walk(fn, pts, centre, target);
    if (w.reached) {
      chosen = { pts, at: w.at, before: w.before };
      break;
    }
    const d = dist(w.at, centre);
    if (farthest === undefined || d > farthest.d) farthest = { pts, at: w.at, before: w.before, d };
  }
  chosen ??= farthest as { pts: Vec2[]; at: Vec2; before: number };
  const junction = loopIndex(chosen.pts[0]);
  const approach: Vec2[] = [chosen.at];
  for (let i = chosen.before - 1; i >= 1; i--) approach.push(chosen.pts[i]);
  approach.push(loop[junction]);
  const far = cross ?? (junction + Math.floor(loop.length / 2)) % loop.length;
  return {
    centre,
    loop,
    junction,
    cross: far,
    approach: approach.filter((p, i) => i === 0 || dist(p, approach[i - 1]) > 1e-9),
    avenue: [loop[junction], centre, loop[far]],
  };
}
