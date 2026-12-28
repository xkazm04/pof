/** The room "What changed": read from the game folder's own history, without an agent, and honest when that says nothing. */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { summarize } from '@/components/floor/plan/summary';
import { tracked, unchanged } from '@/lib/floor/read/deps';
import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import { HISTORY_ROOM, historyArea, historyCollection, historyOf, primeHistory } from '@/lib/floor/read/gameHistory';
import { buildL0 } from '@/lib/floor/read/l0';
import { buildL1 } from '@/lib/floor/read/l1';
import { FloorL0Schema, FloorL1Schema } from '@/lib/floor/types';
import { ensureStatusTables } from '@/lib/game-status/statusDb';

const TMP = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-game-history-${process.pid}-${Date.now()}`;
const at = (...p: string[]) => path.join(TMP, ...p);
const NOW = new Date('2026-12-28T10:00:00.000Z');
const git = (root: string, day: string, ...args: string[]) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', ...args],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, GIT_AUTHOR_DATE: `${day}T12:00:00Z`, GIT_COMMITTER_DATE: `${day}T12:00:00Z` } });
const put = (root: string, rel: string, text = rel) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), text); };
const save = (root: string, day: string, words: string) => { git(root, day, 'add', '-A'); git(root, day, 'commit', '-q', '-m', words); };
const repo = (name: string) => { fs.mkdirSync(at(name), { recursive: true }); git(at(name), '2026-10-01', 'init', '-q'); return at(name); };

const db = new Database(':memory:');
const game = (root: string, now = NOW): FloorGame => {
  const g = floorGame('gtai', { db, now, root, snapshot: null });
  if (!g.ok) throw new Error('no game');
  return g.data;
};
let old = '', young = '';

beforeAll(() => {
  ensureStatusTables(db);
  old = repo('old');
  for (const f of ['game/kept.gd', 'game/edited.gd', 'game/gone.gd', 'game/before.png', 'tools/x.py']) put(old, f);
  save(old, '2026-10-01', 'the first build');
  git(old, '2026-10-02', 'checkout', '-q', '-b', 'side');
  put(old, 'game/side.ogg'); save(old, '2026-10-03', 'a sound, made early and merged late');
  git(old, '2026-10-03', 'checkout', '-q', 'main');
  put(old, 'game/edited.gd', 'other words'); fs.rmSync(path.join(old, 'game/gone.gd')); fs.renameSync(path.join(old, 'game/before.png'), path.join(old, 'game/after.png'));
  put(old, 'game/new.png'); put(old, 'game/new.glb');
  save(old, '2026-12-20', 'the arena has a gate');
  put(old, 'tools/y.py'); save(old, '2026-12-21', 'a tool');
  git(old, '2026-12-22', 'merge', '-q', '--no-ff', '-m', 'merge side', 'side');
  young = repo('young');
  put(young, 'a.png'); put(young, 'b.wav'); save(young, '2026-12-18', 'started');
}, 60_000);
afterAll(() => { db.close(); fs.rmSync(TMP, { recursive: true, force: true }); });

const facts = (g: FloorGame) => Object.fromEntries((historyCollection(g)?.facts ?? []).map((f) => [f.label, f.value]));

describe('what changed', () => {
  it('counts every change, those of 30 days, and the files against how they were then', () => {
    const g = game(old);
    expect(historyArea(g)).toMatchObject([{ id: HISTORY_ROOM, state: 'measured', metrics: [{ label: 'changes', value: 4 }, { label: 'in the last 30 days', value: 2 }], note: 'Last change 21 Dec 2026: a tool' }]);
    // The sound was made in October, and it was no part of the game before its branch was merged.
    expect(facts(g)).toEqual({ 'last change': '21 Dec 2026', 'changes in the last 30 days': 2, 'changes so far': 4, 'new files in 30 days': 4, 'changed files in 30 days': 1, 'removed files in 30 days': 1, 'moved files in 30 days': 1 });
    const room = FloorL1Schema.parse(buildL1(g, HISTORY_ROOM));
    expect(room.lists?.map((l) => [l.title, l.items])).toEqual([
      ['Changes of 21 Dec 2026', ['a tool']], ['Changes of 20 Dec 2026', ['the arena has a gate']], ['Changes of 3 Oct 2026', ['a sound, made early and merged late']], ['Changes of 1 Oct 2026', ['the first build']],
      ['The new files of 30 days, by kind', ['1 picture', '1 sound', '1 3D model', '1 other file']],
    ]);
  });

  it('is a room of the plan, and every file is new in a game younger than 30 days', () => {
    const area = FloorL0Schema.parse(buildL0(game(young))).areas.find((a) => a.id === HISTORY_ROOM);
    expect(area && summarize(area, undefined)).toMatchObject({ value: 1, unit: 'change', sub: '1 in the last 30 days' });
    expect(facts(game(young))).toMatchObject({ 'new files in 30 days': 2, 'changed files in 30 days': 0 });
  });

  it('reads only the game when its folder lies inside a larger checkout', () => {
    const g = game(path.join(old, 'game'));
    expect(historyArea(g)[0].note).toBe('Last change 20 Dec 2026: the arena has a gate');
    expect(facts(g)).toMatchObject({ 'changes so far': 3, 'new files in 30 days': 3 });
    fs.mkdirSync(path.join(old, 'empty'), { recursive: true });
    expect(historyArea(game(path.join(old, 'empty')))).toEqual([]);
  });

  it('stays true when nobody works: the total does not fall, the 30 days do', () => {
    expect(historyArea(game(old, new Date('2027-03-01T10:00:00.000Z')))[0].metrics.map((m) => m.value)).toEqual([4, 0]);
  });

  it('is read again when the folder stands on another commit, and only then', () => {
    const run = tracked(() => historyOf(game(young)));
    expect(unchanged(run.deps)).toBe(true);
    put(young, 'c.gd'); save(young, '2026-12-27', 'a door');
    expect(unchanged(run.deps)).toBe(false);
    expect(historyArea(game(young))[0].note).toBe('Last change 27 Dec 2026: a door');
  });

  it('follows a worktree on its own branch', () => {
    git(young, '2026-12-27', 'worktree', 'add', '-q', at('tree'), '-b', 'lane');
    const run = tracked(() => historyOf(game(at('tree'))));
    put(at('tree'), 'd.gd'); save(at('tree'), '2026-12-28', 'a lane');
    expect(unchanged(run.deps)).toBe(false);
    expect(historyArea(game(at('tree')))[0].note).toBe('Last change 28 Dec 2026: a lane');
  });

  it('has no room without a history, and says it when git does not answer', () => {
    fs.mkdirSync(at('plain'), { recursive: true });
    expect(historyArea(game(at('plain')))).toEqual([]);
    expect(historyArea(game(repo('unborn')))).toEqual([]);
    const broken = repo('broken');
    put(broken, 'a.gd'); save(broken, '2026-12-01', 'x');
    fs.rmSync(path.join(broken, '.git', 'objects'), { recursive: true, force: true });
    expect(historyArea(game(broken))).toMatchObject([{ state: 'no-source', metrics: [], note: expect.stringContaining('is not known') }]);
    expect(buildL1(game(broken), HISTORY_ROOM)).toBeNull();
  });

  it('waits for a git that does not answer once, before the page is built, and asks again an hour later', async () => {
    const root = repo('slow'), objects = path.join(root, '.git', 'objects');
    put(root, 'a.gd'); save(root, '2026-12-01', 'x');
    vi.stubEnv('POF_GAME_ROOT_GTAI', root);
    fs.renameSync(objects, `${objects}-away`);
    await primeHistory('gtai', NOW);
    fs.renameSync(`${objects}-away`, objects);
    expect(historyOf(game(root))).toBe('unread');
    const later = new Date(NOW.getTime() + 3_600_000);
    await Promise.all([primeHistory('gtai', later), primeHistory('gtai', later)]);
    expect(historyOf(game(root, later))).toMatchObject({ total: 1 });
    vi.unstubAllEnvs();
  });

  it('says when the folder holds only the newest part of its history', () => {
    execFileSync('git', ['clone', '-q', '--depth', '1', `file://${old.replace(/\\/g, '/').replace(/^(?=[A-Za-z]:)/, '/')}`, at('cut')], { stdio: 'ignore' });
    const g = game(at('cut'));
    expect(historyOf(g)).toMatchObject({ cut: true });
    expect(facts(g)).not.toHaveProperty('new files in 30 days');
  });
});
