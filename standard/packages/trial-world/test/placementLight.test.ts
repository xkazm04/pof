/**
 * Placement light samples (phase 3, Task 5 ruling 7; plan P9, P14): `light.sun` is the share of softened sun rays that
 * reach a few points over the placement's footprint at 60 % of its height, `light.sky` the share of the sky open there
 * (the bake's orm.r measure), both against the terrain and every far-set box but the placement's own. A building in open
 * ground is lit although its origin lies inside its own box; a taller one on its sunward side shades it; a small rock
 * (not in the far set) shades nothing. The value reaches the placement, omitted when it is the default.
 */
import { describe, expect, it } from 'vitest';
import { sitePlacement } from '../src/cookShard.ts';
import type { CookedAsset } from '../src/cookAssets.ts';
import type { Box, Site } from '../src/layout.ts';
import { lightSites, placementLight } from '../src/placementLight.ts';
import { SUN_DIRECTION } from '../src/softSun.ts';
import { boxAsset } from '../src/syntheticAssets.ts';
import { createWorldFn, type WorldFn } from '../src/worldFn.ts';
import { KM } from './testRecipes.ts';

const flat: WorldFn = { ...createWorldFn(KM), height: () => 0, normal: () => [0, 1, 0] };
const house = boxAsset('house', 'building', 6, 6, 6);
const tower = boxAsset('tower', 'building', 6, 30, 6);
const site = (entity: number, x: number, z: number): Site => ({ entity, asset: 'house', t: [x, 0, z], r: [0, 0, 0, 1], s: 1, cell: { x: 0, z: 0 } });
const boxOf = (s: Site, h: number): Box => ({ min: [s.t[0] - 3, 0, s.t[2] - 3], max: [s.t[0] + 3, h, s.t[2] + 3], entity: s.entity });

describe('placementLight', () => {
  it('lights a building in open ground fully although its origin lies inside its own box', () => {
    const a = site(1, 0, 0);
    const own = boxOf(a, 6);
    expect(own.min[1] <= a.t[1] && a.t[1] <= own.max[1]).toBe(true);
    expect(placementLight(flat, [own], a, house)).toEqual({ sun: 255, sky: 255 });
  });

  it('shades a building whose sunward neighbour is a tower, in both sun and sky', () => {
    const a = site(1, 0, 0);
    const sh = Math.hypot(SUN_DIRECTION[0], SUN_DIRECTION[2]);
    // The tower 10 m toward the sun.
    const b = site(2, (10 * SUN_DIRECTION[0]) / sh, (10 * SUN_DIRECTION[2]) / sh);
    const l = placementLight(flat, [boxOf(a, 6), boxOf(b, 30)], a, house);
    expect(l.sun).toBeLessThan(64);
    expect(l.sky).toBeLessThan(255);
    // The tower itself stands in the open.
    expect(placementLight(flat, [boxOf(a, 6), boxOf(b, 30)], { ...b, asset: 'tower' }, tower).sun).toBe(255);
  });

  it('reads only the boxes it is given: without the tower\'s box (a small rock is not in the far set) the house is lit', () => {
    const a = site(1, 0, 0);
    expect(placementLight(flat, [boxOf(a, 6)], a, house).sun).toBe(255);
  });

  it('casts terrain shadow: a site at the foot of a wall of terrain toward the sun is dark', () => {
    const sh = Math.hypot(SUN_DIRECTION[0], SUN_DIRECTION[2]);
    const [ux, uz] = [SUN_DIRECTION[0] / sh, SUN_DIRECTION[2] / sh];
    const wall: WorldFn = { ...flat, height: (x, z) => (x * ux + z * uz > 8 ? 40 : 0) };
    expect(placementLight(wall, [], site(1, 0, 0), house).sun).toBe(0);
  });
});

describe('lightSites', () => {
  it('writes each site\'s sample on it, and nothing when it is the default (255, 255)', () => {
    const sh = Math.hypot(SUN_DIRECTION[0], SUN_DIRECTION[2]);
    const a = site(1, 0, 0);
    const b = { ...site(2, (10 * SUN_DIRECTION[0]) / sh, (10 * SUN_DIRECTION[2]) / sh), asset: 'tower' };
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
