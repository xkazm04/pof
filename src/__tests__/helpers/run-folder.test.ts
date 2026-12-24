/**
 * The run folders, on fixture temp dirs inside this run's own: what a later run removes, and what it must not. Two
 * runs at once are the case that matters here, since other sessions run the tests at the same time.
 */
import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { writeMarker } from '../../../scripts/storage/scratch.mjs';
import { DEAD_RUN_MIN_AGE_MS, RUN_OWNER, isAlive, removeDeadRuns, removeRunFolder, runFolder } from './run-folder';
import { makeTempDir } from './temp-dirs';

const TOMORROW = () => Date.now() + DEAD_RUN_MIN_AGE_MS + 60_000;

function run(tmpRoot: string, pid: number, owner = RUN_OWNER): string {
  const dir = path.join(tmpRoot, `pof-run-${pid}`);
  fs.mkdirSync(dir);
  writeMarker(dir, { owner, purpose: 'fixture', ttlDays: 1 });
  fs.writeFileSync(path.join(dir, 'made-by-a-test.txt'), 'x');
  return dir;
}

describe('this run', () => {
  it('works in a folder of its own, which is its temp dir', () => {
    const own = os.tmpdir();
    expect(path.basename(own)).toMatch(/^pof-run-\d+$/);
    expect(path.dirname(process.env.POF_DB_PATH as string).toLowerCase()).toBe(own.toLowerCase());
    expect(makeTempDir('pof-inside-').startsWith(own)).toBe(true);
    // A worker is another process: asking it for "its" run folder gives one inside this run, never a sibling of it.
    expect(path.dirname(runFolder())).toBe(own);
    delete process.env.POF_TEST_RUN;
  });
});

describe('removeDeadRuns', () => {
  it('removes a dead run older than a day, and leaves a live one and a young one', () => {
    const tmp = makeTempDir('pof-runs-root-');
    const dead = run(tmp, 111);
    const live = run(tmp, 222);
    const young = run(tmp, 333);
    const alive = (pid: number) => pid === 222;

    expect(removeDeadRuns(tmp, Date.now(), alive)).toEqual([]);
    fs.writeFileSync(path.join(young, '.poof-scratch.json'), JSON.stringify({ schema: 1, owner: RUN_OWNER, purpose: 'p', ttlDays: 1, createdAt: new Date(TOMORROW()).toISOString() }));

    expect(removeDeadRuns(tmp, TOMORROW(), alive)).toEqual(['pof-run-111']);
    expect([dead, live, young].map((d) => fs.existsSync(d))).toEqual([false, true, true]);
  });

  it('two runs at once do not remove each other, however old', () => {
    const tmp = makeTempDir('pof-runs-root-');
    const mine = run(tmp, process.pid);
    const other = run(tmp, process.ppid);
    expect(isAlive(process.pid) && isAlive(process.ppid)).toBe(true);
    expect(removeDeadRuns(tmp, TOMORROW())).toEqual([]);
    expect(fs.existsSync(mine) && fs.existsSync(other)).toBe(true);
  });

  it('never touches what it did not mark, whatever its name', () => {
    const tmp = makeTempDir('pof-runs-root-');
    const unmarked = path.join(tmp, 'pof-run-444');
    fs.mkdirSync(unmarked);
    const foreign = run(tmp, 555, 'someone-else');
    const other = path.join(tmp, 'pof-voice-abc123');
    fs.mkdirSync(other);
    expect(removeDeadRuns(tmp, TOMORROW(), () => false)).toEqual([]);
    expect([unmarked, foreign, other].map((d) => fs.existsSync(d))).toEqual([true, true, true]);
  });
});

describe('removeRunFolder', () => {
  it('removes a junction inside as a link and leaves what it points at', () => {
    const tmp = makeTempDir('pof-runs-root-');
    const outside = makeTempDir('pof-runs-outside-');
    fs.writeFileSync(path.join(outside, 'precious.txt'), 'keep');
    const dir = run(tmp, 666);
    fs.mkdirSync(path.join(dir, 'deep'));
    fs.symlinkSync(outside, path.join(dir, 'deep', 'link'), 'junction');
    expect(removeRunFolder(tmp, dir)).toBeNull();
    expect(fs.existsSync(dir)).toBe(false);
    expect(fs.readFileSync(path.join(outside, 'precious.txt'), 'utf8')).toBe('keep');
  });

  it('refuses a link, a folder deeper than the temp dir, and another name', () => {
    const tmp = makeTempDir('pof-runs-root-');
    const real = run(makeTempDir('pof-runs-other-'), 777);
    fs.symlinkSync(real, path.join(tmp, 'pof-run-777'), 'junction');
    expect(removeRunFolder(tmp, path.join(tmp, 'pof-run-777'))).toBe('not a real folder');
    expect(removeRunFolder(tmp, real)).toBe('not directly in the temp dir');
    expect(removeRunFolder(tmp, tmp)).toBe('not a run folder name');
    expect(fs.existsSync(path.join(real, 'made-by-a-test.txt'))).toBe(true);
  });
});
