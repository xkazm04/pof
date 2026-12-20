/**
 * Test worlds for the verifier: real blobs (the stand-in ktx through the texture cooker, `encodePms1`, `encodePhf1`)
 * cooked once into a kit, then copied into each world and catalogued by the Task 8 writer.
 */
import { cp, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { HeightfieldResource, MeshResource, TextureResource, World } from '@pof-std/contracts';
import { cellEntityId, encodePhf1, PMS1_FLAGS, reservedEntityBase } from '@pof-std/engine-world';
import {
  createGateLog,
  createTextureCooker,
  encodePms1,
  openBlobStore,
  openCatalogWriter,
  openCookCache,
  writeFakeKtxTool,
  type CellProducts,
  type LayerDraft,
  type MaterialDraft,
  type PreparedMesh,
  type RawImage,
} from '../src/index.ts';

export interface Kit {
  dir: string;
  red: TextureResource;
  green: TextureResource;
  mesh: MeshResource;
  /** The same decoded vertices and LOD 0 indices as `mesh`, plus a second LOD: another container, equal content. */
  meshTwin: MeshResource;
  /** 5 samples, 4 m apart: one 16 m cell, flat at 0. */
  cellHf: HeightfieldResource;
  /** 5 samples, 8 m apart: a 2x2-cell root, flat at 0. */
  rootHf: HeightfieldResource;
}

function solid(size: number, rgba: [number, number, number, number]): RawImage {
  const px = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) px.set(rgba, i * 4);
  return { width: size, height: size, rgba: px };
}

/** A 1 m quad facing up, in the heightfield triangle order. */
function quad(lods: number): PreparedMesh {
  const indices = new Uint32Array([0, 2, 1, 1, 2, 3]);
  return {
    name: 'quad', slots: ['default'], flags: PMS1_FLAGS.normal | PMS1_FLAGS.uv0, vertexCount: 4,
    positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 1]),
    normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
    uvs: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
    lods: Array.from({ length: lods }, (_, k) => ({ errorMetres: k, indices, ranges: [{ first: 0, count: 6 }] })),
    min: [0, 0, 0], max: [1, 0, 1],
  };
}

export async function cookKit(dir: string): Promise<Kit> {
  const store = openBlobStore(dir);
  const log = createGateLog();
  const cooker = createTextureCooker({
    tool: await writeFakeKtxTool(join(dir, 'tool')), store, cache: openCookCache(join(dir, 'cache')), jobs: 2, tmpDir: join(dir, 'tmp'), log,
  });
  const job = (rgba: [number, number, number, number]) => ({ image: solid(16, rgba), role: 'baseColor' as const, channels: 'rgb' as const, supercompression: 'none' as const, gutter: 0 });
  const [red, green] = await Promise.all([cooker.cook(job([255, 0, 0, 255])), cooker.cook(job([0, 160, 0, 255]))]);
  await cooker.close();
  const mesh = async (lods: number): Promise<MeshResource> => {
    const { bytes, descriptor } = await encodePms1(quad(lods));
    const put = await store.put(bytes);
    return { ...descriptor, sha256: put.sha256, bytes: put.bytes };
  };
  const hf = async (spacing: number): Promise<HeightfieldResource> => {
    const put = await store.put(encodePhf1({ samples: 5, spacing, heightMin: 0, heightMax: 10, heights: new Uint16Array(25) }));
    return { kind: 'heightfield', sha256: put.sha256, bytes: put.bytes, codec: 'phf1', codecVersion: 1, samples: 5, spacing };
  };
  return { dir, red, green, mesh: await mesh(1), meshTwin: await mesh(2), cellHf: await hf(4), rootHf: await hf(8) };
}

/** A texture cooked into its own store, for worlds that need it (`WorldOptions.detailTexture`). */
export interface ExtraTexture {
  dir: string;
  texture: TextureResource;
}

/**
 * A 512 x 512 black and white checker of 4-texel squares. Level 0 keeps the squares; from level 1 on the
 * stand-in encoder's 4x4 block means average them to grey, so the level a view samples is visible.
 */
export async function cookChecker(dir: string): Promise<ExtraTexture> {
  const size = 512;
  const px = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = ((x >> 2) + (y >> 2)) % 2 === 0 ? 255 : 0;
      px.set([v, v, v, 255], (y * size + x) * 4);
    }
  }
  const cooker = createTextureCooker({
    tool: await writeFakeKtxTool(join(dir, 'tool')), store: openBlobStore(dir), cache: openCookCache(join(dir, 'cache')), jobs: 1, tmpDir: join(dir, 'tmp'), log: createGateLog(),
  });
  const texture = await cooker.cook({ image: { width: size, height: size, rgba: px }, role: 'baseColor', channels: 'rgb', supercompression: 'none', gutter: 0 });
  await cooker.close();
  return { dir, texture };
}

export interface WorldOptions {
  /** Every cell's detail terrain uses this texture instead of red; its blob is copied in too. */
  detailTexture?: ExtraTexture;
  /** Cells per side, one cell per shard (default 2). */
  cells?: 1 | 2;
  /** Added to the mesh descriptor's `bytes` (the blob stays intact). */
  meshBytesDelta?: number;
  /** Cell (1, 1) gets room `vault` placing `meshTwin`, so that blob is reachable only from the room. */
  room?: boolean;
  /** Added to the mesh descriptor's vertexCount. */
  vertexCountDelta?: number;
  /** Cell (1, 0) also places an entity cell (0, 0) places (a duplicate across two shards). */
  duplicateEntity?: boolean;
  /** Cell (1, 1) places `meshTwin` as well. */
  twin?: boolean;
  teleport?: { x: number; z: number };
  /** The root terrain is red instead of green. */
  redRoot?: boolean;
  /** The target of the door in cell (0, 0) (default the teleport). */
  target?: string;
}

const material = (baseColor: TextureResource): MaterialDraft => ({
  kind: 'standard', baseColor, normalSpace: 'none', vertexColor: 'none', alpha: 'opaque', wrap: 'repeat', uvScale: [1, 1], uvOffset: [0, 0],
});

/** Writes a world under `dir` from the kit's blobs; returns `dir`. */
export async function buildWorld(kit: Kit, dir: string, o: WorldOptions = {}): Promise<string> {
  await mkdir(dir, { recursive: true });
  await cp(join(kit.dir, 'blobs'), join(dir, 'blobs'), { recursive: true });
  if (o.detailTexture) await cp(join(o.detailTexture.dir, 'blobs'), join(dir, 'blobs'), { recursive: true });
  const n = o.cells ?? 2;
  const grid: World['grid'] = { originX: 0, originZ: 0, cellSize: 16, cellsX: n, cellsZ: n, shardCells: 1, heightMin: 0, heightMax: 10 };
  const mesh: MeshResource = { ...kit.mesh, vertexCount: kit.mesh.vertexCount + (o.vertexCountDelta ?? 0), bytes: kit.mesh.bytes + (o.meshBytesDelta ?? 0) };
  const red = material(kit.red);
  const w = openCatalogWriter(dir, 'verify-world', 1, grid);
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      const id = (local: number) => cellEntityId(grid, x, z, local);
      const detail: LayerDraft = { resources: [], terrain: { heightfield: kit.cellHf, stride: 1, material: o.detailTexture ? material(o.detailTexture.texture) : red, entity: id(0) }, placements: [] };
      const place = (m: MeshResource, entity: number, at: number): LayerDraft['placements'][number] => ({
        entity, mesh: m, lod: 0, materials: [red], t: [x * 16 + at, 0.5, z * 16 + 4], r: [0, 0, 0, 1], s: 1,
      });
      if (x === 0 && z === 0) for (let k = 1; k <= 5; k++) detail.placements.push(place(mesh, id(k), 2 * k));
      if (o.duplicateEntity && x === 1 && z === 0) detail.placements.push(place(mesh, cellEntityId(grid, 0, 0, 1), 2));
      if (o.twin && x === 1 && z === 1) detail.placements.push(place(kit.meshTwin, id(1), 2));
      const rooms = o.room && x === 1 && z === 1 ? [{ id: 'vault', detail: { resources: [], placements: [place(kit.meshTwin, id(6), 8)] } }] : undefined;
      const cell: CellProducts = {
        rooms,
        x, z, coarse: { resources: [], placements: [] }, detail,
        sim: {
          heightfield: kit.cellHf, boxes: [],
          interactables: x === 0 && z === 0 ? [{ id: 'door', kind: 'door', at: [1, 0, 1], target: o.target ?? 'gate' }] : [],
        },
      };
      await w.addShard(x, z, { resources: [], placements: [] }, [cell]);
    }
  }
  const rootHf = n === 2 ? kit.rootHf : kit.cellHf;
  await w.finish({
    world: {
      id: 'verify-world', revision: 1, seed: 7, grid,
      profile: { id: 'web-v1', capabilities: ['webgl2-v1'], textureCodec: 'ktx2-uastc', meshCodec: 'pms1', heightCodec: 'phf1' },
      bootstrap: [rootHf.sha256, (o.redRoot ? kit.red : kit.green).sha256], spawn: { x: 2, y: 0, z: 2, yaw: 0 },
      routes: [{ id: 'walk', speed: 5, points: [[2, 2], [n * 16 - 2, n * 16 - 2]] }],
      teleports: [{ id: 'gate', x: o.teleport?.x ?? 8, y: 0, z: o.teleport?.z ?? 8, yaw: 0 }], mutationSites: [],
      toolchain: { node: '24', ktx: 'fake-1', meshoptimizer: '1', sharp: '0.35' },
    },
    root: { resources: [], terrain: { heightfield: rootHf, stride: 1, material: material(o.redRoot ? kit.red : kit.green), entity: reservedEntityBase(grid) }, placements: [] },
  });
  return dir;
}
