/**
 * A worktree whose preparation failed or was cut short is never handed to an agent as if it were whole: it is made
 * again. Work that is there stays there. Real git in temp repos.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runGit, type GitRun } from '@/lib/dispatch/git';
import { prepareThoughtWorktree, thoughtBranch, thoughtPathsFor, thoughtWorktreePath, type ThoughtPaths } from '@/lib/dispatch/thoughtWorktree';
import { GAME, makeRepos, pathsDeps, type Repos } from './dispatchFixture';

let repos: Repos;
let paths: ThoughtPaths;
const allowed = process.env.GIT_ALLOW_PROTOCOL;
beforeAll(async () => {
  repos = makeRepos();
  process.env.GIT_ALLOW_PROTOCOL = 'file'; // a submodule from a folder
  const p = await pathsDeps(repos).thoughtPaths(GAME);
  if (!p.ok) throw new Error(p.error);
  paths = p.data;
});
afterAll(() => {
  if (allowed === undefined) delete process.env.GIT_ALLOW_PROTOCOL; else process.env.GIT_ALLOW_PROTOCOL = allowed;
  repos.restore();
});

let n = 0;
const nextId = () => `t-${(0xfed00000 + n++).toString(16)}`;
const branches = (root: string, id: string) => repos.git(root, 'branch', '--list', thoughtBranch(id)).trim();
const lockOf = (worktree: string) => path.join(repos.git(worktree, 'rev-parse', '--absolute-git-dir').trim(), 'locked');

/** What a checkout that was cut short leaves: the worktree on its branch, locked by git, without its files. */
function cutShort(id: string, ...branch: string[]): string {
  const worktree = thoughtWorktreePath(paths, id);
  repos.git(repos.game, 'worktree', 'add', '--quiet', '--no-checkout', '--lock', '--reason', 'initializing', worktree, ...branch);
  return worktree;
}

describe('a worktree that was never finished', () => {
  it('a submodule that can not be fetched leaves nothing behind, and the next Resume tries again', async () => {
    const lib = path.join(repos.root, 'lib');
    const game = path.join(repos.root, 'subgame');
    for (const d of [lib, game]) { fs.mkdirSync(d); repos.git(d, 'init', '-q', '-b', 'main'); }
    fs.writeFileSync(path.join(lib, 'lib.txt'), 'lib\n');
    repos.git(lib, 'add', 'lib.txt');
    repos.git(lib, 'commit', '-q', '-m', 'lib');
    repos.git(game, 'submodule', '--quiet', 'add', lib, 'lib');
    repos.git(game, 'commit', '-q', '-m', 'game');
    fs.rmSync(path.join(game, '.git', 'modules'), { recursive: true, force: true });
    const p = await thoughtPathsFor(GAME, { env: { POF_GAME_ROOT_DEMO: game }, repoRoot: repos.pof });
    if (!p.ok) throw new Error(p.error);
    const id = nextId();
    const worktree = thoughtWorktreePath(p.data, id);

    fs.renameSync(lib, `${lib}-away`);
    for (let i = 0; i < 2; i++) {
      const r = await prepareThoughtWorktree(p.data, id);
      expect(r.ok ? 'accepted' : r.error).toContain('submodule update');
      expect(fs.existsSync(worktree)).toBe(false);
      expect(branches(game, id)).toBe('');
    }
    fs.renameSync(`${lib}-away`, lib);
    expect(await prepareThoughtWorktree(p.data, id)).toMatchObject({ ok: true, data: { reused: false } });
    expect(fs.existsSync(path.join(worktree, 'lib', 'lib.txt'))).toBe(true);
  });

  it('Poof ended during the checkout: the worktree is made again, whole, and what a link in it points to is left alone', async () => {
    const id = nextId();
    const worktree = cutShort(id, '-b', thoughtBranch(id), 'main');
    const shared = path.join(repos.root, 'shared-prep');
    fs.mkdirSync(shared);
    fs.writeFileSync(path.join(shared, 'keep.txt'), 'shared\n');
    fs.symlinkSync(shared, path.join(worktree, 'node_modules'), 'junction');
    fs.mkdirSync(path.join(worktree, 'apps', 'web'), { recursive: true });
    fs.symlinkSync(shared, path.join(worktree, 'apps', 'web', 'node_modules'), 'junction');
    expect(fs.existsSync(path.join(worktree, 'README.md'))).toBe(false);

    expect(await prepareThoughtWorktree(paths, id)).toMatchObject({ ok: true, data: { reused: false } });
    expect(fs.existsSync(path.join(worktree, 'README.md'))).toBe(true);
    expect(repos.git(worktree, 'status', '--porcelain').trim()).toBe('');
    expect(fs.readFileSync(path.join(shared, 'keep.txt'), 'utf8')).toBe('shared\n');
  });

  it('a kept branch keeps its commits when its new worktree was cut short', async () => {
    const id = nextId();
    const first = await prepareThoughtWorktree(paths, id);
    if (!first.ok) throw new Error(first.error);
    fs.writeFileSync(path.join(first.data.worktree, 'work.txt'), 'the agent\'s\n');
    repos.git(first.data.worktree, 'add', 'work.txt');
    repos.git(first.data.worktree, 'commit', '-q', '-m', 'work');
    repos.git(repos.game, 'worktree', 'remove', first.data.worktree);
    const worktree = cutShort(id, thoughtBranch(id));

    expect(await prepareThoughtWorktree(paths, id)).toMatchObject({ ok: true, data: { reused: true } });
    expect(fs.readFileSync(path.join(worktree, 'work.txt'), 'utf8')).toBe('the agent\'s\n');
  });

  it('a preparation that could not be finished is not started from: the next one makes it again', async () => {
    const id = nextId();
    const noUnlock: GitRun = (cwd, args, ms) => (args[1] === 'unlock' ? Promise.resolve({ ok: false, error: 'git worktree unlock failed' }) : runGit(cwd, args, ms));
    expect(await prepareThoughtWorktree(paths, id, noUnlock)).toMatchObject({ ok: false });
    expect(await prepareThoughtWorktree(paths, id)).toMatchObject({ ok: true });
    expect(fs.existsSync(lockOf(thoughtWorktreePath(paths, id)))).toBe(false);
  });
});

describe('a worktree an agent worked in', () => {
  it('is picked up as it is, its uncommitted work too, also when the owner locked it', async () => {
    const id = nextId();
    const first = await prepareThoughtWorktree(paths, id);
    if (!first.ok) throw new Error(first.error);
    const { worktree } = first.data;
    expect(fs.existsSync(lockOf(worktree))).toBe(false);
    fs.writeFileSync(path.join(worktree, 'half.txt'), 'not committed\n');
    for (const lock of [false, true]) {
      if (lock) repos.git(repos.game, 'worktree', 'lock', '--reason', 'I am looking at it', worktree);
      expect(await prepareThoughtWorktree(paths, id)).toMatchObject({ ok: true, data: { reused: true } });
      expect(fs.readFileSync(path.join(worktree, 'half.txt'), 'utf8')).toBe('not committed\n');
    }
  });
});
