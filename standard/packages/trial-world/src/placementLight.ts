/**
 * Placement light samples (world revision 2, plan P9 and P14, Task 5 ruling 7, ledger R27; a recipe with `water`): a
 * coarse sun and sky value for every placed site, for lit drawing to shade a placement the light map does not cover.
 *
 * The sample points (`samplePoints`): the centre and four points at 35 % of the footprint's half extents in each
 * direction, turned by the site's full rotation, scaled and moved, each at 60 % of the height the site stands above
 * the drawn ground there (its top, origin plus scaled asset height, over the ground: a sunk rock samples within what is
 * above the ground). Against the terrain (the world height) and every far-set box (`farTurnedOccluders`, turned with its
 * site) EXCEPT the site's own:
 * - `sun`: the share of the softened sun's rays (softSun.ts: the `SUN_RAYS` pattern per point, turned by a hash of
 *   the entity and the point) that reach the sun;
 * - `sky`: `skyAt`, the bake's `orm.r` measure (a horizon scan of `SKY_DIRECTIONS` directions at `SKY_DISTANCES` out to
 *   `SKY_REACH` over the terrain, each box's horizon from occluderIndex.ts `turnedHorizon`), averaged over the points.
 * Both as 0..255. `lightSites` writes them on the sites, leaving a site at the default (255, 255) without.
 */
import { SKY_DIRECTIONS, SKY_DISTANCES, SKY_REACH } from './bake.ts';
import { assetSize, type KitAsset } from './kits/kitTypes.ts';
import type { Site } from './layout.ts';
import { createOccluderIndex, rayHitsTurnedBox, turnedBounds, turnedHorizon, type OccluderIndex, type TurnedBox } from './occluderIndex.ts';
import { hash4, SUN_BIAS, SUN_RAYS, SUN_REACH, SUN_SPREAD, sunRay } from './softSun.ts';
import type { WorldFn } from './worldFn.ts';

/** The sample points' height, as a share of what the site stands above the ground, and their spread over the footprint. */
export const SAMPLE_HEIGHT = 0.6;
const SAMPLE_SPREAD = 0.35;
const SAMPLE_OFFSETS: readonly [number, number][] = [[0, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]];

type Light = { sun: number; sky: number };
type Ground = (x: number, z: number) => number;

/** v rotated by the unit quaternion q (x, y, z, w). */
function rotate(q: readonly number[], v: [number, number, number]): [number, number, number] {
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}

/** The site's sample points (see the header); `ground` is the drawn ground (default: level with the site's origin). */
export function samplePoints(site: Site, asset: KitAsset, ground: Ground = () => site.t[1]): [number, number, number][] {
  const height = assetSize(asset)[1];
  const [fx0, fz0] = asset.footprint.min;
  const [fx1, fz1] = asset.footprint.max;
  const cx = (fx0 + fx1) / 2, cz = (fz0 + fz1) / 2, hx = (fx1 - fx0) / 2, hz = (fz1 - fz0) / 2;
  const top = site.t[1] + height * site.s;
  return SAMPLE_OFFSETS.map(([ox, oz]) => {
    const r = rotate(site.r, [(cx + ox * SAMPLE_SPREAD * hx) * site.s, SAMPLE_HEIGHT * height * site.s, (cz + oz * SAMPLE_SPREAD * hz) * site.s]);
    const x = site.t[0] + r[0], z = site.t[2] + r[2];
    const g = ground(x, z);
    return [x, g + SAMPLE_HEIGHT * Math.max(0, top - g), z];
  });
}

/**
 * The share of the sky open at (x, y, z), 0..1: per direction the steepest horizon among the terrain at the bake's
 * distances and the boxes, as the bake's sky term (`orm.r`) measures it.
 */
export function skyAt(fn: WorldFn, boxes: readonly TurnedBox[], x: number, y: number, z: number): number {
  let vis = 0;
  for (let dir = 0; dir < SKY_DIRECTIONS; dir++) {
    const c = Math.cos((2 * Math.PI * dir) / SKY_DIRECTIONS);
    const sn = Math.sin((2 * Math.PI * dir) / SKY_DIRECTIONS);
    let maxTan = 0;
    for (const dist of SKY_DISTANCES) maxTan = Math.max(maxTan, (fn.height(x + dist * c, z + dist * sn) - y) / dist);
    for (const b of boxes) maxTan = Math.max(maxTan, turnedHorizon(x, z, y, c, sn, SKY_REACH, b));
    vis += maxTan === Infinity ? 0 : 1 - maxTan / Math.sqrt(1 + maxTan * maxTan);
  }
  return vis / SKY_DIRECTIONS;
}

/** The boxes and an index over their bounds, built once per call of lightSites (or per placementLight call). */
interface Boxes { list: readonly TurnedBox[]; index: OccluderIndex; found: Int32Array }
const boxesOf = (list: readonly TurnedBox[]): Boxes => ({ list, index: createOccluderIndex(list.map(turnedBounds), 16), found: new Int32Array(Math.max(1, list.length)) });

function sample(fn: WorldFn, boxes: Boxes, site: Site, asset: KitAsset, ground: Ground): Light {
  const { list, index, found } = boxes;
  const d = new Float64Array(3);
  let lit = 0, rays = 0, sky = 0;
  samplePoints(site, asset, ground).forEach(([x, y0, z], p) => {
    const y = Math.max(y0, fn.height(x, z) + SUN_BIAS);
    // The far boxes within the sun's reach (plus the spread) or the sky's, but the site's own.
    const R = SUN_REACH + SUN_SPREAD;
    const n = index.query(x - R, x + R, z - R, z + R, found);
    const near: TurnedBox[] = [];
    for (let q = 0; q < n; q++) if (list[found[q]].entity !== site.entity) near.push(list[found[q]]);

    /* -- sun */
    const turn = 2 * Math.PI * hash4(site.entity, p, 0, 5);
    for (let k = 0; k < SUN_RAYS; k++) {
      rays++;
      sunRay(k, turn, d);
      const h = Math.hypot(d[0], d[2]);
      const ux = d[0] / h, uz = d[2] / h, tanE = d[1] / h;
      let open = true;
      for (let t = 0.25; t <= SUN_REACH && open; t += Math.max(0.25, 0.03 * t)) {
        if (fn.height(x + t * ux, z + t * uz) > y + t * tanE) open = false;
      }
      const tMax = SUN_REACH / h;
      for (const b of near) {
        if (!open) break;
        if (rayHitsTurnedBox(x, y, z, d[0], d[1], d[2], tMax, b)) open = false;
      }
      if (open) lit++;
    }

    /* -- sky */
    sky += skyAt(fn, near, x, y, z);
  });
  return { sun: Math.round((255 * lit) / rays), sky: Math.round((255 * sky) / SAMPLE_OFFSETS.length) };
}

/**
 * The light sample of one site of `asset` against the terrain and `boxes` (the turned far occluders), its own box
 * excluded; `ground` is the drawn ground (default the world height).
 */
export function placementLight(fn: WorldFn, boxes: readonly TurnedBox[], site: Site, asset: KitAsset, ground: Ground = fn.height): Light {
  return sample(fn, boxesOf(boxes), site, asset, ground);
}

/** Writes every given site's light sample on it (`site.light`), omitted when it is the default (255, 255). */
export function lightSites(
  fn: WorldFn, boxes: readonly TurnedBox[], sites: readonly Site[], assets: ReadonlyMap<string, KitAsset>, ground: Ground = fn.height,
): void {
  const b = boxesOf(boxes);
  for (const site of sites) {
    const asset = assets.get(site.asset);
    if (asset === undefined) throw new Error(`lightSites: site ${site.entity} places ${site.asset}, which is not among the assets`);
    const l = sample(fn, b, site, asset, ground);
    if (l.sun === 255 && l.sky === 255) delete site.light;
    else site.light = l;
  }
}
