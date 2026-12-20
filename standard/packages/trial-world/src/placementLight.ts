/**
 * Placement light samples (world revision 2, plan P9 and P14, Task 5 ruling 7; a recipe with `water`): a coarse
 * sun and sky value for every placed site, for lit drawing to shade a placement the light map does not cover.
 *
 * The sample points are the centre and four points at 35 % of the footprint's half extents in each direction, at
 * 60 % of the asset's height, turned by the site's full rotation, scaled and moved. Against the terrain (the world
 * height) and every far-set box (`farOccluders`) EXCEPT the site's own (a building's points lie inside its own box):
 * - `sun`: the share of the softened sun's rays (softSun.ts, `SUN_RAYS` per point, jittered by a hash of the entity
 *   and the point) that reach the sun;
 * - `sky`: the share of the sky open at the point, the measure the bake gives `orm.r` (a horizon scan of
 *   `SKY_DIRECTIONS` directions at `SKY_DISTANCES` out to `SKY_REACH`), averaged over the points.
 * Both as 0..255. `lightSites` writes them on the sites, leaving a site at the default (255, 255) without.
 */
import { SKY_DIRECTIONS, SKY_DISTANCES, SKY_REACH } from './bake.ts';
import { assetSize, type KitAsset } from './kits/kitTypes.ts';
import type { Box, Site } from './layout.ts';
import { createOccluderIndex, rayHitsBox, type OccluderIndex } from './occluderIndex.ts';
import { hash4, SUN_BIAS, SUN_RAYS, SUN_REACH, SUN_SPREAD, sunRay } from './softSun.ts';
import type { WorldFn } from './worldFn.ts';

/** The sample points' height, as a share of the asset's, and their spread, as a share of the footprint's half extents. */
export const SAMPLE_HEIGHT = 0.6;
const SAMPLE_SPREAD = 0.35;
const SAMPLE_OFFSETS: readonly [number, number][] = [[0, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]];

type Light = { sun: number; sky: number };

/** v rotated by the unit quaternion q (x, y, z, w). */
function rotate(q: readonly number[], v: [number, number, number]): [number, number, number] {
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}

/** The boxes and an index over them, built once per call of lightSites (or per placementLight call). */
interface Boxes { list: readonly Box[]; index: OccluderIndex; found: Int32Array }
const boxesOf = (list: readonly Box[]): Boxes => ({ list, index: createOccluderIndex(list, 16), found: new Int32Array(Math.max(1, list.length)) });

function sample(fn: WorldFn, boxes: Boxes, site: Site, asset: KitAsset): Light {
  const height = assetSize(asset)[1];
  const [fx0, fz0] = asset.footprint.min;
  const [fx1, fz1] = asset.footprint.max;
  const cx = (fx0 + fx1) / 2, cz = (fz0 + fz1) / 2, hx = (fx1 - fx0) / 2, hz = (fz1 - fz0) / 2;
  const { list, index, found } = boxes;
  const d = new Float64Array(3);
  let lit = 0, rays = 0, sky = 0;
  SAMPLE_OFFSETS.forEach(([ox, oz], p) => {
    const local: [number, number, number] = [cx + ox * SAMPLE_SPREAD * hx, SAMPLE_HEIGHT * height, cz + oz * SAMPLE_SPREAD * hz];
    const r = rotate(site.r, [local[0] * site.s, local[1] * site.s, local[2] * site.s]);
    const x = site.t[0] + r[0], z = site.t[2] + r[2];
    const y = Math.max(site.t[1] + r[1], fn.height(x, z) + SUN_BIAS);
    // The far boxes within the sun's reach (plus the spread) or the sky's, but the site's own.
    const n = index.query(x - SUN_REACH - SUN_SPREAD, x + SUN_REACH + SUN_SPREAD, z - SUN_REACH - SUN_SPREAD, z + SUN_REACH + SUN_SPREAD, found);
    const near: Box[] = [];
    for (let q = 0; q < n; q++) if (list[found[q]].entity !== site.entity) near.push(list[found[q]]);

    /* -- sun */
    for (let k = 0; k < SUN_RAYS; k++) {
      rays++;
      sunRay(k, hash4(site.entity, p, k, 5), hash4(site.entity, p, k, 6), d);
      const h = Math.hypot(d[0], d[2]);
      const ux = d[0] / h, uz = d[2] / h, tanE = d[1] / h;
      let open = true;
      for (let t = 0.25; t <= SUN_REACH && open; t += Math.max(0.25, 0.03 * t)) {
        if (fn.height(x + t * ux, z + t * uz) > y + t * tanE) open = false;
      }
      const tMax = SUN_REACH / h;
      for (const b of near) {
        if (!open) break;
        if (rayHitsBox(x, y, z, d[0], d[1], d[2], tMax, b.min[0], b.min[1], b.min[2], b.max[0], b.max[1], b.max[2])) open = false;
      }
      if (open) lit++;
    }

    /* -- sky: the bake's measure (bake.ts, the sky term of orm.r) at the point's height */
    let vis = 0;
    for (let dir = 0; dir < SKY_DIRECTIONS; dir++) {
      const c = Math.cos((2 * Math.PI * dir) / SKY_DIRECTIONS);
      const sn = Math.sin((2 * Math.PI * dir) / SKY_DIRECTIONS);
      let maxTan = 0;
      for (const dist of SKY_DISTANCES) maxTan = Math.max(maxTan, (fn.height(x + dist * c, z + dist * sn) - y) / dist);
      for (const b of near) {
        let t0 = -Infinity, t1 = Infinity;
        if (Math.abs(c) < 1e-12) { if (x < b.min[0] || x > b.max[0]) continue; } else {
          const ta = (b.min[0] - x) / c, tb = (b.max[0] - x) / c;
          t0 = Math.max(t0, Math.min(ta, tb)); t1 = Math.min(t1, Math.max(ta, tb));
        }
        if (Math.abs(sn) < 1e-12) { if (z < b.min[2] || z > b.max[2]) continue; } else {
          const ta = (b.min[2] - z) / sn, tb = (b.max[2] - z) / sn;
          t0 = Math.max(t0, Math.min(ta, tb)); t1 = Math.min(t1, Math.max(ta, tb));
        }
        if (t0 > t1 || t1 <= 0 || t0 > SKY_REACH) continue;
        let t: number;
        if (t0 > 0) t = (b.max[1] - y) / t0;
        else if (b.min[1] <= y) t = b.max[1] > y ? Infinity : 0;
        else t = (b.min[1] - y) / t1;
        if (t > maxTan) maxTan = t;
      }
      vis += maxTan === Infinity ? 0 : 1 - maxTan / Math.sqrt(1 + maxTan * maxTan);
    }
    sky += vis / SKY_DIRECTIONS;
  });
  return { sun: Math.round((255 * lit) / rays), sky: Math.round((255 * sky) / SAMPLE_OFFSETS.length) };
}

/** The light sample of one site of `asset` against the terrain and `boxes` (the far occluders), its own box excluded. */
export function placementLight(fn: WorldFn, boxes: readonly Box[], site: Site, asset: KitAsset): Light {
  return sample(fn, boxesOf(boxes), site, asset);
}

/** Writes every given site's light sample on it (`site.light`), omitted when it is the default (255, 255). */
export function lightSites(fn: WorldFn, boxes: readonly Box[], sites: readonly Site[], assets: ReadonlyMap<string, KitAsset>): void {
  const b = boxesOf(boxes);
  for (const site of sites) {
    const asset = assets.get(site.asset);
    if (asset === undefined) throw new Error(`lightSites: site ${site.entity} places ${site.asset}, which is not among the assets`);
    const l = sample(fn, b, site, asset);
    if (l.sun === 255 && l.sky === 255) delete site.light;
    else site.light = l;
  }
}
