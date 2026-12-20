/**
 * The street town of world revision 2 (phase 3, Task 3; plan P5) on the committed r2 recipe, with box
 * stand-ins of the kits' proportions: the world function outside the town is untouched, the paving follows
 * the square, the streets and the ring lane, and the plan meets P5's three properties (frontage, enclosure,
 * the sightline) with 40 to 60 buildings that share frontage.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { reservedEntityBase } from '@pof-std/engine-world';
import { describe, expect, it } from 'vitest';
import { polygonDistance, segmentDistSq, type Vec2 } from '../src/geometry2d.ts';
import { planLayout } from '../src/layout.ts';
import { parseRecipe, type Recipe } from '../src/recipe.ts';
import { gridPavedDistance, LANDMARK_SIDE, sideFrame } from '../src/townGrid.ts';
import { MAX_PROPS, PROP_OFFSET, TINT_PALETTE, planTown, type TownPlan } from '../src/townPlan.ts';
import { enclosure, frontage, sightline } from '../src/townProperties.ts';
import { createWorldFn, GROUND_MATERIALS } from '../src/worldFn.ts';
import { kitShapedAssets } from './kitShapedAssets.ts';

const load = (name: string): Recipe => {
  const r = parseRecipe(JSON.parse(readFileSync(fileURLToPath(new URL(`../recipes/${name}.json`, import.meta.url)), 'utf8')));
  if (!r.ok) throw new Error(`${name} does not parse`);
  return r.value;
};
const R2 = load('trial-1km-r2');
/** The same recipe without its town plan: revision 1's paved disc. */
const R2_NO_PLAN: Recipe = (() => {
  const { plan: _plan, ...town } = R2.town;
  return { ...R2, town };
})();
const ASSETS = kitShapedAssets();
const FLAGSTONE = GROUND_MATERIALS.indexOf('flagstone');
const [TX, TZ] = R2.town.centre;
const TR = R2.town.radius;
const inTown = (x: number, z: number): boolean => Math.hypot(x - TX, z - TZ) < TR;

describe('the world function with a town plan', () => {
  const fn = createWorldFn(R2);
  const base = createWorldFn(R2_NO_PLAN);
  const g = R2.grid;
  const L = g.cellsX * g.cellSize;

  it('leaves height identical everywhere and weights and roadMask identical outside the town radius', () => {
    const w1 = new Float32Array(GROUND_MATERIALS.length), w2 = new Float32Array(GROUND_MATERIALS.length);
    let outside = 0;
    for (let z = g.originZ + 1.3; z < g.originZ + L; z += 12.7) {
      for (let x = g.originX + 2.1; x < g.originX + L; x += 12.7) {
        expect(fn.height(x, z)).toBe(base.height(x, z));
        if (inTown(x, z)) continue;
        outside++;
        expect(fn.roadMask(x, z)).toBe(base.roadMask(x, z));
        expect(fn.weights(x, z, w1)).toEqual(base.weights(x, z, w2));
      }
    }
    // A ring just outside the radius, where a leak would show first.
    for (let i = 0; i < 720; i++) {
      const a = (i / 720) * 2 * Math.PI;
      const [x, z] = [TX + Math.cos(a) * (TR + 0.01), TZ + Math.sin(a) * (TR + 0.01)];
      expect(fn.height(x, z)).toBe(base.height(x, z));
      expect(fn.roadMask(x, z)).toBe(base.roadMask(x, z));
      expect(fn.weights(x, z, w1)).toEqual(base.weights(x, z, w2));
    }
    expect(outside).toBeGreaterThan(5000);
    for (let z = TZ - TR; z <= TZ + TR; z += 1.7) for (let x = TX - TR; x <= TX + TR; x += 1.7) expect(fn.height(x, z)).toBe(base.height(x, z));
  });

  it('keeps the road network and adds the streets, inside the town, as street-1..N', () => {
    const extra = fn.roads.slice(base.roads.length);
    expect(fn.roads.slice(0, base.roads.length)).toEqual(base.roads);
    expect(extra.map((r) => r.id)).toEqual(['street-1', 'street-2', 'street-3', 'street-4']);
    for (const r of extra) {
      expect(r.closed).toBe(false);
      for (const [x, z] of r.points) expect(inTown(x, z)).toBe(true);
    }
    expect(fn.town).toBeDefined();
    expect(base.town).toBeUndefined();
  });

  it('paves the square, the streets and the ring lane, and leaves the rest of the town as yards', () => {
    const grid = fn.town!;
    const w = new Float32Array(GROUND_MATERIALS.length);
    const paved: Vec2[] = [grid.centre, ...grid.streets.map((s): Vec2 => [(s.mouth[0] + s.end[0]) / 2, (s.mouth[1] + s.end[1]) / 2])];
    const loop = grid.loop;
    for (let i = 0; i < loop.length; i++) paved.push([(loop[i][0] + loop[(i + 1) % loop.length][0]) / 2, (loop[i][1] + loop[(i + 1) % loop.length][1]) / 2]);
    for (const [x, z] of paved) {
      expect(fn.roadMask(x, z), `${x}, ${z}`).toBe(1);
      expect(fn.weights(x, z, w)[FLAGSTONE], `${x}, ${z}`).toBeGreaterThan(0.95);
    }
    // Yards: town ground more than 2 m from any paving and from every road.
    let yards = 0;
    for (let z = TZ - TR; z <= TZ + TR; z += 3.1) {
      for (let x = TX - TR; x <= TX + TR; x += 3.1) {
        if (Math.hypot(x - TX, z - TZ) > 0.85 * TR) continue;
        if (gridPavedDistance(grid, x, z) < 2) continue;
        let near = false;
        for (let a = 0; a < 8 && !near; a++) near = fn.roadMask(x + 2 * Math.cos(a), z + 2 * Math.sin(a)) > 0;
        if (near || fn.roadMask(x, z) > 0) continue;
        yards++;
        expect(fn.weights(x, z, w)[FLAGSTONE], `${x}, ${z}`).toBe(0);
      }
    }
    expect(yards).toBeGreaterThan(500);
  });

  it('turns the square so street 1 runs from the middle of side 0 to the junction where the approach arrives', () => {
    const grid = fn.town!;
    const s1 = grid.streets[0];
    expect(s1.end).toEqual(grid.loop[grid.junction]);
    const mid = sideFrame(grid, 0);
    expect(s1.mouth[0]).toBeCloseTo(grid.centre[0] + mid.normal[0] * grid.half, 9);
    expect(s1.mouth[1]).toBeCloseTo(grid.centre[1] + mid.normal[1] * grid.half, 9);
    // Each other street leaves a different side.
    expect(new Set(grid.streets.map((s) => s.side)).size).toBe(4);
  });
});

/** The points of a footprint every 0.5 m (edges and inside). */
function footprintSamples(poly: Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  const [a, b, , d] = poly;
  const ux: Vec2 = [b[0] - a[0], b[1] - a[1]], uz: Vec2 = [d[0] - a[0], d[1] - a[1]];
  const nx = Math.ceil(Math.hypot(...ux) / 0.5), nz = Math.ceil(Math.hypot(...uz) / 0.5);
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) out.push([a[0] + (ux[0] * i) / nx + (uz[0] * j) / nz, a[1] + (ux[1] * i) / nx + (uz[1] * j) / nz]);
  return out;
}

describe('planTown on the r2 recipe', () => {
  const fn = createWorldFn(R2);
  const plan = planTown(R2, fn, ASSETS);
  const buildings = plan.lots;

  it('places 40 to 60 buildings (the landmark included), inside the town, none overlapping another or on a road', () => {
    expect(buildings.length).toBeGreaterThanOrEqual(R2.town.buildings[0]);
    expect(buildings.length).toBeLessThanOrEqual(R2.town.buildings[1]);
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      for (const [x, z] of b.poly) expect(inTown(x, z), `${b.asset} ${i}`).toBe(true);
      for (const [x, z] of footprintSamples(b.poly)) expect(fn.roadMask(x, z), `${b.asset} ${i} at ${x}, ${z}`).toBeLessThan(0.5);
      for (let j = 0; j < i; j++) expect(polygonDistance(b.poly, buildings[j].poly), `${i} and ${j}`).toBeGreaterThanOrEqual(0.3);
    }
  });

  it('meets frontage: every front within setbackMax of a street, the square or the lane, facing it', () => {
    expect(frontage(plan)).toEqual([]);
  });

  it('meets enclosure: at least enclosureMin of the square edge is built', () => {
    expect(enclosure(plan)).toBeGreaterThanOrEqual(R2.town.plan!.enclosureMin);
  });

  it('meets the sightline: from mill-approach at eye height to the landmark crosses no other building', () => {
    expect(sightline(plan)).toBeUndefined();
    // mill-approach is on the approach, well back from the square: at least as far out as the junction.
    const grid = plan.grid;
    const j = grid.loop[grid.junction];
    const d = Math.hypot(plan.millApproach[0] - TX, plan.millApproach[2] - TZ);
    expect(d).toBeGreaterThanOrEqual(Math.hypot(j[0] - TX, j[1] - TZ) - 0.01);
    expect(d).toBeLessThan(TR);
  });

  it('the property functions do fail on a town that breaks them', () => {
    const turned: TownPlan = { ...plan, lots: plan.lots.map((l, i) => (i === 3 ? { ...l, yaw: l.yaw + Math.PI / 2 } : l)) };
    expect(frontage(turned).length).toBe(1);
    // A lot pushed back, away from its street, by more than setbackMax.
    const back = (l: TownPlan['lots'][number]): TownPlan['lots'][number] => {
      const k = plan.setbackMax + 1;
      const d: Vec2 = [-Math.sin(l.yaw) * k, -Math.cos(l.yaw) * k];
      const move = ([x, z]: Vec2): Vec2 => [x + d[0], z + d[1]];
      return { ...l, at: move(l.at), poly: l.poly.map(move), front: [move(l.front[0]), move(l.front[1])] };
    };
    const pushed: TownPlan = { ...plan, lots: plan.lots.map((l, i) => (i === 3 ? back(l) : l)) };
    expect(frontage(pushed).length).toBe(1);
    const bare: TownPlan = { ...plan, lots: plan.lots.filter((l) => !l.frontage.startsWith('square')) };
    expect(enclosure(bare)).toBeLessThan(0.1);
    // A building moved onto the sight segment a fifth of the way from the eye (where the line is still low) blocks it.
    const [px, , pz] = plan.millApproach;
    const [tx, , tz] = plan.sightTarget;
    const mid: Vec2 = [px + (tx - px) * 0.2, pz + (tz - pz) * 0.2];
    const l = plan.lots[5];
    const moved = { ...l, at: mid, poly: l.poly.map(([x, z]): Vec2 => [x - l.at[0] + mid[0], z - l.at[1] + mid[1]]) };
    expect(sightline({ ...plan, lots: plan.lots.map((q, i) => (i === 5 ? moved : q)) })).toBe(5);
  });

  it('stands the landmark at scale on side 2, in the middle, facing street 1, as building 0', () => {
    const lm = buildings[0];
    expect(lm.landmark).toBe(true);
    expect(buildings.filter((b) => b.landmark).length).toBe(1);
    expect(lm.asset).toBe(R2.town.plan!.landmark.asset);
    expect(lm.scale).toBe(R2.town.plan!.landmark.scale);
    const f = sideFrame(plan.grid, LANDMARK_SIDE);
    const rel: Vec2 = [lm.at[0] - TX, lm.at[1] - TZ];
    expect(Math.abs(rel[0] * f.along[0] + rel[1] * f.along[1])).toBeLessThan(0.01);
    expect(rel[0] * f.normal[0] + rel[1] * f.normal[1]).toBeGreaterThan(plan.grid.half);
    // Facing street 1: its front direction is the square's n.
    expect(Math.sin(lm.yaw)).toBeCloseTo(plan.grid.n[0], 9);
    expect(Math.cos(lm.yaw)).toBeCloseTo(plan.grid.n[1], 9);
  });

  it('draws from every building asset, the landmark asset only for the landmark, with no run of three of one asset on a frontage', () => {
    const ids = new Set(ASSETS.filter((a) => a.kind === 'building').map((a) => a.id));
    expect(new Set(buildings.map((b) => b.asset))).toEqual(ids);
    expect(buildings.filter((b) => b.asset === R2.town.plan!.landmark.asset).length).toBe(1);
    for (let i = 2; i < buildings.length; i++) {
      const [a, b, c] = [buildings[i - 2], buildings[i - 1], buildings[i]];
      if (a.frontage === c.frontage && b.frontage === c.frontage) expect(a.asset === b.asset && b.asset === c.asset, `${i}`).toBe(false);
    }
  });

  it('keeps neighbours in a run of one frontage 0.3 to 1.5 m apart', () => {
    let pairs = 0;
    for (let i = 1; i < buildings.length; i++) {
      const [a, b] = [buildings[i - 1], buildings[i]];
      if (a.frontage !== b.frontage || a.run !== b.run) continue;
      pairs++;
      const gap = polygonDistance(a.poly, b.poly);
      expect(gap, `${i}`).toBeGreaterThanOrEqual(0.3 - 1e-9);
      expect(gap, `${i}`).toBeLessThanOrEqual(1.5 + 1e-9);
    }
    expect(pairs).toBeGreaterThan(buildings.length / 3);
  });

  it('tints every building from the palette of five to eight near-white colours, neighbours differing', () => {
    expect(TINT_PALETTE.length).toBeGreaterThanOrEqual(5);
    expect(TINT_PALETTE.length).toBeLessThanOrEqual(8);
    for (const c of TINT_PALETTE) {
      expect(c[3]).toBe(255);
      for (const v of c.slice(0, 3)) expect(v).toBeGreaterThanOrEqual(200);
    }
    const key = (c: readonly number[]): string => c.join(',');
    const palette = new Set(TINT_PALETTE.map(key));
    for (const b of buildings) expect(palette.has(key(b.tint))).toBe(true);
    for (let i = 0; i < buildings.length; i++) {
      for (let j = 0; j < i; j++) {
        if (polygonDistance(buildings[i].poly, buildings[j].poly) <= 2) expect(key(buildings[i].tint), `${i} and ${j}`).not.toBe(key(buildings[j].tint));
      }
    }
  });

  it('stands props at doors and corners, off every building, from the yard props', () => {
    expect(plan.props.length).toBeGreaterThan(8);
    expect(plan.props.length).toBeLessThanOrEqual(MAX_PROPS);
    for (const p of plan.props) {
      expect(['Bales', 'Bundled_cane']).toContain(p.asset);
      for (const b of buildings) expect(polygonDistance(p.poly, b.poly)).toBeGreaterThan(0);
      // Against a front: within 0.5 m of some building's front edge.
      const near = buildings.some((b) => p.poly.some(([x, z]) => Math.sqrt(segmentDistSq(x, z, b.front[0], b.front[1])) < 0.5));
      expect(near).toBe(true);
    }
    for (let i = 0; i < plan.props.length; i++) for (let j = 0; j < i; j++) expect(polygonDistance(plan.props[i].poly, plan.props[j].poly)).toBeGreaterThan(0.2);
  });

  it('is deterministic for a recipe', () => {
    expect(JSON.stringify(planTown(R2, createWorldFn(R2), ASSETS))).toBe(JSON.stringify(plan));
  });
});

describe('planLayout with a town plan', () => {
  const fn = createWorldFn(R2);
  const layout = planLayout(R2, fn, ASSETS);
  const base = reservedEntityBase(R2.grid);
  const plan = layout.town.plan!;

  it('makes the lots building sites (base + 64 n, the landmark first), with their tints and scales', () => {
    expect(layout.town.buildings.length).toBe(plan.lots.length);
    layout.town.buildings.forEach((s, n) => {
      const l = plan.lots[n];
      expect(s.entity).toBe(base + 64 * n);
      expect(s.asset).toBe(l.asset);
      expect(s.s).toBe(l.scale);
      expect(s.tint).toEqual(l.tint);
      expect(s.t[0]).toBe(l.at[0]);
      expect(s.t[2]).toBe(l.at[1]);
    });
  });

  it('never holds the interior in the landmark', () => {
    expect(layout.town.interiorOf).not.toBe(R2.town.plan!.landmark.asset);
    const first = layout.town.buildings.find((b) => b.asset === layout.town.interiorOf)!;
    expect(first.s).toBe(1);
  });

  it('gives props ids in their own range, after the rocks in the site list, with collision boxes over 1 m', () => {
    const props = layout.sites.filter((s) => s.entity >= base + PROP_OFFSET && s.entity < base + PROP_OFFSET + MAX_PROPS);
    expect(props.length).toBe(plan.props.length);
    expect(layout.sites.slice(-props.length)).toEqual(props);
    const ids = layout.sites.map((s) => s.entity);
    expect(new Set(ids).size).toBe(ids.length);
    const boxed = new Set([...layout.boxes.values()].flat().map((b) => b.entity));
    for (const p of props) expect(boxed.has(p.entity), p.asset).toBe(true);
  });

  it("scales the landmark's collision box", () => {
    const lm = layout.town.buildings[0];
    const box = [...layout.boxes.values()].flat().find((b) => b.entity === lm.entity)!;
    expect(box.max[1] - box.min[1]).toBeCloseTo(10.34 * 1.5, 6);
  });
});
