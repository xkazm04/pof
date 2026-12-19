import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createGateLog } from '@pof-std/engine-cook';
import { describe, expect, it } from 'vitest';
import { DEFAULT_KITS_ROOT, loadGroundSets, syntheticGroundSets, type GroundSet } from '../src/groundSets.ts';
import { GROUND_MATERIALS } from '../src/worldFn.ts';

const ROOT = process.env.POOF_KITS_ROOT ?? DEFAULT_KITS_ROOT;
const PRESENT = existsSync(ROOT);

/**
 * The curl of a tangent-space normal map tells its green convention without a height reference: for
 * a heightfield h, red ~ -dh/dcol, and green ~ +dh/drow when green points to image row 0 (OpenGL) or
 * -dh/drow when it points down (DirectX), so d(red)/drow and d(green)/dcol anti-correlate for OpenGL.
 */
function greenCurl(n: GroundSet['normal']): number {
  const { width: W, height: H, rgba } = n;
  const at = (x: number, y: number, c: number): number => rgba[(((y + H) % H) * W + ((x + W) % W)) * 4 + c];
  let s = 0, a = 0, b = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dr = at(x, y + 1, 0) - at(x, y - 1, 0);
      const dg = at(x + 1, y, 1) - at(x - 1, y, 1);
      s += dr * dg;
      a += dr * dr;
      b += dg * dg;
    }
  }
  return s / Math.sqrt(a * b);
}

describe('syntheticGroundSets', () => {
  it('gives twelve flat sets in GROUND_MATERIALS order, each a distinct colour', () => {
    const sets = syntheticGroundSets();
    expect(sets.map((s) => s.name)).toEqual([...GROUND_MATERIALS]);
    const colours = new Set(sets.map((s) => Array.from(s.baseColor.rgba.subarray(0, 3)).join(',')));
    expect(colours.size).toBe(12);
    for (const s of sets) {
      expect(Array.from(s.normal.rgba.subarray(0, 4))).toEqual([128, 128, 255, 255]);
      expect(s.roughness.rgba[0]).toBe(128);
    }
  });
});

describe('loadGroundSets without the kits', () => {
  it('throws when fewer than eight sets can be bound', async () => {
    const empty = await mkdtemp(join(tmpdir(), 'pof-kits-empty-'));
    try {
      await expect(loadGroundSets(empty)).rejects.toThrow(/eight/);
    } finally {
      await rm(empty, { recursive: true, force: true });
    }
  });
});

describe.skipIf(!PRESENT)(`ground sets from the showcase kits${PRESENT ? '' : ` (skipped: the kits root ${ROOT} is absent)`}`, () => {
  it('binds all twelve, square and equal-sized, licensed, with the OpenGL green convention', async () => {
    const log = createGateLog();
    const sets = await loadGroundSets(ROOT, log);
    expect(sets.map((s) => s.name)).toEqual([...GROUND_MATERIALS]);
    expect(sets.filter((s) => s.source.files.length > 0).length).toBeGreaterThanOrEqual(8);
    expect(log.all()).toEqual([]);
    for (const s of sets) {
      const side = s.baseColor.width;
      for (const img of [s.baseColor, s.normal, s.roughness]) {
        expect([img.width, img.height, img.rgba.length]).toEqual([side, side, side * side * 4]);
      }
      expect(s.source.licence.length).toBeGreaterThan(0);
      expect(s.metresPerTile).toBeGreaterThan(0);
      expect(greenCurl(s.normal), s.name).toBeLessThan(-0.3);
    }
  }, 120_000);

  it('replaces a set it cannot bind with a copy of grass under its own name and warns', async () => {
    // A copy of the kits without mech-shooter: strata and wash cannot be bound.
    const partial = await mkdtemp(join(tmpdir(), 'pof-kits-partial-'));
    try {
      const full = await loadGroundSets(ROOT);
      for (const s of full) {
        for (const f of s.source.files) {
          if (f.startsWith('mech-shooter/')) continue;
          await mkdir(dirname(join(partial, f)), { recursive: true });
          await copyFile(join(ROOT, f), join(partial, f));
        }
      }
      const log = createGateLog();
      const sets = await loadGroundSets(partial, log);
      expect(sets.map((s) => s.name)).toEqual([...GROUND_MATERIALS]);
      const grass = sets[0];
      for (const name of ['strata', 'wash']) {
        const s = sets.find((x) => x.name === name)!;
        expect(s.source.files).toEqual([]);
        expect(Buffer.from(s.baseColor.rgba).equals(Buffer.from(grass.baseColor.rgba))).toBe(true);
      }
      expect(log.all().map((f) => [f.gate, f.state, f.subject])).toEqual([
        ['ground-set-missing', 'warn', 'strata'],
        ['ground-set-missing', 'warn', 'wash'],
      ]);
    } finally {
      await rm(partial, { recursive: true, force: true });
    }
  }, 120_000);
});
