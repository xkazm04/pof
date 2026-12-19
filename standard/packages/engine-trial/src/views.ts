/**
 * The fixed camera poses of phase 2's comparison (Task 11): twelve outdoor views of a world and one pose per cell
 * change of a route. Pure: the caller supplies `ground(x, z)`, the height of the cooked ground at a world position
 * (the reference run builds it from each cell's sim heightfield), so the same poses come out in Node and in a page.
 *
 * Views, in this order: `spawn-eye`; an eye and an oblique view at each of the teleports `town-centre`,
 * `bridge-west`, `cliff-top` and `far-corner`; eye views at 25 %, 50 % and 75 % of `rural-fast`'s length. An eye view
 * stands `eyeHeight` above the ground at its point, with the point's yaw and pitch 0. An oblique view is that eye
 * moved `obliqueBack` metres back along the horizontal view direction and `obliqueUp` metres up, pitched
 * `obliquePitch`, same yaw. The interior teleport is not a view: these are the outdoor views.
 *
 * The near plane is 0.1 m: an eye 1.7 m above ground as steep as the cooked terraces is closer than 0.5 m to the
 * slope, and a 0.5 m near plane cut that ground away (ruling R24).
 *
 * Yaw 0 looks toward +z and positive yaw turns toward +x, so the yaw of a direction (dx, dz) is `atan2(dx, dz)`.
 */
import type { World } from '@pof-std/contracts';
import type { CameraPose } from '@pof-std/engine-stream';

export const REFERENCE_SIZE = { width: 320, height: 180 } as const;
export const CAMERA = { fovY: (70 * Math.PI) / 180, near: 0.1, far: 2048, eyeHeight: 1.7, obliqueUp: 25, obliqueBack: 25, obliquePitch: -Math.PI / 6 } as const;

export interface NamedView { id: string; pose: CameraPose }

const TELEPORTS = ['town-centre', 'bridge-west', 'cliff-top', 'far-corner'] as const;
const ROUTE = 'rural-fast';
const FRACTIONS = [25, 50, 75] as const;

/** The twelve view ids in their order. */
export const VIEW_IDS: readonly string[] = [
  'spawn-eye',
  ...TELEPORTS.flatMap((t) => [`${t}-eye`, `${t}-oblique`]),
  ...FRACTIONS.map((f) => `${ROUTE}-${f}`),
];

type Points = readonly (readonly [number, number])[];

function routePoints(world: World, routeId: string): Points {
  const route = world.routes.find((r) => r.id === routeId);
  if (!route) throw new RangeError(`the world has no route '${routeId}'`);
  return route.points;
}

const segmentLength = (p: Points, i: number): number => Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]);

/** The yaw along segment i (from point i to i + 1); a segment of no length takes the nearest one that has a length. */
function segmentYaw(p: Points, i: number): number {
  for (let d = 0; d < p.length; d++) {
    for (const j of [i + d, i - d]) {
      if (j >= 0 && j < p.length - 1 && segmentLength(p, j) > 0) return Math.atan2(p[j + 1][0] - p[j][0], p[j + 1][1] - p[j][1]);
    }
  }
  return 0;
}

function eye(x: number, z: number, yaw: number, ground: (x: number, z: number) => number): CameraPose {
  return { x, y: ground(x, z) + CAMERA.eyeHeight, z, yaw, pitch: 0, fovY: CAMERA.fovY, near: CAMERA.near, far: CAMERA.far };
}

function oblique(e: CameraPose): CameraPose {
  return {
    ...e, x: e.x - CAMERA.obliqueBack * Math.sin(e.yaw), z: e.z - CAMERA.obliqueBack * Math.cos(e.yaw), y: e.y + CAMERA.obliqueUp, pitch: CAMERA.obliquePitch,
  };
}

/** The point at `fraction` (0..1) of the route's length and the segment it lies on. */
function alongRoute(p: Points, fraction: number): { x: number; z: number; segment: number } {
  let total = 0;
  for (let i = 0; i < p.length - 1; i++) total += segmentLength(p, i);
  let left = total * fraction;
  for (let i = 0; i < p.length - 1; i++) {
    const len = segmentLength(p, i);
    if (left <= len && len > 0) {
      const t = left / len;
      return { x: p[i][0] + (p[i + 1][0] - p[i][0]) * t, z: p[i][1] + (p[i + 1][1] - p[i][1]) * t, segment: i };
    }
    left -= len;
  }
  const last = p[p.length - 1];
  return { x: last[0], z: last[1], segment: Math.max(0, p.length - 2) };
}

/** The twelve outdoor views in the order of `VIEW_IDS`. Throws naming a teleport or route the world lacks. */
export function outdoorViews(world: World, ground: (x: number, z: number) => number): NamedView[] {
  const out: NamedView[] = [{ id: 'spawn-eye', pose: eye(world.spawn.x, world.spawn.z, world.spawn.yaw, ground) }];
  for (const id of TELEPORTS) {
    const t = world.teleports.find((x) => x.id === id);
    if (!t) throw new RangeError(`the world has no teleport '${id}'`);
    const e = eye(t.x, t.z, t.yaw, ground);
    out.push({ id: `${id}-eye`, pose: e }, { id: `${id}-oblique`, pose: oblique(e) });
  }
  const p = routePoints(world, ROUTE);
  for (const f of FRACTIONS) {
    const at = alongRoute(p, f / 100);
    out.push({ id: `${ROUTE}-${f}`, pose: eye(at.x, at.z, segmentYaw(p, at.segment), ground) });
  }
  return out;
}

/** Positions every metre from the start along the route, plus the last point, with the segment each lies on (as `routeDemand` walks). */
function* walk(p: Points): Generator<{ x: number; z: number; segment: number }> {
  let travelled = 0;
  let next = 0;
  for (let i = 1; i < p.length; i++) {
    const [ax, az] = p[i - 1];
    const [bx, bz] = p[i];
    const len = Math.hypot(bx - ax, bz - az);
    while (next <= travelled + len) {
      const t = len === 0 ? 0 : (next - travelled) / len;
      yield { x: ax + (bx - ax) * t, z: az + (bz - az) * t, segment: i - 1 };
      next += 1;
    }
    travelled += len;
  }
  const last = p[p.length - 1];
  if (next - 1 < travelled) yield { x: last[0], z: last[1], segment: Math.max(0, p.length - 2) };
}

/**
 * One pose per cell change of the route walked in 1 m steps: the start (transition 0), then the first step inside
 * each newly entered cell, at eye height, looking along the segment being walked. A cell is found as `routeDemand`
 * finds it (a point on the grid's far edge belongs to the last cell); throws when the route leaves the grid.
 */
export function routePoses(world: World, routeId: string, ground: (x: number, z: number) => number): { transition: number; cell: { x: number; z: number }; pose: CameraPose }[] {
  const p = routePoints(world, routeId);
  const g = world.grid;
  const out: { transition: number; cell: { x: number; z: number }; pose: CameraPose }[] = [];
  let current = '';
  for (const s of walk(p)) {
    const fx = (s.x - g.originX) / g.cellSize;
    const fz = (s.z - g.originZ) / g.cellSize;
    if (!(fx >= 0 && fz >= 0 && fx <= g.cellsX && fz <= g.cellsZ)) throw new RangeError(`route ${routeId} leaves the grid at (${s.x}, ${s.z})`);
    const cell = { x: Math.min(Math.floor(fx), g.cellsX - 1), z: Math.min(Math.floor(fz), g.cellsZ - 1) };
    const key = `${cell.x},${cell.z}`;
    if (key === current) continue;
    current = key;
    out.push({ transition: out.length, cell, pose: eye(s.x, s.z, segmentYaw(p, s.segment), ground) });
  }
  return out;
}
