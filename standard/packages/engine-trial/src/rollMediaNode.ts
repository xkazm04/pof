import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { writeFileSync } from 'node:fs';
import { drawText, encodePng, type RawImage } from '@pof-std/engine-cook';

/** Convert just once before splitting a 120 Hz side capture. Encoding all
 * samples at 60 gives half speed. The even samples also make a real-time
 * film, so every corresponding frame comes from the same Poof readback. */
function encodeTargets(path: string, fps: number, evenFrames?: string): string[] {
  const convert = 'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p,' +
    'setparams=range=tv:color_primaries=bt709:color_trc=iec61966-2-1:colorspace=bt709';
  const options = ['-an','-c:v','libx264','-preset','fast','-crf','13','-pix_fmt','yuv420p',
    '-colorspace','bt709','-color_primaries','bt709','-color_trc','iec61966-2-1','-movflags','+faststart'];
  if (!evenFrames) return ['-vf',convert,...options,path];
  return [
    '-filter_complex',`[0:v]${convert},split[slow][all];[all]select='not(mod(n,2))',setpts=N/(${fps}*TB)[even]`,
    '-map','[slow]',...options,path,'-map','[even]',...options,evenFrames,
  ];
}

/**
 * Runs ffmpeg with `args` and pipes the raw RGBA frames to its input, one at a time. `POF_FFMPEG` names the program.
 * Rejects with one reason: the frame that could not be drawn, else that ffmpeg did not start, else what ffmpeg said. An
 * ffmpeg that stops early ends the wait for its input, and its broken pipe is never the reason given.
 */
export async function pipeFrames(
  args: readonly string[], width: number, height: number, frames: Iterable<RawImage> | AsyncIterable<RawImage>,
  cmd = process.env.POF_FFMPEG ?? 'C:/ffmpeg/bin/ffmpeg',
): Promise<void> {
  const ff = spawn(cmd, args, { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] });
  let said = '';
  let over = false;
  ff.stderr.on('data', (chunk: Buffer) => { said += chunk.toString(); });
  // The exit below is what is reported; without a listener the pipe's own error would end the process.
  ff.stdin.on('error', () => {});
  const ended = new Promise<string | undefined>(resolve => {
    ff.once('error', e => resolve(`ffmpeg did not start (${cmd}): ${e.message}. Set POF_FFMPEG to its path.`));
    ff.once('close', code => resolve(code === 0 ? undefined : `ffmpeg exited ${code}: ${said.trim() || 'it gave no reason'}`));
  }).finally(() => { over = true; });
  let failed: { reason: unknown } | undefined;
  try {
    for await (const frame of frames) {
      if (over) break;
      if (frame.width !== width || frame.height !== height) throw new RangeError('Unexpected film dimensions');
      if (!ff.stdin.write(frame.rgba)) await Promise.race([once(ff.stdin, 'drain').catch(() => {}), ended]);
    }
  } catch (reason) {
    failed = { reason };
  }
  ff.stdin.end();
  const problem = await ended;
  if (failed) throw failed.reason;
  if (problem !== undefined) throw new Error(problem);
}

/** The encoder reads one frame at a time. No raw image sequence on disk. */
export async function film(
  path: string, width: number, height: number, fps: number, frames: Iterable<RawImage> | AsyncIterable<RawImage>,
  evenFrames?: string,
): Promise<void> {
  await pipeFrames([
    '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`, '-r', String(fps),
    '-i', '-', ...encodeTargets(path,fps,evenFrames),
  ], width, height, frames);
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
