/**
 * Turns catalog layers into raster batches from decoded cooked blobs only: terrains from PHF1 heightfields in
 * the one `heightfieldTriangles` order, placements from PMS1 meshes at their LOD with their transform, base
 * colour and world-space normal textures transcoded from KTX2 at a level near 256 texels (or the caller's target).
 */
import type { Catalog, CatalogShard, LayerEntry, MaterialEntry, ResourceDescriptor, TextureResource, World } from '@pof-std/contracts';
import { decodePhf1, decodePms1Lod, heightAt, heightfieldTriangles, PMS1_FLAGS, type DecodedMesh, type Heightfield } from '@pof-std/engine-world';
import { looseResolver } from '../store.ts';
import type { Batch, Camera, Raster, Sampler, Shader } from './raster.ts';
import type { Transcoder } from './transcode.ts';

export interface WorldData {
  root: string;
  world: World;
  catalog: Catalog;
  shards: CatalogShard[];
}

export interface AssetCacheStats {
  /** Decoded bytes the cache holds now. */
  bytes: number;
  /** The most it ever held; never above `budgetBytes`. */
  peakBytes: number;
  budgetBytes: number;
  evictions: number;
}

/**
 * Decoded blobs, fetched (hash-checked) and decoded on demand; a blob that fails is skipped (`undefined`).
 * Decoded results are kept in a least-recently-used cache bounded by decoded bytes: an entry larger than
 * the budget is handed to its caller and not kept. The bound covers the cache, not the one batch being drawn.
 */
export interface Assets {
  heightfield(sha: string): Promise<Heightfield | undefined>;
  mesh(sha: string, lod: number): Promise<DecodedMesh | undefined>;
  texture(d: TextureResource): Promise<Omit<Sampler, 'repeat'> | undefined>;
  stats(): AssetCacheStats;
}

/** The texels a side the views aim for by default. */
export const TEXTURE_TARGET = 256;

/** The level a view samples: the finest whose larger side is still at least `target`, never past the last level. */
export function textureLevel(width: number, height: number, levels: number, target: number): number {
  return Math.min(levels - 1, Math.max(0, Math.floor(Math.log2(Math.max(width, height) / target))));
}

/** 512 MiB of decoded heightfields, meshes and textures per view. */
export const ASSET_CACHE_BUDGET_BYTES = 536_870_912;

export function openAssets(root: string, transcoder: Transcoder, budgetBytes = ASSET_CACHE_BUDGET_BYTES, textureTarget = TEXTURE_TARGET): Assets {
  const resolver = looseResolver(root);
  /** Map order is recency order (oldest first); `bytes` is set once the entry has resolved and is kept. */
  const memo = new Map<string, { promise: Promise<unknown>; bytes?: number }>();
  let bytes = 0;
  let peakBytes = 0;
  let evictions = 0;

  const once = <T>(key: string, make: () => Promise<T | undefined>, sizeOf: (v: T) => number): Promise<T | undefined> => {
    const hit = memo.get(key);
    if (hit) {
      memo.delete(key);
      memo.set(key, hit);
      return hit.promise as Promise<T | undefined>;
    }
    const entry: { promise: Promise<unknown>; bytes?: number } = { promise: Promise.resolve(undefined) };
    const promise = make()
      .catch(() => undefined)
      .then((v) => {
        const size = v === undefined ? 0 : sizeOf(v);
        for (const [k, e] of memo) {
          if (bytes + size <= budgetBytes) break;
          if (e.bytes === undefined) continue; // still decoding: holds nothing yet
          memo.delete(k);
          bytes -= e.bytes;
          evictions++;
        }
        if (bytes + size > budgetBytes) memo.delete(key);
        else {
          entry.bytes = size;
          bytes += size;
          peakBytes = Math.max(peakBytes, bytes);
        }
        return v;
      });
    entry.promise = promise;
    memo.set(key, entry);
    return promise;
  };
  return {
    heightfield: (sha) => once(`h${sha}`, async () => {
      const r = decodePhf1(await resolver.get(sha));
      return r.ok ? r.value : undefined;
    }, (h) => h.heights.byteLength),
    mesh: (sha, lod) => once(`m${sha}:${lod}`, async () => {
      const r = await decodePms1Lod(await resolver.get(sha), lod);
      return r.ok ? r.value : undefined;
    }, (m) => m.vertices.byteLength + m.indices.reduce((n, i) => n + i.byteLength, 0)),
    texture: (d) => once(`t${d.sha256}`, async () => {
      const level = textureLevel(d.width, d.height, d.levels.length, textureTarget);
      const r = transcoder.transcode(await resolver.get(d.sha256), level, 'rgba32');
      return r.ok ? { width: r.width, height: r.height, rgba: r.data } : undefined;
    }, (t) => t.rgba.byteLength),
    stats: () => ({ bytes, peakBytes, budgetBytes, evictions }),
  };
}

/** Where a layer's terrain lies: its minimum corner and extent in metres. */
export interface TerrainFrame {
  minX: number;
  minZ: number;
  sizeX: number;
  sizeZ: number;
}

/** Receives why part of a layer could not be drawn (for example a terrain that cannot be triangulated). */
export type LayerProblem = (detail: string) => void;

export interface LayerFilter {
  /** Keep a terrain triangle whose centroid is at (x, z). */
  terrain?(x: number, z: number): boolean;
  /** Keep a placement at this translation. */
  placement?(t: [number, number, number]): boolean;
}

async function shaderOf(assets: Assets, m: MaterialEntry | undefined, table: readonly ResourceDescriptor[]): Promise<Shader> {
  const texture = async (i: number | undefined): Promise<Sampler | undefined> => {
    const d = i === undefined ? undefined : table[i];
    if (!d || d.kind !== 'texture') return undefined;
    const t = await assets.texture(d);
    return t && { ...t, repeat: m?.wrap !== 'clamp' };
  };
  if (!m) return { tint: false, mask: false };
  return {
    base: await texture(m.baseColor),
    worldNormal: m.normalSpace === 'world' ? await texture(m.normal) : undefined,
    tint: m.vertexColor === 'tint',
    mask: m.alpha === 'mask',
  };
}

const transformUv = (u: number, v: number, m: MaterialEntry | undefined, out: Float32Array, i: number) => {
  out[i * 2] = u * (m?.uvScale[0] ?? 1) + (m?.uvOffset[0] ?? 0);
  out[i * 2 + 1] = v * (m?.uvScale[1] ?? 1) + (m?.uvOffset[1] ?? 0);
};

async function drawTerrain(raster: Raster, camera: Camera, assets: Assets, layer: LayerEntry, table: readonly ResourceDescriptor[], materials: readonly MaterialEntry[], frame: TerrainFrame, filter?: LayerFilter, problem?: LayerProblem): Promise<void> {
  const t = layer.terrain!;
  const d = table[t.heightfield];
  const h = d && (await assets.heightfield(d.sha256));
  if (!h) return;
  let tris: Uint32Array;
  try {
    tris = heightfieldTriangles(h.samples, t.stride);
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
    problem?.(`terrain cannot be triangulated: ${e.message}`);
    return;
  }
  const m = materials[t.material];
  const n = h.samples;
  const positions = new Float32Array(n * n * 3);
  const uvs = new Float32Array(n * n * 2);
  for (let iz = 0; iz < n; iz++) {
    for (let ix = 0; ix < n; ix++) {
      const i = iz * n + ix;
      const x = frame.minX + ix * h.spacing;
      const z = frame.minZ + iz * h.spacing;
      positions.set([x, heightAt(h, ix, iz), z], i * 3);
      transformUv((x - frame.minX) / frame.sizeX, (z - frame.minZ) / frame.sizeZ, m, uvs, i);
    }
  }
  if (filter?.terrain) {
    const keep: number[] = [];
    for (let k = 0; k < tris.length; k += 3) {
      const [a, b, c] = [tris[k], tris[k + 1], tris[k + 2]];
      const cx = (positions[a * 3] + positions[b * 3] + positions[c * 3]) / 3;
      const cz = (positions[a * 3 + 2] + positions[b * 3 + 2] + positions[c * 3 + 2]) / 3;
      if (filter.terrain(cx, cz)) keep.push(a, b, c);
    }
    tris = Uint32Array.from(keep);
  }
  raster.draw(camera, { positions, uvs, indices: tris, first: 0, count: tris.length }, await shaderOf(assets, m, table));
}

/** v' = v + 2w (q x v) + 2 q x (q x v), for a unit quaternion (x, y, z, w). */
function rotate(q: readonly number[], x: number, y: number, z: number): [number, number, number] {
  const [qx, qy, qz, qw] = q;
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  return [x + qw * tx + (qy * tz - qz * ty), y + qw * ty + (qz * tx - qx * tz), z + qw * tz + (qx * ty - qy * tx)];
}

async function drawPlacement(raster: Raster, camera: Camera, assets: Assets, p: LayerEntry['placements'][number], table: readonly ResourceDescriptor[], materials: readonly MaterialEntry[]): Promise<void> {
  const d = table[p.mesh];
  const mesh = d && (await assets.mesh(d.sha256, p.lod));
  if (!mesh) return;
  const h = mesh.header;
  const dv = new DataView(mesh.vertices.buffer, mesh.vertices.byteOffset, mesh.vertices.byteLength);
  let o = 8;
  const at = (flag: number) => (h.flags & flag ? (o += 4) - 4 : -1);
  const [normalAt, , uvAt, colorAt] = [at(PMS1_FLAGS.normal), at(PMS1_FLAGS.tangent), at(PMS1_FLAGS.uv0), at(PMS1_FLAGS.color0)];
  const n = h.vertexCount;
  const positions = new Float32Array(n * 3);
  const normals = normalAt >= 0 ? new Float32Array(n * 3) : undefined;
  const baseUv = new Float32Array(n * 2);
  const colors = colorAt >= 0 ? new Uint8Array(n * 4) : undefined;
  for (let v = 0; v < n; v++) {
    const b = v * h.vertexStride;
    const local = [0, 1, 2].map((a) => (h.positionOffset[a] + (dv.getUint16(b + a * 2, true) / 65535) * h.positionScale[a]) * p.s);
    const w = rotate(p.r, local[0], local[1], local[2]);
    positions.set([w[0] + p.t[0], w[1] + p.t[1], w[2] + p.t[2]], v * 3);
    if (normals) normals.set(rotate(p.r, dv.getInt8(b + normalAt) / 127, dv.getInt8(b + normalAt + 1) / 127, dv.getInt8(b + normalAt + 2) / 127), v * 3);
    if (uvAt >= 0) {
      baseUv[v * 2] = h.uvOffset[0] + (dv.getUint16(b + uvAt, true) / 65535) * h.uvScale[0];
      baseUv[v * 2 + 1] = h.uvOffset[1] + (dv.getUint16(b + uvAt + 2, true) / 65535) * h.uvScale[1];
    }
    if (colors) colors.set(mesh.vertices.subarray(b + colorAt, b + colorAt + 4), v * 4);
  }
  const ranges = h.lods[p.lod]?.ranges ?? [];
  for (const [slot, range] of ranges.entries()) {
    const m = materials[p.materials[slot]];
    const uvs = new Float32Array(n * 2);
    for (let v = 0; v < n; v++) transformUv(baseUv[v * 2], baseUv[v * 2 + 1], m, uvs, v);
    const batch: Batch = { positions, normals, uvs, colors, indices: mesh.indices[0], first: range.first, count: range.count };
    raster.draw(camera, batch, await shaderOf(assets, m, table));
  }
}

/** Draws a layer's terrain (framed by `frame`) and its placements; what cannot be drawn goes to `problem`. */
export async function drawLayer(raster: Raster, camera: Camera, assets: Assets, layer: LayerEntry, table: readonly ResourceDescriptor[], materials: readonly MaterialEntry[], frame: TerrainFrame, filter?: LayerFilter, problem?: LayerProblem): Promise<void> {
  if (layer.terrain) await drawTerrain(raster, camera, assets, layer, table, materials, frame, filter, problem);
  for (const p of layer.placements) {
    if (filter?.placement && !filter.placement(p.t)) continue;
    await drawPlacement(raster, camera, assets, p, table, materials);
  }
}
