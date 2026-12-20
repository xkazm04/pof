/**
 * The water-look pictures (phase 3, Task 5 ruling 12), 2D only, for a person to look at:
 * - `light-r.png`, `light-g.png`: the two channels of one town cell's detail light map (the cell of `ring-lane-1`,
 *   where buildings stand on the sunward side of a lane), enlarged with nearest neighbour so texels show;
 * - `light-edge.png`: a 1:1 crop across one building's shadow edge in that map, the hard one-channel bake of revision 1
 *   on the left, the softened g channel on the right (`light-edge-x4.png`: the same, four times larger);
 * - `water-plan.png`: the river inside the recipe's selected cells from above: each cell surface's triangles outlined,
 *   its depth as a colour ramp (pale shallow to deep blue), the cell borders, the fallback's outline in red and the river
 *   anchors. North (+z) is up.
 */
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { cellAt, cellBounds } from '@pof-std/engine-world';
import sharp from 'sharp';
import { resolveAnchors, type Pose } from './anchors.ts';
import { bakeRegion } from './bake.ts';
import { farTurnedOccluders } from './cookShard.ts';
import type { KitAsset } from './kits/kitTypes.ts';
import { turnedBounds } from './occluderIndex.ts';
import { terrainBakeJob } from './cookTerrain.ts';
import { syntheticGroundSets } from './groundSets.ts';
import { rockGround } from './grounding.ts';
import type { Layout } from './layout.ts';
import { lightTexelsFor, selectedCells, type Recipe } from './recipe.ts';
import { waterCellMesh, waterFallbackMesh, type WaterMesh } from './water.ts';
import type { WorldFn } from './worldFn.ts';

export interface WaterLook {
  recipe: Recipe;
  fn: WorldFn;
  layout: Layout;
  assets: KitAsset[];
  /** The world's resolved anchors (`resolveAnchors` with the routes' teleports). */
  anchors?: Map<string, Pose>;
  out: string;
}

const ENLARGE = 3;
const EDGE = 128;
const PLAN_PX = 4;

async function png(path: string, rgb: Uint8Array, w: number, h: number, scale = 1): Promise<void> {
  let img = sharp(Buffer.from(rgb), { raw: { width: w, height: h, channels: 3 } });
  if (scale !== 1) img = img.resize(w * scale, h * scale, { kernel: 'nearest' });
  await img.png().toFile(path);
}

/** One channel of an RGBA image as grey RGB, flipped so row 0 is the +z edge (north up). */
function channel(img: { width: number; height: number; rgba: Uint8Array }, c: number): Uint8Array {
  const out = new Uint8Array(img.width * img.height * 3);
  for (let j = 0; j < img.height; j++) {
    for (let i = 0; i < img.width; i++) {
      const v = img.rgba[((img.height - 1 - j) * img.width + i) * 4 + c];
      out.set([v, v, v], (j * img.width + i) * 3);
    }
  }
  return out;
}

/** Writes the four pictures (and the x4 edge crop) into `out`; returns lines saying what was drawn. */
export async function drawWaterLook(o: WaterLook): Promise<string[]> {
  const { recipe, fn, layout } = o;
  if (recipe.water === undefined) throw new Error(`drawWaterLook: recipe ${recipe.id} has no water block`);
  const g = recipe.grid;
  const anchors = o.anchors ?? resolveAnchors({ recipe, fn, layout, teleports: [] });
  await mkdir(o.out, { recursive: true });
  const lines: string[] = [];

  /* -- the light map of the ring lane's cell */
  const lane = anchors.get('ring-lane-1');
  if (lane === undefined) throw new Error('drawWaterLook: ring-lane-1 does not resolve (a recipe without a town plan?)');
  const cell = cellAt(g, lane.x, lane.z)!;
  const b = cellBounds(g, cell.x, cell.z);
  const far = farTurnedOccluders(layout, new Map(o.assets.map((a) => [a.id, a])));
  const farIds = new Set(far.map((q) => q.entity));
  const boxes = [...new Set([...layout.boxes.values()].flat())];
  const all = boxes.map((q) => ({ min: q.min, max: q.max }));
  const rest = boxes.filter((q) => !farIds.has(q.entity)).map((q) => ({ min: q.min, max: q.max }));
  const reaches = (q: { min: number[]; max: number[] }): boolean => q.max[0] >= b.minX - 300 && q.min[0] <= b.maxX + 300 && q.max[2] >= b.minZ - 300 && q.min[2] <= b.maxZ + 300;
  const near = <T extends { min: number[]; max: number[] }>(list: T[]): T[] => list.filter(reaches);
  const region = { minX: b.minX, minZ: b.minZ, size: g.cellSize, texels: recipe.detailTexels };
  const sets = syntheticGroundSets();
  let t = performance.now();
  const soft = bakeRegion(fn, sets, terrainBakeJob(recipe, region, near(rest), far.filter((q) => reaches(turnedBounds(q))))).light;
  lines.push(`light map of cell ${cell.x},${cell.z}: ${soft.width} x ${soft.height} texels (${lightTexelsFor(recipe.detailTexels)} + gutter), soft bake ${((performance.now() - t) / 1000).toFixed(1)} s`);
  t = performance.now();
  const { lightOccluders: _l, skyOccluders: _s, ...hardJob } = terrainBakeJob(recipe, region, near(all));
  const hard = bakeRegion(fn, sets, hardJob).light;
  lines.push(`hard bake (revision 1, every box) ${((performance.now() - t) / 1000).toFixed(1)} s`);
  const W = soft.width, H = soft.height;
  await png(join(o.out, 'light-r.png'), channel(soft, 0), W, H, ENLARGE);
  await png(join(o.out, 'light-g.png'), channel(soft, 1), W, H, ENLARGE);
  let gMin = 255, between = 0;
  for (let i = 0; i < W * H; i++) {
    gMin = Math.min(gMin, soft.rgba[i * 4 + 1]);
    if (soft.rgba[i * 4 + 1] > 0 && soft.rgba[i * 4 + 1] < 255) between++;
  }
  lines.push(`g: darkest ${gMin}, ${((100 * between) / (W * H)).toFixed(1)} % of texels between dark and lit`);

  /* -- the edge crop: the texel of the hard map with the most dark-to-lit steps around it, away from the borders */
  const hardR = channel(hard, 0), softG = channel(soft, 1);
  let best = { i: W >> 1, j: H >> 1, score: -1 };
  for (let j = EDGE / 2; j < H - EDGE / 2; j += 4) {
    for (let i = EDGE / 2; i < W - EDGE / 2; i += 4) {
      const v = hardR[(j * W + i) * 3], r = hardR[(j * W + i + 4) * 3], d = hardR[((j + 4) * W + i) * 3];
      const score = Math.abs(v - r) + Math.abs(v - d) - Math.hypot(i - W / 2, j - H / 2) / W;
      if (score > best.score) best = { i, j, score };
    }
  }
  const edge = new Uint8Array(EDGE * 2 * EDGE * 3);
  for (let j = 0; j < EDGE; j++) {
    for (let i = 0; i < EDGE; i++) {
      const src = ((best.j - EDGE / 2 + j) * W + best.i - EDGE / 2 + i) * 3;
      edge.set(hardR.subarray(src, src + 3), (j * 2 * EDGE + i) * 3);
      edge.set(softG.subarray(src, src + 3), (j * 2 * EDGE + EDGE + i) * 3);
    }
  }
  await png(join(o.out, 'light-edge.png'), edge, 2 * EDGE, EDGE);
  await png(join(o.out, 'light-edge-x4.png'), edge, 2 * EDGE, EDGE, 4);
  lines.push(`edge crop: ${EDGE} x ${EDGE} light texels (${((EDGE * g.cellSize) / lightTexelsFor(recipe.detailTexels)).toFixed(1)} m) at picture texel ${best.i},${best.j}; left hard r, right soft g`);

  /* -- the water plan */
  const ground = rockGround(fn, recipe);
  const meshes: WaterMesh[] = [];
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const c of selectedCells(recipe)) {
    const m = waterCellMesh(recipe, fn, ground, c.x, c.z);
    if (m === undefined) continue;
    meshes.push(m);
    const cb = cellBounds(g, c.x, c.z);
    x0 = Math.min(x0, cb.minX); z0 = Math.min(z0, cb.minZ); x1 = Math.max(x1, cb.maxX); z1 = Math.max(z1, cb.maxZ);
  }
  if (meshes.length === 0) throw new Error('drawWaterLook: no selected cell holds water');
  const pad = 16;
  x0 -= pad; z0 -= pad; x1 += pad; z1 += pad;
  const PW = Math.round((x1 - x0) * PLAN_PX), PH = Math.round((z1 - z0) * PLAN_PX);
  const px = (x: number): number => (x - x0) * PLAN_PX;
  const py = (z: number): number => (z1 - z) * PLAN_PX;
  const raw = new Uint8Array(PW * PH * 3);
  for (let j = 0; j < PH; j++) {
    for (let i = 0; i < PW; i++) {
      const x = x0 + (i + 0.5) / PLAN_PX, z = z1 - (j + 0.5) / PLAN_PX;
      const h = fn.height(x, z);
      const c = h < fn.waterline ? [150, 140, 120] : [110 + Math.min(60, (h - fn.waterline) * 6), 130, 90];
      raw.set(c, (j * PW + i) * 3);
    }
  }
  // Depth, interpolated across each triangle: pale (shallow) to deep blue.
  const ramp = (d: number): number[] => [Math.round(200 - 190 * d), Math.round(235 - 200 * d), Math.round(235 - 120 * d)];
  for (const m of meshes) {
    const wx = (v: number): number => m.t[0] + m.positions[v * 3], wz = (v: number): number => m.t[2] + m.positions[v * 3 + 2];
    for (let k = 0; k < m.indices.length; k += 3) {
      const [a, b2, c] = [m.indices[k], m.indices[k + 1], m.indices[k + 2]];
      const ax = px(wx(a)), ay = py(wz(a)), bx = px(wx(b2)), by = py(wz(b2)), cx = px(wx(c)), cy = py(wz(c));
      const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      for (let j = Math.floor(Math.min(ay, by, cy)); j <= Math.ceil(Math.max(ay, by, cy)); j++) {
        for (let i = Math.floor(Math.min(ax, bx, cx)); i <= Math.ceil(Math.max(ax, bx, cx)); i++) {
          if (i < 0 || j < 0 || i >= PW || j >= PH) continue;
          const qx = i + 0.5, qy = j + 0.5;
          const wa = ((bx - qx) * (cy - qy) - (cx - qx) * (by - qy)) / area;
          const wb = ((cx - qx) * (ay - qy) - (ax - qx) * (cy - qy)) / area;
          const wc = 1 - wa - wb;
          if (wa < 0 || wb < 0 || wc < 0) continue;
          raw.set(ramp((wa * m.depth[a] + wb * m.depth[b2] + wc * m.depth[c]) / 255), (j * PW + i) * 3);
        }
      }
    }
  }
  const s: string[] = [];
  const seg = (ax: number, az: number, bx: number, bz: number, attrs: string): void => {
    s.push(`<line x1="${px(ax).toFixed(1)}" y1="${py(az).toFixed(1)}" x2="${px(bx).toFixed(1)}" y2="${py(bz).toFixed(1)}" ${attrs}/>`);
  };
  for (const m of meshes) {
    for (let k = 0; k < m.indices.length; k += 3) {
      for (let e = 0; e < 3; e++) {
        const p = m.indices[k + e], q = m.indices[k + ((e + 1) % 3)];
        seg(m.t[0] + m.positions[p * 3], m.t[2] + m.positions[p * 3 + 2], m.t[0] + m.positions[q * 3], m.t[2] + m.positions[q * 3 + 2], 'stroke="rgb(20,40,70)" stroke-width="0.6" stroke-opacity="0.6"');
      }
    }
  }
  for (const c of selectedCells(recipe)) {
    const cb = cellBounds(g, c.x, c.z);
    if (cb.maxX < x0 || cb.minX > x1 || cb.maxZ < z0 || cb.minZ > z1) continue;
    s.push(`<rect x="${px(cb.minX)}" y="${py(cb.maxZ)}" width="${g.cellSize * PLAN_PX}" height="${g.cellSize * PLAN_PX}" fill="none" stroke="rgb(0,0,0)" stroke-width="1" stroke-dasharray="6 4"/>`);
  }
  // The fallback's outline: its edges that only one triangle has.
  const fb = waterFallbackMesh(recipe, fn);
  if (fb !== undefined) {
    const count = new Map<string, [number, number, number]>();
    for (let k = 0; k < fb.indices.length; k += 3) {
      for (let e = 0; e < 3; e++) {
        const p = fb.indices[k + e], q = fb.indices[k + ((e + 1) % 3)];
        const key = p < q ? `${p},${q}` : `${q},${p}`;
        const c = count.get(key);
        count.set(key, c === undefined ? [p, q, 1] : [c[0], c[1], c[2] + 1]);
      }
    }
    for (const [p, q, n] of count.values()) {
      if (n !== 1) continue;
      seg(fb.t[0] + fb.positions[p * 3], fb.t[2] + fb.positions[p * 3 + 2], fb.t[0] + fb.positions[q * 3], fb.t[2] + fb.positions[q * 3 + 2], 'stroke="rgb(220,30,30)" stroke-width="2"');
    }
  }
  for (const [id, a] of anchors) {
    if (a.x < x0 || a.x > x1 || a.z < z0 || a.z > z1) continue;
    s.push(`<circle cx="${px(a.x).toFixed(1)}" cy="${py(a.z).toFixed(1)}" r="6" fill="rgb(255,220,0)" stroke="rgb(0,0,0)" stroke-width="1.5"/>`);
    seg(a.x, a.z, a.x + Math.sin(a.yaw) * 6, a.z + Math.cos(a.yaw) * 6, 'stroke="rgb(0,0,0)" stroke-width="3"');
    s.push(`<text x="${(px(a.x) + 8).toFixed(1)}" y="${(py(a.z) - 8).toFixed(1)}" font-family="Arial, sans-serif" font-size="16" fill="rgb(0,0,0)" stroke="rgb(255,255,255)" stroke-width="3" paint-order="stroke">${id}</text>`);
  }
  s.push(`<text x="8" y="20" font-family="Arial, sans-serif" font-size="16" fill="rgb(0,0,0)">${recipe.id}: ${meshes.length} water cells, ${PLAN_PX} px/m; depth pale (shallow) to deep blue; dashed = selected cells; red = fallback outline</text>`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${PW}" height="${PH}">${s.join('')}</svg>`;
  await sharp(Buffer.from(raw), { raw: { width: PW, height: PH, channels: 3 } }).composite([{ input: Buffer.from(svg), top: 0, left: 0 }]).png().toFile(join(o.out, 'water-plan.png'));
  lines.push(`water plan: ${meshes.length} water cells in the selection, ${PW} x ${PH} px over x ${x0}..${x1}, z ${z0}..${z1}`);
  return lines;
}
