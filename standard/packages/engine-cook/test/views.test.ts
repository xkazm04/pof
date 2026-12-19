import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseCatalog, parseCatalogShard, parseWorld, type CatalogShard } from '@pof-std/contracts';
import { verifyWorld } from '../src/index.ts';
import { ASSET_CACHE_BUDGET_BYTES } from '../src/verify/sceneFromCatalog.ts';
import { renderViews } from '../src/verify/views.ts';
import { buildWorld, cookKit, type Kit } from './verifyFixture.ts';

let base: string;
let views: string;
let kit: Kit;
beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), 'cook-views-'));
  kit = await cookKit(join(base, 'kit'));
  const root = await buildWorld(kit, join(base, 'world'), { cells: 1, redRoot: true });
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
