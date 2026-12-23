/**
 * Server-only: what a sound file measures: length, loudest sample, average level and the bars of its waveform. A PCM
 * WAV is read here; an Ogg or MP3 is decoded by `ffmpeg`, the tool ingest uses (`mediaFacts.ts`). Measuring runs
 * outside the page read (`../measuring`), once per file version: the page first says it is being measured, and a file
 * neither can read says it can not be measured.
 */
import fs from 'node:fs';
import { childRun } from '../childRun';
import { measured, type Measured } from '../measuring';

export interface SoundFacts { durationS: number; peakDb?: number; levelDb?: number; peaks: number[] }

export const BARS = 160;
const RATE = 16_000;
/** Larger files are listed without a waveform: decoding them would take too long. */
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

async function decoded(abs: string, signal: AbortSignal): Promise<Pcm | undefined> {
  const out = await childRun('ffmpeg', ['-v', 'error', '-nostdin', '-i', abs, '-ac', '1', '-ar', String(RATE), '-f', 'f32le', 'pipe:1'], { signal, timeout: 8000, maxBuffer: 128 * 1024 * 1024 });
  if (!out.length) return undefined;
  const bytes = new Uint8Array(out.length - (out.length % 4));
  bytes.set(out.subarray(0, bytes.length));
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

export function soundFacts(gameId: string, abs: string): Measured<SoundFacts> {
  try {
    const st = fs.statSync(abs);
    if (!st.isFile() || st.size > MAX_BYTES) return { state: 'cannot' };
    return measured(`sound|${abs}|${st.size}|${st.mtimeMs}`, gameId, async (signal) => {
      const pcm = (/\.wav$/i.test(abs) ? wavPcm(await fs.promises.readFile(abs)) : undefined) ?? await decoded(abs, signal);
      return pcm ? factsOfPcm(pcm) : undefined;
    });
  } catch {
    return { state: 'cannot' };
  }
}

/** What a page shows of a sound's measures now: the facts, or that they are being taken, or that they can not be. */
export function soundShown(m: Measured<SoundFacts>): SoundFacts | { measuring: true } | { unmeasured: true } {
  return m.state === 'known' ? m.value : m.state === 'measuring' ? { measuring: true } : { unmeasured: true };
}
