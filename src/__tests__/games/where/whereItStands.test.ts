import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { pofGameDir } from '@/lib/floor/read/places';
import { readArtBoard } from '@/lib/games/art/readArtRounds';
import { getGame } from '@/lib/games/registry';
import { readWhereItStands, type GitRun } from '@/lib/games/whereItStands';
import { makeNightsFixture, PNG, type NightsFixture } from '@/__tests__/games/nights/nightsFixture';
import { makeDecisionsFixture, type Fixture } from '@/__tests__/games/decisions/decisionsFixture';

const NOW = new Date('2026-12-13T08:00:00.000Z');
const gtai = getGame('gtai');
let fx: NightsFixture;
let dec: Fixture;
let env: Record<string, string>;

beforeEach(() => {
  fx = makeNightsFixture();
  dec = makeDecisionsFixture();
  const game = path.join(fx.base, 'game');
  fs.mkdirSync(game);
  const art = path.join(fx.base, 'art');
  fs.mkdirSync(path.join(art, 'r1'), { recursive: true });
  for (const n of ['a', 'b', 'c']) fs.writeFileSync(path.join(art, 'r1', `${n}.png`), PNG);
  fs.writeFileSync(path.join(art, 'r1', 'verdicts.json'), JSON.stringify([{ id: 'r1__a', round: 'r1', image: 'a', verdict: 'keep', comment: '' }]));
  env = { ...fx.env, POF_GAME_ROOT_GTAI: game, POF_GAME_DECISIONS_GTAI: dec.root, POF_GAME_ART_GTAI: art };
});
afterEach(() => { fx.cleanup(); dec.cleanup(); });

const okGit: GitRun = async (_cwd, args) => {
  expect(args).toEqual(['log', '-1', '--format=%h%x09%s%x09%cI', 'main']);
  return { ok: true, out: 'e363c5b\tdebt: fold the boss night\t2026-12-12T10:15:49+01:00\n' };
};

/** The fixture's third ask can not be read: a question the owner would otherwise never hear about. */
const BROKEN_ASK = expect.stringContaining('decisions: broken-3.json:');

describe('readWhereItStands', () => {
  it('a newer night whose page can not be read is named beside the last readable one', async () => {
    const page = path.join(fx.base, 'gtai-n40', 'page-draft');
    fs.mkdirSync(page, { recursive: true });
    fs.writeFileSync(path.join(page, 'lanes.json'), '{ nope');
    const w = await readWhereItStands(gtai, { env, now: () => NOW, git: okGit });
    expect(w.lastNight?.night).toBe('n12');
    expect(w.problems).toEqual([expect.stringContaining('nights: n40: lanes.json is unreadable'), BROKEN_ASK]);
  });

  it('an asks folder that can not be listed omits the figure instead of saying 0 open', async () => {
    fs.rmSync(path.join(dec.root, 'asks'), { recursive: true });
    fs.writeFileSync(path.join(dec.root, 'asks'), 'x');
    const w = await readWhereItStands(gtai, { env, now: () => NOW, git: okGit });
    expect(w.openDecisions).toBeUndefined();
    expect(w.problems).toEqual([expect.stringContaining('decisions: asks:')]);
  });

  it('an art round whose verdicts can not be read leaves the figure out instead of counting every image as unjudged', async () => {
    fs.writeFileSync(path.join(env.POF_GAME_ART_GTAI, 'r1', 'verdicts.json'), '{ nope');
    expect(readArtBoard(gtai, { env }).rounds[0]).toMatchObject({ round: 'r1', images: 3 });
    expect(readArtBoard(gtai, { env }).rounds[0].judged).toBeUndefined();
    const w = await readWhereItStands(gtai, { env, now: () => NOW, git: okGit });
    expect(w.artUnjudged).toBeUndefined();
    expect(w.problems).toEqual([BROKEN_ASK, expect.stringContaining('art: r1: verdicts.json is unreadable')]);
  });

  it('an answers.json that can not be read omits the figure and says why, never every ask as open', async () => {
    fs.writeFileSync(path.join(dec.root, 'answers.json'), '{ nope');
    const w = await readWhereItStands(gtai, { env, now: () => NOW, git: okGit });
    expect(w.openDecisions).toBeUndefined();
    expect(w.problems).toEqual([BROKEN_ASK, expect.stringContaining('decisions: answers.json:')]);
  });

  it('counts every figure from its reader', async () => {
    const w = await readWhereItStands(gtai, { env, now: () => NOW, git: okGit });
    expect(w).toMatchObject({
      gameId: 'gtai', readAt: NOW.toISOString(), problems: [BROKEN_ASK],
      main: { sha: 'e363c5b', subject: 'debt: fold the boss night', at: '2026-12-12T10:15:49+01:00' },
      openDecisions: 2, artUnjudged: 2,
    });
    expect(w.lastNight).toMatchObject({ night: 'n12', hasPage: true });
  });

  it('a failing git is a problem and main is omitted, never faked', async () => {
    const w = await readWhereItStands(gtai, { env, now: () => NOW, git: async () => ({ ok: false, reason: "fatal: ambiguous argument 'main'" }) });
    expect(w.main).toBeUndefined();
    expect(w.problems).toEqual([expect.stringContaining("git log main in"), BROKEN_ASK]);
    expect(w.openDecisions).toBe(2);
  });

  it('missing roots name themselves; a decision folder not yet on disk is 0 open', async () => {
    const gone = path.join(fx.base, 'gone');
    const w = await readWhereItStands(gtai, {
      env: { POF_GAME_ROOT_GTAI: gone, POF_GAME_NIGHTS_GTAI: path.join(gone, 'gtai-n*'), POF_GAME_DECISIONS_GTAI: gone, POF_GAME_ART_GTAI: gone },
      now: () => NOW, git: okGit,
    });
    expect(w.main).toBeUndefined();
    expect(w.lastNight).toBeUndefined();
    expect(w.artUnjudged).toBeUndefined();
    expect(w.openDecisions).toBe(0);
    expect(w.problems).toEqual([
      expect.stringContaining('no game root for gtai'),
      expect.stringContaining('nights:'),
      expect.stringContaining('art:'),
    ]);
  });

  it('a game that declares none of the rooms has no figures and no problems', async () => {
    const w = await readWhereItStands(getGame('pof'), { env: {}, now: () => NOW, git: okGit });
    expect(w).toEqual({ gameId: 'pof', readAt: NOW.toISOString(), folders: { poof: pofGameDir('pof') }, problems: [] });
  });
});
