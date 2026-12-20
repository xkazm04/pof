/** Shared set-up of the runtime tests: the synthetic world, a runtime over the recording executor, and camera poses. */
import type { CatalogShard } from '@pof-std/contracts';
import type { ResourceBatch } from '@pof-std/engine-render3d';
import { LEVELS_V1, type LevelPolicy } from '@pof-std/engine-world';
import {
  createDecodeService, createMemoryLedger, createWorldRuntime, fakeCodec, memoryChunks, recordingExecutor, shardLoader, syntheticWorld,
  type CameraPose, type ChunkSource, type MemoryLedger, type RecordingExecutor, type RuntimeOptions, type SyntheticWorld, type WorldRuntime,
} from '../src/index.ts';

/** Radii (1, 1, 2): detail ring 1 cell, refined shards within 1, coarse shards within 2. */
export const POLICY: LevelPolicy = { ...LEVELS_V1, id: 'test-1-1-2', detailRadiusCells: 1, cellRadiusShards: 1, coarseRadiusShards: 2 };
/** The recording executor counts bytes as the CPU reference does. */
export const CPU_RETENTION = { gpu: false, meshCpu: true, textureCpu: true };

const worlds = new Map<string, Promise<SyntheticWorld>>();
/** One synthetic world per size for the whole file. */
export function synthetic(cells = 8, shardCells = 2): Promise<SyntheticWorld> {
  const key = `${cells}/${shardCells}`;
  if (!worlds.has(key)) worlds.set(key, syntheticWorld({ cells, shardCells }));
  return worlds.get(key)!;
}

/** Answers in microtasks without hashing, so completion order, and so every batch, is the same run to run. */
export function instantChunks(blobs: Map<string, Uint8Array>): ChunkSource {
  return {
    get(sha256, range) {
      const b = blobs.get(sha256);
      if (!b) return Promise.reject(new Error(`missing: ${sha256}`));
      return Promise.resolve(range ? b.slice(range.offset, range.offset + range.bytes) : b.slice());
    },
  };
}

export interface Rig { runtime: WorldRuntime; executor: RecordingExecutor; ledger: MemoryLedger }

export async function rig(sw: SyntheticWorld, o: {
  ceilingBytes?: number; policy?: LevelPolicy; deterministic?: boolean; chunks?: ChunkSource; shards?: CatalogShard[]; concurrency?: number; capacity?: number; terrainReserve?: number; onApply?: (b: ResourceBatch) => void; wait?: RuntimeOptions['wait'];
} = {}): Promise<Rig> {
  const executor = recordingExecutor(o.onApply ? { onApply: o.onApply } : {});
  const init = await executor.init({ api: 'cpu', width: 16, height: 16, ...(o.capacity === undefined ? {} : { capacity: o.capacity }) });
  if (!init.ok) throw new Error(init.detail);
  const ledger = createMemoryLedger({ ceilingBytes: o.ceilingBytes ?? 1 << 30, headroomBytes: 0 });
  const options: RuntimeOptions = {
    world: sw.world, catalog: sw.catalog, shards: shardLoader(o.shards ?? sw.shards),
    chunks: o.chunks ?? (o.deterministic ? instantChunks(sw.blobs) : memoryChunks(sw.blobs)),
    decode: createDecodeService(fakeCodec()), executor, target: 'bc7', policy: o.policy ?? POLICY, ledger, retention: CPU_RETENTION,
    ...(o.concurrency === undefined ? {} : { concurrency: o.concurrency }),
    ...(o.capacity === undefined ? {} : { capacity: o.capacity }),
    ...(o.terrainReserve === undefined ? {} : { terrainReserve: o.terrainReserve }),
    ...(o.deterministic ? { wait: (all: readonly Promise<unknown>[]) => Promise.all(all) } : {}),
    ...(o.wait ? { wait: o.wait } : {}),
  };
  return { runtime: createWorldRuntime(options), executor, ledger };
}

/** Above the centre of cell (x, z), looking down the +z axis at 45 degrees. */
export function poseAt(sw: SyntheticWorld, x: number, z: number, o: Partial<CameraPose> = {}): CameraPose {
  const s = sw.world.grid.cellSize;
  return { x: (x + 0.5) * s, y: 30, z: (z + 0.5) * s, yaw: 0, pitch: -Math.PI / 4, fovY: 1, near: 0.5, far: 4000, ...o };
}

/** The resource id of a ledger key `${id}@${level}#${n}`. */
export const idOfKey = (key: string): string => key.slice(0, key.lastIndexOf('@'));

/** The entity of `rootedWorld`'s root placement. */
export const ROOT_PLACEMENT_ENTITY = 300_000;

/** The synthetic world with one two-slot water placement in its root layer at (64, 64), scale 10 (a bounding sphere of 22.5 m). */
export async function rootedWorld(): Promise<SyntheticWorld> {
  const sw = await synthetic();
  const catalog = structuredClone(sw.catalog);
  const shard = sw.shards[0];
  catalog.resources.push(shard.resources[4], shard.resources[2]);
  catalog.materials.push({ kind: 'water', baseColor: 3, normalSpace: 'none', vertexColor: 'tint', alpha: 'opaque', wrap: 'repeat', uvScale: [1, 1], uvOffset: [0, 0] });
  catalog.root.placements = [{ entity: ROOT_PLACEMENT_ENTITY, mesh: 2, lod: 0, materials: [1, 1], t: [64, -0.03, 64], r: [0, 0, 0, 1], s: 10 }];
  return { ...sw, catalog };
}
