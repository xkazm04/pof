/**
 * Server-only: the media facts Poof measures at ingest (`importAssets`), so no page ever probes a file:
 *
 *  - a GIF: each frame's display time in ms as the file stores it (`frames`), their sum (`durationMs`), the frame size
 *    (`w`, `h`) and a frame strip, every frame stacked top to bottom in one PNG (`strip`), written to
 *    `<pof game dir>/strips/<path>.strip.png` (Poof's own area, never the game's repo) and reused while it is newer
 *    than the GIF. Read with `sharp` (a direct dependency).
 *  - audio (mp3, ogg, wav): the duration and `PEAK_BUCKETS` peaks (the loudest sample of each bucket, 0..1 of full
 *    scale), from the file decoded to mono PCM by `ffmpeg` (the same system tool the voice lane uses).
 *
 * A measured key replaces what the agent gave for it (the file is the truth); a file Poof cannot find or read keeps
 * the agent's values and is reported in `unmeasured` with the reason, never filled with a guess.
 *
 * An import that names no `path` or no `media` means the stored ones (`MeasureDeps.stored`): a GIF or a sound whose file
 * is another one now is measured again under the facts it was registered with.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { pofGameDir, resolveGameFile, type PlacesDeps } from '@/lib/floor/read/places';
import { printOf } from '@/lib/floor/read/fingerprint';
import { AssetMediaSchema, withoutMeasured } from './assetMedia';
import { storedJson } from './damaged';
import { assetPath } from './stamps';
import type { AssetRow } from './statusDb';

export const PEAK_BUCKETS = 200;
/** Sample rate the audio is decoded at for peaks (enough for a 200-bar waveform, small to hold). */
const PEAK_RATE = 8000;
const AUDIO_EXT = new Set(['mp3', 'ogg', 'wav']);
const PARALLEL = 4;

/** The loudest |sample| of each of `buckets` equal slices, 0..1, three decimals; fewer buckets than samples never. */
export function peaksOf(samples: Float32Array, buckets = PEAK_BUCKETS): number[] {
  const n = Math.min(buckets, samples.length);
  const out: number[] = [];
  for (let b = 0; b < n; b++) {
    const from = Math.floor((b * samples.length) / n);
    const to = Math.floor(((b + 1) * samples.length) / n);
    let max = 0;
    for (let i = from; i < to; i++) {
      const v = Math.abs(samples[i]);
      if (Number.isFinite(v) && v > max) max = v;
    }
    out.push(Math.round(Math.min(1, max) * 1000) / 1000);
  }
  return out;
}

/** `media/a/b.gif` -> `strips/media/a/b.strip.png` (relative to the Poof game dir). */
export const stripRelOf = (rel: string): string => `strips/${rel.replace(/\\/g, '/').replace(/\.gif$/i, '')}.strip.png`;

/** `frames`: each frame's time in ms when the file stores delays, else the frame count (and no duration). */
export interface GifFacts { frames: number[] | number; durationMs?: number; w: number; h: number; strip: string }

export async function measureGif(abs: string, rel: string, pofDir: string): Promise<GifFacts> {
  // Read into memory: given a path, sharp keeps the game's file open after it is done (Windows then refuses to replace it).
  const gif = fs.readFileSync(abs);
  const meta = await sharp(gif, { animated: true }).metadata();
  const pages = meta.pages ?? 1;
  const h = meta.pageHeight ?? meta.height;
  if (!meta.width || !h) throw new Error('no frame size in the file');
  // A file without stored delays has no timing to report: the count only, never an invented rate.
  const delay = Array.isArray(meta.delay) && meta.delay.length === pages ? meta.delay.map((d) => Math.max(0, d)) : undefined;
  const strip = stripRelOf(rel);
  const stripAbs = path.join(pofDir, ...strip.split('/'));
  const fresh = fs.existsSync(stripAbs) && fs.statSync(stripAbs).mtimeMs >= fs.statSync(abs).mtimeMs;
  if (!fresh) {
    fs.mkdirSync(path.dirname(stripAbs), { recursive: true });
    const tmp = `${stripAbs}.${process.pid}.tmp`; // a half-written strip would count as fresh from then on
    fs.writeFileSync(tmp, await sharp(gif, { animated: true }).png({ compressionLevel: 9, palette: true }).toBuffer());
    fs.renameSync(tmp, stripAbs);
  }
  return delay
    ? { frames: delay, durationMs: delay.reduce((s, d) => s + d, 0), w: meta.width, h, strip }
    : { frames: pages, w: meta.width, h, strip };
}

export interface AudioFacts { durationMs: number; peaks: number[] }

/** Decode to mono f32 PCM with ffmpeg. Rejects when ffmpeg is missing or cannot read the file. */
function decodePcm(abs: string): Promise<Float32Array> {
  return new Promise((resolve, reject) => {
    execFile('ffmpeg', ['-v', 'error', '-nostdin', '-i', abs, '-ac', '1', '-ar', String(PEAK_RATE), '-f', 'f32le', 'pipe:1'],
      { encoding: 'buffer', maxBuffer: 256 * 1024 * 1024, timeout: 60_000, windowsHide: true },
      (err, stdout, stderr) => {
        if (err) { reject(new Error((err as NodeJS.ErrnoException).code === 'ENOENT' ? 'ffmpeg is not installed' : `ffmpeg could not decode it: ${String(stderr).trim().slice(0, 200) || err.message}`)); return; }
        const buf = stdout as Buffer;
        const copy = new Uint8Array(buf.length - (buf.length % 4));
        copy.set(buf.subarray(0, copy.length));
        resolve(new Float32Array(copy.buffer));
      });
  });
}

export async function measureAudio(abs: string): Promise<AudioFacts> {
  const pcm = await decodePcm(abs);
  if (!pcm.length) throw new Error('the file decodes to no samples');
  return { durationMs: Math.round((pcm.length / PEAK_RATE) * 1000), peaks: peaksOf(pcm) };
}

export interface MeasureReport { measured: number; unmeasured: { id: string; reason: string }[] }

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

export interface MeasureDeps extends PlacesDeps { /** The stored row of an asset of this game. */ stored?: (id: string) => AssetRow | undefined }

/** The stored facts of an asset whose import names none, when the file is not the one they were measured from. */
function factsToRenew(gameId: string, old: AssetRow | undefined, rel: string, deps: PlacesDeps): Obj | undefined {
  if (!old?.media_json) return undefined;
  const json = storedJson(old.media_json), media = json.ok ? AssetMediaSchema.safeParse(json.value) : undefined;
  const f = media?.success ? resolveGameFile(gameId, rel, deps) : undefined;
  // Its size and time are enough here: nothing is hashed.
  const now = f?.ok ? printOf(f.data.abs, { left: 0 }) : undefined;
  if (!media?.success || !now) return undefined;
  if ((old.path ?? old.id) === rel && old.file_size === now.size && old.file_mtime === now.mtime) return undefined;
  return { ...withoutMeasured(media.data), ...(media.data.bytes === undefined ? {} : { bytes: now.size }) };
}

async function measureOne(gameId: string, a: Obj, deps: MeasureDeps): Promise<{ asset: Obj; reason?: string; measured: boolean }> {
  const old = typeof a.id === 'string' ? deps.stored?.(a.id) : undefined;
  const rel = assetPath(a, old);
  if (!rel) return { asset: a, measured: false };
  const media = a.media === undefined ? factsToRenew(gameId, old, rel, deps) : a.media;
  if (!isObj(media) || (media.type !== 'gif' && media.type !== 'audio')) return { asset: a, measured: false };
  const ext = rel.toLowerCase().split('.').pop() ?? '';
  if (media.type === 'audio' && !AUDIO_EXT.has(ext)) return { asset: a, measured: false, reason: `audio .${ext} is not measured (mp3, ogg, wav)` };
  if (media.type === 'gif' && ext !== 'gif') return { asset: a, measured: false, reason: `a gif record names a .${ext} file` };
  const f = resolveGameFile(gameId, rel, deps);
  if (!f.ok) return { asset: a, measured: false, reason: f.error.error };
  try {
    if (media.type === 'gif') {
      const g = await measureGif(f.data.abs, rel, deps.pofDir ?? pofGameDir(gameId));
      const m: Obj = { ...media, ...g };
      if (g.durationMs === undefined) delete m.durationMs;
      return { asset: { ...a, media: m }, measured: true };
    }
    const au = await measureAudio(f.data.abs);
    return { asset: { ...a, media: { ...media, durationMs: au.durationMs, peaks: au.peaks } }, measured: true };
  } catch (e) {
    return { asset: a, measured: false, reason: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * The assets with their GIF and audio facts measured from the files (input order kept). Anything that is not an
 * array of objects is passed through untouched: `importAssets` refuses it with its own message.
 */
export async function withMeasuredMedia(gameId: string, assets: unknown, deps: MeasureDeps = {}): Promise<{ assets: unknown; report: MeasureReport }> {
  const report: MeasureReport = { measured: 0, unmeasured: [] };
  if (!Array.isArray(assets)) return { assets, report };
  const out: unknown[] = [...assets];
  let next = 0;
  const worker = async () => {
    while (next < out.length) {
      const i = next++;
      const a = out[i];
      if (!isObj(a)) continue;
      const r = await measureOne(gameId, a, deps);
      out[i] = r.asset;
      if (r.measured) report.measured++;
      if (r.reason) report.unmeasured.push({ id: String(a.id ?? i), reason: r.reason });
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  return { assets: out, report };
}
