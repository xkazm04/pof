/**
 * Pictures of the rocks and the painted relief for a person to look at (phase 3, Task 4 ruling 10), without the 3D
 * renderer: the detail cell that holds `rock-cluster-1` is baked by calling `bakeRegion` directly, and the rocks are
 * drawn from the layout.
 *
 * - `relief-base.png`, `relief-normal.png`, `relief-orm.png`: full-resolution crops of the baked maps, `CROP` metres
 *   square, centred 2 m in front of the anchor along its facing (open stony ground beside the rock), or as near to that
 *   as the baked cell holds the whole crop.
 * - `relief-relit.png`: the same crop relit in 2D: linear base colour times (`AMBIENT` + N.L with SUN_DIRECTION),
 *   times the occlusion; how the relief will read once lit.
 * - `rocks-plan.png` and `rocks-plan-wide.png` (`PLANS`): 200 m and 600 m square around the anchor from above: stony ground
 *   grey, other ground green, water blue, roads pale; every rock's footprint (its mesh's x/z bounds, fully rotated);
 *   dominants outlined red; the anchors.
 * - `rocks-profile.png`: the anchor's cluster seen from the side (looking along +z): above, every rock's triangles in
 *   the x/y plane with the drawn ground through the dominant; below, the same triangles with every vertex at its
 *   height above the drawn ground under it (the ground flattened to a line), so the tilt and the burial show.
 * - `rocks-contact.png` (ledger R28): the anchor's cluster from above at `CONTACT_PX` a metre, every rock's turned
 *   footprint (the rectangle the overlap rule reads) filled by its family and labelled with its largest overlap share.
 * The `x4` copies are the crops enlarged four times (nearest neighbour), for looking.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { cellAt, cellBounds } from '@pof-std/engine-world';
import sharp from 'sharp';
import { resolveAnchors } from './anchors.ts';
import { SUN_DIRECTION, bakeRegion } from './bake.ts';
import { terrainBakeJob } from './cookTerrain.ts';
import { placePoint, rockGround } from './grounding.ts';
import type { GroundSet } from './groundSets.ts';
import type { KitAsset } from './kits/kitTypes.ts';
import type { Recipe } from './recipe.ts';
import { placedRect, twistYaw, type Vec2 } from './geometry2d.ts';
import { planLayout, type Layout } from './layout.ts';
import { footprintOverlap, rockFamily, stonyWeight } from './rockClusters.ts';
import { clearingShare, closeNeighbourShare, openStonySamples, quadratDispersion } from './rockMeasures.ts';
import type { WorldFn } from './worldFn.ts';

export const CROP = 4;
/** The two plans: `rocks-plan.png` 200 m at 6 px a metre, `rocks-plan-wide.png` 600 m at 2 px a metre. */
export const PLANS = [
  { file: 'rocks-plan.png', metres: 200, px: 6, bar: 30 },
  { file: 'rocks-plan-wide.png', metres: 600, px: 2, bar: 100 },
] as const;
const AMBIENT = 0.35;
/** The contact plan's scale. */
const CONTACT_PX = 40;
const PROFILE_PX = 100;

/**
 * The crop's first column and row in a baked cell's map of `texels` + 2 `gutter` texels a side, `per` texels a metre,
 * and where its middle then lies: `centre`, or as near to it as the cell holds the whole crop.
 */
export function cropIn(centre: Vec2, min: Vec2, per: number, texels: number, gutter: number): { col: number; row: number; side: number; at: Vec2 } {
  const side = Math.round(CROP * per);
  const first = (k: 0 | 1): number => Math.floor((centre[k] - CROP / 2) * per) - Math.round(min[k] * per) + gutter;
  const held = (v: number): number => Math.min(texels + 2 * gutter - side, Math.max(0, v));
  const [col, row] = [held(first(0)), held(first(1))];
  const at = (k: 0 | 1, v: number): number => (v === first(k) ? centre[k] : min[k] + (v - gutter + side / 2) / per);
  return { col, row, side, at: [at(0, col), at(1, row)] };
}

const SRGB = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const ENC = (l: number): number => Math.round(255 * Math.min(1, Math.max(0, l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055)));

async function png(path: string, rgba: Uint8Array, w: number, h: number, x4 = false): Promise<void> {
  await writeFile(path, await sharp(Buffer.from(rgba), { raw: { width: w, height: h, channels: 4 } }).png().toBuffer());
  if (x4) {
    const big = await sharp(Buffer.from(rgba), { raw: { width: w, height: h, channels: 4 } }).resize(w * 4, h * 4, { kernel: 'nearest' }).png().toBuffer();
    await writeFile(path.replace(/\.png$/, '-x4.png'), big);
  }
}

export interface RocksLook {
  recipe: Recipe;
  fn: WorldFn;
  layout: Layout;
  assets: KitAsset[];
  sets: GroundSet[];
  out: string;
}

/** Writes the six pictures (and the x4 crops) into `out`; returns lines describing what was drawn. */
export async function drawRocksLook(o: RocksLook): Promise<string[]> {
  const { recipe, fn, layout } = o;
  const g = recipe.grid;
  const anchors = resolveAnchors({ recipe, fn, layout, teleports: [] });
  const a = anchors.get('rock-cluster-1');
  if (a === undefined) throw new Error('drawRocksLook: rock-cluster-1 does not resolve (a recipe without rocks?)');
  await mkdir(o.out, { recursive: true });
  const lines: string[] = [];
  const byId = new Map(o.assets.map((k) => [k.id, k]));
  const siteOf = new Map(layout.sites.map((s) => [s.entity, s]));
  const dir: [number, number] = [Math.sin(a.yaw), Math.cos(a.yaw)];

  /* -- the bake of the anchor's detail cell, and the crops */
  const cell = cellAt(g, a.x, a.z)!;
  const b = cellBounds(g, cell.x, cell.z);
  const occluders = [...new Set([...layout.boxes.values()].flat())].map((q) => ({ min: q.min, max: q.max }))
    .filter((q) => q.max[0] >= b.minX - 300 && q.min[0] <= b.minX + g.cellSize + 300 && q.max[2] >= b.minZ - 300 && q.min[2] <= b.minZ + g.cellSize + 300);
  const region = { minX: b.minX, minZ: b.minZ, size: g.cellSize, texels: recipe.detailTexels };
  const t0 = performance.now();
  const maps = bakeRegion(fn, o.sets, terrainBakeJob(recipe, region, occluders));
  lines.push(`baked cell ${cell.x},${cell.z} at ${recipe.detailTexels} texels in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  const N = maps.baseColor.width;
  const per = recipe.detailTexels / g.cellSize;
  const { col: col0, row: row0, side, at: c } = cropIn([a.x + dir[0] * 2, a.z + dir[1] * 2], [b.minX, b.minZ], per, recipe.detailTexels, recipe.gutter);
  const crop = (img: Uint8Array): Uint8Array => {
    const outp = new Uint8Array(side * side * 4);
    // Row 0 of a picture is the crop's +z edge (north up, as on the plan).
    for (let j = 0; j < side; j++) outp.set(img.subarray(((row0 + side - 1 - j) * N + col0) * 4, ((row0 + side - 1 - j) * N + col0 + side) * 4), j * side * 4);
    return outp;
  };
  const base = crop(maps.baseColor.rgba), normal = crop(maps.normal.rgba), orm = crop(maps.orm.rgba);
  await png(join(o.out, 'relief-base.png'), base, side, side, true);
  await png(join(o.out, 'relief-normal.png'), normal, side, side, true);
  await png(join(o.out, 'relief-orm.png'), orm, side, side, true);
  const lit = new Uint8Array(side * side * 4);
  const [lx, ly, lz] = SUN_DIRECTION;
  for (let i = 0; i < side * side; i++) {
    const nx = (normal[i * 4] / 255) * 2 - 1, ny = (normal[i * 4 + 1] / 255) * 2 - 1, nz = (normal[i * 4 + 2] / 255) * 2 - 1;
    const k = (AMBIENT + Math.max(0, nx * lx + ny * ly + nz * lz)) * (orm[i * 4] / 255);
    for (let ch = 0; ch < 3; ch++) lit[i * 4 + ch] = ENC(SRGB(base[i * 4 + ch] / 255) * k);
    lit[i * 4 + 3] = 255;
  }
  await png(join(o.out, 'relief-relit.png'), lit, side, side, true);
  lines.push(`crop ${CROP} m (${side} px) centred ${c[0].toFixed(2)}, ${c[1].toFixed(2)}, stony weight ${stonyWeight(fn, c[0], c[1]).toFixed(2)}`);

  /* -- the plans: close and wide */
  for (const plan of PLANS) {
  const PLAN = plan.metres, PLAN_PX = plan.px, thin = PLAN_PX < 4;
  const P = PLAN * PLAN_PX;
  const x0 = a.x - PLAN / 2, z1 = a.z + PLAN / 2;
  const raw = new Uint8Array(P * P * 4);
  for (let j = 0; j < P; j++) {
    for (let i = 0; i < P; i++) {
      const x = x0 + (i + 0.5) / PLAN_PX, z = z1 - (j + 0.5) / PLAN_PX;
      const k = (j * P + i) * 4;
      let col: number[];
      if (fn.height(x, z) < fn.waterline) col = [90, 120, 150];
      else {
        const s = stonyWeight(fn, x, z);
        col = [110 + 60 * s, 140 + 20 * s, 90 + 70 * s];
        const r = fn.roadMask(x, z);
        col = col.map((v, q) => v + ([200, 190, 170][q] - v) * r);
      }
      raw.set([col[0], col[1], col[2], 255], k);
    }
  }
  const px = (x: number): string => ((x - x0) * PLAN_PX).toFixed(1);
  const py = (z: number): string => ((z1 - z) * PLAN_PX).toFixed(1);
  const svg: string[] = [];
  let drawn = 0;
  for (const cl of layout.rocks!.clusters) {
    cl.entities.forEach((e, k) => {
      const s = siteOf.get(e)!;
      if (Math.abs(s.t[0] - a.x) > PLAN / 2 + 10 || Math.abs(s.t[2] - a.z) > PLAN / 2 + 10) return;
      const as = byId.get(s.asset)!;
      const f = as.footprint;
      const pts = [[f.min[0], f.min[1]], [f.max[0], f.min[1]], [f.max[0], f.max[1]], [f.min[0], f.max[1]]].map(([lx2, lz2]) => placePoint(s.t, s.r, s.s, lx2, 0, lz2));
      svg.push(`<polygon points="${pts.map((p) => `${px(p[0])},${py(p[2])}`).join(' ')}" fill="${k === 0 ? 'rgb(120,110,100)' : 'rgb(160,150,140)'}" stroke="${k === 0 ? 'rgb(200,30,30)' : 'rgb(40,40,40)'}" stroke-width="${k === 0 ? (thin ? 1.2 : 2.5) : thin ? 0.4 : 1}"/>`);
      drawn++;
    });
  }
  for (const [id, p] of anchors) {
    if (Math.abs(p.x - a.x) > PLAN / 2 || Math.abs(p.z - a.z) > PLAN / 2) continue;
    svg.push(`<circle cx="${px(p.x)}" cy="${py(p.z)}" r="5" fill="rgb(255,220,0)" stroke="black"/><line x1="${px(p.x)}" y1="${py(p.z)}" x2="${px(p.x + Math.sin(p.yaw) * 4)}" y2="${py(p.z + Math.cos(p.yaw) * 4)}" stroke="black" stroke-width="2"/>`);
    svg.push(`<text x="${px(p.x + 1)}" y="${py(p.z - 1.5)}" font-family="Arial" font-size="14" fill="black" stroke="white" stroke-width="3" paint-order="stroke">${id}</text>`);
  }
  svg.push(`<line x1="20" y1="${P - 20}" x2="${20 + plan.bar * PLAN_PX}" y2="${P - 20}" stroke="black" stroke-width="3"/><text x="20" y="${P - 28}" font-family="Arial" font-size="14">${plan.bar} m</text>`);
  svg.push(`<text x="10" y="20" font-family="Arial" font-size="16">${recipe.id}: ${PLAN} m around rock-cluster-1; grey = stony ground, red outline = dominant; north up</text>`);
  await writeFile(join(o.out, plan.file), await sharp(Buffer.from(raw), { raw: { width: P, height: P, channels: 4 } })
    .composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${P}" height="${P}">${svg.join('')}</svg>`), top: 0, left: 0 }]).png().toBuffer());
  lines.push(`${plan.file}: ${drawn} rocks within ${PLAN / 2 + 10} m of rock-cluster-1`);
  }


  /* -- the side view of the anchor's cluster: as seen, and with the ground flattened */
  const home = layout.rocks!.clusters.find((cl) => {
    const d = siteOf.get(cl.entities[0])!;
    return Math.hypot(d.t[0] - a.x, d.t[2] - a.z) < 8;
  })!;
  /* -- the contact plan (R28): the cluster from above at CONTACT_PX a metre, every rock's turned footprint outlined */
  {
    const feet = home.entities.map((e) => {
      const s = siteOf.get(e)!;
      const as = byId.get(s.asset)!;
      return { s, family: rockFamily(as), poly: placedRect(as.footprint.min, as.footprint.max, [s.t[0], s.t[2]], twistYaw(s.r), s.s) };
    });
    const xs = feet.flatMap((f) => f.poly.map((p) => p[0])), zs = feet.flatMap((f) => f.poly.map((p) => p[1]));
    const cx0 = Math.min(...xs) - 1, cx1 = Math.max(...xs) + 1, cz0 = Math.min(...zs) - 1, cz1 = Math.max(...zs) + 1;
    const CW = Math.round((cx1 - cx0) * CONTACT_PX), CH = Math.round((cz1 - cz0) * CONTACT_PX) + 30;
    const qx = (x: number): string => ((x - cx0) * CONTACT_PX).toFixed(1);
    const qy = (z: number): string => (30 + (cz1 - z) * CONTACT_PX).toFixed(1);
    const c: string[] = [`<rect width="${CW}" height="${CH}" fill="rgb(150,160,120)"/>`];
    let worst = 0;
    feet.forEach((f, k) => {
      const share = Math.max(0, ...feet.filter((o) => o !== f).map((o) => footprintOverlap(f.poly, o.poly)));
      worst = Math.max(worst, share);
      const fill = f.family === 'warm' ? 'rgb(200,140,90)' : 'rgb(150,150,155)';
      c.push(`<polygon points="${f.poly.map((p) => `${qx(p[0])},${qy(p[1])}`).join(' ')}" fill="${fill}" fill-opacity="0.55" stroke="${k === 0 ? 'rgb(200,30,30)' : 'rgb(20,20,20)'}" stroke-width="${k === 0 ? 4 : 2}"/>`);
      c.push(`<text x="${qx(f.s.t[0])}" y="${qy(f.s.t[2])}" font-family="Arial" font-size="16" text-anchor="middle" fill="black" stroke="white" stroke-width="3" paint-order="stroke">${k} ${f.s.asset} ${Math.round(share * 100)} %</text>`);
    });
    c.push(`<text x="8" y="20" font-family="Arial" font-size="15">rock-cluster-1's cluster from above, ${CONTACT_PX} px/m, north up: each rock's turned footprint (red = dominant; orange = warm family, grey = grey), label = rock, asset, its largest overlap share\</text>`);
    await writeFile(join(o.out, 'rocks-contact.png'), await sharp({ create: { width: CW, height: CH, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } } })
      .composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${CW}" height="${CH}">${c.join('')}</svg>`), top: 0, left: 0 }]).png().toBuffer());
    lines.push(`rocks-contact: ${feet.length} rocks, families ${[...new Set(feet.map((f) => f.family))].join(', ')}, largest footprint overlap ${(worst * 100).toFixed(1)} %`);
  }

  const ground = rockGround(fn, recipe);
  // Per triangle: its world corners, and the corners' heights above the drawn ground under each.
  const tris: { pts: number[][]; above: number[]; z: number; dominant: boolean }[] = [];
  let mx0 = Infinity, mx1 = -Infinity, my0 = Infinity, my1 = -Infinity, fy0 = Infinity, fy1 = -Infinity;
  home.entities.forEach((e, k) => {
    const s = siteOf.get(e)!;
    const as = byId.get(s.asset)!;
    for (const p of as.mesh.primitives) {
      for (let i = 0; i < p.indices.length; i += 3) {
        const v = [0, 1, 2].map((q) => { const n = p.indices[i + q] * 3; return placePoint(s.t, s.r, s.s, p.positions[n], p.positions[n + 1], p.positions[n + 2]); });
        const above = v.map((q) => q[1] - ground.drawnHeight(q[0], q[2]));
        for (const q of v) { mx0 = Math.min(mx0, q[0]); mx1 = Math.max(mx1, q[0]); my0 = Math.min(my0, q[1]); my1 = Math.max(my1, q[1]); }
        for (const h of above) { fy0 = Math.min(fy0, h); fy1 = Math.max(fy1, h); }
        tris.push({ pts: v, above, z: (v[0][2] + v[1][2] + v[2][2]) / 3, dominant: k === 0 });
      }
    }
  });
  mx0 -= 1; mx1 += 1; my0 -= 0.8; my1 += 0.5; fy0 -= 0.5; fy1 += 0.5;
  const W = Math.round((mx1 - mx0) * PROFILE_PX);
  const H1 = Math.round((my1 - my0) * PROFILE_PX) + 40, H2 = Math.round((fy1 - fy0) * PROFILE_PX) + 30;
  const sx = (x: number): string => ((x - mx0) * PROFILE_PX).toFixed(1);
  const sy = (y: number): string => (40 + (my1 - y) * PROFILE_PX).toFixed(1);
  const fy = (h: number): string => (H1 + 30 + (fy1 - h) * PROFILE_PX).toFixed(1);
  const prof: string[] = [`<rect width="${W}" height="${H1 + H2}" fill="rgb(225,232,240)"/>`, `<rect y="${H1}" width="${W}" height="${H2}" fill="rgb(238,232,222)"/>`];
  // Looking along +z the nearest is the smallest z: draw the largest z first.
  tris.sort((p, q) => q.z - p.z);
  const fill = (d: boolean): string => (d ? 'rgb(150,120,110)' : 'rgb(140,140,140)');
  for (const tr of tris) prof.push(`<polygon points="${tr.pts.map((q) => `${sx(q[0])},${sy(q[1])}`).join(' ')}" fill="${fill(tr.dominant)}" stroke="rgb(60,60,60)" stroke-width="0.6"/>`);
  const d0 = siteOf.get(home.entities[0])!;
  const cut: string[] = [];
  for (let x = mx0; x <= mx1; x += 0.05) cut.push(`${sx(x)},${sy(ground.drawnHeight(x, d0.t[2]))}`);
  prof.push(`<polyline points="${cut.join(' ')}" fill="none" stroke="rgb(200,30,30)" stroke-width="2.5"/>`);
  for (const tr of tris) prof.push(`<polygon points="${tr.pts.map((q, k) => `${sx(q[0])},${fy(tr.above[k])}`).join(' ')}" fill="${fill(tr.dominant)}" stroke="rgb(60,60,60)" stroke-width="0.6" fill-opacity="0.85"/>`);
  prof.push(`<line x1="0" y1="${fy(0)}" x2="${W}" y2="${fy(0)}" stroke="rgb(20,120,20)" stroke-width="2.5"/>`);
  prof.push(`<text x="8" y="16" font-family="Arial" font-size="13">rock-cluster-1's cluster from the side, looking +z, 1 m = ${PROFILE_PX} px; the dominant brown. Red: the drawn ground through the dominant.</text>`);
  prof.push(`<text x="8" y="${H1 + 18}" font-family="Arial" font-size="13">Below: every vertex at its height above the drawn ground under it (green = the ground, flattened): what is under the line is buried.</text>`);
  const HH = H1 + H2;
  await writeFile(join(o.out, 'rocks-profile.png'), await sharp({ create: { width: W, height: HH, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } } })
    .composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${HH}">${prof.join('')}</svg>`), top: 0, left: 0 }]).png().toBuffer());
  lines.push(`profile: ${home.entities.length} rocks, ${W} x ${HH} px`);
  return lines;
}

/**
 * The figures Task 4 ruling 11 asks for: clusters, rocks, dominants, rocks per cluster, the share of open stony
 * ground (`openStonySamples`) with no rock within 30 m, the dominants' concentration (rockMeasures.ts), the
 * largest gap of a bottom vertex above the drawn terrain, the deepest burial, the rocks refused, the most rocks in a
 * cell, and the rock placements in coarse layers (now the dominants; before, every rock of the same recipe
 * planned without its rocks block, revision 1's scatter).
 */
export function rockFigures(recipe: Recipe, fn: WorldFn, layout: Layout, assets: KitAsset[]): string[] {
  const info = layout.rocks;
  if (info === undefined) return ['no rocks block: revision 1 scatter'];
  const byId = new Map(assets.map((k) => [k.id, k]));
  const siteOf = new Map(layout.sites.map((s) => [s.entity, s]));
  const rocks = info.clusters.flatMap((c) => c.entities.map((e) => siteOf.get(e)!));
  const ground = rockGround(fn, recipe);
  let gap = -Infinity, burial = 0;
  for (const s of rocks) {
    const as = byId.get(s.asset)!;
    let h = 0;
    for (const p of as.mesh.primitives) for (let i = 1; i < p.positions.length; i += 3) h = Math.max(h, p.positions[i]);
    for (const p of as.mesh.primitives) {
      for (let i = 0; i < p.positions.length; i += 3) {
        if (p.positions[i + 1] > h / 6) continue;
        const v = placePoint(s.t, s.r, s.s, p.positions[i], p.positions[i + 1], p.positions[i + 2]);
        gap = Math.max(gap, v[1] - ground.drawnHeight(v[0], v[2]));
      }
    }
    burial = Math.max(burial, (ground.drawnHeight(s.t[0], s.t[2]) - s.t[1]) / (h * s.s));
  }
  const hist = new Map<number, number>();
  for (const c of info.clusters) hist.set(c.entities.length, (hist.get(c.entities.length) ?? 0) + 1);
  const perCell = new Map<string, number>();
  for (const s of rocks) perCell.set(`${s.cell.x},${s.cell.z}`, (perCell.get(`${s.cell.x},${s.cell.z}`) ?? 0) + 1);
  const samples = openStonySamples(recipe, fn);
  const clear = clearingShare(samples, rocks.map((s): Vec2 => [s.t[0], s.t[2]]));
  const dominants = rocks.filter((s) => s.dominant === true).map((s): Vec2 => [s.t[0], s.t[2]]);
  const close = closeNeighbourShare(dominants);
  const vmr = quadratDispersion(dominants, samples, [recipe.grid.originX, recipe.grid.originZ]);
  // Before: the same recipe without its rocks block, revision 1's scatter, every rock of which a coarse layer drew.
  const { rocks: _r, ...scatterRecipe } = recipe;
  const kinds = new Map(assets.map((k) => [k.id, k.kind]));
  const before = planLayout(scatterRecipe, fn, assets).sites.filter((s) => kinds.get(s.asset) === 'rock').length;
  return [
    `clusters ${info.clusters.length}, rocks ${rocks.length}, dominants ${rocks.filter((s) => s.dominant === true).length}`,
    `rocks per cluster: ${[...hist].sort((p, q) => p[0] - q[0]).map(([n, k]) => `${n}: ${k}`).join(', ')}`,
    `open stony ground with no rock within 30 m: ${(100 * clear).toFixed(1)} % of ${samples.length} samples (4 m grid)`,
    `concentration: ${(100 * close).toFixed(1)} % of clusters have another dominant within 16 m; quadrat variance-to-mean ratio of dominants over 48 m squares of open stony ground ${vmr.toFixed(2)} (below 1 even, 1 random, above 1 clumped)`,
    `largest bottom-vertex gap above the drawn terrain ${(gap * 100).toFixed(2)} cm, deepest burial ${(burial * 100).toFixed(1)} % of a rock's height`,
    `refused by the burial rule ${info.refused} (and ${info.dropped} set against them dropped); clusters dropped whole ${info.droppedClusters.refused} (dominant refused or too few left), ${info.droppedClusters.cap} (cell cap)`,
    `most rocks in a cell ${Math.max(...perCell.values())}`,
    `rock placements in coarse layers: ${dominants.length} now (dominants), ${before} before (the recipe without its rocks block: every scattered rock)`,
  ];
}
