import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { verifyWorld } from '../src/index.ts';
import { buildWorld, cookKit } from './verifyFixture.ts';

let base: string;
let views: string;
beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), 'cook-views-'));
  const kit = await cookKit(join(base, 'kit'));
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
