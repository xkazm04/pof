/**
 * Offline memory forecast of a scripted route under a level policy. It walks the route in 1 m steps like routeDemand,
 * recomputes the wanted set at each cell change and counts what stays resident, what has to be brought in and the peak.
 */
import type { Catalog, CatalogShard, World } from '@pof-std/contracts';
import { residentBytes } from './demand.ts';
import { wantedResources, type LevelPolicy, type WantedResource } from './levels.ts';
import { residentTextureBytes } from './textureLevels.ts';

export interface Forecast {
  routeMetres: number;
  /** The wanted set at the first step. */
  initialBytes: number;
  /** Bytes entering the wanted set after the first step: new resources, plus the extra bytes of a texture that moves to a finer level. */
  admittedBytes: number;
  /** The largest wanted set at any step. */
  peakBytes: number;
  /** admittedBytes / ceilingBytes. */
  turnovers: number;
  /** Cell changes along the walk. */
  transitions: number;
}

function* walk(points: readonly (readonly [number, number])[]): Generator<[number, number]> {
  let travelled = 0;
  let next = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1];
    const [bx, bz] = points[i];
    const len = Math.hypot(bx - ax, bz - az);
    while (next <= travelled + len) {
      const t = len === 0 ? 0 : (next - travelled) / len;
      yield [ax + (bx - ax) * t, az + (bz - az) * t];
      next += 1;
    }
    travelled += len;
  }
  const last = points[points.length - 1];
  if (next - 1 < travelled) yield [last[0], last[1]];
}

function bytesOf(w: WantedResource, blockTarget: boolean): number {
  const d = w.descriptor;
  if (d.kind === 'texture') return residentTextureBytes(d, w.baseLevel, blockTarget);
  const n = residentBytes(d);
  if (n === undefined) throw new Error(`resource ${d.sha256} has no resident size (kind ${(d as { kind: string }).kind})`);
  return n;
}

export function forecastRoute(
  world: World,
  catalog: Catalog,
  shards: CatalogShard[],
  routeId: string,
  p: LevelPolicy,
  ceilingBytes: number,
  blockTarget: boolean,
): Forecast {
  const route = world.routes.find((r) => r.id === routeId);
  if (!route) throw new RangeError(`route ${routeId} does not exist`);
  const g = world.grid;
  const byKey = new Map(shards.map((s) => [`${s.x},${s.z}`, s]));
  const source = { get: (sx: number, sz: number) => byKey.get(`${sx},${sz}`) };

  const counted = new Map<string, { baseLevel: number; bytes: number }>();
  let initialBytes = 0;
  let admittedBytes = 0;
  let peakBytes = 0;
  let first = true;
  let current = '';
  let entered = 0;
  for (const [wx, wz] of walk(route.points)) {
    const fx = (wx - g.originX) / g.cellSize;
    const fz = (wz - g.originZ) / g.cellSize;
    if (!(fx >= 0 && fz >= 0 && fx <= g.cellsX && fz <= g.cellsZ)) throw new RangeError(`route ${routeId} leaves the grid at (${wx}, ${wz})`);
    const cx = Math.min(Math.floor(fx), g.cellsX - 1);
    const cz = Math.min(Math.floor(fz), g.cellsZ - 1);
    const key = `${cx},${cz}`;
    if (key === current) continue;
    current = key;
    entered++;
    const { resources } = wantedResources(world, catalog, source, { x: cx, z: cz }, p, blockTarget);
    let total = 0;
    for (const [sha, w] of resources) {
      const bytes = bytesOf(w, blockTarget);
      total += bytes;
      const have = counted.get(sha);
      if (have && w.baseLevel >= have.baseLevel) continue;
      const added = bytes - (have?.bytes ?? 0);
      counted.set(sha, { baseLevel: w.baseLevel, bytes });
      if (first) initialBytes += added;
      else admittedBytes += added;
    }
    peakBytes = Math.max(peakBytes, total);
    first = false;
  }

  let routeMetres = 0;
  for (let i = 1; i < route.points.length; i++) {
    routeMetres += Math.hypot(route.points[i][0] - route.points[i - 1][0], route.points[i][1] - route.points[i - 1][1]);
  }
  return { routeMetres, initialBytes, admittedBytes, peakBytes, turnovers: admittedBytes / ceilingBytes, transitions: Math.max(0, entered - 1) };
}
