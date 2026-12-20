/** The street town's tints reach the cook: a site's tint goes on its placements; a site without one gets none. */
import { describe, expect, it } from 'vitest';
import { sitePlacement } from '../src/cookShard.ts';
import type { CookedAsset } from '../src/cookAssets.ts';
import type { Site } from '../src/layout.ts';

const asset = { mesh: { sha256: 'a'.repeat(64), bytes: 1 }, materials: [], lastLod: 2 } as unknown as CookedAsset;
const site: Site = { entity: 7, asset: 'Cottage', t: [1, 2, 3], r: [0, 0, 0, 1], s: 1, cell: { x: 0, z: 0 } };

describe('sitePlacement', () => {
  it("carries a site's tint at every LOD", () => {
    const tint: [number, number, number, number] = [246, 240, 228, 255];
    expect(sitePlacement({ ...site, tint }, asset, 0).tint).toEqual(tint);
    expect(sitePlacement({ ...site, tint }, asset, 2).tint).toEqual(tint);
  });

  it('leaves the tint out for a site without one', () => {
    expect('tint' in sitePlacement(site, asset, 0)).toBe(false);
  });
});
