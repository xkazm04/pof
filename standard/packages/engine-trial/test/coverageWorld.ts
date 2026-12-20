/**
 * A hand-built world for the coverage verifier's tests, and a correct runtime trace for it, written from
 * the streaming rule in words (not from the runtime): Chebyshev distances; shards within `cellShards` of
 * the camera's shard draw their cells (detail within `detailCells` of the camera's cell, else coarse);
 * shards within `coarseShards` draw their shard-coarse terrain; farther shards draw their piece of the
 * root. Root-layer placements: every one, at its lod, at every camera. Placements: detail-ring cells at the detail lod plus their rooms, other cells of shards within
 * `coarseShards` at the coarse lod, nothing farther.
 */
import type { Catalog, CatalogShard, CellEntry, LayerEntry, Placement, World } from '@pof-std/contracts';
import type { FrameRequest } from '@pof-std/engine-render3d';
import type { InstanceRecord, ResourceRecord, RuntimeTrace, TerrainLevel } from '@pof-std/engine-stream';
import type { CoverageInput } from '../src/coverage.ts';

const SHA = (n: number): string => n.toString(16).padStart(64, '0');

export interface WorldSpec {
  cellsX: number;
  cellsZ: number;
  shardCells: number;
  /** Three-slot placements per cell. */
  placementsPerCell: number;
  /** Cells that carry one room with one single-slot placement. */
  roomCells: { x: number; z: number }[];
  /** Three-slot placements of the root layer (lod 0), drawn at every camera. */
  rootPlacements?: number;
}

export interface Built {
  world: World;
  catalog: Catalog;
  shards: CatalogShard[];
}

/** Shard resource table: 0 heightfield, 1 three-slot three-lod mesh, 2 one-slot one-lod mesh. */
const SHARD_RESOURCES: CatalogShard['resources'] = [
  { kind: 'heightfield', sha256: SHA(1), bytes: 64, codecVersion: 1, codec: 'phf1', samples: 3, spacing: 1 },
  {
    kind: 'mesh', sha256: SHA(2), bytes: 64, codecVersion: 1, codec: 'pms1', vertexCount: 3, vertexStride: 12,
    attributes: [], indexWidth: 16, slots: ['a', 'b', 'c'],
    lods: [{ indexCount: 3, errorMetres: 0 }, { indexCount: 3, errorMetres: 1 }, { indexCount: 3, errorMetres: 2 }],
    min: [0, 0, 0], max: [1, 1, 1],
  },
  {
    kind: 'mesh', sha256: SHA(3), bytes: 64, codecVersion: 1, codec: 'pms1', vertexCount: 3, vertexStride: 12,
    attributes: [], indexWidth: 16, slots: ['a'], lods: [{ indexCount: 3, errorMetres: 0 }],
    min: [0, 0, 0], max: [1, 1, 1],
  },
];

const MATERIAL: CatalogShard['materials'][number] = {
  baseColor: 0, normalSpace: 'none', vertexColor: 'none', alpha: 'opaque', wrap: 'repeat', uvScale: [1, 1], uvOffset: [0, 0],
};

function terrainLayer(entity: number, placements: Placement[] = []): LayerEntry {
  return { resources: [0, 1, 2], terrain: { heightfield: 0, stride: 1, material: 0, entity }, placements };
}

function placement(entity: number, mesh: number, lod: number, slots: number): Placement {
  return { entity, mesh, lod, materials: new Array<number>(slots).fill(0), t: [0, 0, 0], r: [0, 0, 0, 1], s: 1 };
}

export function buildWorld(spec: WorldSpec): Built {
  let next = 1;
  const grid = {
    originX: 0, originZ: 0, cellSize: 32, cellsX: spec.cellsX, cellsZ: spec.cellsZ, shardCells: spec.shardCells,
    heightMin: 0, heightMax: 10,
  };
  const world = { grid } as unknown as World;
  const rootEntity = next++;
  const shards: CatalogShard[] = [];
  const sx = Math.ceil(spec.cellsX / spec.shardCells);
  const sz = Math.ceil(spec.cellsZ / spec.shardCells);
  for (let z = 0; z < sz; z++) {
    for (let x = 0; x < sx; x++) {
      const shardEntity = next++;
      const cells: CellEntry[] = [];
      for (let cz = z * spec.shardCells; cz < Math.min((z + 1) * spec.shardCells, spec.cellsZ); cz++) {
        for (let cx = x * spec.shardCells; cx < Math.min((x + 1) * spec.shardCells, spec.cellsX); cx++) {
          const coarseT = next++;
          const detailT = next++;
          const coarseP: Placement[] = [];
          const detailP: Placement[] = [];
          for (let k = 0; k < spec.placementsPerCell; k++) {
            const e = next++;
            coarseP.push(placement(e, 1, 2, 3));
            detailP.push(placement(e, 1, 0, 3));
          }
          const cell: CellEntry = {
            x: cx, z: cz, sim: { heightfield: 0, boxes: [], interactables: [] },
            coarse: terrainLayer(coarseT, coarseP), detail: terrainLayer(detailT, detailP),
          };
          if (spec.roomCells.some((r) => r.x === cx && r.z === cz)) {
            cell.rooms = [{ id: `room-${cx}-${cz}`, detail: { resources: [2], placements: [placement(next++, 2, 0, 1)] } }];
          }
          cells.push(cell);
        }
      }
      shards.push({
        format: 'pof.catalog-shard/1', world: 'test-world', revision: 1, x, z,
        resources: SHARD_RESOURCES, materials: [MATERIAL], coarse: terrainLayer(shardEntity), cells,
      });
    }
  }
  const catalog: Catalog = {
    format: 'pof.catalog/1', world: 'test-world', revision: 1,
    shards: shards.map((s) => ({ x: s.x, z: s.z, path: `shards/${s.x}-${s.z}.json`, sha256: SHA(100), bytes: 1 })),
    root: terrainLayer(rootEntity, Array.from({ length: spec.rootPlacements ?? 0 }, () => placement(next++, 1, 0, 3))), resources: SHARD_RESOURCES, materials: [MATERIAL],
  };
  return { world, catalog, shards };
}

/** Runtime resource ids used by the correct trace. */
export const RES = { mesh3: 1, mesh1: 2, terrainMesh: 3, material: 10, texture: 20 } as const;

export const RESOURCES: ResourceRecord[] = [
  { id: RES.mesh3, kind: 'mesh' },
  { id: RES.mesh1, kind: 'mesh' },
  { id: RES.terrainMesh, kind: 'mesh' },
  { id: RES.material, kind: 'material', textures: [RES.texture, 0] },
  { id: RES.texture, kind: 'texture' },
];

const cheb = (ax: number, az: number, bx: number, bz: number): number => Math.max(Math.abs(ax - bx), Math.abs(az - bz));

export type Radii = CoverageInput['radii'];

/** A correct settled trace and the drawn LOD of each handle, from the rule in words. */
export function correctTrace(b: Built, radii: Radii, camera: { x: number; z: number }): { trace: RuntimeTrace; lods: Map<number, number> } {
  const sc = b.world.grid.shardCells;
  const camSx = Math.floor(camera.x / sc);
  const camSz = Math.floor(camera.z / sc);
  const instances: InstanceRecord[] = [];
  const lods = new Map<number, number>();
  let handle = 1;
  const terrain = (level: TerrainLevel, x: number, z: number, entity: number): void => {
    const h = handle++;
    instances.push({ handle: h, entity, kind: 'terrain', level, x, z, mesh: RES.terrainMesh, part: 0, material: RES.material });
    lods.set(h, 0);
  };
  const placed = (shard: CatalogShard, cx: number, cz: number, p: Placement): void => {
    // Counts come from the catalog mesh when the index names one (a broken index keeps the material count and 3 lods).
    const mesh = shard.resources[p.mesh];
    const slots = mesh && mesh.kind === 'mesh' ? mesh.slots.length : p.materials.length;
    const lodCount = mesh && mesh.kind === 'mesh' ? mesh.lods.length : 3;
    for (let s = 0; s < slots; s++) {
      const h = handle++;
      instances.push({
        handle: h, entity: p.entity, kind: 'placement', cellX: cx, cellZ: cz, slot: s, slots, lods: lodCount,
        meshSha: SHA(p.mesh + 1), mesh: slots === 3 ? RES.mesh3 : RES.mesh1, part: s, material: RES.material,
      });
      lods.set(h, p.lod);
    }
  };
  // Root placements: every slot, at the entry's lod, at every camera.
  for (const p of b.catalog.root.placements) {
    for (let s = 0; s < 3; s++) {
      const h = handle++;
      instances.push({ handle: h, entity: p.entity, kind: 'root-placement', slot: s, slots: 3, lods: 3, meshSha: SHA(p.mesh + 1), mesh: RES.mesh3, part: s, material: RES.material });
      lods.set(h, p.lod);
    }
  }
  for (const shard of b.shards) {
    const sd = cheb(shard.x, shard.z, camSx, camSz);
    if (sd > radii.cellShards) {
      if (sd <= radii.coarseShards) terrain('shard', shard.x, shard.z, shard.coarse.terrain!.entity);
      else terrain('root', shard.x, shard.z, b.catalog.root.terrain!.entity);
    }
    for (const c of shard.cells) {
      const detail = cheb(c.x, c.z, camera.x, camera.z) <= radii.detailCells;
      if (sd <= radii.cellShards) {
        if (detail) terrain('cell-detail', c.x, c.z, c.detail.terrain!.entity);
        else terrain('cell-coarse', c.x, c.z, c.coarse.terrain!.entity);
      }
      if (detail) {
        for (const p of c.detail.placements) placed(shard, c.x, c.z, p);
        for (const r of c.rooms ?? []) for (const p of r.detail.placements) placed(shard, c.x, c.z, p);
      } else if (sd <= radii.coarseShards) {
        for (const p of c.coarse.placements) placed(shard, c.x, c.z, p);
      }
    }
  }
  return { trace: { revision: 1, cameraCell: { ...camera }, settled: true, instances, resources: RESOURCES.map((r) => ({ ...r })) }, lods };
}

/** A locked frame drawing exactly `handles`, each at its LOD in `lods` (0 when absent). */
export function frameOf(handles: number[], lods: Map<number, number>): FrameRequest {
  return {
    frame: 1, tick: 1, alpha: 0, view: new Float32Array(16), projection: new Float32Array(16),
    viewport: { width: 64, height: 64 }, resetHistory: false,
    draw: { handles: Uint32Array.from(handles), lods: Uint8Array.from(handles.map((h) => lods.get(h) ?? 0)) },
  };
}

/** The verifier's input for `trace`, with a list of every trace instance and an honest draw account. */
export function inputOf(b: Built, radii: Radii, trace: RuntimeTrace, lods: Map<number, number>, culled = false): CoverageInput {
  const handles = trace.instances.map((i) => i.handle);
  return {
    world: b.world, catalog: b.catalog, shards: b.shards, radii, trace, frame: frameOf(handles, lods),
    stats: { instances: handles.length, skippedInstances: 0, ignoredHandles: 0 }, culled,
  };
}
