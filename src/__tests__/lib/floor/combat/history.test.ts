/**
 * Dates asked for all files at once are the dates one `status` and one `log -1` for each file give (the reference below), for
 * every state a file can be in, held the server or not.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { askLater, askNow } from '@/lib/floor/read/combat/gitAsk';
import { changedAt, primeDates } from '@/lib/floor/read/combat/history';
import { commit, put } from './shapes';

const TMP = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-combat-dates-${process.pid}-${Date.now()}`;
const ROOT = path.join(TMP, 'repo');
const SUB = path.join(ROOT, 'game');
const git = (at: string, ...args: string[]) => execFileSync('git', ['-C', at, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const day = (d: number) => `2026-12-${String(d).padStart(2, '0')}T12:00:00.000Z`;
const write = (rel: string, text: string) => put(ROOT, rel, text);
const save = (d: number, ...files: string[]) => commit(ROOT, day(d), ...files);
const merge = (d: number, ...args: string[]) => execFileSync('git', ['-C', ROOT, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'merge', ...args],
  { stdio: 'ignore', env: { ...process.env, GIT_AUTHOR_DATE: day(d), GIT_COMMITTER_DATE: day(d) } });

/** How one file was asked for before. */
function alone(root: string, rel: string): string | null {
  if (git(root, '--literal-pathspecs', 'status', '--porcelain', '--', rel).trim()) return null;
  const at = git(root, '--literal-pathspecs', 'log', '-1', '--format=%cI', '--', rel).trim();
  return at ? new Date(at).toISOString() : null;
}

const FILES = ['kept.json', 'edited.json', 'staged.json', 'loose.json', 'never.json', 'gone.json', 'before.json', 'after.json', 'dropped.json', 'side.json', 'clash.json', 'new dir/loose.json', 'ignored.json', 'späße [1].json'];

beforeAll(() => {
  write('.gitignore', 'ignored.json\n');
  for (const f of ['kept', 'edited', 'staged', 'gone', 'before', 'dropped', 'side', 'clash']) write(`${f}.json`, `${f} 1`);
  write('späße [1].json', 'x');
  write('game/in.json', 'in');
  save(1, '.');
  git(ROOT, 'branch', 'other');
  write('dropped.json', 'main'); write('clash.json', 'main');
  save(3, 'dropped.json', 'clash.json');
  git(ROOT, 'checkout', '-q', 'other');
  write('dropped.json', 'theirs'); write('side.json', 'theirs'); write('clash.json', 'theirs');
  save(5, 'dropped.json', 'side.json', 'clash.json');
  git(ROOT, 'checkout', '-q', '-');
  // Ours wins for `dropped`, a third content for `clash`; `side` comes over.
  try { merge(6, '--no-commit', '--no-ff', 'other'); } catch { /* the clash */ }
  write('dropped.json', 'main'); write('clash.json', 'both'); write('side.json', 'theirs');
  git(ROOT, 'add', 'dropped.json', 'clash.json', 'side.json');
  execFileSync('git', ['-C', ROOT, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'm'],
    { stdio: 'ignore', env: { ...process.env, GIT_AUTHOR_DATE: day(6), GIT_COMMITTER_DATE: day(6) } });
  git(ROOT, 'rm', '-q', 'gone.json');
  git(ROOT, 'mv', 'before.json', 'after.json');
  git(ROOT, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'r', '--date', day(8));
  write('edited.json', 'edited 2');
  write('staged.json', 'staged 2'); git(ROOT, 'add', 'staged.json');
  write('loose.json', 'x'); write('new dir/loose.json', 'x'); write('ignored.json', 'x');
}, 60_000);
afterAll(() => fs.rmSync(TMP, { recursive: true, force: true }));

describe('dates for many files at once', () => {
  it('are the dates each file gives by itself', async () => {
    const want = Object.fromEntries(FILES.map((f) => [f, alone(ROOT, f)]));
    expect(want).toMatchObject({ 'kept.json': day(1), 'edited.json': null, 'loose.json': null, 'dropped.json': day(3), 'side.json': day(5), 'clash.json': day(6) });
    expect(Object.fromEntries(askNow(ROOT, FILES, ''))).toEqual(want);
    expect(Object.fromEntries(await askLater(ROOT, FILES, ''))).toEqual(want);
    await primeDates(FILES.map((rel) => ({ root: ROOT, rel })));
    expect(Object.fromEntries(FILES.map((f) => [f, changedAt(ROOT, f)]))).toEqual(want);
  }, 60_000);

  it('follow a file that changes after it was asked for', () => {
    expect(changedAt(ROOT, 'kept.json')).toBe(day(1));
    write('kept.json', 'kept, longer now');
    expect(changedAt(ROOT, 'kept.json')).toBeNull();
  });

  it('work for a game in a folder of its checkout, and say nothing without git or in a shallow copy', async () => {
    await primeDates([{ root: SUB, rel: 'in.json' }]);
    expect(changedAt(SUB, 'in.json')).toBe(day(1));
    expect(changedAt(SUB, '../kept.json')).toBeNull();
    put(TMP, 'plain/a.json', 'x');
    await primeDates([{ root: path.join(TMP, 'plain'), rel: 'a.json' }]);
    expect(changedAt(path.join(TMP, 'plain'), 'a.json')).toBeNull();
    execFileSync('git', ['clone', '-q', '--depth', '1', `file:///${ROOT.replace(/\\/g, '/').replace(/^\//, '')}`, path.join(TMP, 'shallow')], { stdio: 'ignore' });
    expect(changedAt(path.join(TMP, 'shallow'), 'side.json')).toBeNull();
  }, 60_000);
});
