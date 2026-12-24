/** `npm run try` and `npm run look`: what they refuse before a server or a browser starts, and whose process they may end. */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { OWNER_PORT, freePort, madeUpGame, tries } from '../../../scripts/try.mjs';
import { placeUrl } from '../../../scripts/floor/pageFaults.mjs';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

// Its own temp folder holds no throwaway Poof, so nothing here can find or end one that somebody uses.
const temp = makeTempDir('try-test-');
const run = (script: string, ...args: string[]) => {
  const r = spawnSync(process.execPath, [`scripts/${script}.mjs`, ...args], { encoding: 'utf8', env: { ...process.env, TEMP: temp, TMP: temp, TMPDIR: temp } });
  return { code: r.status, said: `${r.stdout}${r.stderr}` };
};

describe('npm run try', () => {
  it('never takes the port of the owner\u2019s Poof', async () => {
    const port = await freePort();
    expect(port).toBeGreaterThan(1023);
    expect(port).not.toBe(OWNER_PORT);
  });

  it('refuses a seed or a game folder it does not know, and leaves nothing behind', () => {
    expect(run('try', 'start', '--seed', 'huge')).toMatchObject({ code: 1, said: expect.stringContaining('small, large or none') });
    expect(run('try', 'start', '--root', 'docs')).toMatchObject({ code: 1, said: expect.stringContaining('holds no pof.game.json') });
    expect(run('try', 'stop', 'nope')).toMatchObject({ code: 1, said: expect.stringContaining('no throwaway Poof nope') });
    expect(fs.existsSync(path.join(temp, 'poof-try'))).toBe(false);
  });

  it('does not take another program for its server, whatever number the note holds', async () => {
    const dir = path.join(temp, 'notes');
    const note = (id: string, pid: number) => {
      fs.mkdirSync(path.join(dir, id), { recursive: true });
      fs.writeFileSync(path.join(dir, id, 'try.json'), JSON.stringify({ id, pid, url: 'http://localhost:9', startedAt: id }));
    };
    note('a', process.pid);
    note('b', -1);
    fs.mkdirSync(path.join(dir, 'no-note'));
    expect((await tries(dir)).map((t) => [t.id, t.running])).toEqual([['b', false], ['a', false]]);
  });

  it('makes a game with a manifest and real pictures', () => {
    const game = madeUpGame(path.join(temp, 'game'));
    expect(JSON.parse(fs.readFileSync(path.join(game, 'pof.game.json'), 'utf8'))).toMatchObject({ format: 'pof.game/1', id: 'harbour' });
    expect(fs.readdirSync(path.join(game, 'art')).length).toBeGreaterThan(20);
  });
});

describe('npm run look', () => {
  it('says how to start a Poof when none runs, and lets no write through to one that is not thrown away', () => {
    expect(run('look', 'plan')).toMatchObject({ code: 1, said: expect.stringContaining('npm run try -- start') });
    expect(run('look', 'plan', '--write', '--url', 'http://localhost:3001', '--game', 'x')).toMatchObject({ code: 1, said: expect.stringContaining('is not one') });
    expect(run('look')).toMatchObject({ code: 2, said: expect.stringContaining('usage') });
  });

  it('writes the address of a place as the page does', () => {
    expect(placeUrl('rtai', '')).toBe('/?g=rtai');
    expect(placeUrl('rtai', 'weapons/pipeline:weapons.w 1')).toBe('/?g=rtai&at=weapons/pipeline:weapons.w%201');
  });
});
