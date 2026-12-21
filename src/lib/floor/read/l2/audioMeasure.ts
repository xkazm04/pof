/**
 * Server-only: what a sound file measures: length, loudest sample, average level and the bars of its waveform. A PCM
 * WAV is read here; an Ogg or MP3 is decoded by `ffmpeg`, the tool ingest uses (`mediaFacts.ts`). A file neither can
 * read has no measures (the page says nothing about them). Remembered per file version, so a page measures once.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

export interface SoundFacts { durationS: number; peakDb?: number; levelDb?: number; peaks: number[] }

export const BARS = 160;
const RATE = 16_000;
/** Larger files are listed without a waveform: decoding them would hold the page. */
const MAX_BYTES = 24 * 1024 * 1024;

interface Pcm { rate: number; samples: Float32Array }

/** Samples of a PCM (16/24/32-bit) or float WAV, mixed to one channel; undefined for any other file. */
export function wavPcm(b: Buffer): Pcm | undefined {
  if (b.length < 44 || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WAVE') return undefined;
  let fmt: { tag: number; channels: number; rate: number; bits: number } | undefined;
  for (let at = 12; at + 8 <= b.length;) {
    const id = b.toString('latin1', at, at + 4);
    const size = b.readUInt32LE(at + 4);
    const body = at + 8;
    if (id === 'fmt ' && body + 16 <= b.length) {
      const tag = b.readUInt16LE(body);
      fmt = { tag: tag === 0xfffe && size >= 26 ? b.readUInt16LE(body + 24) : tag, channels: b.readUInt16LE(body + 2), rate: b.readUInt32LE(body + 4), bits: b.readUInt16LE(body + 14) };
    } else if (id === 'data' && fmt) {
      const { tag, channels, rate, bits } = fmt;
      const width = bits / 8;
      const read = tag === 3 && bits === 32 ? (o: number) => b.readFloatLE(o)
        : tag === 1 && bits === 16 ? (o: number) => b.readInt16LE(o) / 0x8000
          : tag === 1 && bits === 24 ? (o: number) => b.readIntLE(o, 3) / 0x800000
            : tag === 1 && bits === 32 ? (o: number) => b.readInt32LE(o) / 0x80000000 : undefined;
      if (!read || !channels || !rate) return undefined;
      const n = Math.floor(Math.min(size, b.length - body) / (width * channels));
      const samples = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        let sum = 0;
        for (let c = 0; c < channels; c++) sum += read(body + (i * channels + c) * width);
        samples[i] = sum / channels;
      }
      return { rate, samples };
    }
    at = body + size + (size % 2);
  }
  return undefined;
}

function decoded(abs: string): Pcm | undefined {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-nostdin', '-i', abs, '-ac', '1', '-ar', String(RATE), '-f', 'f32le', 'pipe:1'], { timeout: 8000, windowsHide: true, maxBuffer: 128 * 1024 * 1024 });
  if (r.status !== 0 || !r.stdout?.length) return undefined;
  const bytes = new Uint8Array(r.stdout.length - (r.stdout.length % 4));
  bytes.set(r.stdout.subarray(0, bytes.length));
  return { rate: RATE, samples: new Float32Array(bytes.buffer) };
}

const db = (v: number): number | undefined => (v > 0 ? Math.min(0, Math.round(200 * Math.log10(v)) / 10) : undefined);

export function factsOfPcm({ rate, samples }: Pcm): SoundFacts | undefined {
  const n = samples.length;
  if (!n || !rate) return undefined;
  const bars = Math.min(BARS, n);
  const peaks: number[] = [];
  let max = 0;
  let power = 0;
  for (let k = 0; k < bars; k++) {
    let top = 0;
    for (let i = Math.floor((k * n) / bars); i < Math.floor(((k + 1) * n) / bars); i++) {
      const v = Math.min(1, Math.abs(samples[i]) || 0);
      if (v > top) top = v;
      power += v * v;
    }
    if (top > max) max = top;
    peaks.push(Math.round(top * 100));
  }
  const peakDb = db(max);
  const levelDb = db(Math.sqrt(power / n));
  return { durationS: Math.round((n / rate) * 100) / 100, ...(peakDb !== undefined ? { peakDb } : {}), ...(levelDb !== undefined ? { levelDb } : {}), peaks };
}

const known = new Map<string, SoundFacts | undefined>();

export function soundFacts(abs: string): SoundFacts | undefined {
  try {
    const st = fs.statSync(abs);
    if (!st.isFile() || st.size > MAX_BYTES) return undefined;
    const key = `${abs}|${st.size}|${st.mtimeMs}`;
    if (!known.has(key)) {
      const pcm = (/\.wav$/i.test(abs) ? wavPcm(fs.readFileSync(abs)) : undefined) ?? decoded(abs);
      known.set(key, pcm ? factsOfPcm(pcm) : undefined);
    }
    return known.get(key);
  } catch {
    return undefined;
  }
}
