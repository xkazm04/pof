/**
 * The measures of how rocks are spread over stony ground (ledger R26: density variation before the count).
 *
 * - `openStonySamples`: the points of a `step` metre grid on open stony ground: stony weight at least 0.5, dry
 *   (`waterline + 0.2`), off roads, outside the town. Each stands for `step * step` square metres.
 * - `clearingShare`: the share of those samples with no rock within `reach` metres (the clearings).
 * - `closeNeighbourShare`: the share of points (cluster dominants) with another within `within` metres: clusters
 *   that stand close enough to read as one outcrop. An even spread at the old 18 m spacing scores 0.
 * - `quadratDispersion`: the variance-to-mean ratio of the counts of points in squares of open stony ground. An
 *   even spread scores below 1, a random one 1, a clumped one above 1: crowded squares beside empty ones.
 */
import type { Vec2 } from './geometry2d.ts';
import type { Recipe } from './recipe.ts';
import { stonyWeight } from './rockClusters.ts';
import type { WorldFn } from './worldFn.ts';

export function openStonySamples(recipe: Recipe, fn: WorldFn, step = 4): Vec2[] {
  const g = recipe.grid;
  const out: Vec2[] = [];
  for (let z = g.originZ + step / 2; z < g.originZ + g.cellsZ * g.cellSize; z += step) {
    for (let x = g.originX + step / 2; x < g.originX + g.cellsX * g.cellSize; x += step) {
      if (fn.townMask(x, z) > 0 || fn.roadMask(x, z) > 0.5 || fn.height(x, z) < fn.waterline + 0.2) continue;
      if (stonyWeight(fn, x, z) >= 0.5) out.push([x, z]);
    }
  }
  return out;
}

/** Points bucketed by `size` metres. */
function bucketed(points: readonly Vec2[], size: number): (p: Vec2, reach: number, visit: (q: Vec2) => boolean | void) => void {
  const map = new Map<string, Vec2[]>();
  for (const p of points) {
    const k = `${Math.floor(p[0] / size)},${Math.floor(p[1] / size)}`;
    const list = map.get(k);
    if (list) list.push(p);
    else map.set(k, [p]);
  }
  return (p, reach, visit) => {
    const r = Math.ceil(reach / size);
    const bx = Math.floor(p[0] / size), bz = Math.floor(p[1] / size);
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        for (const q of map.get(`${bx + dx},${bz + dz}`) ?? []) if (visit(q) === true) return;
      }
    }
  };
}

export function clearingShare(samples: readonly Vec2[], rocks: readonly Vec2[], reach = 30): number {
  if (samples.length === 0) return 0;
  const near = bucketed(rocks, reach);
  let clear = 0;
  for (const s of samples) {
    let found = false;
    near(s, reach, (q) => {
      if (Math.hypot(q[0] - s[0], q[1] - s[1]) < reach) found = true;
      return found;
    });
    if (!found) clear++;
  }
  return clear / samples.length;
}

/** The share of points with another point within `within` metres. */
export function closeNeighbourShare(points: readonly Vec2[], within = 16): number {
  if (points.length === 0) return 0;
  const near = bucketed(points, within);
  let close = 0;
  for (const p of points) {
    let found = false;
    near(p, within, (q) => {
      if (q !== p && Math.hypot(q[0] - p[0], q[1] - p[1]) <= within) found = true;
      return found;
    });
    if (found) close++;
  }
  return close / points.length;
}

/**
 * The variance-to-mean ratio of the point counts in `size` metre squares (on the world's grid from `origin`) that
 * are at least half open stony ground (`samples`, each `step * step` square metres).
 */
export function quadratDispersion(points: readonly Vec2[], samples: readonly Vec2[], origin: Vec2, size = 48, step = 4): number {
  const key = (p: Vec2): string => `${Math.floor((p[0] - origin[0]) / size)},${Math.floor((p[1] - origin[1]) / size)}`;
  const ground = new Map<string, number>();
  for (const p of samples) ground.set(key(p), (ground.get(key(p)) ?? 0) + 1);
  const count = new Map<string, number>();
  for (const p of points) count.set(key(p), (count.get(key(p)) ?? 0) + 1);
  const n = [...ground].filter(([, k]) => k * step * step >= 0.5 * size * size).map(([q]) => count.get(q) ?? 0);
  if (n.length < 2) throw new RangeError(`quadratDispersion: ${n.length} quadrats are half open stony ground; at least 2 are needed`);
  const mean = n.reduce((a, b) => a + b, 0) / n.length;
  if (mean === 0) return 0;
  return n.reduce((a, b) => a + (b - mean) ** 2, 0) / n.length / mean;
}
