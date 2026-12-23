/**
 * `planLayout`: where the kit pieces go on the generated terrain. Depends only on the recipe (and its
 * seed), the world function made from it and the assets given.
 *
 * With a town plan (`recipe.town.plan`, world revision 2) the buildings and the town's props come from
 * `planTown` (townPlan.ts): lot n is building n (entity `reservedEntityBase + 64 n`, the landmark first, at its
 * scale), each with its tint; the interior's building is the plan's; prop k is entity `base + PROP_OFFSET + k`,
 * listed after the rocks, with a collision box when it is taller than 1 m. `town.plan` holds the plan,
 * `town.orbitRadius` is the recipe's (unused: `town-orbit` walks the streets) and there is no `cross`. The
 * bridge and the rocks are planned as without a plan. Without a plan, the rules below hold unchanged:
 *
 * - Buildings (`kind: 'building'`) on lots along the town's road loop, both sides, turned so the
 *   asset's local +z faces the road (that side holds the interior's doorway), footprints at least
 *   1 m apart and 1 m clear of every road surface (`roadMask < 0.5` over the footprint grown by 1 m),
 *   at least 2 m (and road-edge + 1 m) from the avenue `town-approach` drives through the centre and
 *   2 m from the `town-orbit` ring, all inside the town radius. Lots are packed greedily along the
 *   loop and on a lattice inside it, then thinned evenly to a seeded count within
 *   `recipe.town.buildings` (1..63). Building `n` is entity `reservedEntityBase + 64 n` (its
 *   interior's props follow it). When the town cannot hold its minimum that way, the avenue is tried
 *   towards each other loop vertex (nearest the opposite first), then without an avenue (the
 *   approach then keeps to the loop and does not enter the centre); then the same again with the
 *   orbit radius moved to the nearest value (0.25 m steps, 2 m to the town radius) that stays 2 m
 *   from every kept footprint. The 64 m miniature town ends there: no 3.6 m lot fits 1 m off any
 *   avenue through its centre and 1 m off its roads. `town.cross` (absent: no avenue) and
 *   `town.orbitRadius` say what was chosen.
 * - The bridge: the two `bridgeRole: 'abutment'` pieces at `recipe.bridge.a` and `.b`, local +x (the
 *   kit's bridge axis) pointing at each other, entities `base + 4096` and `+ 4097`; the mutation site
 *   `bridge` covers both abutments and the line between them and reserves `base + 4098`, 62 ids.
 * - Rocks (`kind: 'rock'`) from a seeded Poisson-disc set, each kept with probability equal to the
 *   stony ground weight (stone, granite, strata, sandstone), never on a road, in the town, below
 *   `waterline + 0.2` or in the bridge site; scale 0.7..1.4, random yaw, at most 24 per cell, entity
 *   `cellEntityId(grid, x, z, 1 + k)` in the rock's cell. With `recipe.rocks` (world revision 2) the rocks
 *   are clusters instead (rockClusters.ts): each grounded on the terrain with a full rotation (grounding.ts),
 *   the dominant marked `dominant: true`, listed cluster by cluster, dominant first; `rocks` says what was kept.
 * - A world-space collision box per building and per rock taller than 1 m, in every cell it overlaps. A
 *   grounded rock's box is `rockBox`: the bounds of its fully rotated mesh bounds, clipped at the ground.
 * - With `recipe.figure` (and a town plan) the mill worker's two figures (figures.ts) in `figures`: their segment sites
 *   are not in `sites` and take no box. Nothing else in the layout depends on them.
 */
import type { CellEntry, World } from '@pof-std/contracts';
import { cellAt, cellEntityId, cellIndex, reservedEntityBase } from '@pof-std/engine-world';
import { boundsOf, placedRect, polygonDistance, quatYaw, ringDistance, segmentPolygonDistance, yawOf, yawQuat, type Vec2 } from './geometry2d.ts';
import { assetSize, type KitAsset } from './kits/kitTypes.ts';
import { poissonDisc } from './poisson.ts';
import { MAX_BUILDINGS, type Recipe } from './recipe.ts';
import { rng } from './rng.ts';
import { placeRockClusters } from './rockClusters.ts';
import { townStreets } from './streets.ts';
import { PROP_OFFSET, planTown, type TownPlan } from './townPlan.ts';
import { GROUND_MATERIALS, type WorldFn } from './worldFn.ts';
import { planFigures, type Figure } from './figures.ts';

export interface Site {
  entity: number;
  asset: string;
  t: [number, number, number];
  /**
   * Quaternion (x, y, z, w). Every site turns about +Y only, except a grounded rock of a revision 2 world
   * (`dominant` present), whose rotation also tilts it onto the ground (`quatYaw` refuses such a rotation), and a
   * figure's segment (figures.ts), posed in full.
   */
  r: [number, number, number, number];
  s: number;
  cell: { x: number; z: number };
  /** RGBA 0..255 the base colour is multiplied by (the street town's buildings); absent: white. */
  tint?: [number, number, number, number];
  /** A rock of a revision 2 world: true for its cluster's dominant, false for the others; absent on every other site. */
  dominant?: boolean;
  /** The light sample (placementLight.ts, a recipe with `water`), 0..255; absent: the default, 255 and 255. */
  light?: { sun: number; sky: number };
}

export type Box = CellEntry['sim']['boxes'][number];

export interface Layout {
  /** Buildings, then the two abutments, then rocks, then (with a town plan) the town's props. */
  sites: Site[];
  /**
   * `interiorOf` is the asset of the first building in `buildings` that holds the interior; `cross` the
   * loop vertex the avenue runs on to (`townStreets(recipe, fn, cross)`), absent when the town has no
   * room for an avenue; `orbitRadius` the `town-orbit` radius the lots were kept clear of; `plan` the street town,
   * present exactly when the recipe has a town plan.
   */
  town: { buildings: Site[]; interiorOf: string; cross?: number; orbitRadius: number; plan?: TownPlan };
  bridge: World['mutationSites'][number];
  boxes: Map<number /* cellIndex */, Box[]>;
  /**
   * Present exactly when the recipe has `rocks`: every kept cluster's rock entities (the dominant first), their
   * radii (half the mean footprint side, scaled: what the planner spaced them by) and its centre; the rocks
   * refused by the burial rule or dropped with them, and the clusters dropped whole.
   */
  rocks?: { clusters: { centre: Vec2; entities: number[]; radii: number[] }[]; refused: number; dropped: number; droppedClusters: { refused: number; cap: number } };
  /**
   * Present exactly when the recipe has `figure` (and a town plan): the mill worker's two figures (figures.ts). Their
   * sites are not in `sites` (they are no kit pieces and take no collision box); `figureSites` lists them.
   */
  figures?: Figure[];
}

export const BUILDING_STRIDE = 64;
export const ABUTMENT_OFFSET = 4096;
export const BRIDGE_SPAN_OFFSET = 4098;
export const BRIDGE_SPAN_COUNT = 62;
export const ROCKS_PER_CELL = 24;
const ROCK_SPACING = 4;
const STREET_CLEAR = 2;
const MIN_ORBIT = 2;
const STONY = (['granite', 'stone', 'sandstone', 'strata'] as const).map((m) => GROUND_MATERIALS.indexOf(m));

const pick = <T>(list: readonly T[], r: number): T => list[Math.min(list.length - 1, Math.floor(r * list.length))];

/** The distance from a road centreline at which `roadMask` falls below 0.5, probed off the loop. */
function roadEdge(fn: WorldFn, loop: Vec2[]): number {
  const [a, b] = [loop[0], loop[1]];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const m: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const n: Vec2 = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
  let d = 0;
  while (d < 50 && fn.roadMask(m[0] + n[0] * d, m[1] + n[1] * d) >= 0.5) d += 0.05;
  return d;
}

/** Whether `roadMask` stays below 0.5 over the footprint grown by `pad`, sampled every 0.5 m. */
function clearOfRoads(fn: WorldFn, a: KitAsset, at: Vec2, yaw: number, pad: number): boolean {
  const [x0, z0] = a.footprint.min;
  const [x1, z1] = a.footprint.max;
  const nx = Math.max(1, Math.ceil((x1 - x0 + 2 * pad) / 0.5));
  const nz = Math.max(1, Math.ceil((z1 - z0 + 2 * pad) / 0.5));
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const lx = x0 - pad + ((x1 - x0 + 2 * pad) * i) / nx;
      const lz = z0 - pad + ((z1 - z0 + 2 * pad) * j) / nz;
      const [p] = placedRect([lx, lz], [lx, lz], at, yaw);
      if (fn.roadMask(p[0], p[1]) >= 0.5) return false;
    }
  }
  return true;
}

interface Lot { asset: KitAsset; at: Vec2; yaw: number; poly: Vec2[] }

function planBuildings(recipe: Recipe, fn: WorldFn, buildings: KitAsset[]): { lots: Lot[]; cross: number | undefined; orbitRadius: number } {
  const streets = townStreets(recipe, fn);
  const { centre, loop, junction } = streets;
  const R = recipe.town.radius;
  const edge = roadEdge(fn, loop);
  const step = Math.max(0.5, R / 45);
  const roadSegs: [Vec2, Vec2][] = fn.roads.flatMap((road) => {
    const p = road.points;
    const n = road.closed ? p.length : p.length - 1;
    return Array.from({ length: n }, (_, i): [Vec2, Vec2] => [p[i], p[(i + 1) % p.length]]);
  });
  const nearestRoad = (x: number, z: number): Vec2 => {
    let best: Vec2 = [x, z + 1];
    let bd = Infinity;
    for (const [a, b] of roadSegs) {
      const vx = b[0] - a[0], vz = b[1] - a[1];
      const l2 = vx * vx + vz * vz;
      const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - a[0]) * vx + (z - a[1]) * vz) / l2)) : 0;
      const p: Vec2 = [a[0] + vx * t, a[1] + vz * t];
      const d = (p[0] - x) ** 2 + (p[1] - z) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  };

  // Candidate lots: along the loop on both sides, then a lattice over the town facing the nearest road.
  type Cand = { at: (a: KitAsset) => Vec2; yaw: number; key: number };
  const cands: Cand[] = [];
  const order = rng(recipe.seed, 201);
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i], b = loop[(i + 1) % loop.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const tx = (b[0] - a[0]) / len, tz = (b[1] - a[1]) / len;
    for (let s = 0; s < len; s += step) {
      const p: Vec2 = [a[0] + tx * s, a[1] + tz * s];
      for (const side of [1, -1]) {
        const nx = tz * side, nz = -tx * side;
        const key = order();
        cands.push({
          at: (as) => {
            const back = edge + 1.3 + (as.footprint.max[1] - as.footprint.min[1]) / 2;
            return [p[0] + nx * back, p[1] + nz * back];
          },
          yaw: yawOf(-nx, -nz),
          key,
        });
      }
    }
  }
  const lattice = Math.max(0.5, R / 20);
  for (let z = centre[1] - R; z <= centre[1] + R; z += lattice) {
    for (let x = centre[0] - R; x <= centre[0] + R; x += lattice) {
      if (Math.hypot(x - centre[0], z - centre[1]) > R) continue;
      const q = nearestRoad(x, z);
      const key = order();
      cands.push({ at: () => [x, z], yaw: yawOf(q[0] - x, q[1] - z), key });
    }
  }

  const avenueClear = Math.max(edge + 1, STREET_CLEAR);
  const pack = (avenue: Vec2[] | undefined, ring: number | undefined): Lot[] => {
    const placed: Lot[] = [];
    for (const c of cands) {
      const choice = rng(recipe.seed, 202, Math.floor(c.key * 4294967296));
      const tryOrder = buildings.map((as) => ({ as, k: choice() })).sort((u, v) => u.k - v.k);
      for (const { as } of tryOrder) {
        const at = c.at(as);
        const poly = placedRect(as.footprint.min, as.footprint.max, at, c.yaw);
        if (poly.some(([x, z]) => Math.hypot(x - centre[0], z - centre[1]) > R)) continue;
        if (placed.some((o) => polygonDistance(o.poly, poly) < 1)) continue;
        if (avenue !== undefined && avenueDistance(poly, avenue) < avenueClear) continue;
        if (ring !== undefined && ringDistance(poly, centre, ring) < STREET_CLEAR) continue;
        if (!clearOfRoads(fn, as, at, c.yaw, 1)) continue;
        placed.push({ asset: as, at, yaw: c.yaw, poly });
        break;
      }
    }
    return placed;
  };
  const [min, max] = recipe.town.buildings;
  const draw = rng(recipe.seed, 203)();
  const thin = (placed: Lot[]): Lot[] => {
    const target = Math.min(placed.length, min + Math.floor(draw * (max - min + 1)));
    const keep = new Set<number>();
    for (let i = 0; i < target; i++) keep.add(Math.floor((i * placed.length) / target));
    return placed.filter((_, i) => keep.has(i));
  };
  // Avenue vertices: the opposite one first, then outward from it.
  const n = loop.length;
  const crosses: number[] = [];
  for (let d = 0; d <= n / 2; d++) {
    for (const off of [Math.floor(n / 2) - d, Math.floor(n / 2) + d]) {
      const c = (junction + off) % n;
      if (off > 0 && off < n && !crosses.includes(c)) crosses.push(c);
    }
  }
  const orbit = recipe.routes.orbitRadius;
  let most = 0;
  // Orbit radii nearest the recipe's first, 0.25 m apart, between MIN_ORBIT and the town radius.
  const radii: number[] = [orbit];
  for (let k = 1; k * 0.25 <= R; k++) for (const r of [orbit - k * 0.25, orbit + k * 0.25]) if (r >= MIN_ORBIT && r <= R) radii.push(r);
  // An avenue towards each vertex (undefined last: no avenue, the approach keeps to the loop), first
  // with the recipe's orbit, then with the orbit moved to the nearest radius clear of the lots.
  const options: (number | undefined)[] = [...crosses, undefined];
  for (const cross of options) {
    const placed = pack(cross === undefined ? undefined : townStreets(recipe, fn, cross).avenue, orbit);
    most = Math.max(most, placed.length);
    if (placed.length >= min) return { lots: thin(placed), cross, orbitRadius: orbit };
  }
  for (const cross of options) {
    const placed = pack(cross === undefined ? undefined : townStreets(recipe, fn, cross).avenue, undefined);
    if (placed.length < min) continue;
    const lots = thin(placed);
    const r = radii.find((q) => lots.every((l) => ringDistance(l.poly, centre, q) >= STREET_CLEAR));
    if (r !== undefined) return { lots, cross, orbitRadius: r };
  }
  throw new Error(`planLayout: only ${most} building lots fit in the town (radius ${R}) clear of its streets and the orbit, at least ${min} are needed`);
}

/** The distance from a polygon to the avenue polyline. */
function avenueDistance(poly: Vec2[], avenue: Vec2[]): number {
  let d = Infinity;
  for (let i = 1; i < avenue.length; i++) d = Math.min(d, segmentPolygonDistance(avenue[i - 1], avenue[i], poly));
  return d;
}

export function planLayout(recipe: Recipe, fn: WorldFn, assets: KitAsset[]): Layout {
  const g = recipe.grid;
  const base = reservedEntityBase(g);
  const byId = new Map(assets.map((a) => [a.id, a]));
  const buildingAssets = assets.filter((a) => a.kind === 'building');
  const rockAssets = assets.filter((a) => a.kind === 'rock');
  const abutments = assets.filter((a) => a.kind === 'bridge' && a.bridgeRole === 'abutment');
  if (buildingAssets.length === 0) throw new Error('planLayout: no building assets were given');
  if (rockAssets.length === 0) throw new Error('planLayout: no rock assets were given');
  if (abutments.length === 0) throw new Error('planLayout: no bridge abutment asset was given');

  const siteAt = (entity: number, asset: string, x: number, z: number, yaw: number, s: number): Site => {
    const cell = cellAt(g, x, z);
    if (cell === undefined) throw new Error(`planLayout: ${asset} at ${x}, ${z} is outside the grid`);
    return { entity, asset, t: [x, fn.height(x, z), z], r: yawQuat(yaw), s, cell };
  };

  /* -- buildings */
  const [bmin, bmax] = recipe.town.buildings;
  if (!(Number.isInteger(bmin) && Number.isInteger(bmax) && bmin >= 1 && bmax <= MAX_BUILDINGS && bmin <= bmax)) {
    throw new Error(`planLayout: town.buildings ${bmin}..${bmax} is outside 1..${MAX_BUILDINGS} (building 64 would take the abutments' ids)`);
  }
  let buildings: Site[];
  let town: Layout['town'];
  const townProps: Site[] = [];
  if (recipe.town.plan !== undefined) {
    const plan = planTown(recipe, fn, assets);
    buildings = plan.lots.map((l, n) => ({ ...siteAt(base + BUILDING_STRIDE * n, l.asset, l.at[0], l.at[1], l.yaw, l.scale), tint: l.tint }));
    town = { buildings, interiorOf: plan.lots[plan.interior].asset, orbitRadius: recipe.routes.orbitRadius, plan };
    plan.props.forEach((p, k) => townProps.push(siteAt(base + PROP_OFFSET + k, p.asset, p.at[0], p.at[1], p.yaw, 1)));
  } else {
    const { lots, cross, orbitRadius } = planBuildings(recipe, fn, buildingAssets);
    buildings = lots.map((l, n) => siteAt(base + BUILDING_STRIDE * n, l.asset.id, l.at[0], l.at[1], l.yaw, 1));
    const shorter = (a: KitAsset): number => Math.min(a.footprint.max[0] - a.footprint.min[0], a.footprint.max[1] - a.footprint.min[1]);
    const area = (a: KitAsset): number => (a.footprint.max[0] - a.footprint.min[0]) * (a.footprint.max[1] - a.footprint.min[1]);
    const roomy = lots.find((l) => shorter(l.asset) >= 5);
    const interiorOf = (roomy ?? lots.reduce((best, l) => (area(l.asset) > area(best.asset) ? l : best), lots[0])).asset.id;
    town = { buildings, interiorOf, ...(cross === undefined ? {} : { cross }), orbitRadius };
  }

  /* -- the bridge */
  const [a, b] = [recipe.bridge.a, recipe.bridge.b];
  const abut = abutments[0];
  const abutSites = [
    siteAt(base + ABUTMENT_OFFSET, abut.id, a[0], a[1], Math.atan2(-(b[1] - a[1]), b[0] - a[0]), 1),
    siteAt(base + ABUTMENT_OFFSET + 1, abut.id, b[0], b[1], Math.atan2(-(a[1] - b[1]), a[0] - b[0]), 1),
  ];
  const corners = abutSites.flatMap((s) => placedRect(abut.footprint.min, abut.footprint.max, [s.t[0], s.t[2]], quatYaw(s.r)));
  const [bx0, bz0, bx1, bz1] = boundsOf([...corners, [a[0], a[1]], [b[0], b[1]]]);
  const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let lowest = Infinity;
  for (let i = 0, n = Math.ceil(span); i <= n; i++) lowest = Math.min(lowest, fn.height(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n));
  const deck = Math.max(abutSites[0].t[1], abutSites[1].t[1]);
  const abutHeight = assetSize(abut)[1];
  const bridge: Layout['bridge'] = {
    id: 'bridge',
    kind: 'bridge',
    min: [bx0 - 1, Math.min(lowest, fn.waterline) - 1, bz0 - 1],
    max: [bx1 + 1, deck + 2 * abutHeight, bz1 + 1],
    firstEntity: base + BRIDGE_SPAN_OFFSET,
    entityCount: BRIDGE_SPAN_COUNT,
  };
  const inBridge = (x: number, z: number): boolean => x >= bridge.min[0] && x <= bridge.max[0] && z >= bridge.min[2] && z <= bridge.max[2];

  /* -- rocks */
  const rocks: Site[] = [];
  const rockBoxes = new Map<number /* entity */, Box>();
  let rockInfo: Layout['rocks'];
  if (recipe.rocks !== undefined) {
    const built = (x: number, z: number): boolean => fn.townMask(x, z) > 0 || fn.roadMask(x, z) > 0.5 || inBridge(x, z);
    const excluded = (x: number, z: number): boolean => built(x, z) || fn.height(x, z) < fn.waterline + 0.2;
    const placed = placeRockClusters(recipe, fn, rockAssets, excluded, built);
    for (const c of placed.clusters) {
      for (const p of c.rocks) {
        rocks.push({ entity: p.entity, asset: p.asset, t: p.t, r: p.r, s: p.s, cell: p.cell, dominant: p.dominant });
        if (p.height > 1) rockBoxes.set(p.entity, { min: p.box.min, max: p.box.max, entity: p.entity });
      }
    }
    rockInfo = { clusters: placed.clusters.map((c) => ({ centre: c.centre, entities: c.rocks.map((p) => p.entity), radii: c.rocks.map((p) => p.radius) })), refused: placed.refused, dropped: placed.dropped, droppedClusters: placed.droppedClusters };
  } else {
    const L = g.cellsX * g.cellSize;
    const rand = rng(recipe.seed, 210);
    const points = poissonDisc(g.originX, g.originZ, g.originX + L, g.originZ + g.cellsZ * g.cellSize, ROCK_SPACING, rand);
    const perCell = new Map<number, number>();
    const w = new Float32Array(GROUND_MATERIALS.length);
    for (const [x, z] of points) {
      const keep = rand(), which = rand(), scale = 0.7 + 0.7 * rand(), yaw = (rand() * 2 - 1) * Math.PI;
      if (fn.townMask(x, z) > 0 || fn.roadMask(x, z) > 0.5 || inBridge(x, z)) continue;
      if (fn.height(x, z) < fn.waterline + 0.2) continue;
      fn.weights(x, z, w);
      const stony = STONY.reduce((sum, m) => sum + w[m], 0);
      if (keep >= stony) continue;
      const cell = cellAt(g, x, z);
      if (cell === undefined) continue;
      const ci = cellIndex(g, cell.x, cell.z);
      const k = perCell.get(ci) ?? 0;
      if (k >= ROCKS_PER_CELL) continue;
      perCell.set(ci, k + 1);
      rocks.push(siteAt(cellEntityId(g, cell.x, cell.z, 1 + k), pick(rockAssets, which).id, x, z, yaw, scale));
    }
  }

  /* -- collision boxes */
  const boxes = new Map<number, Box[]>();
  const addBox = (site: Site): void => {
    const asset = byId.get(site.asset);
    if (asset === undefined) return;
    let box: Box;
    if (site.dominant !== undefined) {
      const b = rockBoxes.get(site.entity);
      if (b === undefined) return;
      box = b;
    } else {
      const h = assetSize(asset)[1] * site.s;
      if ((asset.kind === 'rock' || asset.kind === 'furniture') && h <= 1) return;
      const poly = placedRect(asset.footprint.min, asset.footprint.max, [site.t[0], site.t[2]], quatYaw(site.r), site.s);
      const [x0, z0, x1, z1] = boundsOf(poly);
      box = { min: [x0, site.t[1], z0], max: [x1, site.t[1] + h, z1], entity: site.entity };
    }
    const [x0, , z0] = box.min;
    const [x1, , z1] = box.max;
    const cx0 = Math.max(0, Math.floor((x0 - g.originX) / g.cellSize));
    const cz0 = Math.max(0, Math.floor((z0 - g.originZ) / g.cellSize));
    const cx1 = Math.min(g.cellsX - 1, Math.ceil((x1 - g.originX) / g.cellSize) - 1);
    const cz1 = Math.min(g.cellsZ - 1, Math.ceil((z1 - g.originZ) / g.cellSize) - 1);
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const ci = cellIndex(g, cx, cz);
        const list = boxes.get(ci) ?? [];
        list.push(box);
        boxes.set(ci, list);
      }
    }
  };
  for (const s of buildings) addBox(s);
  for (const s of rocks) addBox(s);
  for (const s of townProps) addBox(s);

  const layout: Layout = { sites: [...buildings, ...abutSites, ...rocks, ...townProps], town, bridge, boxes };
  if (rockInfo !== undefined) layout.rocks = rockInfo;
  const figures = planFigures(recipe, fn, town.plan);
  if (figures !== undefined) layout.figures = figures;
  return layout;
}

