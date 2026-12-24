// @vitest-environment node
/** scripts/showcase-build/film/encode-capture.cjs: raw frames may go only once the film they were for exists. */
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { encodeCapture } from '../../../scripts/showcase-build/film/encode-capture.cjs';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });
function capture(): { raw: string; film: string } {
  const d = makeTempDir('poof-encode-');
  dirs.push(d);
  fs.mkdirSync(path.join(d, '_g'));
  fs.writeFileSync(path.join(d, '_g', '00001.jpg'), 'jpg');
  return { raw: path.join(d, '_g'), film: path.join(d, 'g.mp4') };
}

describe('encodeCapture', () => {
  it('removes the raw frames once the film is written', () => {
    const { raw, film } = capture();
    encodeCapture(raw, film, ['-i', 'list.txt'], { run: () => { fs.writeFileSync(film, 'mp4'); return { status: 0 }; } });
    expect(fs.existsSync(raw)).toBe(false);
  });
  it.each([
    ['ffmpeg failed', { status: 1, stderr: 'Unknown encoder' }, /Unknown encoder/],
    ['ffmpeg is not installed', { status: null, error: new Error('spawnSync ffmpeg ENOENT') }, /ENOENT/],
    ['ffmpeg wrote nothing', { status: 0 }, /no film/],
  ])('keeps them and throws when %s', (_what, result, why) => {
    const { raw, film } = capture();
    expect(() => encodeCapture(raw, film, [], { run: () => result })).toThrow(why);
    expect(fs.existsSync(path.join(raw, '00001.jpg'))).toBe(true);
  });
});
