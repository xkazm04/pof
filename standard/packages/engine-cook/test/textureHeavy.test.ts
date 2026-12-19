/**
 * The real `ktx` 4.4.2 tool. Runs only with POF_COOK_HEAVY=1 (the gate never runs ktx):
 *   POF_COOK_HEAVY=1 npx vitest run --config standard/vitest.config.ts packages/engine-cook/test/textureHeavy.test.ts
 */
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readKtx2Info } from '@pof-std/engine-world';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { encodeFakeKtx2 } from '../src/fakeKtx.ts';
import { loadTranscoder } from '../src/verify/transcode.ts';
import {
  createGateLog,
  createTextureCooker,
  ktxArgs,
  locateKtx,
  openBlobStore,
  openCookCache,
  type KtxTool,
  type RawImage,
  type TextureJob,
} from '../src/index.ts';

const HEAVY = process.env.POF_COOK_HEAVY === '1';

function gradient(size: number): RawImage {
  const rgba = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) rgba.set([(x * 255) / (size - 1), (y * 255) / (size - 1), 128, 255], (y * size + x) * 4);
  return { width: size, height: size, rgba };
}

const job = (image: RawImage, o: Partial<TextureJob> = {}): TextureJob => ({
  image,
  role: 'baseColor',
  channels: 'rgb',
  supercompression: 'none',
  gutter: 0,
  ...o,
});

describe.skipIf(!HEAVY)('texture cooking with the real ktx tool', () => {
  let dir: string;
  let tool: KtxTool;
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'pof-texture-heavy-'));
    const located = await locateKtx();
    if (!located.ok) throw new Error(located.detail);
    tool = located.tool;
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const cookOnce = async (name: string, jobs: number, images: TextureJob[]) => {
    const store = openBlobStore(join(dir, name, 'world'));
    const cooker = createTextureCooker({ tool, store, cache: openCookCache(join(dir, name, 'cache')), jobs, tmpDir: join(dir, name, 'tmp'), log: createGateLog() });
    try {
      const out = await Promise.all(images.map((j) => cooker.cook(j)));
      return { out, store };
    } finally {
      await cooker.close();
    }
  };

  it('cooks a 256² gradient to a 9-level Basis container, the same bytes every time and at any job count', async () => {
    const g = job(gradient(256));
    const first = await cookOnce('a', 1, [g]);
    const d = first.out[0];
    const info = readKtx2Info(await first.store.get(d.sha256));
    if (!info.ok) throw new Error(info.detail);
    expect(info.value.levelCount).toBe(9);
    expect(info.value.vkFormat).toBe(0);
    const again = await cookOnce('b', 1, [g]); // cleared cache, fresh store
    const others = [1, 2, 3].map((k) => job(gradient(64 * k)));
    const wide = await cookOnce('c', 4, [...others, g]);
    const z = job(gradient(256), { supercompression: 'zstd', role: 'orm' });
    const zstd1 = (await cookOnce('d', 1, [z])).out[0];
    const zstd2 = (await cookOnce('e', 1, [z])).out[0]; // cleared cache, fresh store
    const line = (label: string, a: string, b: string) => console.info(`[heavy] ${label}: ${a} vs ${b} ${a === b ? 'EQUAL' : 'DIFFERENT'}`);
    line('1. 256² baseColor, run 1 vs run 2 with a cleared cache', d.sha256, again.out[0].sha256);
    line('2. 256² baseColor, jobs=1 vs jobs=4 (with 3 other textures in flight)', d.sha256, wide.out[3].sha256);
    line('3. 256² orm zstd, run 1 vs run 2 with a cleared cache', zstd1.sha256, zstd2.sha256);
    expect(again.out[0].sha256).toBe(d.sha256);
    expect(wide.out[3].sha256).toBe(d.sha256);
    expect(zstd1.supercompression).toBe('zstd');
    expect(zstd2.sha256).toBe(zstd1.sha256);
  }, 120_000);

  it('a real-tool texture transcodes through the transcoder wrapper', async () => {
    const { out, store } = await cookOnce('t', 1, [job(gradient(64)), job(gradient(64), { supercompression: 'zstd' })]);
    const t = await loadTranscoder();
    for (const d of out) {
      const blob = await store.get(d.sha256);
      const r = t.transcode(blob, 0, 'rgba32');
      if (!r.ok) throw new Error(r.detail);
      expect([r.width, r.height]).toEqual([64, 64]);
      const at = (x: number, y: number) => Array.from(r.data.subarray((y * 64 + x) * 4, (y * 64 + x) * 4 + 3));
      for (const [x, y] of [
        [0, 0],
        [63, 0],
        [0, 63],
        [40, 20],
      ]) {
        const want = [(x * 255) / 63, (y * 255) / 63, 128];
        at(x, y).forEach((v, c) => expect(Math.abs(v - want[c]), `pixel ${x},${y} channel ${c}`).toBeLessThanOrEqual(12));
      }
      expect(t.transcode(blob, 6, 'bc7').ok).toBe(true);
    }
  }, 60_000);

  it('the stand-in writes the header, DFD and level order of the real tool for a 16x8 input', async () => {
    const w = 16;
    const h = 8;
    // ktx writes channel type UASTC_RGBA only when some alpha is below 255: one opaque and one translucent rgba case.
    for (const [channels, role, supercompression, translucent] of [
      ['rgb', 'baseColor', 'none', false],
      ['rgba', 'normal', 'zstd', false],
      ['rgba', 'emissive', 'none', true],
    ] as const) {
      const rgba = new Uint8Array(w * h * 4).map((_, i) => ((i & 3) === 3 ? (translucent ? (i * 5) & 255 : 255) : (i * 37) & 255));
      const name = `${channels}-${supercompression}-${translucent}`;
      const png = join(dir, `in-${name}.png`);
      const real = join(dir, `real-${name}.ktx2`);
      const keep = channels === 'rgb' ? Buffer.from(rgba.filter((_, i) => (i & 3) !== 3)) : Buffer.from(rgba);
      await sharp(keep, { raw: { width: w, height: h, channels: channels === 'rgb' ? 3 : 4 } }).png({ compressionLevel: 1 }).toFile(png);
      const args = ktxArgs({ role, channels, supercompression, gutter: 0 }, png, real);
      const run = spawnSync(tool.path, args, { encoding: 'utf8' });
      expect(run.status, run.stderr).toBe(0);
      const a = new Uint8Array(await readFile(real));
      const b = encodeFakeKtx2({ width: w, height: h, rgba }, {
        channels,
        transfer: role === 'baseColor' || role === 'emissive' ? 'srgb' : 'linear',
        zstdLevel: supercompression === 'zstd' ? 3 : undefined,
      });
      const dv = (x: Uint8Array) => new DataView(x.buffer, x.byteOffset, x.byteLength);
      // Identifier and every header word up to the key/value offset (format, sizes, counts, scheme, DFD offset and length, KVD offset).
      expect(Array.from(b.subarray(0, 60))).toEqual(Array.from(a.subarray(0, 60)));
      // Supercompression global data offset and length.
      expect(Array.from(b.subarray(64, 80))).toEqual(Array.from(a.subarray(64, 80)));
      const dfdAt = dv(a).getUint32(48, true);
      const dfdLen = dv(a).getUint32(52, true);
      expect(Array.from(b.subarray(dfdAt, dfdAt + dfdLen))).toEqual(Array.from(a.subarray(dfdAt, dfdAt + dfdLen)));
      const ia = readKtx2Info(a);
      const ib = readKtx2Info(b);
      if (!ia.ok || !ib.ok) throw new Error('unreadable');
      expect(ib.value.levels.map((l) => l.uncompressedBytes)).toEqual(ia.value.levels.map((l) => l.uncompressedBytes));
      const order = (i: typeof ia.value) => i.levels.map((_, k) => k).sort((x, y) => i.levels[x].offset - i.levels[y].offset);
      expect(order(ib.value)).toEqual(order(ia.value));
      if (supercompression === 'none') expect(ib.value.levels).toEqual(ia.value.levels);
      // Key/value data: same keys and the same KTXwriterScParams; only the KTXwriter string differs.
      const kvd = (x: Uint8Array) => {
        const at = dv(x).getUint32(56, true);
        const end = at + dv(x).getUint32(60, true);
        const out: Record<string, string> = {};
        for (let p = at; p + 4 <= end; ) {
          const len = dv(x).getUint32(p, true);
          const text = new TextDecoder().decode(x.subarray(p + 4, p + 4 + len));
          const [k, v] = text.split('\0');
          out[k] = v;
          p += 4 + Math.ceil(len / 4) * 4;
        }
        return out;
      };
      const ka = kvd(a);
      const kb = kvd(b);
      expect(Object.keys(kb)).toEqual(Object.keys(ka));
      expect(kb.KTXwriterScParams).toBe(ka.KTXwriterScParams);
    }
  }, 60_000);

  it('locateKtx refuses the right file under the wrong sha256', async () => {
    const p = join(dir, 'tools.json');
    await writeFile(p, JSON.stringify({ ktx: { version: '4.4.2', path: tool.path, sha256: '00'.repeat(32) } }));
    const r = await locateKtx(p);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.detail).toContain('sha256');
      expect(r.detail).toContain(tool.sha256);
      expect(r.detail).toContain('4.4.2');
    }
  });
});
