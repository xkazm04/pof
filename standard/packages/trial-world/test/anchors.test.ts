/**
 * The review set's anchors (phase 3, Task 3, ledger R6) and the street town's routes on the committed r2
 * recipe: every anchor of the review set resolves (sources `town`, `terrain`, `rocks`, `river` and `figure`), the town ones inside the town, each on
 * dry ground and off every building footprint; `town-orbit` becomes a walk through the streets.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BANK_RISE_MIN, anchorTeleports, bankRise, resolveAnchors, worldTeleports } from '../src/anchors.ts';
import { insideConvex, segmentDistSq, yawOf, type Vec2 } from '../src/geometry2d.ts';
import { buildInterior } from '../src/interior.ts';
import { planLayout } from '../src/layout.ts';
import { cellSelected, parseRecipe, selectedCells, type Recipe } from '../src/recipe.ts';
import { cellAt } from '@pof-std/engine-world';
import { createGateLog } from '@pof-std/engine-cook';
import { loadKits } from '../src/generate.ts';
import { DEFAULT_KITS_ROOT } from '../src/groundSets.ts';
import { ROUTE_SPEEDS, planRoutes } from '../src/routes.ts';
import { squareDistance } from '../src/townGrid.ts';
import { createWorldFn } from '../src/worldFn.ts';
import { kitShapedAssets } from './kitShapedAssets.ts';

const load = (name: string): Recipe => {
  const r = parseRecipe(JSON.parse(readFileSync(fileURLToPath(new URL(`../recipes/${name}.json`, import.meta.url)), 'utf8')));
  if (!r.ok) throw new Error(`${name} does not parse`);
  return r.value;
};
const REVIEW = JSON.parse(readFileSync(fileURLToPath(new URL('../../../trials/phase3/review-views.json', import.meta.url)), 'utf8')) as {
  anchors: Record<string, { source: string; pilot: boolean }>;
};
const R2 = load('trial-1km-r2');
const ASSETS = kitShapedAssets();
const [TX, TZ] = R2.town.centre;

function world(recipe: Recipe) {
  const fn = createWorldFn(recipe);
  const layout = planLayout(recipe, fn, ASSETS);
  const site = layout.town.buildings.find((b) => b.asset === layout.town.interiorOf)!;
  const interior = buildInterior(recipe, site, ASSETS);
  const plan = planRoutes(recipe, fn, layout, interior);
  return { fn, layout, interior, ...plan, anchors: resolveAnchors({ recipe, fn, layout, teleports: plan.teleports }) };
}

/**
 * Checks every pilot anchor of the review set that `which` keeps against pilot-r2's cells with a margin of 2 cells;
 * returns how many it checked. Every one must resolve. The cells are a list of blocks: their bounding rectangle would
 * hold more than 200.
 */
function pilotHolds(anchors: Map<string, { x: number; z: number }>, which: (id: string) => boolean): number {
  const pilot = load('pilot-r2');
  const pilotAnchors = Object.entries(REVIEW.anchors).filter(([id, a]) => a.pilot && which(id));
  let checked = 0;
  for (const [id, a] of pilotAnchors) {
    const p = anchors.get(id);
    expect(p, `${id} is not resolved`).toBeDefined();
    if (p === undefined) continue;
    const c = cellAt(pilot.grid, p.x, p.z)!;
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) expect(cellSelected(pilot, c.x + dx, c.z + dz), `${id} cell ${c.x + dx},${c.z + dz}`).toBe(true);
    checked++;
  }
  expect(Array.isArray(pilot.cells)).toBe(true);
  expect(selectedCells(pilot).length).toBeLessThan(200);
  return checked;
}

const angle = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
/** Distance from a point to a convex polygon; 0 inside. */
const pointPolygon = (p: Vec2, poly: Vec2[]): number => (insideConvex(p[0], p[1], poly) ? 0
  : Math.sqrt(Math.min(...poly.map((a, i) => segmentDistSq(p[0], p[1], a, poly[(i + 1) % poly.length])))));

describe('resolveAnchors on the r2 recipe', () => {
  const w = world(R2);
  const { fn, layout, anchors } = w;
  const plan = layout.town.plan!;
  const wanted = Object.entries(REVIEW.anchors).map(([id, a]) => ({ id, ...a }));

  it('resolves every anchor of the committed review set (town, terrain, rocks, river and figure) and no other', () => {
    expect(wanted.length).toBe(18);
    expect(new Set(wanted.map((a) => a.source))).toEqual(new Set(['town', 'terrain', 'rocks', 'river', 'figure']));
    for (const a of wanted) expect(anchors.has(a.id), a.id).toBe(true);
    expect(anchors.size).toBe(18);
  });

  it('finds a river bank in a world where no bank rises steeply: the steepest there is', () => {
    const r = { ...R2, seed: 2 };
    const v = world(r);
    const bank = v.anchors.get('river-bank-1');
    expect(bank, 'river-bank-1 of seed 2').toBeDefined();
    const river = v.fn.river;
    expect(Math.abs(river.across(bank!.x, bank!.z)) - river.waterHalfWidth).toBeCloseTo(1.5, 2);
    // No bank of this world rises enough, so it is the fallback that stands here, on a bank that does rise.
    const rise = bankRise(v.fn, bank!.x, bank!.z);
    expect(rise).toBeLessThan(BANK_RISE_MIN);
    expect(rise).toBeGreaterThan(0);
    expect([...v.anchors.keys()].sort()).toEqual([...anchors.keys()].sort());
  });

  it('stands river-bend-1 at a bend the ground has, also where the bridge is far from the middle of the world', () => {
    // From a bridge near a corner the river runs on past the stretch the height function bends; there it is straight.
    const v = world({ ...R2, bridge: { a: [380, 300], b: [420, 250] } });
    const river = v.fn.river;
    const bend = v.anchors.get('river-bend-1')!;
    const s = river.along(bend.x, bend.z);
    const c = river.centre(s);
    expect(Math.abs(river.across(c[0], c[1]))).toBeLessThan(0.5);
  });

  it('places the river anchors as their words say', () => {
    const river = fn.river;
    const W = river.waterHalfWidth;
    const townSide = Math.sign(river.across(TX, TZ));
    const dir = (yaw: number): Vec2 => [Math.sin(yaw), Math.cos(yaw)];
    // river-bank-1: on the town's bank, 1.5 m back from the water's edge, on a steep bank, facing across the river.
    const bank = anchors.get('river-bank-1')!;
    expect(Math.sign(river.across(bank.x, bank.z))).toBe(townSide);
    expect(Math.abs(river.across(bank.x, bank.z)) - W).toBeCloseTo(1.5, 2);
    expect(bank.y).toBeGreaterThan(fn.waterline);
    expect(bankRise(fn, bank.x, bank.z)).toBeGreaterThanOrEqual(BANK_RISE_MIN);
    const f = dir(bank.yaw);
    expect(Math.abs(river.across(bank.x + f[0] * 10, bank.z + f[1] * 10))).toBeLessThan(Math.abs(river.across(bank.x, bank.z)) - 9);
    // bridge-approach: on the road's centre line 12 m before the west end of the bridge, facing along it.
    const [a, b] = R2.bridge.a[0] <= R2.bridge.b[0] ? [R2.bridge.a, R2.bridge.b] : [R2.bridge.b, R2.bridge.a];
    const ap = anchors.get('bridge-approach')!;
    expect(Math.hypot(ap.x - a[0], ap.z - a[1])).toBeCloseTo(12, 6);
    expect(angle(ap.yaw, yawOf(b[0] - a[0], b[1] - a[1]))).toBeLessThan(1e-9);
    const road = fn.roads.find((r) => r.id === 'bridge')!;
    const onRoad = Math.min(...road.points.slice(1).map((q, i) => Math.sqrt(segmentDistSq(ap.x, ap.z, road.points[i], q))));
    expect(onRoad).toBeLessThan(1e-6);
    // river-bend-1: on the high bank (the bank top) on the outside of a bend, facing downstream (+ along the river).
    const bend = anchors.get('river-bend-1')!;
    expect(Math.abs(river.across(bend.x, bend.z))).toBeCloseTo(river.bankHalfWidth, 2);
    const s = river.along(bend.x, bend.z);
    const d = river.direction(s);
    expect(angle(bend.yaw, yawOf(d[0], d[1]))).toBeLessThan(0.15);
    // The outside of the bend: the centreline curves away from the anchor's side.
    const c0 = river.centre(s - 20), c1 = river.centre(s + 20), cm = river.centre(s);
    const chordMid: Vec2 = [(c0[0] + c1[0]) / 2, (c0[1] + c1[1]) / 2];
    const bulge: Vec2 = [cm[0] - chordMid[0], cm[1] - chordMid[1]];
    expect(bulge[0] * (bend.x - cm[0]) + bulge[1] * (bend.z - cm[1])).toBeGreaterThan(0);
  });

  it('places the rock anchors as their words say', () => {
    const siteOf = new Map(layout.sites.map((s) => [s.entity, s]));
    const dominants = layout.rocks!.clusters.map((c) => siteOf.get(c.entities[0])!);
    const sunYaw = yawOf(0.45, 0.55);
    // rock-cluster-1: at the foot of a dominant (beside it, within a few metres), facing within 75 degrees of sunward,
    // and no dominant on stony ground is nearer the town than its rock... is checked by the resolver's order; here the foot.
    const rc = anchors.get('rock-cluster-1')!;
    const near = dominants.map((d) => ({ d, k: Math.hypot(d.t[0] - rc.x, d.t[2] - rc.z) })).sort((p, q) => p.k - q.k)[0];
    expect(near.k).toBeLessThan(6);
    expect(angle(rc.yaw, sunYaw)).toBeLessThanOrEqual((75 * Math.PI) / 180 + 1e-9);
    const away = yawOf(rc.x - near.d.t[0], rc.z - near.d.t[2]);
    expect(angle(rc.yaw, away)).toBeLessThan(1e-6);
    // R28: a representative cluster, at least five rocks.
    const cluster = layout.rocks!.clusters.find((c) => c.entities[0] === near.d.entity)!;
    expect(cluster.entities.length).toBeGreaterThanOrEqual(5);
    // orbit-1: at a dominant at least 150 m from the town, facing down the sun's direction.
    const ob = anchors.get('orbit-1')!;
    const d = dominants.find((s) => s.t[0] === ob.x && s.t[2] === ob.z);
    expect(d).toBeDefined();
    expect(Math.hypot(ob.x - TX, ob.z - TZ)).toBeGreaterThanOrEqual(150);
    expect(angle(ob.yaw, yawOf(-0.45, -0.55))).toBeLessThan(1e-9);
  });

  it('puts the town anchors inside the town radius and every anchor on dry ground off every building footprint', () => {
    for (const a of wanted) {
      const p = anchors.get(a.id)!;
      if (a.source === 'town') expect(Math.hypot(p.x - TX, p.z - TZ), a.id).toBeLessThan(R2.town.radius);
      expect(p.y, a.id).toBe(fn.height(p.x, p.z));
      // river-bank-1 stands where its words put it, 1.5 m from the water's edge, on the bank's gentle foot: dry, but low.
      if (a.id === 'river-bank-1') expect(p.y, a.id).toBeGreaterThan(fn.waterline);
      else expect(p.y, a.id).toBeGreaterThanOrEqual(fn.waterline + 0.3);
      for (const l of plan.lots) expect(insideConvex(p.x, p.z, l.poly), `${a.id} in ${l.asset}`).toBe(false);
      for (const q of plan.props) expect(insideConvex(p.x, p.z, q.poly), `${a.id} in a prop`).toBe(false);
    }
  });

  it('places the town anchors as their words say', () => {
    const grid = plan.grid;
    const at = (id: string): Vec2 => [anchors.get(id)!.x, anchors.get(id)!.z];
    const yaw = (id: string): number => anchors.get(id)!.yaw;
    const lm = plan.lots[0];
    // square-centre: the centre, facing the landmark.
    expect(at('square-centre')).toEqual(grid.centre);
    expect(angle(yaw('square-centre'), yawOf(lm.at[0] - TX, lm.at[1] - TZ))).toBeLessThan(1e-9);
    // mill-approach: facing the landmark.
    const ma = at('mill-approach');
    expect(angle(yaw('mill-approach'), yawOf(plan.sightTarget[0] - ma[0], plan.sightTarget[2] - ma[1]))).toBeLessThan(1e-9);
    // street-corner-1: street 1's mouth, facing out along it; street-1-mid halfway, facing the square.
    const s1 = grid.streets[0];
    expect(at('street-corner-1')).toEqual(s1.mouth);
    expect(angle(yaw('street-corner-1'), yawOf(grid.n[0], grid.n[1]))).toBeLessThan(1e-9);
    const mid = at('street-1-mid');
    expect(mid[0]).toBeCloseTo((s1.mouth[0] + s1.end[0]) / 2, 9);
    expect(mid[1]).toBeCloseTo((s1.mouth[1] + s1.end[1]) / 2, 9);
    expect(angle(yaw('street-1-mid'), yawOf(-grid.n[0], -grid.n[1]))).toBeLessThan(1e-9);
    // storefront-1 and doorway-1: at the front of a market building and of a dwelling on a street, facing out.
    const store = plan.lots[plan.storefront], door = plan.lots[plan.doorway];
    expect(['Fruit_Market', 'Bakery', 'Tea_Inn']).toContain(store.asset);
    expect(['Cottage', 'Country_House']).toContain(door.asset);
    for (const [id, l] of [['storefront-1', store], ['doorway-1', door]] as const) {
      expect(l.frontage.startsWith('street-'), id).toBe(true);
      expect(angle(yaw(id), l.yaw), id).toBeLessThan(1e-9);
      expect(Math.sqrt(segmentDistSq(at(id)[0], at(id)[1], l.front[0], l.front[1])), id).toBeLessThan(0.3);
    }
    // ring-lane-1: on the ring lane's centreline, with a building fronting the lane on the sun's side within 8 m.
    const rl = at('ring-lane-1');
    expect(fn.roadMask(rl[0], rl[1])).toBe(1);
    expect(squareDistance(grid, rl[0], rl[1])).toBeGreaterThan(10);
    // ... beside the plan's frontage of lots that stand on the sun's side of the lane, at least two of them within 15 m.
    const sun: Vec2 = [0.45, 0.55]; // SUN_DIRECTION's x and z: toward the sun
    const across: Vec2 = [Math.cos(yaw('ring-lane-1')), -Math.sin(yaw('ring-lane-1'))]; // the lane's direction turned a quarter
    const beside = plan.lots.filter((l) => l.frontage === plan.ringLane.frontage);
    expect(beside.filter((l) => Math.hypot(l.at[0] - rl[0], l.at[1] - rl[1]) < 15).length).toBeGreaterThanOrEqual(2);
    const side = Math.sign((beside[0].at[0] - rl[0]) * across[0] + (beside[0].at[1] - rl[1]) * across[1]);
    expect(side * (across[0] * sun[0] + across[1] * sun[1])).toBeGreaterThan(0);
    for (const l of beside) expect(Math.sign((l.at[0] - rl[0]) * across[0] + (l.at[1] - rl[1]) * across[1]), l.asset).toBe(side);
    // room-threshold: at the front of the building that holds the room, facing out of its door.
    const room = layout.town.buildings.find((b) => b.asset === layout.town.interiorOf)!;
    const roomYaw = 2 * Math.atan2(room.r[1], room.r[3]);
    expect(angle(yaw('room-threshold'), roomYaw)).toBeLessThan(1e-9);
  });

  it('puts cliff-rim at the cliff-top teleport', () => {
    const cliff = w.teleports.find((t) => t.id === 'cliff-top')!;
    expect(anchors.get('cliff-rim')!.x).toBe(cliff.x);
    expect(anchors.get('cliff-rim')!.z).toBe(cliff.z);
  });

  it('places skyline-1 250 to 400 m from the town, facing the square, and level-transition-1 with 300 m of open view inside the grid', () => {
    const s = anchors.get('skyline-1')!;
    const d = Math.hypot(s.x - TX, s.z - TZ);
    expect(d).toBeGreaterThanOrEqual(250);
    expect(d).toBeLessThanOrEqual(400);
    expect(angle(s.yaw, yawOf(TX - s.x, TZ - s.z))).toBeLessThan(1e-9);
    const t = anchors.get('level-transition-1')!;
    const g = R2.grid;
    const end: Vec2 = [t.x + Math.sin(t.yaw) * 300, t.z + Math.cos(t.yaw) * 300];
    expect(end[0]).toBeGreaterThan(g.originX);
    expect(end[0]).toBeLessThan(g.originX + g.cellsX * g.cellSize);
    expect(end[1]).toBeGreaterThan(g.originZ);
    expect(end[1]).toBeLessThan(g.originZ + g.cellsZ * g.cellSize);
  });

  it('the pilot (pilot-r2) holds every pilot anchor but the rocks\' with a margin of 2 cells on every side (stand-ins)', () => {
    // The box stand-ins cannot reproduce the kit's rock layout (grounding reads the meshes' bottoms), so the rock anchors
    // are checked on the real kits below (POF_COOK_HEAVY=1). The figures' anchors are among those held here.
    expect(pilotHolds(anchors, (id) => REVIEW.anchors[id].source !== 'rocks')).toBe(Object.values(REVIEW.anchors).filter((a) => a.pilot && a.source !== 'rocks').length);
    expect(Object.entries(REVIEW.anchors).filter(([, a]) => a.pilot && a.source === 'figure').map(([id]) => id)).toEqual(['mannequin-square', 'mannequin-doorway']);
  });

  it('the pilot holds every pilot anchor resolved on the real kits (POF_COOK_HEAVY=1)', async (ctx) => {
    if (process.env.POF_COOK_HEAVY !== '1') ctx.skip('reads the showcase kits: set POF_COOK_HEAVY=1 to run it');
    const kit = await loadKits(DEFAULT_KITS_ROOT, createGateLog());
    const layoutK = planLayout(R2, fn, kit);
    const siteK = layoutK.town.buildings.find((b) => b.asset === layoutK.town.interiorOf)!;
    const routesK = planRoutes(R2, fn, layoutK, buildInterior(R2, siteK, kit));
    expect(pilotHolds(resolveAnchors({ recipe: R2, fn, layout: layoutK, teleports: routesK.teleports }), () => true)).toBe(Object.values(REVIEW.anchors).filter((q) => q.pilot).length);
  }, 120_000);

  it('is deterministic, and writes every anchor as a teleport with its id', () => {
    const again = world(R2).anchors;
    expect([...again]).toEqual([...anchors]);
    const tps = anchorTeleports(anchors);
    expect(tps.map((t) => t.id)).toEqual([...anchors.keys()]);
    for (const t of tps) expect(t).toEqual({ id: t.id, ...anchors.get(t.id)! });
    for (const t of tps) expect(w.teleports.map((q) => q.id)).not.toContain(t.id);
    // What generateWorld writes: the routes' five, then the anchors.
    expect(worldTeleports({ recipe: R2, fn, layout, teleports: w.teleports })).toEqual([...w.teleports, ...tps]);
  });

  it('resolves no town anchor for a recipe without a plan', () => {
    const { plan: _p, ...town } = R2.town;
    const { rocks: _r, water: _w, ...rest } = R2;
    const r1: Recipe = { ...rest, town };
    const fn1 = createWorldFn(r1);
    const layout1 = planLayout(r1, fn1, ASSETS);
    const a = resolveAnchors({ recipe: r1, fn: fn1, layout: layout1, teleports: [] });
    for (const id of a.keys()) expect(REVIEW.anchors[id].source).toBe('terrain');
    expect(a.has('rock-cluster-1')).toBe(false);
    // and generateWorld writes none of them into a world without a plan.
    const five = w.teleports.slice(0, 5);
    expect(worldTeleports({ recipe: r1, fn: fn1, layout: layout1, teleports: five })).toBe(five);
  });
});

describe('planRoutes in the street town', () => {
  const w = world(R2);
  const plan = w.layout.town.plan!;
  const route = (id: string) => w.routes.find((r) => r.id === id)!;

  it('makes town-orbit a closed walk at walking speed through street 1, around the square, out along another street and the ring lane', () => {
    const o = route('town-orbit');
    expect(o.speed).toBe(ROUTE_SPEEDS['town-walk']);
    expect(ROUTE_SPEEDS['town-walk']).toBe(1.5);
    expect(o.points[0]).toEqual(o.points[o.points.length - 1]);
    const pts = o.points as Vec2[];
    const grid = plan.grid;
    expect(pts[0]).toEqual(grid.streets[0].end);
    expect(pts[1]).toEqual(grid.streets[0].mouth);
    // Around the square: inside it, near each of its four corners.
    const inside = pts.filter(([x, z]) => squareDistance(grid, x, z) < 0);
    expect(inside.length).toBeGreaterThanOrEqual(4);
    // Out along another street, then on ring lane vertices.
    expect(grid.streets.slice(1).some((s) => pts.some((p) => p[0] === s.mouth[0] && p[1] === s.mouth[1]) && pts.some((p) => p[0] === s.end[0] && p[1] === s.end[1]))).toBe(true);
    expect(pts.filter((p) => grid.loop.some((v) => v[0] === p[0] && v[1] === p[1])).length).toBeGreaterThanOrEqual(3);
  });

  it('keeps both town routes at least 1 m from every building and on dry ground, every 0.5 m', () => {
    for (const id of ['town-orbit', 'town-approach']) {
      const pts = route(id).points as Vec2[];
      for (let i = 1; i < pts.length; i++) {
        const [a, b] = [pts[i - 1], pts[i]];
        const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5));
        for (let k = 0; k <= n; k++) {
          const p: Vec2 = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
          expect(w.fn.height(p[0], p[1]), id).toBeGreaterThanOrEqual(w.fn.waterline + 0.5);
          for (const l of plan.lots) expect(pointPolygon(p, l.poly), `${id} ${l.asset}`).toBeGreaterThanOrEqual(1);
        }
      }
    }
  });

  it('runs town-approach along the approach road and street 1 into the square', () => {
    const a = route('town-approach').points as Vec2[];
    expect(a.slice(-2)).toEqual([plan.grid.streets[0].mouth, plan.grid.centre]);
    expect(route('town-approach').speed).toBe(8);
    expect(w.spawn.x).toBe(a[0][0]);
  });

  it('puts the town-centre teleport on the square, looking down street 1', () => {
    const t = w.teleports.find((q) => q.id === 'town-centre')!;
    expect([t.x, t.z]).toEqual(plan.grid.centre);
    expect(angle(t.yaw, yawOf(plan.grid.n[0], plan.grid.n[1]))).toBeLessThan(1e-9);
  });
});
