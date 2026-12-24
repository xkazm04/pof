/** A proof names a file Poof can read: in a path with a line or an anchor, or inside a sentence; never a URL or a command. */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { proofFile } from '@/lib/floor/read/proofFile';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

let dir: string, game: string, pof: string;
const made: string[] = [];
const write = (root: string, rel: string) => {
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, 'x');
  made.push(abs);
};
beforeAll(() => {
  dir = fs.realpathSync(makeTempDir('pof-test-proof-'));
  game = path.join(dir, 'game'); pof = path.join(dir, 'pof');
  for (const f of ['build/report.json', 'docs/tides.md', 'tests/test_x.py', 'Saved Logs/run.log', 'LICENSE']) write(game, f);
  write(pof, 'captures/boot.png');
});
afterAll(() => { for (const f of made) fs.unlinkSync(f); });

const read = (ref: string | undefined) => proofFile('proof-game', ref, { gameRoot: game, pofDir: pof });

describe('proofFile', () => {
  it.each([
    ['build/report.json', 'build/report.json', 'game'],
    ['build\\report.json', 'build/report.json', 'game'],
    ['build/report.json:12', 'build/report.json', 'game'],
    ['build/report.json:12:4', 'build/report.json', 'game'],
    ['docs/tides.md#spring', 'docs/tides.md', 'game'],
    ['tests/test_x.py::test_pier', 'tests/test_x.py', 'game'],
    ['All 14 passed, see build/report.json.', 'build/report.json', 'game'],
    ['the log (captures/boot.png) shows it', 'captures/boot.png', 'poof'],
    ['[report](build/report.json)', 'build/report.json', 'game'],
    ['Saved Logs/run.log', 'Saved Logs/run.log', 'game'],
    ['output in `Saved Logs/run.log`', 'Saved Logs/run.log', 'game'],
    ['ran `npm test`, log in build/report.json', 'build/report.json', 'game'],
    ['https://ci.example/run/4 and build/report.json', 'build/report.json', 'game'],
    ['pytest passed: build/report.json', 'build/report.json', 'game'],
    ['LICENSE', 'LICENSE', 'game'],
  ])('%s', (ref, file, home) => {
    expect(read(ref)).toMatchObject({ ok: true, path: file, home });
  });

  it('takes an absolute path inside one of the two places', () => {
    expect(read(path.join(game, 'build', 'report.json'))).toMatchObject({ ok: true, path: 'build/report.json', home: 'game' });
    expect(read(path.join(pof, 'captures', 'boot.png'))).toMatchObject({ ok: true, path: 'captures/boot.png', home: 'poof' });
  });

  it.each([
    [undefined], [''], ['#12'], ['run 345'], ['all good, the license was read'], ['and/or n/a, e.g. version 1.5'],
    ['https://ci.example/build/report.json'], ['npm run test'], ['pytest tests/test_x.py'], ['python tests/test_x.py'],
    ['npx vitest run tests/test_x.py'], ['$ cat build/report.json'], ['godot --headless -s tests/test_x.py'],
  ])('names no file: %s', (ref) => {
    expect(read(ref)).toEqual({ ok: false, why: 'names no file' });
  });

  it('says which file is not there', () => {
    expect(read('see build/missing.json:3 for it')).toEqual({ ok: false, why: 'the file is not there: build/missing.json' });
    expect(read('runs/1.json')).toEqual({ ok: false, why: 'the file is not there: runs/1.json' });
  });

  it('never reads outside the two places', () => {
    write(dir, 'outside.log');
    expect(read('../outside.log').ok).toBe(false);
    expect(read(path.join(dir, 'outside.log')).ok).toBe(false);
  });
});
