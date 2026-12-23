/**
 * Server-only: one still of a video, for the places that show it small. `ffmpeg` picks the most telling of the first
 * frames, so a clip that fades in from black does not read as a black box. The file is read as a video and nothing
 * else (`-f`, and no protocol but the file), and only a few run at once. Without ffmpeg there is no still, and the page
 * shows a mark instead.
 */
import { execFile } from 'node:child_process';
import sharp from 'sharp';
import { extOf } from '@/lib/floor/mediaKind';
import { UI_TIMEOUTS } from '@/lib/constants';

const AT_ONCE = 2;
/** Frames looked at for the still. */
const LOOKED_AT = 72;
const QUALITY = 80;
const MAX_FRAME_BYTES = 32 * 1024 * 1024;

export type FrameOf = (abs: string, width: number) => Promise<Buffer>;

/** One frame as a JPEG no wider than `width`. Rejects when ffmpeg is missing or cannot read the file. */
const ffmpegFrame: FrameOf = (abs, width) => new Promise((resolve, reject) => {
  execFile('ffmpeg', [
    '-v', 'error', '-nostdin', '-protocol_whitelist', 'file,pipe', '-f', extOf(abs) === '.webm' ? 'matroska' : 'mov', '-i', abs,
    '-map', '0:v:0', '-vf', `thumbnail=${LOOKED_AT},scale='min(${width},iw)':-2`, '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'mjpeg', '-q:v', '3', 'pipe:1',
  ], { encoding: 'buffer', maxBuffer: MAX_FRAME_BYTES, timeout: UI_TIMEOUTS.videoStill, windowsHide: true }, (err, stdout) => (err || !stdout.length ? reject(err ?? new Error('no frame')) : resolve(stdout)));
});

let running = 0;
const queue: (() => void)[] = [];
async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (running >= AT_ONCE) await new Promise<void>((go) => { queue.push(go); });
  else running++;
  try { return await work(); } finally {
    const next = queue.shift();
    if (next) next(); else running--;
  }
}

/** A WebP still of the video at `width`, or null when none can be made. */
export async function videoStill(abs: string, width: number, frameOf: FrameOf = ffmpegFrame): Promise<Buffer | null> {
  try {
    const frame = await inTurn(() => frameOf(abs, width));
    return await sharp(frame).webp({ quality: QUALITY, effort: 2 }).toBuffer();
  } catch {
    return null;
  }
}
