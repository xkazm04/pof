/**
 * Offline residency ("demand") along a scripted route: which blobs a runtime must hold at each metre of the
 * walk, how much it starts with, the most it ever holds and how much it has to bring in on the way.
 * Resources are identified by sha256 across shards (a texture described in two shards is one resource).
 */
import type { Catalog, CatalogShard, LayerEntry, ResourceDescriptor, World } from '@pof-std/contracts';
import { uastcLevelBytes } from './ktx2.ts';

export interface DemandPolicy {
  /** Detail, room and sim layers of every cell within this Chebyshev distance (in cells) of the current cell. */
  detailRadiusCells: number;
  /** Coarse layers of every shard (and of its cells) within this Chebyshev distance (in shards) of the current shard. */
  coarseRadiusShards: number;
  ceilingBytes: number;
}

export interface DemandResult {
  routeMetres: number;
  /** The wanted set at the first step. */
  initialBytes: number;
  /** Every resource entering the wanted set after the first step for the first time. */
  admittedBytes: number;
  /** The largest wanted set at any step. */
  peakBytes: number;
  /** admittedBytes / ceilingBytes. */
  turnovers: number;
  /** Cells the walk stands in. */
  distinctCells: number;
}

/** Bytes resident once loaded: texture = its UASTC levels, mesh = vertices + LOD 0 indices, heightfield = 2 per sample. */
export function residentBytes(r: ResourceDescriptor): number | undefined {
  switch (r.kind) {
    case 'texture': {
      let n = 0;
      for (let i = 0; i < r.levels.length; i++) n += uastcLevelBytes(r.width, r.height, i);
      return n;
    }
    case 'mesh':
      return r.vertexCount * r.vertexStride + r.lods[0].indexCount * (r.indexWidth / 8);
    case 'heightfield':
      return r.samples * r.samples * 2;
    default:
      return undefined;
  }
}

type Needs = Map<string, number>;

function sizeOf(r: ResourceDescriptor): number {
  const n = residentBytes(r);
  if (n === undefined) throw new Error(`resource ${r.sha256} has no resident size (kind ${(r as { kind: string }).kind})`);
  return n;
}

function addLayer(into: Needs, layer: LayerEntry, table: readonly ResourceDescriptor[]): void {
  for (const i of layer.resources) {
    const r = table[i];
    if (r && !into.has(r.sha256)) into.set(r.sha256, sizeOf(r));
  }
}

/** Positions every metre along a route from its start, plus its last point: the steps every measure of a route is taken at. */
export function* metresAlong(points: readonly (readonly [number, number])[]): Generator<[number, number]> {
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

export function routeDemand(world: World, catalog: Catalog, shards: CatalogShard[], routeId: string, policy: DemandPolicy): DemandResult {
  const route = world.routes.find((r) => r.id === routeId);
  if (!route) throw new RangeError(`route ${routeId} does not exist`);
  const g = world.grid;

  const shardAt = new Map<string, CatalogShard>();
  const cellNeeds = new Map<string, { detail: Needs; coarse: Needs }>();
  for (const s of shards) {
    shardAt.set(`${s.x},${s.z}`, s);
    for (const c of s.cells) {
      const detail: Needs = new Map();
      addLayer(detail, c.detail, s.resources);
      for (const room of c.rooms ?? []) addLayer(detail, room.detail, s.resources);
      const hf = s.resources[c.sim.heightfield];
      if (hf && !detail.has(hf.sha256)) detail.set(hf.sha256, sizeOf(hf));
      const coarse: Needs = new Map();
      addLayer(coarse, c.coarse, s.resources);
      cellNeeds.set(`${c.x},${c.z}`, { detail, coarse });
    }
  }
  const root: Needs = new Map();
  addLayer(root, catalog.root, catalog.resources);

  const cellOf = (wx: number, wz: number): [number, number] => {
    const fx = (wx - g.originX) / g.cellSize;
    const fz = (wz - g.originZ) / g.cellSize;
    if (!(fx >= 0 && fz >= 0 && fx <= g.cellsX && fz <= g.cellsZ)) {
      throw new RangeError(`route ${routeId} leaves the grid at (${wx}, ${wz})`);
    }
    return [Math.min(Math.floor(fx), g.cellsX - 1), Math.min(Math.floor(fz), g.cellsZ - 1)];
  };

  const wantedAt = (cx: number, cz: number): Needs => {
    const want: Needs = new Map(root);
    const merge = (n: Needs | undefined) => n?.forEach((v, k) => want.set(k, v));
    const r = policy.detailRadiusCells;
    for (let z = cz - r; z <= cz + r; z++) for (let x = cx - r; x <= cx + r; x++) merge(cellNeeds.get(`${x},${z}`)?.detail);
    const sx = Math.floor(cx / g.shardCells);
    const sz = Math.floor(cz / g.shardCells);
    const R = policy.coarseRadiusShards;
    for (let z = sz - R; z <= sz + R; z++) {
      for (let x = sx - R; x <= sx + R; x++) {
        const s = shardAt.get(`${x},${z}`);
        if (!s) continue;
        const coarse: Needs = new Map();
        addLayer(coarse, s.coarse, s.resources);
        merge(coarse);
        for (const c of s.cells) merge(cellNeeds.get(`${c.x},${c.z}`)?.coarse);
      }
    }
    return want;
  };

  const ever = new Set<string>();
  const cells = new Set<string>();
  let initialBytes = 0;
  let admittedBytes = 0;
  let peakBytes = 0;
  let first = true;
  let current = '';
  for (const [wx, wz] of metresAlong(route.points)) {
    const [cx, cz] = cellOf(wx, wz);
    const key = `${cx},${cz}`;
    cells.add(key);
    if (key === current) continue;
    current = key;
    const want = wantedAt(cx, cz);
    let total = 0;
    for (const [sha, bytes] of want) {
      total += bytes;
      if (ever.has(sha)) continue;
      ever.add(sha);
      if (first) initialBytes += bytes;
      else admittedBytes += bytes;
    }
    peakBytes = Math.max(peakBytes, total);
    first = false;
  }

  let routeMetres = 0;
  for (let i = 1; i < route.points.length; i++) {
    routeMetres += Math.hypot(route.points[i][0] - route.points[i - 1][0], route.points[i][1] - route.points[i - 1][1]);
  }
  return { routeMetres, initialBytes, admittedBytes, peakBytes, turnovers: admittedBytes / policy.ceilingBytes, distinctCells: cells.size };
}
