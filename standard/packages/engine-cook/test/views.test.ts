import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseCatalog, parseCatalogShard, parseWorld, type CatalogShard } from '@pof-std/contracts';
import { verifyWorld } from '../src/index.ts';
import { encodePhf1, decodePhf1 } from '@pof-std/engine-world';
import { ASSET_CACHE_BUDGET_BYTES, textureLevel } from '../src/verify/sceneFromCatalog.ts';
import { groundHeight, renderViews } from '../src/verify/views.ts';
import { buildWorld, cookChecker, cookKit, type Kit } from './verifyFixture.ts';

let base: string;
let views: string;
let kit: Kit;
let redWorld: string;
beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), 'cook-views-'));
  kit = await cookKit(join(base, 'kit'));
  const root = await buildWorld(kit, join(base, 'world'), { cells: 1, redRoot: true });
  redWorld = root;
  views = join(base, 'views');
  const r = await verifyWorld({ root, transcodeSample: 0, views: true, viewsDir: views });
  expect(r.problems).toEqual([]);
});
afterAll(async () => {
  await rm(base, { recursive: true, force: true });
});

async function read(name: string) {
  const { data, info } = await sharp(join(views, name)).raw().toBuffer({ resolveWithObject: true });
  const at = (x: number, y: number) => Array.from(data.subarray((y * info.width + x) * info.channels, (y * info.width + x) * info.channels + 3));
  return { info, at };
}

const near = (px: number[], rgb: number[], tolerance: number) => px.every((v, i) => Math.abs(v - rgb[i]) <= tolerance);

describe('software views', () => {
  it('draws a one-cell world with a flat red terrain red at the centre of the overview, at 960x540', async () => {
    const { info, at } = await read('overview.png');
    expect([info.width, info.height]).toEqual([960, 540]);
    const centre = at(480, 270);
    expect(near(centre, [255, 0, 0], 40), `centre ${centre}`).toBe(true);
    // The grid is square, so the overview letterboxes: the left edge is background, not terrain.
    expect(at(10, 270)).not.toEqual(centre);
  });

  it('writes an eye-level and an oblique view per teleport; both see the red ground', async () => {
    // Eye: 1.7 m up, the bottom row looks 35 degrees down, onto the ground 2.4 m ahead. Oblique: the centre is the teleport.
    for (const [name, x, y] of [['gate-eye.png', 480, 530], ['gate-oblique.png', 480, 270]] as const) {
      const { info, at } = await read(name);
      expect([info.width, info.height]).toEqual([960, 540]);
      const ground = at(x, y);
      expect(near(ground, [255, 0, 0], 60), `${name} ground ${ground}`).toBe(true);
    }
    // At eye level, looking along the horizon over a 16 m world: the top of the frame is sky.
    const eye = await read('gate-eye.png');
    expect(near(eye.at(480, 5), [255, 0, 0], 60)).toBe(false);
  });
});

/** The parsed documents of a world folder, as the verifier hands them to the views. */
async function load(root: string) {
  const json = async (rel: string) => JSON.parse(await readFile(join(root, rel), 'utf8'));
  const unwrap = <T>(r: { ok: true; value: T } | { ok: false }): T => {
    if (!r.ok) throw new Error('fixture document fails its contract');
    return r.value;
  };
  const world = unwrap(parseWorld(await json('world.json')));
  const catalog = unwrap(parseCatalog(await json('catalog.json')));
  const shards: CatalogShard[] = [];
  for (const e of catalog.shards) shards.push(unwrap(parseCatalogShard(await json(e.path))));
  return { root, world, catalog, shards };
}

describe('the views asset cache', () => {
  it('never holds more decoded bytes than its budget while a multi-cell world is drawn, and evicts to stay inside it', async () => {
    const data = await load(await buildWorld(kit, join(base, 'multi'), { room: true }));
    // A 16x16 texture decodes to 1,024 bytes; with a heightfield and two meshes one view needs more than 1,100.
    const tight = await renderViews({ ...data, dir: join(base, 'tight'), cacheBudgetBytes: 1100 });
    expect(tight.files).toHaveLength(3);
    expect(tight.cache.budgetBytes).toBe(1100);
    expect(tight.cache.peakBytes).toBeGreaterThan(0);
    expect(tight.cache.peakBytes).toBeLessThanOrEqual(1100);
    expect(tight.cache.evictions).toBeGreaterThan(0);
    // The default is 512 MiB; the same world fits whole, so nothing is evicted and the views are the same pixels.
    const roomy = await renderViews({ ...data, dir: join(base, 'roomy') });
    expect(roomy.cache).toEqual({ peakBytes: expect.any(Number), budgetBytes: ASSET_CACHE_BUDGET_BYTES, evictions: 0 });
    expect(ASSET_CACHE_BUDGET_BYTES).toBe(536_870_912);
    for (const name of ['overview.png', 'gate-eye.png', 'gate-oblique.png']) {
      expect(await readFile(join(base, 'tight', name))).toEqual(await readFile(join(base, 'roomy', name)));
    }
  });
});

describe('the views texture target', () => {
  it('picks min(levels - 1, max(0, floor(log2(max(width, height) / target))))', () => {
    expect([256, 512, 1024, 4096].map((n) => textureLevel(1040, 1040, 11, n))).toEqual([2, 1, 0, 0]);
    expect(textureLevel(16, 16, 5, 256)).toBe(0);
    expect(textureLevel(16, 16, 5, 64)).toBe(0);
    // Never past the last level the container holds.
    expect(textureLevel(4096, 4096, 3, 64)).toBe(2);
  });

  it('samples a 512-texel terrain at its finest level with a larger target, and keeps the default output unchanged', async () => {
    const checker = await cookChecker(join(base, 'checker'));
    const data = await load(await buildWorld(kit, join(base, 'checker-world'), { cells: 1, redRoot: true, detailTexture: checker }));
    await renderViews({ ...data, dir: join(base, 'tex-default') });
    await renderViews({ ...data, dir: join(base, 'tex-256'), viewTexels: 256 });
    await renderViews({ ...data, dir: join(base, 'tex-512'), viewTexels: 512 });
    const png = (d: string) => readFile(join(base, d, 'gate-eye.png'));
    expect(await png('tex-256')).toEqual(await png('tex-default'));
    expect(await png('tex-512')).not.toEqual(await png('tex-default'));
    // At 256 the checker is sampled at level 1, averaged to grey; at 512 the black and white squares show.
    const spread = async (d: string) => {
      const { data: px, info } = await sharp(join(base, d, 'gate-eye.png')).raw().toBuffer({ resolveWithObject: true });
      const row = info.height - 10;
      const values = Array.from({ length: info.width }, (_, x) => px[(row * info.width + x) * info.channels]);
      return Math.max(...values) - Math.min(...values);
    };
    expect(await spread('tex-default')).toBeLessThan(40);
    expect(await spread('tex-512')).toBeGreaterThan(100);
  });
});

describe('the ground height under a viewpoint', () => {
  // 3 samples 2 m apart; height rises 1 m per metre in x and 0.5 m per metre in z (0..6 m over 0..65535 * 6 / 6).
  const sloped = (() => {
    const heights = new Uint16Array(9);
    for (let iz = 0; iz < 3; iz++) for (let ix = 0; ix < 3; ix++) heights[iz * 3 + ix] = ((ix * 2 + iz * 2 * 0.5) * 65535) / 6;
    const r = decodePhf1(encodePhf1({ samples: 3, spacing: 2, heightMin: 0, heightMax: 6, heights }));
    if (!r.ok) throw new Error(r.detail);
    return r.value;
  })();
  const close = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1e-3);

  it('is exact at the samples', () => {
    close(groundHeight(sloped, 0, 0), 0);
    close(groundHeight(sloped, 2, 0), 2);
    close(groundHeight(sloped, 0, 2), 1);
    close(groundHeight(sloped, 2, 2), 3);
  });

  it('is bilinear between samples', () => {
    close(groundHeight(sloped, 1, 0), 1);
    close(groundHeight(sloped, 1, 1), 1.5);
    close(groundHeight(sloped, 2.5, 3.5), 4.25);
  });

  it('is correct in the last row and column of the cell', () => {
    close(groundHeight(sloped, 4, 4), 6);
    close(groundHeight(sloped, 4, 1), 4.5);
    close(groundHeight(sloped, 3, 4), 5);
  });
});

describe('extra viewpoints', () => {
  it('writes at-<k>-eye.png and at-<k>-oblique.png built exactly like a teleport standing on the ground', async () => {
    const data = await load(redWorld);
    const dir = join(base, 'at');
    // The teleport gate stands at (8, 0, 8) with yaw 0 on flat ground at 0: the same viewpoint gives the same pixels.
    const r = await renderViews({ ...data, dir, viewAt: [{ x: 8, z: 8, yawDegrees: 0 }, { x: 4, z: 12, yawDegrees: 90 }] });
    expect(r.problems).toEqual([]);
    expect(r.files.map((f) => f.slice(dir.length + 1))).toEqual([
      'overview.png', 'gate-eye.png', 'gate-oblique.png', 'at-1-eye.png', 'at-1-oblique.png', 'at-2-eye.png', 'at-2-oblique.png',
    ]);
    expect(await readFile(join(dir, 'at-1-eye.png'))).toEqual(await readFile(join(dir, 'gate-eye.png')));
    expect(await readFile(join(dir, 'at-1-oblique.png'))).toEqual(await readFile(join(dir, 'gate-oblique.png')));
    expect(await readFile(join(dir, 'at-2-eye.png'))).not.toEqual(await readFile(join(dir, 'gate-eye.png')));
  });

  it('reports a terrain that cannot be triangulated as one problem at its layer, not silently', async () => {
    const data = await load(redWorld);
    // 5 samples, 4 intervals: stride 3 does not divide them, so heightfieldTriangles throws a RangeError.
    data.shards[0].cells[0].detail.terrain!.stride = 3;
    const r = await renderViews({ ...data, dir: join(base, 'bad-stride') });
    expect(r.problems).toEqual([{ where: 'cell 0,0 detail', detail: expect.stringMatching(/^terrain cannot be triangulated: .*stride 3/) }]);
    expect(r.files).toHaveLength(3);
  });

  it('reports a point outside the grid as one world problem and still writes the other views', async () => {
    const dir = join(base, 'at-outside');
    const r = await verifyWorld({ root: redWorld, transcodeSample: 0, views: true, viewsDir: dir, viewAt: [{ x: 40, z: 5, yawDegrees: 0 }, { x: 8, z: 8, yawDegrees: 45 }] });
    expect(r.problems).toEqual([{ where: 'world', detail: expect.stringContaining('(40, 5)') }]);
    for (const name of ['overview.png', 'gate-eye.png', 'gate-oblique.png', 'at-2-eye.png', 'at-2-oblique.png']) {
      expect((await sharp(join(dir, name)).metadata()).width).toBe(960);
    }
    await expect(readFile(join(dir, 'at-1-eye.png'))).rejects.toThrow();
  });
});
