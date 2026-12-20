/**
 * The binder: turns the catalog into boundary terms. It owns the boundary ids of resources and materials (u32 from 1,
 * one counter for every kind, stable per resource id for the life of the runtime), the handle pool and the live world
 * instances. A resource id is a texture's or a `pms1` mesh's sha256, or a terrain variant (`terrainResourceId`),
 * because one heightfield blob serves a cell's coarse and detail terrain at different strides. Ids are allocated when
 * a layer set is bound (the root at creation, a shard when it loads), each batch sorted by resource id, then by
 * material content, so they never depend on which request finished first. Handles are allocated in canonical order
 * (terrain by level then position, then placements by cell, entity and slot).
 *
 * A placement is one instance per mesh slot, kept across a coarse-to-detail change: its LOD is chosen per frame. A
 * placement whose coarse and detail (or room) entries disagree on mesh, slot count, transform or materials cannot be
 * kept that way; it is not bound and is reported once. A placement of the catalog's root layer (ledger R19: a revision 2
 * world's river fallback) is bound with the root and drawn whenever the root is, at its entry's lod, whatever state the
 * shards are in; it comes after every cell placement in canonical order.
 */
import type {
  Catalog, CatalogShard, HeightfieldResource, LayerEntry, MaterialEntry, MaterialFamily, MaterialKind, MeshResource, Placement, ResourceDescriptor, World,
} from '@pof-std/contracts';
import { ROW_PART, createHandlePool, emptyBatch, type Coverage, type MaterialCommand, type WorldChangeBatch } from '@pof-std/engine-render3d';
import {
  layerFrame, materialAlphaCutoff, materialFamily, materialKind, placementLight, placementTint, shardCounts, type LevelPolicy, type Levels,
} from '@pof-std/engine-world';
import type { TerrainOptions } from './decodeService.ts';
import { transformedBounds } from './shadowPlanner.ts';
import type { InstanceRecord, TerrainLevel } from './trace.ts';

/** The residency id of a terrain variant: one heightfield blob at one stride, skirt and part size. */
export function terrainResourceId(sha256: string, o: TerrainOptions): string {
  return `${sha256}/t${o.stride}/s${o.skirtMetres}${o.partCells === undefined ? '' : `/p${o.partCells}`}`;
}

const ROLES = ['baseColor', 'normal', 'orm', 'emissive', 'light'] as const;

export interface MaterialSpec {
  /** The material's content; equal content is one boundary material. */
  key: string;
  /** Texture resource ids (sha256) in role order, '' for none. */
  textures: string[];
  uv: [number, number, number, number];
  wrap: MaterialCommand['wrap'];
  vertexColor: MaterialCommand['vertexColor'];
  normalSpace: MaterialCommand['normalSpace'];
  /**
   * Catalog revision 2, read through the `engine-world` readers (a revision 1 material reads as `standard`, no family,
   * opaque). They are part of `key` and the runtime sends them in the material command: two catalog materials that
   * differ only in them are two boundary materials.
   */
  kind: MaterialKind;
  family: MaterialFamily | undefined;
  /** `masked` for the catalog's `alpha: 'mask'`, else `opaque`. */
  coverage: Coverage;
  /** Set exactly when `coverage` is `masked`. */
  alphaCutoff: number | undefined;
}

export interface TerrainSpec {
  level: TerrainLevel;
  /** Shard coordinates for root and shard, cell coordinates for the cell levels. */
  x: number;
  z: number;
  entity: number;
  resource: string;
  heightfield: HeightfieldResource;
  options: TerrainOptions;
  material: MaterialSpec;
  /** The layer frame's minimum corner, the instance's translation. */
  origin: [number, number, number];
}

export interface PlacementSpec {
  /** The placement's cell; -1 and -1 for a placement of the root layer. */
  cellX: number;
  cellZ: number;
  entity: number;
  mesh: MeshResource;
  coarseLod?: number;
  /** The detail entry's lod, or the room entry's. */
  fineLod?: number;
  materials: MaterialSpec[];
  t: [number, number, number];
  s: number;
  transform: Float32Array;
  /** Catalog revision 2, with the readers' defaults (white, 255 and 255); every row of the placement carries them. */
  tint: [number, number, number, number];
  light: { sun: number; sky: number };
}

export interface BoundCell { x: number; z: number; coarse?: TerrainSpec; detail?: TerrainSpec; placements: PlacementSpec[] }
export interface BoundShard { x: number; z: number; coarse?: TerrainSpec; cells: Map<number, BoundCell> }

/** An instance record without its handle, per kind. */
export type InstanceBody = { [K in InstanceRecord['kind']]: Omit<Extract<InstanceRecord, { kind: K }>, 'handle'> }[InstanceRecord['kind']];

/** One wanted world instance. */
export interface InstanceSpec {
  key: string;
  order: number[];
  record: InstanceBody;
  resource: string;
  material: MaterialSpec;
  transform: Float32Array;
  centre: [number, number, number];
  /** Multiplies the mesh radius. */
  scale: number;
  /** Placement key: every slot of a placement is culled with one sphere. */
  cullGroup: string;
  cullable: boolean;
  lod: number;
  /**
   * The group it is created and destroyed with, all or nothing: every terrain instance of one shard (so exactly one
   * representation covers each cell through a swap), or every placement slot of one cell (D9, R12).
   */
  group: string;
  /** Groups are planned in this order: terrain before placements, nearer the camera first. */
  groupRank: number[];
  /** The row's tint (r, g, b, a) and light sample (sun, sky): a placement's own, white and 255, 255 for terrain. */
  tint: readonly number[];
  light: readonly number[];
  /** What the shadow planner needs of the row. */
  caster: CasterSpec;
}

/**
 * The row as a shadow caster: its world bounds, whether it casts, and the LOD and part the shadow pass draws. A
 * placement casts through its own part at its detail LOD (its mesh is one blob, so every LOD is held with it), unless
 * its material is water, which never casts. Terrain casts through its surface: part 1 of a skirted mesh, so a skirt
 * never casts, else its own part. A terrain row's heights are the world's height range here; the runtime narrows them
 * to the held mesh's part `heightPart`.
 */
export interface CasterSpec {
  min: readonly number[];
  max: readonly number[];
  casts: boolean;
  lod: number;
  part: number;
  heightPart?: number;
}
export interface LiveInstance extends InstanceSpec { handle: number; radius: number }

export interface WorldPlan {
  /** Undefined when nothing is created or destroyed (a LOD change only). */
  batch: WorldChangeBatch | undefined;
  /** Groups left for a later tick because the handles they need are not free. */
  waiting: number;
  commit(): void;
  abort(): void;
}

export interface Binder {
  readonly root: TerrainSpec | undefined;
  /** Binds a loaded shard (once; a second call answers the first binding) and names what could not be bound. */
  bindShard(shard: CatalogShard): { bound: BoundShard; problems: string[] };
  shard(sx: number, sz: number): BoundShard | undefined;
  /** Problems found binding the root. */
  readonly rootProblems: string[];
  /** The root layer's placements, bound with the root (each with its entry's lod as `coarseLod`). */
  readonly rootPlacements: readonly PlacementSpec[];
  idOf(resource: string): number;
  materialId(key: string): number;
  /**
   * The wanted instances for these active levels, in canonical order. `rootReady`: the root terrain is usable;
   * `rootPlacementsReady`: so is every resource the root layer's placements need (they are drawn only with the root).
   */
  desired(active: Levels, rootReady: boolean, cam: { x: number; z: number }, rootPlacementsReady?: boolean): InstanceSpec[];
  /**
   * The world batch from the live instances toward `desired`; nothing changes until `commit`. Groups go in whole or
   * wait: a terrain group fits when the free handles, counting those its own destroys give back, cover its creates; a
   * placement group must also leave `terrainReserve` handles free. A group that only destroys always goes. `radiusOf`
   * answers a created instance's mesh radius; when it throws, the plan throws the same error and keeps no handle.
   */
  plan(desired: readonly InstanceSpec[], revision: number, radiusOf: (resource: string) => number): WorldPlan;
  /** Live instances in canonical order. */
  live(): readonly LiveInstance[];
  /** Live handles in the pool; equal to `live().length` between plans (a committed or aborted plan leaks none). */
  handlesLive(): number;
  /** After a device loss: no live instance, and a fresh handle pool (a new executor knows no handle). Ids are kept. */
  reset(): void;
}

const compareOrder = (a: readonly number[], b: readonly number[]): number => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? -1) - (b[i] ?? -1);
    if (d !== 0) return d;
  }
  return 0;
};

/** translate(t) * rotate(r) * scale(s), column-major. */
export function placementTransform(t: readonly number[], r: readonly number[], s: number): Float32Array {
  const [x, y, z, w] = r;
  const m = new Float32Array(16);
  m[0] = (1 - 2 * (y * y + z * z)) * s; m[1] = 2 * (x * y + w * z) * s; m[2] = 2 * (x * z - w * y) * s;
  m[4] = 2 * (x * y - w * z) * s; m[5] = (1 - 2 * (x * x + z * z)) * s; m[6] = 2 * (y * z + w * x) * s;
  m[8] = 2 * (x * z + w * y) * s; m[9] = 2 * (y * z - w * x) * s; m[10] = (1 - 2 * (x * x + y * y)) * s;
  m[12] = t[0]; m[13] = t[1]; m[14] = t[2]; m[15] = 1;
  return m;
}

function translation(o: readonly number[]): Float32Array {
  const m = new Float32Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  m[12] = o[0]; m[13] = o[1]; m[14] = o[2];
  return m;
}

interface Tables { resources: readonly ResourceDescriptor[]; materials: readonly MaterialEntry[] }

function materialSpec(t: Tables, index: number): MaterialSpec | string {
  const m = t.materials[index];
  if (!m) return `material ${index} is outside the ${t.materials.length} materials`;
  const textures: string[] = [];
  for (const role of ROLES) {
    const i = m[role];
    if (i === undefined) {
      textures.push('');
      continue;
    }
    const d = t.resources[i];
    if (!d || d.kind !== 'texture') return `material ${index} ${role} names resource ${i}, which is not a texture`;
    textures.push(d.sha256);
  }
  const uv: [number, number, number, number] = [m.uvScale[0], m.uvScale[1], m.uvOffset[0], m.uvOffset[1]];
  // The boundary has no 'ao' vertex colour: phase 2 is unlit, so it draws as 'none'.
  const vertexColor = m.vertexColor === 'tint' ? 'tint' : 'none';
  const kind = materialKind(m);
  const family = materialFamily(m);
  const alphaCutoff = materialAlphaCutoff(m);
  const coverage: Coverage = alphaCutoff === undefined ? 'opaque' : 'masked';
  // The new fields go last, so a material that keeps them at their defaults sorts, and so is numbered, as it was.
  return {
    key: JSON.stringify([textures, uv, m.wrap, vertexColor, m.normalSpace, kind, family ?? null, coverage, alphaCutoff ?? null]),
    textures, uv, wrap: m.wrap, vertexColor, normalSpace: m.normalSpace, kind, family, coverage, alphaCutoff,
  };
}

/** A terrain row's tint and light sample: white, in the open (terrain's light comes from its light texture). */
const WHITE: readonly number[] = [255, 255, 255, 255];
const OPEN: readonly number[] = [255, 255];

const LEVEL_RANK: Record<TerrainLevel, number> = { root: 0, shard: 1, 'cell-coarse': 2, 'cell-detail': 3 };

export function createBinder(o: { world: World; catalog: Catalog; policy: LevelPolicy; capacity: number; terrainReserve?: number }): Binder {
  // The default leaves room for placements on a small capacity; an explicit reserve must be below the capacity.
  const reserve = o.terrainReserve ?? Math.min(256, Math.floor(o.capacity / 4));
  if (!Number.isInteger(reserve) || reserve < 0 || reserve >= Math.max(1, o.capacity)) {
    throw new RangeError(`terrainReserve ${String(o.terrainReserve)} must be a non-negative integer below the capacity ${o.capacity}`);
  }
  const g = o.world.grid;
  const n = shardCounts(g);
  const ids = new Map<string, number>();
  let nextId = 1;
  // Twice the capacity: a plan allocates its creates while the handles of its destroys are still live, and frees those
  // only at commit, so an aborted plan gives back exactly what it took (the pool cannot take a freed handle back). The
  // executor's capacity is still counted from the binder's own instances, never from the pool.
  const poolSize = Math.min(2 * o.capacity, 0xfffff);
  let handles = createHandlePool(poolSize);
  const shards = new Map<number, BoundShard>();
  let live = new Map<string, LiveInstance>();
  let sorted: LiveInstance[] = [];

  /** Gives ids to the keys that have none, in sorted order. */
  const allocate = (keys: Iterable<string>): void => {
    for (const k of [...new Set(keys)].filter((k) => !ids.has(k)).sort()) ids.set(k, nextId++);
  };
  const materialKey = (key: string): string => `material:${key}`;

  /** A layer's terrain, or a problem. */
  function terrainSpec(t: Tables, layer: LayerEntry, level: TerrainLevel, x: number, z: number, problems: string[], where: string): TerrainSpec | undefined {
    const tr = layer.terrain;
    if (!tr) return undefined;
    const hf = t.resources[tr.heightfield];
    if (!hf || hf.kind !== 'heightfield') {
      problems.push(`${where}: its terrain names resource ${tr.heightfield}, which is not a heightfield`);
      return undefined;
    }
    const intervals = hf.samples - 1;
    if (intervals % tr.stride !== 0) {
      problems.push(`${where}: stride ${tr.stride} does not divide the heightfield's ${intervals} intervals`);
      return undefined;
    }
    const mat = materialSpec(t, tr.material);
    if (typeof mat === 'string') {
      problems.push(`${where}: ${mat}`);
      return undefined;
    }
    let options: TerrainOptions;
    if (level === 'root') {
      // R5: the root is cut into one part per shard, so a root piece draws exactly its shard.
      const partCells = (g.shardCells * g.cellSize) / (hf.spacing * tr.stride);
      const strided = intervals / tr.stride;
      if (!Number.isInteger(partCells) || strided % partCells !== 0 || strided / partCells !== n.x || n.x !== n.z) {
        problems.push(`${where}: the root heightfield (${hf.samples} samples, ${hf.spacing} m, stride ${tr.stride}) cannot be cut into ${n.x} x ${n.z} shard parts`);
        return undefined;
      }
      options = { stride: tr.stride, skirtMetres: 0, partCells };
    } else {
      options = { stride: tr.stride, skirtMetres: level === 'shard' ? 0 : o.policy.skirtMetres };
    }
    const f = layerFrame(g, level === 'cell-coarse' || level === 'cell-detail' ? 'cell' : level, x, z);
    return {
      level, x, z, entity: tr.entity, resource: terrainResourceId(hf.sha256, options), heightfield: hf, options, material: mat,
      origin: [f.minX, 0, f.minZ],
    };
  }

  function bindPlacements(t: Tables, cx: number, cz: number, layers: { coarse: LayerEntry; detail: LayerEntry; rooms: LayerEntry[] }, problems: string[], place = `cell (${cx}, ${cz})`): PlacementSpec[] {
    const byEntity = new Map<number, { coarse?: Placement; fine?: Placement }>();
    const add = (p: Placement, which: 'coarse' | 'fine'): void => {
      const at = byEntity.get(p.entity) ?? {};
      if (at[which] === undefined) at[which] = p;
      byEntity.set(p.entity, at);
    };
    for (const p of layers.coarse.placements) add(p, 'coarse');
    for (const p of layers.detail.placements) add(p, 'fine');
    for (const room of layers.rooms) for (const p of room.placements) add(p, 'fine');
    const out: PlacementSpec[] = [];
    for (const entity of [...byEntity.keys()].sort((a, b) => a - b)) {
      const { coarse, fine } = byEntity.get(entity)!;
      const where = `placement entity ${entity} in ${place}`;
      const entries = [coarse, fine].filter((p): p is Placement => p !== undefined);
      const meshes = entries.map((p) => t.resources[p.mesh]);
      if (meshes.some((m) => !m || m.kind !== 'mesh')) {
        problems.push(`${where}: an entry's mesh index names no mesh`);
        continue;
      }
      const mesh = meshes[0] as MeshResource;
      const first = entries[0];
      if (entries.length === 2) {
        const b = entries[1];
        const other = meshes[1] as MeshResource;
        const why = other.slots.length !== mesh.slots.length ? 'mesh slots'
          : first.t.some((v, i) => v !== b.t[i]) || first.r.some((v, i) => v !== b.r[i]) || first.s !== b.s ? 'transform'
            : other.sha256 !== mesh.sha256 ? 'mesh'
              : first.materials.some((m, i) => m !== b.materials[i]) || first.materials.length !== b.materials.length ? 'materials' : undefined;
        if (why !== undefined) {
          problems.push(`${where}: its coarse and detail entries disagree on ${why}; it is not drawn`);
          continue;
        }
      }
      if (first.materials.length !== mesh.slots.length) {
        problems.push(`${where}: ${first.materials.length} materials for ${mesh.slots.length} mesh slots`);
        continue;
      }
      const mats = first.materials.map((m) => materialSpec(t, m));
      const bad = mats.find((m): m is string => typeof m === 'string');
      if (bad !== undefined) {
        problems.push(`${where}: ${bad}`);
        continue;
      }
      out.push({
        cellX: cx, cellZ: cz, entity, mesh, materials: mats as MaterialSpec[], t: [first.t[0], first.t[1], first.t[2]], s: first.s,
        transform: placementTransform(first.t, first.r, first.s), tint: placementTint(first), light: placementLight(first),
        ...(coarse ? { coarseLod: coarse.lod } : {}), ...(fine ? { fineLod: fine.lod } : {}),
      });
    }
    return out;
  }

  /**
   * Allocates ids for everything a bound layer set names, and for every texture and mesh of its table: the wanted set
   * also names resources nothing draws (a room's terrain textures, a shard's own coarse placements), and they upload too.
   */
  function allocateFor(t: Tables, terrains: (TerrainSpec | undefined)[], placements: PlacementSpec[]): void {
    const resources: string[] = t.resources.filter((d) => d.kind !== 'heightfield').map((d) => d.sha256);
    const materials: string[] = [];
    const takeMaterial = (m: MaterialSpec): void => {
      materials.push(materialKey(m.key));
      for (const t of m.textures) if (t !== '') resources.push(t);
    };
    for (const t of terrains) {
      if (!t) continue;
      resources.push(t.resource);
      takeMaterial(t.material);
    }
    for (const p of placements) {
      resources.push(p.mesh.sha256);
      p.materials.forEach(takeMaterial);
    }
    allocate(resources);
    allocate(materials);
  }

  const rootProblems: string[] = [];
  const root = terrainSpec(o.catalog, o.catalog.root, 'root', 0, 0, rootProblems, 'the root layer');
  const rootPlacements = bindPlacements(o.catalog, -1, -1, { coarse: o.catalog.root, detail: { resources: [], placements: [] }, rooms: [] }, rootProblems, 'the root layer');
  allocateFor(o.catalog, [root], rootPlacements);

  return {
    root,
    rootProblems,
    rootPlacements,
    bindShard(shard) {
      const index = shard.z * n.x + shard.x;
      const had = shards.get(index);
      if (had) return { bound: had, problems: [] };
      const problems: string[] = [];
      const where = `shard (${shard.x}, ${shard.z})`;
      const bound: BoundShard = { x: shard.x, z: shard.z, cells: new Map() };
      const coarse = terrainSpec(shard, shard.coarse, 'shard', shard.x, shard.z, problems, `${where} coarse layer`);
      if (coarse) bound.coarse = coarse;
      const terrains: (TerrainSpec | undefined)[] = [coarse];
      const placements: PlacementSpec[] = [];
      for (const c of [...shard.cells].sort((a, b) => a.z - b.z || a.x - b.x)) {
        if (!(Number.isInteger(c.x) && Number.isInteger(c.z) && c.x >= 0 && c.z >= 0 && c.x < g.cellsX && c.z < g.cellsZ)) {
          problems.push(`${where}: cell (${c.x}, ${c.z}) is outside the grid`);
          continue;
        }
        const cell: BoundCell = {
          x: c.x, z: c.z,
          placements: bindPlacements(shard, c.x, c.z, { coarse: c.coarse, detail: c.detail, rooms: (c.rooms ?? []).map((r) => r.detail) }, problems),
        };
        const cc = terrainSpec(shard, c.coarse, 'cell-coarse', c.x, c.z, problems, `cell (${c.x}, ${c.z}) coarse layer`);
        const cd = terrainSpec(shard, c.detail, 'cell-detail', c.x, c.z, problems, `cell (${c.x}, ${c.z}) detail layer`);
        if (cc) cell.coarse = cc;
        if (cd) cell.detail = cd;
        terrains.push(cc, cd);
        placements.push(...cell.placements);
        bound.cells.set(c.z * g.cellsX + c.x, cell);
      }
      allocateFor(shard, terrains, placements);
      shards.set(index, bound);
      return { bound, problems };
    },
    shard: (sx, sz) => shards.get(sz * n.x + sx),
    idOf(resource) {
      const id = ids.get(resource);
      if (id === undefined) throw new Error(`no boundary id for resource ${resource}: it was never bound`);
      return id;
    },
    materialId(key) {
      const id = ids.get(materialKey(key));
      if (id === undefined) throw new Error(`no boundary id for material ${key}: it was never bound`);
      return id;
    },
    desired(active, rootReady, cam, rootPlacementsReady = false) {
      const out: InstanceSpec[] = [];
      const camShard = { x: Math.floor(cam.x / g.shardCells), z: Math.floor(cam.z / g.shardCells) };
      const cheb = (ax: number, az: number, bx: number, bz: number): number => Math.max(Math.abs(ax - bx), Math.abs(az - bz));
      const terrain = (t: TerrainSpec, part: number, cullable: boolean, key: string, sx: number, sz: number): void => {
        // A root piece covers its shard, so its bounds are the shard's.
        const f = layerFrame(g, t.level === 'root' || t.level === 'shard' ? 'shard' : 'cell', t.x, t.z);
        const skirted = t.options.skirtMetres > 0;
        out.push({
          key, order: [0, LEVEL_RANK[t.level], t.z, t.x],
          record: { entity: t.entity, kind: 'terrain', level: t.level, x: t.x, z: t.z, mesh: ids.get(t.resource)!, part, material: ids.get(materialKey(t.material.key))! },
          resource: t.resource, material: t.material, transform: translation(t.origin), centre: t.origin, scale: 1, cullGroup: key, cullable, lod: 0,
          group: `terrain|${sx}|${sz}`, groupRank: [0, cheb(sx, sz, camShard.x, camShard.z), sz, sx], tint: WHITE, light: OPEN,
          caster: {
            min: [f.minX, g.heightMin, f.minZ], max: [f.minX + f.sizeX, g.heightMax, f.minZ + f.sizeZ], casts: true, lod: 0,
            part: skirted ? 1 : ROW_PART, heightPart: skirted ? 1 : part,
          },
        });
      };
      for (let sz = 0; sz < n.z; sz++) {
        for (let sx = 0; sx < n.x; sx++) {
          const state = active.shards[sz * n.x + sx];
          const bound = shards.get(sz * n.x + sx);
          if (state === 'root') {
            if (root && rootReady) terrain({ ...root, x: sx, z: sz }, sz * n.x + sx, false, `root|${sx}|${sz}`, sx, sz);
          } else if (state === 'shard') {
            if (bound?.coarse) terrain(bound.coarse, 0, true, `shard|${sx}|${sz}`, sx, sz);
          } else if (bound) {
            for (const cell of bound.cells.values()) {
              const ci = cell.z * g.cellsX + cell.x;
              const t = active.detail[ci] && cell.detail ? cell.detail : cell.coarse;
              if (t) terrain(t, 0, true, `${t.level}|${cell.x}|${cell.z}`, sx, sz);
            }
          }
        }
      }
      for (const bound of [...shards.values()]) {
        for (const cell of bound.cells.values()) {
          const state = active.placements[cell.z * g.cellsX + cell.x];
          if (state === 'none' || state === undefined) continue;
          const group = `cell|${cell.x}|${cell.z}`;
          const groupRank = [1, cheb(cell.x, cell.z, cam.x, cam.z), cell.z, cell.x];
          for (const p of cell.placements) {
            const lod = state === 'detail' ? p.fineLod : p.coarseLod;
            if (lod === undefined) continue;
            const cullGroup = `placement|${cell.x}|${cell.z}|${p.entity}`;
            const bounds = transformedBounds(p.mesh.min, p.mesh.max, p.transform);
            p.materials.forEach((m, slot) => {
              out.push({
                key: `${cullGroup}|${slot}`, order: [1, cell.z, cell.x, p.entity, slot],
                record: {
                  entity: p.entity, kind: 'placement', cellX: cell.x, cellZ: cell.z, slot, slots: p.mesh.slots.length, lods: p.mesh.lods.length,
                  meshSha: p.mesh.sha256, mesh: ids.get(p.mesh.sha256)!, part: slot, material: ids.get(materialKey(m.key))!,
                },
                resource: p.mesh.sha256, material: m, transform: p.transform, centre: p.t, scale: p.s, cullGroup, cullable: true, lod, group, groupRank,
                tint: p.tint, light: [p.light.sun, p.light.sky],
                caster: { ...bounds, casts: m.kind !== 'water', lod: p.fineLod ?? lod, part: ROW_PART },
              });
            });
          }
        }
      }
      if (root && rootReady && rootPlacementsReady) {
        for (const p of rootPlacements) {
          const cullGroup = `root-placement|${p.entity}`;
          const bounds = transformedBounds(p.mesh.min, p.mesh.max, p.transform);
          p.materials.forEach((m, slot) => {
            out.push({
              key: `${cullGroup}|${slot}`, order: [2, p.entity, slot],
              record: {
                entity: p.entity, kind: 'root-placement', slot, slots: p.mesh.slots.length, lods: p.mesh.lods.length, meshSha: p.mesh.sha256,
                mesh: ids.get(p.mesh.sha256)!, part: slot, material: ids.get(materialKey(m.key))!,
              },
              resource: p.mesh.sha256, material: m, transform: p.transform, centre: p.t, scale: p.s, cullGroup, cullable: true, lod: p.coarseLod ?? 0,
              group: 'root-placements', groupRank: [1, -1], tint: p.tint, light: [p.light.sun, p.light.sky],
              caster: { ...bounds, casts: m.kind !== 'water', lod: p.coarseLod ?? 0, part: ROW_PART },
            });
          });
        }
      }
      return out.sort((a, b) => compareOrder(a.order, b.order));
    },
    plan(desired, revision, radiusOf) {
      const want = new Map(desired.map((d) => [d.key, d]));
      interface Group { rank: number[]; terrain: boolean; creates: number; destroys: number }
      const groups = new Map<string, Group>();
      const groupOf = (s: InstanceSpec): Group => {
        let gr = groups.get(s.group);
        if (!gr) groups.set(s.group, (gr = { rank: s.groupRank, terrain: s.record.kind === 'terrain', creates: 0, destroys: 0 }));
        return gr;
      };
      for (const d of desired) if (!live.has(d.key)) groupOf(d).creates++;
      for (const l of sorted) if (!want.has(l.key)) groupOf(l).destroys++;
      // Capacity counts the binder's own live instances; a destroy makes room for a create in the same batch (the
      // executor checks the net count). The pool is larger than the capacity, so the creates get handles of their own
      // while the destroyed ones are freed only at commit.
      let free = o.capacity - sorted.length;
      const waitingGroups = new Set<string>();
      // Groups that only destroy always go, first, so the handles they free can serve nearer groups in this batch.
      for (const gr of groups.values()) if (gr.creates === 0) free += gr.destroys;
      for (const [key, gr] of [...groups].filter(([, x]) => x.creates > 0).sort((a, b) => compareOrder(a[1].rank, b[1].rank) || (a[0] < b[0] ? -1 : 1))) {
        const after = free + gr.destroys - gr.creates;
        if (after >= (gr.terrain ? 0 : reserve)) free = after;
        else waitingGroups.add(key);
      }
      const destroyed = sorted.filter((l) => !want.has(l.key) && !waitingGroups.has(l.group));
      const created: LiveInstance[] = [];
      for (const d of desired) {
        if (live.has(d.key) || waitingGroups.has(d.group)) continue;
        let radius: number;
        try {
          radius = radiusOf(d.resource) * d.scale;
        } catch (e) {
          // `radiusOf` may refuse a resource (an unknown or zero radius): the plan ends here, and takes no handle with it.
          for (const c of created) handles.free(c.handle);
          throw e;
        }
        const handle = handles.alloc();
        // The pool holds at most the live instances plus one plan's creates, at most twice the capacity.
        if (handle === 0) throw new Error(`the handle pool of ${poolSize} is exhausted (capacity ${o.capacity})`);
        created.push({ ...d, handle, radius });
      }
      let batch: WorldChangeBatch | undefined;
      if (created.length > 0 || destroyed.length > 0) {
        const b = emptyBatch(revision);
        const c = created.length;
        b.create = {
          handles: Uint32Array.from(created, (x) => x.handle), entityIds: Uint32Array.from(created, (x) => x.record.entity),
          meshes: Uint32Array.from(created, (x) => x.record.mesh), materials: Uint32Array.from(created, (x) => x.record.material),
          parts: Uint32Array.from(created, (x) => x.record.part), boundsRadii: Float32Array.from(created, (x) => x.radius), transforms: new Float32Array(c * 16),
          tints: Uint8Array.from(created.flatMap((x) => x.tint)), lights: Uint8Array.from(created.flatMap((x) => x.light)),
        };
        created.forEach((x, i) => b.create.transforms.set(x.transform, i * 16));
        b.destroy = { handles: Uint32Array.from(destroyed, (x) => x.handle) };
        batch = b;
      }
      const gone = new Set(destroyed.map((l) => l.key));
      let ended = false;
      const end = (): void => {
        if (ended) throw new Error('a world plan is committed or aborted once');
        ended = true;
      };
      return {
        batch,
        waiting: waitingGroups.size,
        commit() {
          end();
          for (const l of destroyed) handles.free(l.handle);
          const next = new Map<string, LiveInstance>();
          for (const l of sorted) {
            if (gone.has(l.key)) continue;
            const d = want.get(l.key);
            // A waiting group keeps its old state whole, LODs included.
            next.set(l.key, d && !waitingGroups.has(l.group) ? { ...l, lod: d.lod } : l);
          }
          for (const c of created) next.set(c.key, c);
          live = next;
          sorted = [...live.values()].sort((a, b) => compareOrder(a.order, b.order));
        },
        abort() {
          // The destroyed instances stay live with their handles (never freed); the created ones give theirs back.
          end();
          for (const c of created) handles.free(c.handle);
        },
      };
    },
    live: () => sorted,
    handlesLive: () => handles.liveCount(),
    reset() {
      live = new Map();
      sorted = [];
      handles = createHandlePool(poolSize);
    },
  };
}
