/**
 * The bridge ends of world revision 2 (Task 12, R48): the abutment's road markings painted out of its atlas and a
 * footing under its deck, carried down into the bank at both ends of the bridge; revision 1 keeps the kit as it is.
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createGateLog } from '@pof-std/engine-cook';
import { describe, expect, it } from 'vitest';
import { DECK_TILE, FOOTING_GAP, FOUNDATION_DEPTH, MARKING_TILES, bridgeEndsKit, groundedAbutment, undersideProfile, withoutMarkings } from '../src/bridgeEnds.ts';
import { loadKits } from '../src/generate.ts';
import { rockGround } from '../src/grounding.ts';
import { quatYaw } from '../src/geometry2d.ts';
import { DEFAULT_KITS_ROOT } from '../src/groundSets.ts';
import { planLayout } from '../src/layout.ts';
import { parseRecipe } from '../src/recipe.ts';
import { createWorldFn } from '../src/worldFn.ts';
import { KM } from './testRecipes.ts';

describe('withoutMarkings', () => {
  it('replaces the two marking tiles by the deck tile at the same place, and leaves the rest and the source alone', () => {
    const W = 16, H = 16;
    const rgba = new Uint8Array(W * H * 4);
    for (let i = 0; i < W * H; i++) rgba.set([i % 251, (i * 7) % 253, (i * 13) % 255, 255], i * 4);
    const before = new Uint8Array(rgba);
    const out = withoutMarkings({ width: W, height: H, rgba });
    expect([...rgba]).toEqual([...before]);
    const at = (img: Uint8Array, x: number, y: number): number[] => [...img.subarray((y * W + x) * 4, (y * W + x) * 4 + 4)];
    const tw = W / 2, th = H / 4;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const c = Math.floor(x / tw), r = Math.floor(y / th);
        const marking = MARKING_TILES.some(([mc, mr]) => mc === c && mr === r);
        const want = marking ? at(before, x - (c - DECK_TILE[0]) * tw, y - (r - DECK_TILE[1]) * th) : at(before, x, y);
        expect(at(out.rgba, x, y), `${x}, ${y}`).toEqual(want);
      }
    }
  });
});

describe('bridgeEndsKit', () => {
  it('gives a recipe without water the very same kit', () => {
    const kit = [{ id: 'a' }] as never[];
    expect(bridgeEndsKit(KM, kit)).toBe(kit);
  });
});

const KITS_PRESENT = existsSync(DEFAULT_KITS_ROOT);
describe.skipIf(!KITS_PRESENT)(`the grounded abutment on the kits${KITS_PRESENT ? '' : ` (skipped: the kits root ${DEFAULT_KITS_ROOT} is absent)`}`, async () => {
  const pilot = (() => {
    const r = parseRecipe(JSON.parse(readFileSync(fileURLToPath(new URL('../recipes/pilot-r2.json', import.meta.url)), 'utf8')));
    if (!r.ok) throw new Error('pilot-r2 does not parse');
    return r.value;
  })();
  const raw = KITS_PRESENT ? await loadKits(DEFAULT_KITS_ROOT, createGateLog()) : [];
  const kit = bridgeEndsKit(pilot, raw);
  const before = raw.find((a) => a.bridgeRole === 'abutment')!;
  const after = kit.find((a) => a.bridgeRole === 'abutment')!;

  it('keeps no marking texel and records the edit; the kit asset and its shared images are untouched', () => {
    const slot = Object.keys(before.materials)[0];
    const img = after.materials[slot].baseColor!;
    expect(img).not.toBe(before.materials[slot].baseColor);
    // The orange paint of the dashes: no strongly orange texel is left in the atlas's marking tiles.
    const tw = img.width / 2, th = img.height / 4;
    let orange = 0, orangeBefore = 0;
    const src = before.materials[slot].baseColor!.rgba;
    for (let y = Math.ceil(th); y < Math.floor(2 * th); y++) {
      for (let x = 0; x < img.width; x++) {
        const o = (y * img.width + x) * 4;
        if (img.rgba[o] > 150 && img.rgba[o] - img.rgba[o + 2] > 90) orange++;
        if (src[o] > 150 && src[o] - src[o + 2] > 90) orangeBefore++;
      }
    }
    expect(orangeBefore).toBeGreaterThan(50_000);
    expect(orange).toBe(0);
    expect(tw).toBeGreaterThan(0);
    expect(after.provenance.edits?.length).toBe(2);
    expect(before.provenance.edits).toBeUndefined();
    // RoadSpan, sharing the atlas, keeps it.
    const span = kit.find((a) => a.bridgeRole === 'span')!;
    expect(span.materials[slot].baseColor).toBe(before.materials[slot].baseColor);
  });

  it('stands on a footing reaching from just under its deck into the bank at both ends of the pilot bridge', () => {
    const fn = createWorldFn(pilot);
    const ground = rockGround(fn, pilot);
    const layout = planLayout(pilot, fn, kit);
    const ends = layout.sites.filter((s) => s.asset === after.id);
    expect(ends.length).toBe(2);
    const { xs, under, z0, z1 } = undersideProfile(before);
    expect(xs.length).toBeGreaterThan(20);
    // The footing's vertices: what the grounded asset adds to the kit asset.
    const p0 = before.mesh.primitives[0], p1 = after.mesh.primitives[0];
    const added = (p1.positions.length - p0.positions.length) / 3;
    expect(added).toBeGreaterThan(100);
    let lowest = Infinity;
    for (let v = p0.positions.length / 3; v < p1.positions.length / 3; v++) lowest = Math.min(lowest, p1.positions[v * 3 + 1]);
    expect(lowest).toBeCloseTo(-FOUNDATION_DEPTH, 5);
    // The footing's top under every slice of the deck is FOOTING_GAP under the underside there.
    const tops = new Set<number>();
    for (let v = p0.positions.length / 3; v < p1.positions.length / 3; v++) tops.add(Math.round(p1.positions[v * 3 + 1] * 1000));
    for (const u of under) expect(tops.has(Math.round(Math.fround(u - FOOTING_GAP) * 1000)), `underside ${u}`).toBe(true);
    let shallowest = Infinity;
    for (const s of ends) {
      const yaw = quatYaw(s.r), c = Math.cos(yaw), sn = Math.sin(yaw);
      xs.forEach((x) => {
        for (const z of [z0, (z0 + z1) / 2, z1]) {
          // The asset's local (x, z) in the world: yaw about +Y.
          const wx = s.t[0] + x * c + z * sn, wz = s.t[2] - x * sn + z * c;
          const terrain = ground.drawnHeight(wx, wz);
          // Under the deck, the ground is either above the footing's bottom by a margin, or the deck itself is on it.
          shallowest = Math.min(shallowest, terrain - (s.t[1] - FOUNDATION_DEPTH));
        }
      });
    }
    // The footing's bottom is at least 1.5 m inside the bank under every point of the deck at both ends.
    expect(shallowest).toBeGreaterThan(1.5);
  });
});
