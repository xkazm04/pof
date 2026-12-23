/** Frames piped into ffmpeg: a missing or failing ffmpeg is one line that says so, never a crash or a wait. */
import type { RawImage } from '@pof-std/engine-cook';
import { expect, test } from 'vitest';
import { pipeFrames } from '../src/rollMediaNode.ts';

const frame: RawImage = { width: 512, height: 512, rgba: new Uint8Array(512 * 512 * 4) };
function* frames(n: number): Generator<RawImage> {
  for (let i = 0; i < n; i++) yield frame;
}
/** Node standing in for ffmpeg: `script` reads the frames on stdin as ffmpeg would. */
const run = (script: string, list: Iterable<RawImage> | AsyncIterable<RawImage>) => pipeFrames(['-e', script], 512, 512, list, process.execPath);

test('an ffmpeg that is not there is named, with the variable that sets it', async () => {
  await expect(pipeFrames(['-i', '-'], 512, 512, frames(8), 'C:/no-such-folder/ffmpeg')).rejects.toThrow(/did not start.*no-such-folder\/ffmpeg.*POF_FFMPEG/s);
});

test('an ffmpeg that stops early gives its own words, not the broken pipe', async () => {
  await expect(run('process.stderr.write("Unknown encoder libx264"); process.exitCode = 1; process.stdin.destroy();', frames(200)))
    .rejects.toThrow(/ffmpeg exited 1: Unknown encoder libx264/);
});

test('a frame that cannot be drawn is the reason, whatever ffmpeg then says', async () => {
  function* broken(): Generator<RawImage> {
    yield frame;
    throw new Error('the page closed');
  }
  await expect(run('process.stdin.resume(); process.stdin.on("end", () => { process.exitCode = 1; });', broken())).rejects.toThrow('the page closed');
});

test('every frame arrives, in full', async () => {
  const bytes = 6 * 512 * 512 * 4;
  await expect(run(`let n = 0; process.stdin.on("data", (d) => { n += d.length; }); process.stdin.on("end", () => { process.exitCode = n === ${bytes} ? 0 : 1; });`, frames(6))).resolves.toBeUndefined();
});

test('a frame of another size is refused', async () => {
  await expect(run('process.stdin.resume();', [{ width: 2, height: 2, rgba: new Uint8Array(16) }])).rejects.toThrow('Unexpected film dimensions');
});
