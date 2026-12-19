import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGateLog, type GateLog, type RawImage } from '@pof-std/engine-cook';
import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_KITS_ROOT } from '../src/groundSets.ts';
import { loadFallout, loadStrategyTown, loadVale, type KitAsset } from '../src/index.ts';

const ROOT = process.env.POOF_KITS_ROOT ?? DEFAULT_KITS_ROOT;
const PRESENT = existsSync(ROOT);

/** Size of an asset's mesh in metres, [x, y, z]. */
function size(a: KitAsset): [number, number, number] {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const p of a.mesh.primitives) {
    for (let i = 0; i < p.positions.length; i += 3) {
      for (let c = 0; c < 3; c++) {
        lo[c] = Math.min(lo[c], p.positions[i + c]);
        hi[c] = Math.max(hi[c], p.positions[i + c]);
      }
    }
  }
  return [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
}

function images(a: KitAsset): RawImage[] {
  return Object.values(a.materials).flatMap((m) => [m.baseColor, m.normal, m.orm, m.emissive].filter((i): i is RawImage => i !== undefined));
}

/** The checks every loader's output must pass. */
function checkCommon(assets: KitAsset[], log: GateLog): void {
  expect(log.all().filter((f) => f.state === 'refuse')).toEqual([]);
  expect(new Set(assets.map((a) => a.id)).size).toBe(assets.length);
  for (const a of assets) {
    expect(['building', 'rock', 'bridge', 'furniture'], a.id).toContain(a.kind);
    expect(a.provenance.licence.length, a.id).toBeGreaterThan(0);
    expect(a.provenance.file.length, a.id).toBeGreaterThan(0);
    expect(a.provenance.node.length, a.id).toBeGreaterThan(0);
    // An asset with a textured slot (an image not generated as a flat 4 x 4) names the image files it came from.
    const textured = Object.values(a.materials).some((m) => [m.baseColor, m.normal, m.orm].some((i) => i !== undefined && i.width * i.height > 16));
    if (textured) expect(a.provenance.images.length, `${a.id} images`).toBeGreaterThan(0);
    expect([...a.provenance.images].sort(), a.id).toEqual(a.provenance.images);
    for (const f of a.provenance.images) expect(existsSync(join(ROOT, a.provenance.kit, f)), `${a.id}: ${f}`).toBe(true);
    expect(a.mesh.primitives.length, a.id).toBeGreaterThan(0);
    for (const p of a.mesh.primitives) {
      const m = a.materials[p.slot];
      expect(m, `${a.id} slot ${p.slot}`).toBeDefined();
      expect(m.baseColor, `${a.id} slot ${p.slot} base colour`).toBeDefined();
    }
    for (const img of images(a)) {
      expect(img.width, a.id).toBeGreaterThan(0);
      expect(img.height, a.id).toBeGreaterThan(0);
      expect(img.rgba.length, a.id).toBe(img.width * img.height * 4);
    }
    // The asset frame: origin at the centre of the x/z bounds, at the lowest y.
    let minY = Infinity;
    for (const p of a.mesh.primitives) for (let i = 1; i < p.positions.length; i += 3) minY = Math.min(minY, p.positions[i]);
    expect(minY, a.id).toBeCloseTo(0, 4);
    expect(a.footprint.min[0] + a.footprint.max[0], a.id).toBeCloseTo(0, 4);
    expect(a.footprint.min[1] + a.footprint.max[1], a.id).toBeCloseTo(0, 4);
    const [sx, , sz] = size(a);
    expect(a.footprint.max[0] - a.footprint.min[0], a.id).toBeCloseTo(sx, 4);
    expect(a.footprint.max[1] - a.footprint.min[1], a.id).toBeCloseTo(sz, 4);
  }
}

describe('kit loaders without the kits', () => {
  it('each throws, naming what it found, when its minimum cannot be met', async () => {
    const empty = await mkdtemp(join(tmpdir(), 'pof-kits-empty-'));
    try {
      await expect(loadStrategyTown(empty, createGateLog())).rejects.toThrow(/found 0 building assets/);
      await expect(loadVale(empty, createGateLog())).rejects.toThrow(/found 0 rock assets/);
      await expect(loadFallout(empty, createGateLog())).rejects.toThrow(/found 0/);
    } finally {
      await rm(empty, { recursive: true, force: true });
    }
  });
});

describe.skipIf(!PRESENT)(`kit adapters on the showcase kits${PRESENT ? '' : ` (skipped: the kits root ${ROOT} is absent)`}`, () => {
  const logs = { town: createGateLog(), vale: createGateLog(), fallout: createGateLog() };
  let town: KitAsset[] = [];
  let vale: KitAsset[] = [];
  let fallout: KitAsset[] = [];
  beforeAll(async () => {
    [town, vale, fallout] = await Promise.all([loadStrategyTown(ROOT, logs.town), loadVale(ROOT, logs.vale), loadFallout(ROOT, logs.fallout)]);
  }, 120_000);

  it('the town: at least six buildings of at least 4 m a side, Tea_Inn flipped and vertex-tinted', () => {
    checkCommon(town, logs.town);
    expect(town.length).toBeGreaterThanOrEqual(6);
    const buildings = town.filter((a) => a.kind === 'building');
    expect(buildings.length).toBeGreaterThanOrEqual(6);
    for (const b of buildings) {
      const w = b.footprint.max[0] - b.footprint.min[0];
      const d = b.footprint.max[1] - b.footprint.min[1];
      expect(Math.min(w, d), b.id).toBeGreaterThanOrEqual(4);
    }
    const inn = town.find((a) => a.id === 'Tea_Inn');
    expect(inn).toBeDefined();
    const slots = new Set(inn!.mesh.primitives.map((p) => p.slot));
    for (const s of slots) {
      expect(inn!.materials[s].flipV, s).toBe(true);
      expect(inn!.materials[s].vertexColor, s).toBe('tint');
    }
  });

  it('the vale: at least nine rocks, each under 6 m', () => {
    checkCommon(vale, logs.vale);
    const rocks = vale.filter((a) => a.kind === 'rock');
    expect(rocks.length).toBeGreaterThanOrEqual(9);
    for (const r of rocks) expect(Math.max(...size(r)), r.id).toBeLessThan(6);
  });

  it('the vale: roughness and metallic match the game table read as [tile, roughness, metalness, bump, brightness]', async () => {
    const src = await readFile(join(ROOT, 'hex-tbs/src/models.js'), 'utf8');
    const row = (name: string): string[] => {
      const m = new RegExp(`\\b${name}:\\[([^\\]]*)\\]`).exec(src);
      expect(m, `${name} row in hex-tbs/src/models.js`).not.toBeNull();
      return m![1].split(',').map((s) => s.trim());
    };
    const [, , graniteMetal] = row('granite').map(Number);
    const [, heathRough, heathMetal] = row('heath').map(Number);
    const g6 = vale.find((a) => a.id === 'granite6')!;
    /** [min, max] of channel c of an image. */
    const range = (img: RawImage, c: number): [number, number] => {
      let lo = 255;
      let hi = 0;
      for (let i = c; i < img.rgba.length; i += 4) {
        lo = Math.min(lo, img.rgba[i]);
        hi = Math.max(hi, img.rgba[i]);
      }
      return [lo, hi];
    };
    const near = (img: RawImage, c: number, want: number): void => {
      for (const v of range(img, c)) expect(Math.abs(v - want * 255), `channel ${c}`).toBeLessThanOrEqual(1);
    };
    // Metalness is the third column; granite.js leaves it alone.
    near(g6.materials.granite.orm!, 2, graniteMetal);
    // granite.js replaces the roughness code with mix(.839, .432, quartz), so the table's .88 never applies.
    const [lo, hi] = range(g6.materials.granite.orm!, 1);
    expect(lo).toBeGreaterThanOrEqual(Math.floor(0.432 * 255));
    expect(hi).toBeLessThanOrEqual(Math.ceil(0.839 * 255));
    near(g6.materials.heath.orm!, 1, heathRough);
    near(g6.materials.heath.orm!, 2, heathMetal);
  });

  it('the vale: vertex colours are scaled into range by the adapter, not left for the cook', () => {
    for (const a of vale) {
      for (const p of a.mesh.primitives) {
        let max = 0;
        for (let i = 0; i < (p.colors?.length ?? 0); i++) max = Math.max(max, p.colors![i]);
        expect(max, `${a.id} ${p.slot}`).toBeLessThanOrEqual(1);
      }
    }
  });

  it('two loads share no image object', async () => {
    const again = await loadVale(ROOT, createGateLog());
    const first = new Set(vale.flatMap(images));
    for (const img of again.flatMap(images)) expect(first.has(img)).toBe(false);
  });

  it('the fallout kit: an abutment and a span, at least four furniture pieces under 2.5 m', () => {
    checkCommon(fallout, logs.fallout);
    const bridge = fallout.filter((a) => a.kind === 'bridge');
    expect(bridge.some((a) => a.bridgeRole === 'abutment')).toBe(true);
    expect(bridge.some((a) => a.bridgeRole === 'span')).toBe(true);
    for (const a of fallout) if (a.kind !== 'bridge') expect(a.bridgeRole, a.id).toBeUndefined();
    const furniture = fallout.filter((a) => a.kind === 'furniture');
    expect(furniture.length).toBeGreaterThanOrEqual(4);
    for (const f of furniture) expect(Math.max(...size(f)), f.id).toBeLessThan(2.5);
  });

  it('together: at least twelve rocks and distinct ids across the loaders', () => {
    const all = [...town, ...vale, ...fallout];
    expect(all.filter((a) => a.kind === 'rock').length).toBeGreaterThanOrEqual(12);
    expect(new Set(all.map((a) => a.id)).size).toBe(all.length);
  });
});
