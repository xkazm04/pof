/**
 * The mill worker in the world (phase 3, Task 11 rulings 1, 5 and 6) on the committed r2 recipe with stand-ins of the
 * kits' proportions: the figure exists only when the recipe asks; each figure's segments and sack are ordinary sites
 * with reserved entity ids, scale 1, detail only and without a collision box; `mannequin-square` stands on the square
 * clear of the sightline in the stand pose and `mannequin-doorway` beside doorway-1 in the carry pose without blocking
 * the door; both resolve as anchors where the figure stands, facing the way it faces.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { rotateByQuat } from '@pof-std/engine-cook';
import { reservedEntityBase } from '@pof-std/engine-world';
import { describe, expect, it } from 'vitest';
import { resolveAnchors } from '../src/anchors.ts';
import { farSet, farTurnedOccluders, SHARD_TERRAIN_OFFSET } from '../src/cookShard.ts';
import { FIGURE_OFFSET, FIGURE_STRIDE, MAX_FIGURES, figureAssetId, figureKitAssets, figureSites, planFigures } from '../src/figures.ts';
import { rockGround } from '../src/grounding.ts';
import { insideConvex, segmentDistSq, yawOf, type Vec2 } from '../src/geometry2d.ts';
import { ABUTMENT_OFFSET, BRIDGE_SPAN_COUNT, BRIDGE_SPAN_OFFSET, planLayout, type Layout } from '../src/layout.ts';
import { createGateLog } from '@pof-std/engine-cook';
import { loadKits } from '../src/generate.ts';
import { DEFAULT_KITS_ROOT } from '../src/groundSets.ts';
import { SEGMENTS, mannequin } from '../src/mannequin.ts';
import { quatMul, posedSegments } from '../src/mannequinPoses.ts';
import { lightSites } from '../src/placementLight.ts';
import { parseRecipe, type Recipe } from '../src/recipe.ts';
import { planRoutes } from '../src/routes.ts';
import { buildInterior } from '../src/interior.ts';
import { MAX_PROPS, PROP_OFFSET } from '../src/townPlan.ts';
import { WATER_FALLBACK_OFFSET } from '../src/water.ts';
import { createWorldFn } from '../src/worldFn.ts';
import { kitShapedAssets } from './kitShapedAssets.ts';

const load = (name: string): Recipe => {
  const r = parseRecipe(JSON.parse(readFileSync(fileURLToPath(new URL(`../recipes/${name}.json`, import.meta.url)), 'utf8')));
  if (!r.ok) throw new Error(`${name} does not parse`);
  return r.value;
};
const R2 = load('trial-1km-r2');
const ASSETS = kitShapedAssets();
const angle = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
/** The costumes the committed r2 recipe names: the square's figure's, then the doorway's. */
const COSTUMES = [R2.figure!.costume, R2.figure!.doorwayCostume ?? R2.figure!.costume];
const ASSETS_FIG = new Map(figureKitAssets([...new Set(COSTUMES)]).map((a) => [a.id, a]));

describe('the recipe\'s figure block', () => {
  it('is in the two r2 recipes, the square\'s figure in miller-linen and the doorway\'s in miller-indigo, and not in the control world\'s', () => {
    expect(R2.figure).toEqual({ costume: 'miller-linen', doorwayCostume: 'miller-indigo' });
    expect(load('pilot-r2').figure).toEqual(R2.figure);
    expect(load('trial-1km').figure).toBeUndefined();
  });

  it('refuses a figure without a town plan and a costume that is not a slug', () => {
    const { plan: _p, ...town } = R2.town;
    const noPlan = parseRecipe({ ...R2, town });
    expect(noPlan.ok).toBe(false);
    if (!noPlan.ok) expect(noPlan.issues.map((i) => i.path)).toContain('figure');
    expect(parseRecipe({ ...R2, figure: { costume: 'Not A Slug' } }).ok).toBe(false);
    expect(parseRecipe({ ...R2, figure: { costume: 'placeholder', doorwayCostume: 'variant-1' } }).ok).toBe(true);
    expect(parseRecipe({ ...R2, figure: { costume: 'placeholder', extra: 1 } }).ok).toBe(false);
  });
});

/** mannequin-doorway beside doorway-1: in front of the wall, the door's opening clear, the sack on the side away from it. */
function checkDoorway(layout: Layout): void {
  const plan = layout.town.plan!;
  const doorway = layout.figures![1];
  const l = plan.lots[plan.doorway];
  const out: Vec2 = [Math.sin(l.yaw), Math.cos(l.yaw)];
  const along: Vec2 = [Math.cos(l.yaw), -Math.sin(l.yaw)];
  const door: Vec2 = [(l.front[0][0] + l.front[1][0]) / 2, (l.front[0][1] + l.front[1][1]) / 2];
  const rel: Vec2 = [doorway.at[0] - door[0], doorway.at[1] - door[1]];
  const ahead = rel[0] * out[0] + rel[1] * out[1], side = rel[0] * along[0] + rel[1] * along[1];
  expect(ahead).toBeGreaterThan(0.5);
  expect(ahead).toBeLessThan(1.2);
  expect(Math.abs(side)).toBeGreaterThan(1);
  expect(Math.abs(side)).toBeLessThan(2);
  expect(angle(doorway.yaw, l.yaw)).toBeLessThan(1e-9);
  // Every vertex of the posed figure is out of the building and off the door's opening (0.5 m each side of its middle).
  for (const s of doorway.sites) {
    const seg = ASSETS_FIG.get(s.asset)!;
    const P = seg.mesh.primitives[0].positions;
    for (let i = 0; i < P.length; i += 3) {
      const p = rotateByQuat(s.r, P[i], P[i + 1], P[i + 2]);
      const x = s.t[0] + p[0], z = s.t[2] + p[2];
      expect(insideConvex(x, z, l.poly), s.asset).toBe(false);
      const lat = Math.abs((x - door[0]) * along[0] + (z - door[1]) * along[1]);
      expect(lat, s.asset).toBeGreaterThan(0.6);
    }
  }
  // The sack is on the far side from the door.
  const sack = doorway.sites[SEGMENTS.indexOf('sack')];
  const sackSide = (sack.t[0] - door[0]) * along[0] + (sack.t[2] - door[1]) * along[1];
  expect(Math.sign(sackSide)).toBe(Math.sign(side));
  expect(Math.abs(sackSide)).toBeGreaterThan(Math.abs(side));
}

describe('the figures in the r2 world', () => {
  const fn = createWorldFn(R2);
  const layout = planLayout(R2, fn, ASSETS);
  const plan = layout.town.plan!;
  const g = R2.grid;
  const base = reservedEntityBase(g);
  const figures = layout.figures!;
  const [square] = figures;

  it('places two figures, one per pose, and leaves every other site as without the block', () => {
    expect(figures.map((f) => [f.id, f.pose, f.costume])).toEqual([['mannequin-square', 'stand', COSTUMES[0]], ['mannequin-doorway', 'carry', COSTUMES[1]]]);
    const { figure: _f, ...rest } = R2;
    const without = planLayout(rest, createWorldFn(rest), ASSETS);
    expect(without.figures).toBeUndefined();
    expect(without.sites).toEqual(layout.sites);
    expect([...without.boxes]).toEqual([...layout.boxes]);
  });

  it('makes every segment and the sack an ordinary site: reserved ids, the segment\'s asset, scale 1, the posed transform turned by the figure\'s yaw', () => {
    figures.forEach((f, k) => {
      expect(f.sites.map((s) => s.entity)).toEqual(SEGMENTS.map((_, j) => base + FIGURE_OFFSET + FIGURE_STRIDE * k + j));
      expect(f.sites.map((s) => s.asset)).toEqual(SEGMENTS.map((s) => figureAssetId(s, f.costume)));
      const q = [0, Math.sin(f.yaw / 2), 0, Math.cos(f.yaw / 2)];
      posedSegments(f.pose).forEach((p, j) => {
        const s = f.sites[j];
        expect(s.s).toBe(1);
        expect(s.cell).toEqual(f.sites[0].cell);
        const o = rotateByQuat(q, ...p.t);
        expect(s.t[0]).toBeCloseTo(f.at[0] + o[0], 9);
        expect(s.t[1]).toBeCloseTo(f.y + o[1], 9);
        expect(s.t[2]).toBeCloseTo(f.at[1] + o[2], 9);
        quatMul(q, p.r).forEach((v, c) => expect(s.r[c]).toBeCloseTo(v, 9));
        expect(s.tint).toBeUndefined();
      });
      expect(f.y).toBe(fn.height(f.at[0], f.at[1]));
    });
  });

  it('keeps the figure ids in their own reserved range', () => {
    expect(FIGURE_OFFSET).toBe(PROP_OFFSET + MAX_PROPS);
    const last = FIGURE_OFFSET + FIGURE_STRIDE * MAX_FIGURES - 1;
    expect(SEGMENTS.length).toBeLessThanOrEqual(FIGURE_STRIDE);
    expect(64 * 64).toBeLessThanOrEqual(ABUTMENT_OFFSET);
    expect(BRIDGE_SPAN_OFFSET + BRIDGE_SPAN_COUNT).toBeLessThanOrEqual(PROP_OFFSET);
    expect(last).toBeLessThan(WATER_FALLBACK_OFFSET);
    expect(WATER_FALLBACK_OFFSET).toBeLessThan(SHARD_TERRAIN_OFFSET);
    const ids = new Set(layout.sites.map((s) => s.entity));
    for (const s of figureSites(layout)) expect(ids.has(s.entity)).toBe(false);
  });

  it('keeps the figures out of the far set and out of the collision boxes', () => {
    const far = farSet(layout);
    const boxed = new Set([...layout.boxes.values()].flat().map((b) => b.entity));
    for (const s of figureSites(layout)) {
      expect(far.has(s.entity)).toBe(false);
      expect(boxed.has(s.entity)).toBe(false);
    }
  });

  it('stands mannequin-square on the square a few metres from its centre, clear of the sightline to the landmark', () => {
    const C = plan.grid.centre;
    const d = Math.hypot(square.at[0] - C[0], square.at[1] - C[1]);
    expect(d).toBeGreaterThanOrEqual(3);
    expect(d).toBeLessThanOrEqual(8);
    const lm = plan.lots[0];
    const lmFront: Vec2 = [(lm.front[0][0] + lm.front[1][0]) / 2, (lm.front[0][1] + lm.front[1][1]) / 2];
    const mill: Vec2 = [plan.millApproach[0], plan.millApproach[2]];
    expect(Math.sqrt(segmentDistSq(square.at[0], square.at[1], mill, lmFront))).toBeGreaterThan(2);
    expect(Math.abs(square.at[0] - C[0]) < plan.grid.half && Math.abs(square.at[1] - C[1]) < plan.grid.half).toBe(true);
    expect(fn.roadMask(square.at[0], square.at[1])).toBe(1);
  });

  it('stands mannequin-doorway beside doorway-1, in front of the wall, the door clear and the sack away from it', () => {
    checkDoorway(layout);
  });

  it('does the same on the real kits (POF_COOK_HEAVY=1)', async (ctx) => {
    if (process.env.POF_COOK_HEAVY !== '1') ctx.skip('reads the showcase kits: set POF_COOK_HEAVY=1 to run it');
    const kit = await loadKits(DEFAULT_KITS_ROOT, createGateLog());
    checkDoorway(planLayout(R2, fn, kit));
  }, 120_000);

  it('resolves mannequin-square and mannequin-doorway where the figures stand, facing the way they face', () => {
    const site = layout.town.buildings.find((b) => b.asset === layout.town.interiorOf)!;
    const routes = planRoutes(R2, fn, layout, buildInterior(R2, site, ASSETS));
    const anchors = resolveAnchors({ recipe: R2, fn, layout, teleports: routes.teleports });
    for (const f of figures) expect(anchors.get(f.id)).toEqual({ x: f.at[0], y: f.y, z: f.at[1], yaw: f.yaw });
    // The square's figure faces back across the square, away from the buildings behind the camera's subject.
    const C = plan.grid.centre;
    expect(angle(square.yaw, yawOf(C[0] - square.at[0], C[1] - square.at[1]))).toBeLessThan(Math.PI / 3);
  });

  it('gives each segment a light sample like any placement', () => {
    const sites = figureSites(layout).map((s) => ({ ...s }));
    lightSites(fn, farTurnedOccluders(layout, new Map(ASSETS.map((a) => [a.id, a]))), sites, ASSETS_FIG);
    expect(sites.some((s) => s.light !== undefined)).toBe(true);
    for (const s of sites) if (s.light) expect(s.light.sun + s.light.sky).toBeGreaterThan(0);
  });

  it('gives figure kit assets of kind figure in the costume slot, one per segment and costume', () => {
    const a = figureKitAssets(['placeholder', 'variant']);
    expect(a.length).toBe(2 * SEGMENTS.length);
    for (const k of a) {
      expect(k.kind).toBe('figure');
      expect(Object.keys(k.materials)).toEqual(['costume']);
      expect(k.mesh.primitives.map((p) => p.slot)).toEqual(['costume']);
    }
    // The two costumes share every mesh.
    expect(a[0].mesh).toBe(a[SEGMENTS.length].mesh);
  });
});

describe("the miller's boots on the drawn ground (Task 12, R48)", () => {
  it('stands both boots of both figures, in both poses, within 1 cm of the terrain the runtime draws', () => {
    // mannequinPoses.ts grounds the lower boot only; this reads every sole vertex of both boots, placed in the world,
    // against the drawn triangles. Measured: stand 0.04 cm both boots; carry left 0.04 cm, right 0.46 cm (its toe raised).
    for (const recipe of [R2, load('pilot-r2')]) {
      const fn = createWorldFn(recipe);
      const ground = rockGround(fn, recipe);
      const layout = planLayout(recipe, fn, ASSETS);
      const figures = planFigures(recipe, fn, layout.town.plan)!;
      expect(figures.map((f) => f.pose)).toEqual(['stand', 'carry']);
      for (const f of figures) {
        for (const s of f.sites) {
          const seg = SEGMENTS.find((q) => s.asset === figureAssetId(q, f.costume))!;
          if (seg !== 'boot-l' && seg !== 'boot-r') continue;
          const pos = mannequin().segments.find((q) => q.name === seg)!.positions;
          let gap = Infinity;
          for (let i = 0; i < pos.length; i += 3) {
            const p = rotateByQuat(s.r, pos[i], pos[i + 1], pos[i + 2]);
            gap = Math.min(gap, p[1] + s.t[1] - ground.drawnHeight(p[0] + s.t[0], p[2] + s.t[2]));
          }
          expect(Math.abs(gap), `${recipe.id} ${f.id} ${seg}: sole ${(gap * 100).toFixed(2)} cm from the ground`).toBeLessThan(0.01);
        }
      }
    }
  });
});
