/**
 * Media facts measured at ingest (`@/lib/game-status/mediaFacts`): peaks are the loudest sample per bucket; a GIF's
 * frame times, size and strip come from the file; a file Poof cannot find keeps the agent's values and is reported;
 * audio is decoded with ffmpeg (skipped where ffmpeg is not installed). Every test runs over its own temp folders.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { measureGif, peaksOf, stripRelOf, withMeasuredMedia } from '@/lib/game-status/mediaFacts';
import { AssetMediaSchema } from '@/lib/game-status/assetMedia';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

let tmp: string;
let root: string;
let pofDir: string;

const hasFfmpeg = (() => {
  try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore', windowsHide: true }); return true; } catch { return false; }
})();

/** A 16-bit mono PCM WAV of `samples` (-1..1) at `rate`. */
function wav(samples: number[], rate = 8000): Buffer {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((s, i) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s)) * 32767), i * 2));
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

beforeAll(async () => {
  tmp = makeTempDir('media-facts-');
  root = path.join(tmp, 'game');
  pofDir = path.join(tmp, 'pof', 'games', 'g');
  fs.mkdirSync(path.join(root, 'clips'), { recursive: true });
  fs.mkdirSync(path.join(pofDir, 'media'), { recursive: true });
  const frame = (r: number) => sharp({ create: { width: 4, height: 3, channels: 4, background: { r, g: 0, b: 0, alpha: 1 } } }).png().toBuffer();
  const frames = [await frame(255), await frame(0), await frame(128)];
  fs.writeFileSync(path.join(root, 'clips', 'swing.gif'), await sharp(frames, { join: { animated: true } }).gif({ delay: [50, 100, 150], loop: 0 }).toBuffer());
  // One second at 8 kHz: silent first half, a 0.5 square second half.
  fs.writeFileSync(path.join(pofDir, 'media', 'line.wav'), wav(Array.from({ length: 8000 }, (_, i) => (i < 4000 ? 0 : i % 2 ? 0.5 : -0.5))));
});
afterAll(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

const deps = () => ({ gameRoot: root, pofDir });

describe('peaksOf', () => {
  it('keeps the loudest |sample| per bucket, 0..1, and never more buckets than samples', () => {
    expect(peaksOf(new Float32Array([0, -0.5, 0.25, 1.5]), 2)).toEqual([0.5, 1]);
    expect(peaksOf(new Float32Array([0.1, 0.2]), 200)).toEqual([0.1, 0.2]);
    expect(peaksOf(new Float32Array(1000).fill(0.3))).toHaveLength(200);
  });
});

describe('measureGif', () => {
  it('reads frame times and size from the file and writes the frame strip into the Poof area', async () => {
    const g = await measureGif(path.join(root, 'clips', 'swing.gif'), 'clips/swing.gif', pofDir);
    expect(g).toMatchObject({ frames: [50, 100, 150], durationMs: 300, w: 4, h: 3, strip: 'strips/clips/swing.strip.png' });
    const strip = await sharp(fs.readFileSync(path.join(pofDir, 'strips', 'clips', 'swing.strip.png'))).metadata();
    expect([strip.width, strip.height]).toEqual([4, 9]);
    expect(fs.existsSync(path.join(root, 'strips'))).toBe(false);
  });
  it('lets go of the game file: it can be replaced and deleted right after', async () => {
    const clip = path.join(root, 'clips', 'free.gif');
    fs.copyFileSync(path.join(root, 'clips', 'swing.gif'), clip);
    await measureGif(clip, 'clips/free.gif', pofDir);
    expect(() => fs.rmSync(clip)).not.toThrow();
  });
  it('names the strip after the path', () => {
    expect(stripRelOf('media\\a\\b.GIF')).toBe('strips/media/a/b.strip.png');
  });
});

describe('withMeasuredMedia', () => {
  it('replaces the given GIF facts with measured ones and reports a file it cannot find', async () => {
    const { assets, report } = await withMeasuredMedia('g', [
      { id: 'clips/swing.gif', name: 'Swing', media: { type: 'gif', basis: 'derived', from: 'sheet.png', frames: 8, durationMs: 999 } },
      { id: 'clips/gone.gif', name: 'Gone', media: { type: 'gif', basis: 'derived', from: 'sheet.png', frames: 4 } },
      { id: 'art/still.webp', name: 'Still', media: { type: 'image', basis: 'real', from: 'x.png' } },
    ], deps());
    const [swing, gone, still] = assets as { media: Record<string, unknown> }[];
    expect(swing.media).toMatchObject({ frames: [50, 100, 150], durationMs: 300, w: 4, h: 3, strip: 'strips/clips/swing.strip.png' });
    expect(AssetMediaSchema.safeParse(swing.media).success).toBe(true);
    expect(gone.media).toEqual({ type: 'gif', basis: 'derived', from: 'sheet.png', frames: 4 });
    expect(still.media).toEqual({ type: 'image', basis: 'real', from: 'x.png' });
    expect(report.measured).toBe(1);
    expect(report.unmeasured).toEqual([{ id: 'clips/gone.gif', reason: expect.stringContaining('no file') }]);
  });
  it('passes a malformed body through for importAssets to refuse', async () => {
    expect((await withMeasuredMedia('g', 'nope', deps())).assets).toBe('nope');
  });
  it.skipIf(!hasFfmpeg)('decodes audio for its duration and peaks', async () => {
    const { assets, report } = await withMeasuredMedia('g', [
      { id: 'media/line.wav', name: 'Line', media: { type: 'audio', basis: 'real', from: 'line.wav' } },
    ], deps());
    const m = (assets as { media: { durationMs: number; peaks: number[] } }[])[0].media;
    expect(report.measured).toBe(1);
    expect(m.durationMs).toBeGreaterThan(950);
    expect(m.durationMs).toBeLessThan(1050);
    expect(m.peaks).toHaveLength(200);
    expect(Math.max(...m.peaks.slice(0, 90))).toBeLessThan(0.01);
    expect(Math.min(...m.peaks.slice(110))).toBeGreaterThan(0.4);
    expect(AssetMediaSchema.safeParse(m).success).toBe(true);
  });
});
