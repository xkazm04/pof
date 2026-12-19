/**
 * The verifier's views, rendered in software from decoded cooked data only, 960x540 PNGs:
 *  - `overview.png`: top down (x to the right, z down the image) over the whole grid from the shard coarse
 *    layers and the root layer, orthographic, letterboxed;
 *  - per teleport `<id>-eye.png` (1.7 m above it, looking along its yaw) and `<id>-oblique.png` (25 m above
 *    and 25 m behind it along the same heading, pitched 45 degrees down), 70 degree vertical field of view.
 * Yaw 0 looks toward +z; positive yaw turns toward +x. A teleport view draws the detail and room layers of
 * cells within 2 cells of the camera's cell, the coarse layers of the other cells within 8, and the root
 * beyond that.
 * Extra viewpoints (`viewAt`, k from 1) add `at-<k>-eye.png` and `at-<k>-oblique.png`, built like a teleport's two
 * views from a point standing on the ground: the sim heightfield of the cell holding it, bilinear between samples.
 * `viewTexels` (default 256) is the texture target every view samples at (see `textureLevel`).
 */
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { createRaster, type Camera, type Raster, type Vec3 } from './raster.ts';
import { heightAt, type Heightfield } from '@pof-std/engine-world';
import { ASSET_CACHE_BUDGET_BYTES, drawLayer, openAssets, TEXTURE_TARGET, type Assets, type LayerProblem, type WorldData } from './sceneFromCatalog.ts';

/** Collects a layer's drawing problems under the layer's name (the verifier's `where`). */
type Problems = (where: string) => LayerProblem;
import { loadTranscoder } from './transcode.ts';

export const VIEW_WIDTH = 960;
export const VIEW_HEIGHT = 540;
const FOV_Y = (70 * Math.PI) / 180;
const EYE_HEIGHT = 1.7;
const OBLIQUE_UP = 25;
const OBLIQUE_BACK = 25;
const DETAIL_CELLS = 2;
const COARSE_CELLS = 8;

function headingCamera(eye: Vec3, yaw: number, pitchDown: number): Camera {
  const forward: Vec3 = [Math.sin(yaw) * Math.cos(pitchDown), -Math.sin(pitchDown), Math.cos(yaw) * Math.cos(pitchDown)];
  const right: Vec3 = [-Math.cos(yaw), 0, Math.sin(yaw)];
  const up: Vec3 = [
    right[1] * forward[2] - right[2] * forward[1],
    right[2] * forward[0] - right[0] * forward[2],
    right[0] * forward[1] - right[1] * forward[0],
  ];
  return { eye, right, up, forward, projection: { kind: 'perspective', fovY: FOV_Y } };
}

async function writePng(raster: Raster, path: string): Promise<void> {
  const rgb = raster.rgb();
  await sharp(Buffer.from(rgb.buffer, rgb.byteOffset, rgb.byteLength), { raw: { width: raster.width, height: raster.height, channels: 3 } }).png().toFile(path);
}

async function overview(w: WorldData, assets: Assets, problems: Problems): Promise<Raster> {
  const g = w.world.grid;
  const [sizeX, sizeZ] = [g.cellsX * g.cellSize, g.cellsZ * g.cellSize];
  const camera: Camera = {
    eye: [g.originX + sizeX / 2, g.heightMax + 100, g.originZ + sizeZ / 2],
    right: [1, 0, 0],
    up: [0, 0, -1],
    forward: [0, -1, 0],
    projection: { kind: 'ortho', metresPerPixel: Math.max(sizeX / VIEW_WIDTH, sizeZ / VIEW_HEIGHT) },
  };
  const raster = createRaster(VIEW_WIDTH, VIEW_HEIGHT);
  const shardSize = g.shardCells * g.cellSize;
  // Shard coarse first: where it and the root coincide, the first drawn wins the depth tie.
  for (const s of w.shards) {
    const frame = { minX: g.originX + s.x * shardSize, minZ: g.originZ + s.z * shardSize, sizeX: shardSize, sizeZ: shardSize };
    await drawLayer(raster, camera, assets, s.coarse, s.resources, s.materials, frame, undefined, problems(`shard ${s.x},${s.z}`));
  }
  await drawLayer(raster, camera, assets, w.catalog.root, w.catalog.resources, w.catalog.materials, { minX: g.originX, minZ: g.originZ, sizeX, sizeZ }, undefined, problems('root'));
  return raster;
}

async function fromCamera(w: WorldData, assets: Assets, camera: Camera, problems: Problems): Promise<Raster> {
  const g = w.world.grid;
  const raster = createRaster(VIEW_WIDTH, VIEW_HEIGHT);
  const cx = Math.floor((camera.eye[0] - g.originX) / g.cellSize);
  const cz = Math.floor((camera.eye[2] - g.originZ) / g.cellSize);
  const distance = (x: number, z: number) => Math.max(Math.abs(x - cx), Math.abs(z - cz));
  for (const s of w.shards) {
    for (const c of s.cells) {
      const d = distance(c.x, c.z);
      if (d > COARSE_CELLS) continue;
      const frame = { minX: g.originX + c.x * g.cellSize, minZ: g.originZ + c.z * g.cellSize, sizeX: g.cellSize, sizeZ: g.cellSize };
      const cw = `cell ${c.x},${c.z}`;
      if (d <= DETAIL_CELLS) {
        await drawLayer(raster, camera, assets, c.detail, s.resources, s.materials, frame, undefined, problems(`${cw} detail`));
        for (const room of c.rooms ?? []) await drawLayer(raster, camera, assets, room.detail, s.resources, s.materials, frame, undefined, problems(`${cw} room ${room.id}`));
      } else await drawLayer(raster, camera, assets, c.coarse, s.resources, s.materials, frame, undefined, problems(`${cw} coarse`));
    }
  }
  const beyond = (x: number, z: number) => distance(Math.floor((x - g.originX) / g.cellSize), Math.floor((z - g.originZ) / g.cellSize)) > COARSE_CELLS;
  const root = { minX: g.originX, minZ: g.originZ, sizeX: g.cellsX * g.cellSize, sizeZ: g.cellsZ * g.cellSize };
  await drawLayer(raster, camera, assets, w.catalog.root, w.catalog.resources, w.catalog.materials, root, {
    terrain: beyond,
    placement: (t) => beyond(t[0], t[2]),
  }, problems('root'));
  return raster;
}

/**
 * Ground height in metres at (x, z) metres from the heightfield's first sample: bilinear between the four
 * samples around the point; the last row and column interpolate inside the final span. Clamped to the field.
 */
export function groundHeight(h: Heightfield, x: number, z: number): number {
  const last = h.samples - 1;
  const fx = Math.min(Math.max(x / h.spacing, 0), last);
  const fz = Math.min(Math.max(z / h.spacing, 0), last);
  const ix = Math.min(Math.floor(fx), last - 1);
  const iz = Math.min(Math.floor(fz), last - 1);
  const [tx, tz] = [fx - ix, fz - iz];
  const row = (k: number) => heightAt(h, ix, k) * (1 - tx) + heightAt(h, ix + 1, k) * tx;
  return row(iz) * (1 - tz) + row(iz + 1) * tz;
}

export interface ViewPoint {
  x: number;
  z: number;
  /** 0 looks toward +z; positive turns toward +x. */
  yawDegrees: number;
}

export interface ViewsOptions {
  dir: string;
  cacheBudgetBytes?: number;
  /** The texture target every view samples at (default 256). */
  viewTexels?: number;
  viewAt?: ViewPoint[];
}

/** The ground height under a viewpoint from the cooked sim heightfield, or why it cannot be read. */
async function groundUnder(w: WorldData, assets: Assets, p: ViewPoint): Promise<{ y: number } | { problem: string }> {
  const g = w.world.grid;
  const [maxX, maxZ] = [g.originX + g.cellsX * g.cellSize, g.originZ + g.cellsZ * g.cellSize];
  if (!(p.x >= g.originX && p.x <= maxX && p.z >= g.originZ && p.z <= maxZ)) return { problem: 'is outside the grid' };
  const cx = Math.min(Math.floor((p.x - g.originX) / g.cellSize), g.cellsX - 1);
  const cz = Math.min(Math.floor((p.z - g.originZ) / g.cellSize), g.cellsZ - 1);
  for (const s of w.shards) {
    const c = s.cells.find((c) => c.x === cx && c.z === cz);
    if (!c) continue;
    const d = s.resources[c.sim.heightfield];
    const h = d && d.kind === 'heightfield' ? await assets.heightfield(d.sha256) : undefined;
    if (!h) return { problem: `lies in cell ${cx},${cz}, whose sim heightfield cannot be read` };
    return { y: groundHeight(h, p.x - (g.originX + cx * g.cellSize), p.z - (g.originZ + cz * g.cellSize)) };
  }
  return { problem: `lies in cell ${cx},${cz}, which is not in the catalog` };
}

export interface ViewsResult {
  files: string[];
  /**
   * Why an extra viewpoint was not rendered (at `world`) or a layer could not be drawn (at the layer, as the
   * verifier names it), each once however many views met it.
   */
  problems: { where: string; detail: string }[];
  /** Over all views: the largest decoded-asset cache any one view held, and the evictions summed. */
  cache: { peakBytes: number; budgetBytes: number; evictions: number };
}

/**
 * Renders every view into `dir`. Each view opens its own asset cache (bounded by `cacheBudgetBytes`, default
 * ASSET_CACHE_BUDGET_BYTES) and drops it when the view is written, so nothing decoded outlives its view.
 */
export async function renderViews(w: WorldData & ViewsOptions): Promise<ViewsResult> {
  await mkdir(w.dir, { recursive: true });
  const transcoder = await loadTranscoder();
  const budgetBytes = w.cacheBudgetBytes ?? ASSET_CACHE_BUDGET_BYTES;
  const texels = w.viewTexels ?? TEXTURE_TARGET;
  const result: ViewsResult = { files: [], problems: [], cache: { peakBytes: 0, budgetBytes, evictions: 0 } };
  const seen = new Set<string>();
  const problem = (where: string, detail: string) => {
    const key = `${where}\0${detail}`;
    if (seen.has(key)) return;
    seen.add(key);
    result.problems.push({ where, detail });
  };
  const problems: Problems = (where) => (detail) => problem(where, detail);
  const view = async (name: string, draw: (assets: Assets) => Promise<Raster>) => {
    const assets = openAssets(w.root, transcoder, budgetBytes, texels);
    const raster = await draw(assets);
    const path = join(w.dir, name);
    await writePng(raster, path);
    result.files.push(path);
    const st = assets.stats();
    result.cache.peakBytes = Math.max(result.cache.peakBytes, st.peakBytes);
    result.cache.evictions += st.evictions;
  };
  await view('overview.png', (a) => overview(w, a, problems));
  /** A standing point's two views: the eye above it along its yaw, the oblique above and behind it. */
  const pair = async (name: string, x: number, y: number, z: number, yaw: number) => {
    await view(`${name}-eye.png`, (a) => fromCamera(w, a, headingCamera([x, y + EYE_HEIGHT, z], yaw, 0), problems));
    const back: Vec3 = [x - OBLIQUE_BACK * Math.sin(yaw), y + OBLIQUE_UP, z - OBLIQUE_BACK * Math.cos(yaw)];
    await view(`${name}-oblique.png`, (a) => fromCamera(w, a, headingCamera(back, yaw, Math.PI / 4), problems));
  };
  for (const t of w.world.teleports) await pair(t.id, t.x, t.y, t.z, t.yaw);
  for (const [i, p] of (w.viewAt ?? []).entries()) {
    const ground = await groundUnder(w, openAssets(w.root, transcoder, budgetBytes, texels), p);
    if ('problem' in ground) problem('world', `view point ${i + 1} at (${p.x}, ${p.z}) ${ground.problem}`);
    else await pair(`at-${i + 1}`, p.x, ground.y, p.z, (p.yawDegrees * Math.PI) / 180);
  }
  return result;
}
