/**
 * The town's streets as the planners use them: the loop, the road the scripted approach comes in
 * on, and the avenue through the centre (junction -> centre -> the loop vertex opposite). The
 * layout keeps building lots off the avenue and `town-approach` drives along it, so both read it here.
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
  /** The loop vertex opposite the junction. */
  cross: number;
  /**
   * The approach: its start back along the road to the junction. The start is where the road first
   * gets `approachMetres` beyond the town's edge, or, if that is on a bridge deck, the first point
   * of road surface after it.
   */
  approach: Vec2[];
  /** junction -> centre -> cross. */
  avenue: Vec2[];
}

const dist = (a: Vec2, b: Vec2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Where the polyline first reaches `target` metres from `c`, and how many of its vertices come before; undefined if never. */
function reach(points: Vec2[], c: Vec2, target: number): { at: Vec2; before: number } | undefined {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if (dist(b, c) < target) continue;
    // Solve |a + t (b - a) - c| = target for the smallest t in [0, 1].
    const vx = b[0] - a[0], vz = b[1] - a[1];
    const wx = a[0] - c[0], wz = a[1] - c[1];
    const A = vx * vx + vz * vz;
    const B = 2 * (vx * wx + vz * wz);
    const C = wx * wx + wz * wz - target * target;
    const disc = Math.max(0, B * B - 4 * A * C);
    let t = A > 0 ? (-B + Math.sqrt(disc)) / (2 * A) : 0;
    if (C >= 0) t = 0;
    t = Math.min(1, Math.max(0, t));
    return { at: [a[0] + vx * t, a[1] + vz * t], before: i };
  }
  return undefined;
}

export function townStreets(recipe: Recipe, fn: WorldFn): TownStreets {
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
  const open = fn.roads.filter((r) => !r.closed && r.points.length >= 2).map((r) => r.points.map((p): Vec2 => [p[0], p[1]]));
  if (open.length === 0) throw new Error('townStreets: no road leaves the town loop');
  // The first road (in the world's order) that reaches the target distance; else the one that gets farthest.
  let chosen: { pts: Vec2[]; at: Vec2; before: number } | undefined;
  for (const pts of open) {
    const r = reach(pts, centre, target);
    if (r !== undefined) {
      chosen = { pts, ...r };
      break;
    }
  }
  if (chosen === undefined) {
    let best = open[0];
    let far = -1;
    let farIdx = 0;
    for (const pts of open) {
      pts.forEach((p, i) => {
        if (dist(p, centre) > far) { far = dist(p, centre); best = pts; farIdx = i; }
      });
    }
    chosen = { pts: best, at: best[farIdx], before: farIdx };
  }
  // A bridge deck is road without road surface (`roadMask` is 0 over the river): walk on to the far bank.
  {
    const { pts } = chosen;
    let { at, before } = chosen;
    while (fn.roadMask(at[0], at[1]) < 0.5 && before < pts.length) {
      const b = pts[before];
      const d = dist(at, b);
      if (d <= 0.5) {
        at = b;
        before++;
      } else {
        at = [at[0] + ((b[0] - at[0]) * 0.5) / d, at[1] + ((b[1] - at[1]) * 0.5) / d];
      }
    }
    if (fn.roadMask(at[0], at[1]) >= 0.5) chosen = { pts, at, before };
  }
  const junction = loopIndex(chosen.pts[0]);
  const approach: Vec2[] = [chosen.at];
  for (let i = chosen.before - 1; i >= 1; i--) approach.push(chosen.pts[i]);
  approach.push(loop[junction]);
  const cross = (junction + Math.floor(loop.length / 2)) % loop.length;
  return { centre, loop, junction, cross, approach, avenue: [loop[junction], centre, loop[cross]] };
}
