/**
 * `planRoutes`: the world's three scripted routes (the trial's three workloads), its teleports and
 * its spawn.
 *
 * - `town-approach` (8 m/s): along a road from `approachMetres` beyond the town's edge, on dry road
 *   surface only (see `streets.ts`: it never crosses the river, whose bridge has no spans yet), to the
 *   loop, down the avenue to the town centre and on to the avenue's far vertex
 *   (`layout.town.cross`), then two segments along the loop. When the layout found no room for an
 *   avenue (the miniature town), it runs from the junction along two loop segments instead.
 * - `town-orbit` (4 m/s): a closed circle of radius `layout.town.orbitRadius` (the recipe's
 *   `orbitRadius` unless the layout had to shrink it to keep clear of the buildings) round the town
 *   centre; the first and last points are equal.
 * - `rural-fast` (32 m/s): the sweep of `sweep.ts`.
 *
 * Teleports (yaw 0 looks toward +z, positive yaw turns toward +x; `y` is the ground, the interior's
 * its floor): `town-centre` at the centre looking down the avenue (with no avenue, on the loop at the
 * approach's junction looking along it); `interior` from the interior; `bridge-west` behind the
 * bank with the smaller x, looking across the bridge; `cliff-top` on ground flatter than 15 % with a
 * face steeper than 100 % within 15 m, looking toward the lowest ground within that reach (the
 * standing spot with the deepest such drop; the highest ground when the world has none); `far-corner`
 * at the grid corner farthest from the town, inset by the margin, looking at the grid's centre.
 * The spawn is the first point of `town-approach`, looking along it.
 *
 * In the street town (`layout.town.plan`, world revision 2): `town-approach` follows the approach road to the
 * junction and street 1 to its mouth and the square's centre; `town-orbit` keeps its id and becomes a walk at
 * `ROUTE_SPEEDS['town-walk']`: from street 1's end at the ring lane along street 1 into the square, once round
 * the square 2 m inside its edges, on round to the street (other than street 1) whose end is nearest street 1's
 * along the ring lane, out along it, along the ring lane back to street 1's end (the shorter way), closed;
 * `town-centre` stands on the square's centre looking down street 1. The other teleports are as above.
 */
import type { World } from '@pof-std/contracts';
import { yawOf, type Vec2 } from './geometry2d.ts';
import type { Interior } from './interior.ts';
import type { Layout } from './layout.ts';
import type { Recipe } from './recipe.ts';
import { townStreets } from './streets.ts';
import type { TownPlan } from './townPlan.ts';
import { sidePoint } from './townGrid.ts';
import { planSweep } from './sweep.ts';
import type { WorldFn } from './worldFn.ts';

/** Metres per second. `town-walk` is `town-orbit`'s speed in the street town, where it is a walk. */
export const ROUTE_SPEEDS = { 'rural-fast': 32, 'town-approach': 8, 'town-orbit': 4, 'town-walk': 1.5 } as const;
/** The street town's walk goes round the square this far inside its edges. */
const SQUARE_INSET = 2;
const ORBIT_POINTS = 64;
const CLIFF_REACH = 15;
const FLAT = 0.15;
const STEEP = 1.0;

type Teleport = World['teleports'][number];

function dedup(points: Vec2[]): Vec2[] {
  return points.filter((p, i) => i === 0 || Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]) > 1e-6);
}

/** The cliff-top standing spot and the direction to look, or the highest ground when there is no cliff. */
function cliffTop(recipe: Recipe, fn: WorldFn): { at: Vec2; look: Vec2 } {
  const g = recipe.grid;
  const L = g.cellsX * g.cellSize;
  const res = Math.max(1, L / 512);
  const N = Math.round(L / res);
  const m = recipe.routes.margin;
  const hs = new Float64Array(N * N);
  const px = (i: number): number => g.originX + (i + 0.5) * res;
  const pz = (j: number): number => g.originZ + (j + 0.5) * res;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) hs[j * N + i] = fn.height(px(i), pz(j));
  const slope = new Float64Array(N * N).fill(Infinity);
  for (let j = 1; j < N - 1; j++) {
    for (let i = 1; i < N - 1; i++) {
      const gx = (hs[j * N + i + 1] - hs[j * N + i - 1]) / (2 * res);
      const gz = (hs[(j + 1) * N + i] - hs[(j - 1) * N + i]) / (2 * res);
      slope[j * N + i] = Math.hypot(gx, gz);
    }
  }
  const [tx, tz] = recipe.town.centre;
  const standable = (i: number, j: number): boolean => {
    const x = px(i), z = pz(j);
    return x >= g.originX + m && x <= g.originX + L - m && z >= g.originZ + m && z <= g.originZ + g.cellsZ * g.cellSize - m
      && Math.hypot(x - tx, z - tz) > recipe.town.radius && hs[j * N + i] >= fn.waterline + 0.3;
  };
  const reach = Math.ceil(CLIFF_REACH / res);
  let best: { at: Vec2; look: Vec2; drop: number } | undefined;
  let high: { at: Vec2; h: number } | undefined;
  for (let j = 1; j < N - 1; j++) {
    for (let i = 1; i < N - 1; i++) {
      if (!standable(i, j)) continue;
      const h0 = hs[j * N + i];
      if (high === undefined || h0 > high.h) high = { at: [px(i), pz(j)], h: h0 };
      if (slope[j * N + i] >= FLAT) continue;
      let steep = false, lowH = Infinity, low: Vec2 = [0, 0];
      for (let dj = -reach; dj <= reach; dj++) {
        for (let di = -reach; di <= reach; di++) {
          const a = i + di, b = j + dj;
          if (a < 1 || b < 1 || a >= N - 1 || b >= N - 1 || (di * di + dj * dj) * res * res > CLIFF_REACH * CLIFF_REACH) continue;
          if (slope[b * N + a] > STEEP) steep = true;
          if (hs[b * N + a] < lowH) { lowH = hs[b * N + a]; low = [px(a), pz(b)]; }
        }
      }
      if (!steep) continue;
      const drop = h0 - lowH;
      if (best === undefined || drop > best.drop) best = { at: [px(i), pz(j)], look: [low[0] - px(i), low[1] - pz(j)], drop };
    }
  }
  if (best !== undefined) return best;
  const at = high?.at ?? [g.originX + L / 2, g.originZ + L / 2];
  const cx = g.originX + L / 2, cz = g.originZ + g.cellsZ * g.cellSize / 2;
  return { at, look: [cx - at[0], cz - at[1]] };
}

/** The street town's `town-orbit` walk (see the header). */
function townWalk(plan: TownPlan): Vec2[] {
  const { grid } = plan;
  const loop = grid.loop;
  const h = grid.half - SQUARE_INSET;
  const s1 = grid.streets[0];
  const ringPath = (from: number, to: number): Vec2[] => {
    const way = (step: number): Vec2[] => {
      const out: Vec2[] = [loop[from]];
      for (let i = from; i !== to;) {
        i = (i + step + loop.length) % loop.length;
        out.push(loop[i]);
      }
      return out;
    };
    const [fwd, back] = [way(1), way(-1)];
    const len = (p: Vec2[]): number => p.slice(1).reduce((n, q, i) => n + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
    return len(fwd) <= len(back) ? fwd : back;
  };
  const exit = grid.streets.slice(1).map((s) => ({ s, ring: ringPath(s.vertex, s1.vertex) })).sort((a, b) => {
    const len = (p: Vec2[]): number => p.slice(1).reduce((n, q, i) => n + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
    return len(a.ring) - len(b.ring);
  })[0];
  // Corner k lies between side k and side k + 1.
  const corner = (k: number): Vec2 => sidePoint(grid, k, h, h);
  const entry = sidePoint(grid, 0, 0, h);
  const lap = [entry, corner(0), corner(1), corner(2), corner(3), entry];
  const onward: Vec2[] = [];
  for (let k = 0; k < exit.s.side; k++) onward.push(corner(k));
  const out = sidePoint(grid, exit.s.side, Math.max(-h, Math.min(h, exit.s.offset)), h);
  const walk = [s1.end, s1.mouth, ...lap, ...onward, out, exit.s.mouth, ...exit.ring];
  return dedup([...walk, s1.end]);
}

export function planRoutes(recipe: Recipe, fn: WorldFn, layout: Layout, interior: Interior): {
  routes: World['routes'];
  teleports: World['teleports'];
  spawn: World['spawn'];
} {
  const g = recipe.grid;
  const L = g.cellsX * g.cellSize;
  const streets = townStreets(recipe, fn, layout.town.cross);
  const { centre, loop, cross } = streets;
  const at = (id: string, p: Vec2, look: Vec2): Teleport => ({ id, x: p[0], y: fn.height(p[0], p[1]), z: p[1], yaw: yawOf(look[0], look[1]) });

  /* -- routes */
  // Through the centre on the avenue when the layout kept one clear; else straight on along the loop.
  const n = loop.length;
  const via = layout.town.cross === undefined ? [] : [centre];
  const turn = layout.town.cross === undefined ? streets.junction : cross;
  const tp = layout.town.plan;
  const approach = tp !== undefined
    ? dedup([...tp.approach, tp.grid.streets[0].mouth, tp.grid.centre])
    : dedup([...streets.approach, ...via, loop[turn], loop[(turn + 1) % n], loop[(turn + 2) % n]]);
  const orbit: Vec2[] = [];
  if (tp !== undefined) orbit.push(...townWalk(tp));
  else {
    for (let i = 0; i < ORBIT_POINTS; i++) {
      const t = (i / ORBIT_POINTS) * 2 * Math.PI;
      orbit.push([centre[0] + Math.cos(t) * layout.town.orbitRadius, centre[1] + Math.sin(t) * layout.town.orbitRadius]);
    }
    orbit.push([orbit[0][0], orbit[0][1]]);
  }
  const b = layout.bridge;
  const sweep = planSweep(recipe, fn, { minX: b.min[0], minZ: b.min[2], maxX: b.max[0], maxZ: b.max[2] });
  const routes: World['routes'] = [
    { id: 'rural-fast', speed: ROUTE_SPEEDS['rural-fast'], points: sweep.points },
    { id: 'town-approach', speed: ROUTE_SPEEDS['town-approach'], points: approach },
    { id: 'town-orbit', speed: tp !== undefined ? ROUTE_SPEEDS['town-walk'] : ROUTE_SPEEDS['town-orbit'], points: orbit },
  ];

  /* -- teleports */
  const [a, bb] = [recipe.bridge.a, recipe.bridge.b];
  const [west, east] = a[0] <= bb[0] ? [a, bb] : [bb, a];
  const span = Math.hypot(east[0] - west[0], east[1] - west[1]);
  const ux = (east[0] - west[0]) / span, uz = (east[1] - west[1]) / span;
  const clampX = (x: number): number => Math.min(g.originX + L - 1, Math.max(g.originX + 1, x));
  const clampZ = (z: number): number => Math.min(g.originZ + g.cellsZ * g.cellSize - 1, Math.max(g.originZ + 1, z));
  const westStand: Vec2 = [clampX(west[0] - ux * span * 0.5), clampZ(west[1] - uz * span * 0.5)];
  const cliff = cliffTop(recipe, fn);
  const m = recipe.routes.margin;
  const gx0 = g.originX + m, gz0 = g.originZ + m, gx1 = g.originX + L - m, gz1 = g.originZ + g.cellsZ * g.cellSize - m;
  const corners: Vec2[] = [[gx0, gz0], [gx1, gz0], [gx1, gz1], [gx0, gz1]];
  const far = corners.reduce((best, c) => (Math.hypot(c[0] - centre[0], c[1] - centre[1]) > Math.hypot(best[0] - centre[0], best[1] - centre[1]) ? c : best));
  const gridCentre: Vec2 = [g.originX + L / 2, g.originZ + g.cellsZ * g.cellSize / 2];
  const teleports: World['teleports'] = [
    tp !== undefined
      ? at('town-centre', tp.grid.centre, tp.grid.n)
      : layout.town.cross === undefined
      ? at('town-centre', loop[turn], [loop[(turn + 1) % n][0] - loop[turn][0], loop[(turn + 1) % n][1] - loop[turn][1]])
      : at('town-centre', centre, [loop[cross][0] - centre[0], loop[cross][1] - centre[1]]),
    interior.door.teleport,
    at('bridge-west', westStand, [ux, uz]),
    at('cliff-top', cliff.at, cliff.look),
    at('far-corner', far, [gridCentre[0] - far[0], gridCentre[1] - far[1]]),
  ];

  /* -- spawn */
  const s0 = approach[0], s1 = approach[1];
  const spawn = { x: s0[0], y: fn.height(s0[0], s0[1]), z: s0[1], yaw: yawOf(s1[0] - s0[0], s1[1] - s0[1]) };
  return { routes, teleports, spawn };
}
