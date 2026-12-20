/**
 * Placement light samples (phase 3, Task 5 ruling 7 and ledger R27; plan P9, P14): `light.sun` is the share of softened
 * sun rays that reach a few points over the placement's footprint at 60 % of its height above the drawn ground,
 * `light.sky` the share of the sky open there (the bake's orm.r measure, one shared function), both against the
 * terrain and every far-set box (turned about the vertical) but the placement's own. A building in open ground is lit
 * although its origin lies inside its own box; two turned buildings in a terrace light each other's sample points no
 * more; a taller one on its sunward side shades it; a small rock (not in the far set) shades nothing. The value reaches
 * the placement, omitted when it is the default.
 */
import { describe, expect, it } from 'vitest';
import { bakeRegion } from '../src/bake.ts';
import { sitePlacement } from '../src/cookShard.ts';
import type { CookedAsset } from '../src/cookAssets.ts';
import { syntheticGroundSets } from '../src/groundSets.ts';
import type { Site } from '../src/layout.ts';
import type { TurnedBox } from '../src/occluderIndex.ts';
import { lightSites, placementLight, samplePoints, skyAt } from '../src/placementLight.ts';
import { lightTexelsFor } from '../src/recipe.ts';
import { SUN_DIRECTION } from '../src/softSun.ts';
import { boxAsset } from '../src/syntheticAssets.ts';
import { createWorldFn, type WorldFn } from '../src/worldFn.ts';
import { KM } from './testRecipes.ts';

const flat: WorldFn = { ...createWorldFn(KM), height: () => 0, normal: () => [0, 1, 0] };
const house = boxAsset('house', 'building', 6, 6, 6);
const tower = boxAsset('tower', 'building', 6, 30, 6);
const site = (entity: number, x: number, z: number, yaw = 0): Site =>
  ({ entity, asset: 'house', t: [x, 0, z], r: [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], s: 1, cell: { x: 0, z: 0 } });
const boxOf = (s: Site, h: number, yaw = 0): TurnedBox => ({ cx: s.t[0], cz: s.t[2], hx: 3, hz: 3, yaw, bottom: 0, top: h, entity: s.entity });
const sh = Math.hypot(SUN_DIRECTION[0], SUN_DIRECTION[2]);
const sun: [number, number] = [SUN_DIRECTION[0] / sh, SUN_DIRECTION[2] / sh];

describe('placementLight', () => {
  it('lights a building in open ground fully although its origin lies inside its own box', () => {
    const a = site(1, 0, 0);
    expect(placementLight(flat, [boxOf(a, 6)], a, house)).toEqual({ sun: 255, sky: 255 });
  });

  it('lights two turned buildings of a terrace in open ground: no sample point falls in the neighbour\'s box', () => {
    // Side by side across the sun's direction, turned 30 degrees, 0.5 m apart along the row: their axis-aligned
    // bounds would overlap the neighbour's footprint, their turned boxes do not.
    const yaw = Math.PI / 6;
    const along: [number, number] = [Math.cos(yaw), -Math.sin(yaw)]; // local +x
    const a = site(1, 0, 0, yaw);
    const b = site(2, along[0] * 6.5, along[1] * 6.5, yaw);
    const boxes = [boxOf(a, 6, yaw), boxOf(b, 6, yaw)];
    for (const s of [a, b]) {
      for (const p of samplePoints(s, house)) {
        const other = boxes.find((q) => q.entity !== s.entity)!;
        const dx = p[0] - other.cx, dz = p[2] - other.cz;
        const lx = dx * Math.cos(yaw) - dz * Math.sin(yaw), lz = dx * Math.sin(yaw) + dz * Math.cos(yaw);
        expect(Math.abs(lx) > 3 || Math.abs(lz) > 3).toBe(true);
      }
      expect(placementLight(flat, boxes, s, house).sun).toBeGreaterThanOrEqual(240);
    }
  });

  it('shades a building whose sunward neighbour is a tower, in both sun and sky', () => {
    const a = site(1, 0, 0);
    const b = site(2, 10 * sun[0], 10 * sun[1]);
    const l = placementLight(flat, [boxOf(a, 6), boxOf(b, 30)], a, house);
    expect(l.sun).toBeLessThan(64);
    expect(l.sky).toBeLessThan(255);
    expect(placementLight(flat, [boxOf(a, 6), boxOf(b, 30)], { ...b, asset: 'tower' }, tower).sun).toBe(255);
  });

  it('reads only the boxes it is given: without the tower\'s box (a small rock is not in the far set) the house is lit', () => {
    const a = site(1, 0, 0);
    expect(placementLight(flat, [boxOf(a, 6)], a, house).sun).toBe(255);
  });

  it('casts terrain shadow: a site at the foot of a wall of terrain toward the sun is dark', () => {
    const wall: WorldFn = { ...flat, height: (x, z) => (x * sun[0] + z * sun[1] > 8 ? 40 : 0) };
    expect(placementLight(wall, [], site(1, 0, 0), house).sun).toBe(0);
  });

  it('measures the sample height from the drawn ground: a site sunk 2 m samples at 60 % of what stands above the ground', () => {
    const s: Site = { ...site(1, 0, 0), t: [0, -2, 0] };
    for (const p of samplePoints(s, house, () => 0)) expect(p[1]).toBeCloseTo(0.6 * 4, 9);
    for (const p of samplePoints(site(1, 0, 0), house, () => 0)) expect(p[1]).toBeCloseTo(0.6 * 6, 9);
  });

  it('shares the sky measure with the bake: orm.r at a ground point equals skyAt there', () => {
    const b: TurnedBox = { cx: 16, cz: 16, hx: 3, hz: 2, yaw: 0.4, bottom: 0, top: 8, entity: 9 };
    const m = bakeRegion(flat, syntheticGroundSets(), { minX: 0, minZ: 0, size: 32, texels: 128, gutter: 8, occluders: [], lightTexels: lightTexelsFor(128), lightOccluders: [b], skyOccluders: [b] });
    const per = 128 / 32;
    for (const [x, z] of [[8.125, 8.125], [21.125, 15.125], [12.125, 20.125]]) {
      // orm.r interpolates the sky between lattice nodes, skyAt evaluates it at the texel centre: within five bytes.
      const i = Math.floor(x * per) + 8, j = Math.floor(z * per) + 8;
      const orm = m.orm.rgba[(j * m.orm.width + i) * 4];
      expect(Math.abs(orm - Math.round(255 * skyAt(flat, [b], (i - 8 + 0.5) / per, 0, (j - 8 + 0.5) / per)))).toBeLessThanOrEqual(5);
    }
  });
});

describe('lightSites', () => {
  it('writes each site\'s sample on it, and nothing when it is the default (255, 255)', () => {
    const a = site(1, 0, 0);
    const b = { ...site(2, 10 * sun[0], 10 * sun[1]), asset: 'tower' };
    const c = site(3, -40, -40);
    lightSites(flat, [boxOf(a, 6), boxOf(b, 30), boxOf(c, 6)], [a, b, c], new Map([['house', house], ['tower', tower]]));
    expect(a.light!.sun).toBeLessThan(64);
    expect('light' in b).toBe(false);
    expect('light' in c).toBe(false);
  });
});

describe('the light sample reaches the placement', () => {
  const asset = { mesh: { sha256: 'a'.repeat(64), bytes: 1 }, materials: [], lastLod: 2 } as unknown as CookedAsset;
  it('carries a site\'s light at every LOD, and leaves it out when absent', () => {
    const s: Site = { ...site(7, 1, 3), light: { sun: 40, sky: 200 } };
    expect(sitePlacement(s, asset, 0).light).toEqual({ sun: 40, sky: 200 });
    expect(sitePlacement(s, asset, 2).light).toEqual({ sun: 40, sky: 200 });
    expect('light' in sitePlacement(site(7, 1, 3), asset, 0)).toBe(false);
  });
});
