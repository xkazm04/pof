import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { writeFileSync } from 'node:fs';
import { drawText, encodePng, type RawImage } from '@pof-std/engine-cook';

/** The encoder reads one frame at a time. No raw image sequence on disk. */
export async function film(
  path: string, width: number, height: number, fps: number, frames: Iterable<RawImage> | AsyncIterable<RawImage>,
): Promise<void> {
  const cmd = process.env.POF_FFMPEG ?? 'C:/ffmpeg/bin/ffmpeg';
  const ff = spawn(cmd, [
    '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`, '-r', String(fps),
    '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '15', '-preset', 'fast', '-movflags', '+faststart', path,
  ], { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] });
  let message = '';
  ff.stderr.on('data', chunk => { message += chunk; });
  let error: Error | undefined;
  ff.stdin.on('error', e => { error = e; });
  const result = once(ff, 'close').catch(e => { error = e; return [-1]; });
  try {
    for await (const frame of frames) {
      if (error) throw error;
      if (frame.width !== width || frame.height !== height) throw new RangeError('Unexpected film dimensions');
      if (!ff.stdin.write(frame.rgba)) await once(ff.stdin, 'drain');
    }
  } finally {
    ff.stdin.end();
    const [exit] = await result;
    if (exit !== 0 || error) throw new Error(`ffmpeg failed (${exit}). ${message || error}`);
  }
}

export function sheet(columns: number, rows: number, width: number, height: number) {
  const image: RawImage = {
    width: columns * width, height: rows * height,
    rgba: new Uint8Array(columns * width * rows * height * 4).fill(252),
  };
  return {
    add(frame: RawImage, slot: number, tick?: number) {
      const ox = (slot % columns) * width, oy = Math.floor(slot / columns) * height;
      const scale = frame.width / width;
      if (!Number.isInteger(scale) || frame.height !== scale * height) throw new RangeError('Sheet needs integer scaling');
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = ((oy + y) * image.width + ox + x) * 4;
          for (let c = 0; c < 4; c++) {
            let value = 0;
            for (let j = y * scale; j < (y + 1) * scale; j++) {
              for (let k = x * scale; k < (x + 1) * scale; k++) value += frame.rgba[4 * (j * frame.width + k) + c];
            }
            image.rgba[i + c] = Math.round(value / (scale * scale));
          }
        }
      }
      if (tick !== undefined) drawText(image, String(tick), ox + 7, oy + 7, 2, [46, 43, 41, 255]);
    },
    async save(path: string) { writeFileSync(path, await encodePng(image)); },
  };
}
