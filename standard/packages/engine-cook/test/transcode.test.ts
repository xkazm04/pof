import { createHash } from 'node:crypto';
import { readKtx2Info, uastcLevelBytes } from '@pof-std/engine-world';
import { beforeAll, describe, expect, it } from 'vitest';
import { encodeFakeKtx2, type FakeKtxImage } from '../src/fakeKtx.ts';
import { loadTranscoder, type Transcoder } from '../src/verify/transcode.ts';

const RED = [255, 0, 0, 255];
const BLUE = [0, 0, 255, 255];

/** Left half red, right half blue. */
function halves(size: number): FakeKtxImage {
  const rgba = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) rgba.set(x < size / 2 ? RED : BLUE, (y * size + x) * 4);
  return { width: size, height: size, rgba };
}

function pixel(data: Uint8Array, width: number, x: number, y: number): number[] {
  return Array.from(data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4));
}

function expectHalves(data: Uint8Array, width: number, height: number): void {
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) expect(pixel(data, width, x, y), `pixel ${x},${y}`).toEqual(x < width / 2 ? RED : BLUE);
}

describe('the stand-in encoder through the Basis transcoder', () => {
  let t: Transcoder;
  beforeAll(async () => {
    t = await loadTranscoder();
  });

  for (const zstd of [undefined, 3]) {
    const label = zstd === undefined ? 'uncompressed' : 'zstd';
    it(`decodes an 8x8 red|blue image to exactly those colours at level 0, and level 1 to their mean (${label})`, () => {
      const ktx = encodeFakeKtx2(halves(8), { channels: 'rgb', transfer: 'srgb', zstdLevel: zstd });
      const l0 = t.transcode(ktx, 0, 'rgba32');
      if (!l0.ok) throw new Error(l0.detail);
      expect([l0.width, l0.height, l0.data.length]).toEqual([8, 8, 256]);
      expectHalves(l0.data, 8, 8);
      // Level 1 is 4x4: one solid block, so one colour, the box-filtered mean of red and blue.
      const l1 = t.transcode(ktx, 1, 'rgba32');
      if (!l1.ok) throw new Error(l1.detail);
      expect([l1.width, l1.height]).toEqual([4, 4]);
      for (let i = 0; i < 16; i++) expect(Array.from(l1.data.subarray(i * 4, i * 4 + 4))).toEqual([128, 0, 128, 255]);
    });

    it(`keeps red|blue at level 1 of a 16x16 image (${label})`, () => {
      const ktx = encodeFakeKtx2(halves(16), { channels: 'rgba', transfer: 'linear', zstdLevel: zstd });
      const l1 = t.transcode(ktx, 1, 'rgba32');
      if (!l1.ok) throw new Error(l1.detail);
      expect([l1.width, l1.height]).toEqual([8, 8]);
      expectHalves(l1.data, 8, 8);
    });
  }

  it('transcodes to BC7: one 16-byte block per 4x4', () => {
    const ktx = encodeFakeKtx2(halves(16), { channels: 'rgb', transfer: 'srgb' });
    const r = t.transcode(ktx, 0, 'bc7');
    if (!r.ok) throw new Error(r.detail);
    expect([r.width, r.height, r.data.length]).toEqual([16, 16, 16 * 16]);
  });

  it('answers ok: false for bytes that are not a KTX2 file and for a level that does not exist', () => {
    expect(t.transcode(new Uint8Array(100), 0, 'rgba32').ok).toBe(false);
    const ktx = encodeFakeKtx2(halves(8), { channels: 'rgb', transfer: 'srgb' });
    const r = t.transcode(ktx, 4, 'rgba32');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.detail).toContain('level 4');
  });
});

describe('encodeFakeKtx2', () => {
  it('writes a container readKtx2Info accepts, with the level count and sizes uastcLevelBytes predicts', () => {
    for (const [w, h] of [
      [16, 8],
      [12, 20],
      [4, 4],
      [64, 64],
    ]) {
      const rgba = new Uint8Array(w * h * 4).map((_, i) => (i * 31) & 255);
      const info = readKtx2Info(encodeFakeKtx2({ width: w, height: h, rgba }, { channels: 'rgba', transfer: 'srgb' }));
      if (!info.ok) throw new Error(info.detail);
      const levels = Math.floor(Math.log2(Math.max(w, h))) + 1;
      expect([info.value.vkFormat, info.value.width, info.value.height, info.value.levelCount]).toEqual([0, w, h, levels]);
      expect(info.value.levels.map((l) => l.bytes)).toEqual(Array.from({ length: levels }, (_, i) => uastcLevelBytes(w, h, i)));
      // Smallest level first in the file: level 0 has the highest offset.
      const offsets = info.value.levels.map((l) => l.offset);
      expect([...offsets].sort((a, b) => b - a)).toEqual(offsets);
    }
  });

  it('declares channel type UASTC_RGBA only for an rgba image with a texel below alpha 255, as ktx does', () => {
    const channelType = (b: Uint8Array) => b[new DataView(b.buffer, b.byteOffset).getUint32(48, true) + 31];
    const opaque = halves(8);
    const translucent = halves(8);
    translucent.rgba[3] = 254;
    expect(channelType(encodeFakeKtx2(opaque, { channels: 'rgba', transfer: 'srgb' }))).toBe(0);
    expect(channelType(encodeFakeKtx2(translucent, { channels: 'rgba', transfer: 'srgb' }))).toBe(3);
    expect(channelType(encodeFakeKtx2(translucent, { channels: 'rgb', transfer: 'srgb' }))).toBe(0);
  });

  it('is deterministic, and different pixels give different bytes', () => {
    const hash = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
    const a = halves(8);
    const b = halves(8);
    b.rgba[0] = 0;
    const o = { channels: 'rgb', transfer: 'srgb', zstdLevel: 3 } as const;
    expect(hash(encodeFakeKtx2(a, o))).toBe(hash(encodeFakeKtx2(halves(8), o)));
    expect(hash(encodeFakeKtx2(a, o))).not.toBe(hash(encodeFakeKtx2(b, o)));
  });
});
