import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TextureResourceSchema } from '@pof-std/contracts';
import { readKtx2Info, uastcLevelBytes } from '@pof-std/engine-world';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  canonicalJson,
  createGateLog,
  createTextureCooker,
  ktxArgs,
  openBlobStore,
  openCookCache,
  repack,
  TEXTURE_CODEC_VERSION,
  textureCacheKey,
  writeFakeKtxTool,
  type FakeKtxToolOptions,
  type GateLog,
  type RawImage,
  type TextureCooker,
  type TextureJob,
} from '../src/index.ts';

const sha = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');

function solid(width: number, height: number, rgba: [number, number, number, number]): RawImage {
  const px = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) px.set(rgba, i * 4);
  return { width, height, rgba: px };
}

function noise(width: number, height: number, seed: number): RawImage {
  const px = new Uint8Array(width * height * 4);
  let s = seed >>> 0;
  for (let i = 0; i < px.length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    px[i] = (i & 3) === 3 ? 255 : s >>> 24;
  }
  return { width, height, rgba: px };
}

const job = (image: RawImage, o: Partial<Omit<TextureJob, 'image'>> = {}): TextureJob => ({
  image,
  role: 'baseColor',
  channels: 'rgb',
  supercompression: 'none',
  gutter: 0,
  ...o,
});

/**
 * Each of these tests starts the stand-in tool (a Node process importing sharp) one to five times. Unloaded they
 * take 0.1 to 1.3 s; with the whole Standard suite running in parallel four sequential starts have passed the 5 s
 * default (measured 2026-12-19), so they get 30 s.
 */
const SPAWNS = { timeout: 30_000 };

interface Run {
  start: number;
  end: number;
}

describe('createTextureCooker (stand-in tool)', () => {
  let dir: string;
  let log: GateLog;
  let cooker: TextureCooker | undefined;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'pof-texture-'));
    log = createGateLog();
  });
  afterEach(async () => {
    await cooker?.close();
    cooker = undefined;
    await rm(dir, { recursive: true, force: true });
  });

  const setup = async (o: { jobs?: number; tool?: FakeKtxToolOptions; timeoutMs?: number } = {}) => {
    const tool = await writeFakeKtxTool(join(dir, 'tool'), o.tool);
    const store = openBlobStore(join(dir, 'world'));
    const cache = openCookCache(join(dir, 'cache'));
    const tmpDir = join(dir, 'tmp');
    cooker = createTextureCooker({ tool, store, cache, jobs: o.jobs ?? 1, tmpDir, log, timeoutMs: o.timeoutMs });
    return { tool, store, cache, tmpDir, cooker };
  };
  const runs = async (): Promise<Run[]> => {
    let text = '';
    try {
      text = await readFile(join(dir, 'tool', 'spawns.log'), 'utf8');
    } catch {
      return [];
    }
    return text
      .trim()
      .split('\n')
      .filter((l) => l.length > 0)
      .map((l) => {
        const [start, end] = l.split(' ').map(Number);
        return { start, end };
      });
  };

  it('refuses a side that is not a multiple of 4 with gate texture-size, before any tool run', async () => {
    const { cooker } = await setup();
    await expect(cooker.cook(job(solid(6, 4, [1, 2, 3, 255])))).rejects.toThrow(/6x4/);
    expect(log.all()).toEqual([expect.objectContaining({ gate: 'texture-size', state: 'refuse' })]);
    expect(await runs()).toEqual([]);
  });

  it('refuses sides outside 4..8192 and an rgba buffer of the wrong length', async () => {
    const { cooker } = await setup();
    await expect(cooker.cook(job({ width: 0, height: 4, rgba: new Uint8Array(0) }))).rejects.toThrow();
    await expect(cooker.cook(job({ width: 8196, height: 4, rgba: new Uint8Array(8196 * 16) }))).rejects.toThrow();
    await expect(cooker.cook(job({ width: 4, height: 4, rgba: new Uint8Array(63) }))).rejects.toThrow(/64/);
    expect(log.all().map((f) => [f.gate, f.state])).toEqual([
      ['texture-size', 'refuse'],
      ['texture-size', 'refuse'],
      ['texture-pixels', 'refuse'],
    ]);
    expect(await runs()).toEqual([]);
  });

  it('returns a descriptor whose levels match the stored blob and pass the contract', SPAWNS, async () => {
    const { cooker, store } = await setup();
    const d = await cooker.cook(job(noise(16, 8, 1), { role: 'emissive', channels: 'rgba', gutter: 2 }));
    expect(TextureResourceSchema.safeParse(d).success).toBe(true);
    expect(d).toMatchObject({
      kind: 'texture',
      codec: 'ktx2-uastc',
      codecVersion: 1,
      width: 16,
      height: 8,
      supercompression: 'none',
      channels: 'rgba',
      transfer: 'srgb',
      role: 'emissive',
      gutter: 2,
    });
    const blob = await store.get(d.sha256);
    expect(d.bytes).toBe(blob.byteLength);
    const info = readKtx2Info(blob);
    if (!info.ok) throw new Error(info.detail);
    expect(info.value.levelCount).toBe(5);
    expect(d.levels.map((l) => [l.offset, l.bytes])).toEqual(info.value.levels.map((l) => [l.offset, l.bytes]));
    for (const [i, l] of d.levels.entries()) {
      expect(l.bytes).toBe(uastcLevelBytes(16, 8, i));
      expect(l.sha256).toBe(sha(blob.subarray(l.offset, l.offset + l.bytes)));
    }
  });

  it('describes a zstd texture by its stored (compressed) level bytes, linear for a data role', SPAWNS, async () => {
    const { cooker, store } = await setup();
    const d = await cooker.cook(job(noise(32, 32, 2), { role: 'normal', supercompression: 'zstd' }));
    expect(TextureResourceSchema.safeParse(d).success).toBe(true);
    expect(d.transfer).toBe('linear');
    expect(d.supercompression).toBe('zstd');
    const blob = await store.get(d.sha256);
    const info = readKtx2Info(blob);
    if (!info.ok) throw new Error(info.detail);
    expect(info.value.supercompression).toBe('zstd');
    expect(d.levels.map((l) => [l.offset, l.bytes])).toEqual(info.value.levels.map((l) => [l.offset, l.bytes]));
    for (const l of d.levels) expect(l.sha256).toBe(sha(blob.subarray(l.offset, l.offset + l.bytes)));
  });

  it('does not start the tool again for the same pixels while the blob is in the store', SPAWNS, async () => {
    const { cooker, store } = await setup();
    const image = noise(8, 8, 3);
    const a = await cooker.cook(job(image));
    const b = await cooker.cook(job(image, { gutter: 4 }));
    expect(b).toEqual({ ...a, gutter: 4 });
    expect((await runs()).length).toBe(1);
    // A cache entry whose blob is gone is not a hit.
    await unlink(store.pathOf(a.sha256));
    const c = await cooker.cook(job(image));
    expect(c.sha256).toBe(a.sha256);
    expect(await store.has(a.sha256)).toBe(true);
    expect((await runs()).length).toBe(2);
  });

  it('cooks a different role, channel count or supercompression of the same pixels anew', SPAWNS, async () => {
    const { cooker } = await setup();
    const image = noise(8, 8, 4);
    await cooker.cook(job(image));
    await cooker.cook(job(image, { role: 'orm' }));
    await cooker.cook(job(image, { channels: 'rgba' }));
    await cooker.cook(job(image, { supercompression: 'zstd' }));
    expect((await runs()).length).toBe(4);
  });

  it('gives two different images of the same size different sha256', SPAWNS, async () => {
    const { cooker } = await setup();
    const a = await cooker.cook(job(solid(8, 8, [255, 0, 0, 255])));
    const b = await cooker.cook(job(solid(8, 8, [0, 0, 255, 255])));
    expect(a.sha256).not.toBe(b.sha256);
    expect(a.levels[0].sha256).not.toBe(b.levels[0].sha256);
  });

  it('never has more than `jobs` tool processes alive', SPAWNS, async () => {
    // Each run sleeps 1 s after starting, so two started together overlap even when process start-up is slow.
    const { cooker } = await setup({ jobs: 2, tool: { delayMs: 1000 } });
    await Promise.all([1, 2, 3, 4, 5].map((s) => cooker.cook(job(noise(8, 8, 10 + s)))));
    const r = await runs();
    expect(r.length).toBe(5);
    let peak = 0;
    for (const a of r) peak = Math.max(peak, r.filter((b) => b.start <= a.start && a.start < b.end).length);
    // Never more than two alive, and the limit is used.
    expect(peak).toBeLessThanOrEqual(2);
    expect(peak).toBeGreaterThanOrEqual(2);
  });

  it('rejects naming the role and size when the tool exits 1, and leaves nothing behind', SPAWNS, async () => {
    const { cooker, tmpDir } = await setup({ tool: { fail: true } });
    const image = noise(8, 8, 5);
    await expect(cooker.cook(job(image, { role: 'normal' }))).rejects.toThrow(/normal.*8x8/);
    const refusals = log.all().filter((f) => f.state === 'refuse');
    expect(refusals.length).toBe(1);
    expect(refusals[0].gate).toBe('texture-encode');
    expect(await readdir(tmpDir)).toEqual([]);
    await expect(readdir(join(dir, 'world', 'blobs'))).rejects.toThrow();
    await expect(readdir(join(dir, 'cache'))).rejects.toThrow();
  });

  it('rejects when the tool writes a file that is not a KTX2 container', SPAWNS, async () => {
    const { cooker, tmpDir } = await setup({ tool: { corrupt: true } });
    await expect(cooker.cook(job(noise(8, 8, 6), { role: 'orm' }))).rejects.toThrow(/orm.*8x8/);
    expect(log.all().filter((f) => f.state === 'refuse').length).toBe(1);
    expect(await readdir(tmpDir)).toEqual([]);
    await expect(readdir(join(dir, 'world', 'blobs'))).rejects.toThrow();
  });

  it('rejects when the tool runs past the timeout', SPAWNS, async () => {
    const { cooker, tmpDir } = await setup({ tool: { delayMs: 5000 }, timeoutMs: 300 });
    await expect(cooker.cook(job(noise(8, 8, 7), { role: 'light' }))).rejects.toThrow(/light.*8x8.*timed out/);
    expect(log.all().filter((f) => f.state === 'refuse').length).toBe(1);
    expect(await readdir(tmpDir)).toEqual([]);
  });

  it('close waits for running jobs and rejects new ones', SPAWNS, async () => {
    const { cooker } = await setup({ tool: { delayMs: 200 } });
    let done = false;
    const running = cooker.cook(job(noise(8, 8, 8))).then((d) => {
      done = true;
      return d;
    });
    await new Promise((r) => setTimeout(r, 20));
    await cooker.close();
    expect(done).toBe(true);
    await running;
    await expect(cooker.cook(job(noise(8, 8, 9)))).rejects.toThrow(/closed/);
  });
});

describe('textureCacheKey', () => {
  const job = { pixels: 'p'.repeat(64), width: 16, height: 16, role: 'baseColor' as const, channels: 'rgb' as const, supercompression: 'zstd' as const, gutter: 0 };

  it('holds the full argument list ktxArgs builds, besides the tool sha256 and the codec version', () => {
    const key = textureCacheKey(job, 't'.repeat(64)) as { args: string[]; toolSha256: string; codecVersion: number };
    expect(key.args).toEqual(ktxArgs(job, 'input.png', 'output.ktx2'));
    expect(key.args).toContain('--zstd');
    expect([key.toolSha256, key.codecVersion]).toEqual(['t'.repeat(64), TEXTURE_CODEC_VERSION]);
  });

  it('changes when the arguments change, with the same tool and codec version', () => {
    const tool = 't'.repeat(64);
    const base = canonicalJson(textureCacheKey(job, tool));
    const other = (j: Parameters<typeof ktxArgs>[0], i: string, o: string) => [...ktxArgs(j, i, o), '--uastc-rdo'];
    expect(canonicalJson(textureCacheKey(job, tool, other))).not.toBe(base);
    expect(canonicalJson(textureCacheKey(job, tool))).toBe(base);
  });
});

describe('repack', () => {
  const grey = (size: number, v: number): RawImage => solid(size, size, [v, v, v, 255]);

  it('builds one RGBA image from channels of others at a resized resolution', async () => {
    const out = await repack(
      [
        { image: grey(8, 40), from: 0 },
        { image: grey(16, 120), from: 1 },
        { image: grey(4, 200), from: 2 },
      ],
      4,
      4,
    );
    expect(out.width).toBe(4);
    expect(out.height).toBe(4);
    expect(Array.from(out.rgba)).toEqual(Array.from({ length: 16 }, () => [40, 120, 200, 255]).flat());
  });

  it('inverts on request, takes alpha from a source when given four, and ignores the source alpha when resizing', async () => {
    const translucent = solid(8, 8, [90, 90, 90, 0]);
    const out = await repack(
      [
        { image: translucent, from: 0 },
        { image: grey(8, 60), from: 1, invert: true },
        { image: grey(8, 10), from: 2 },
        { image: solid(8, 8, [0, 0, 0, 77]), from: 3 },
      ],
      4,
      8,
    );
    expect(out.width).toBe(4);
    expect(out.height).toBe(8);
    expect(Array.from(out.rgba.subarray(0, 4))).toEqual([90, 195, 10, 77]);
    expect(Array.from(out.rgba.subarray(out.rgba.length - 4))).toEqual([90, 195, 10, 77]);
  });
});
