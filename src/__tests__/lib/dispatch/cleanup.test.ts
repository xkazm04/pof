/**
 * What ended thoughts leave on disk (`cleanup.ts`): real git repos in temp folders, and one test for every refusal.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';
import { UI_TIMEOUTS } from '@/lib/constants';
import { cleanEndedThoughts, type CleanupDeps } from '@/lib/dispatch/cleanup';
import { createThought, listEndedThoughts, patchThought, type EndedThought } from '@/lib/dispatch/thoughtStore';
import { prepareThoughtWorktree, thoughtPathsFor, type ThoughtPaths } from '@/lib/dispatch/thoughtWorktree';
import { GAME, makeRepos, type Repos } from './dispatchFixture';

let repos: Repos;
let paths: ThoughtPaths;
beforeAll(async () => {
  repos = makeRepos();
  const p = await thoughtPathsFor(GAME, { env: { POF_GAME_ROOT_DEMO: repos.game }, repoRoot: repos.pof });
  if (!p.ok) throw new Error(p.error);
  paths = p.data;
});
afterAll(() => repos.restore());

const LONG_AGO = new Date(Date.now() - UI_TIMEOUTS.thoughtKeepEnded - 60_000).toISOString();
let n = 0;
const nextId = () => `t-${(0xc1ea0000 + n++).toString(16)}`;

async function ended(over: Partial<EndedThought> = {}): Promise<EndedThought & { worktree: string }> {
  const id = nextId();
  const wt = await prepareThoughtWorktree(paths, id);
  if (!wt.ok) throw new Error(wt.error);
  return { id, endedAt: LONG_AGO, worktree: wt.data.worktree, ...over };
}

const clean = (list: EndedThought[], logDir = makeTempDir('pof-logs-'), over: Partial<CleanupDeps> = {}) => cleanEndedThoughts({
  listGameIds: () => [GAME], listEnded: () => list, thoughtPaths: async () => ({ ok: true, data: paths }), logDir: () => logDir, ...over,
});

const branchKept = (id: string) => repos.git(repos.game, 'branch', '--list', `thought/${id}`).trim() !== '';

/** The folder stays, whole, and the reason is told. */
async function stays(t: EndedThought & { worktree: string }, why: RegExp) {
  const r = await clean([t]);
  expect(r.removed).toEqual([]);
  expect(r.kept.map((k) => k.path)).toEqual([t.worktree]);
  expect(r.kept[0].why).toMatch(why);
  expect(fs.existsSync(t.worktree)).toBe(true);
}

describe('old work folders', () => {
  it('a clean one goes, its committed work stays on the branch, and a linked folder is left alone', async () => {
    const t = await ended();
    fs.writeFileSync(path.join(t.worktree, 'work.md'), 'work\n');
    repos.git(t.worktree, 'add', '.');
    repos.git(t.worktree, 'commit', '-q', '-m', 'work');
    const shared = makeTempDir('pof-shared-');
    fs.writeFileSync(path.join(shared, 'keep.txt'), 'shared');
    fs.symlinkSync(shared, path.join(t.worktree, 'node_modules'), 'junction');
    const r = await clean([t]);
    expect(r).toMatchObject({ removed: [t.worktree], kept: [] });
    expect(fs.existsSync(t.worktree)).toBe(false);
    expect(fs.readFileSync(path.join(shared, 'keep.txt'), 'utf8')).toBe('shared');
    expect(repos.git(repos.game, 'show', `thought/${t.id}:work.md`)).toBe('work\n');
  });

  it('an untracked file', async () => {
    const t = await ended();
    fs.writeFileSync(path.join(t.worktree, 'new.md'), 'unsaved');
    await stays(t, /unsaved work/);
  });

  it('a file git ignores, unless a tool makes it again', async () => {
    const ignoring = async (files: string[]) => {
      const t = await ended();
      fs.writeFileSync(path.join(t.worktree, '.gitignore'), 'renders/\n.godot/\n*.local\n');
      repos.git(t.worktree, 'add', '.gitignore');
      repos.git(t.worktree, 'commit', '-q', '-m', 'ignore');
      for (const f of files) {
        fs.mkdirSync(path.dirname(path.join(t.worktree, f)), { recursive: true });
        fs.writeFileSync(path.join(t.worktree, f), 'x');
      }
      return t;
    };
    await stays(await ignoring(['renders/shot.png', '.godot/cache.bin']), /files git ignores.*renders\)/);
    await stays(await ignoring(['settings.local']), /settings\.local/);
    const cache = await ignoring(['.godot/cache.bin']);
    expect((await clean([cache])).removed).toEqual([cache.worktree]);
  });

  it('an uncommitted change', async () => {
    const t = await ended();
    fs.appendFileSync(path.join(t.worktree, 'README.md'), 'edit\n');
    await stays(t, /unsaved work/);
  });

  it('an unfinished merge, even one with nothing left to see', async () => {
    const t = await ended();
    const side = `side-${t.id}`;
    repos.git(t.worktree, 'branch', side);
    repos.git(t.worktree, 'commit', '-q', '--allow-empty', '-m', 'ours');
    repos.git(t.worktree, 'checkout', '-q', side);
    repos.git(t.worktree, 'commit', '-q', '--allow-empty', '-m', 'theirs');
    repos.git(t.worktree, 'checkout', '-q', `thought/${t.id}`);
    repos.git(t.worktree, 'merge', '-q', '--no-commit', '--no-ff', side);
    await stays(t, /unfinished merge/);
  });

  it('a folder that is not on the thought\'s branch', async () => {
    const t = await ended();
    repos.git(t.worktree, 'checkout', '-q', '--detach');
    await stays(t, /not on thought\//);
  });

  it('a folder that is another repository', async () => {
    const id = nextId();
    const worktree = path.join(paths.worktreesDir, `thought-${id}`);
    fs.mkdirSync(worktree, { recursive: true });
    repos.git(worktree, 'init', '-q', '-b', `thought/${id}`);
    await stays({ id, endedAt: LONG_AGO, worktree }, /another repository/);
  });

  it('a plain folder', async () => {
    const id = nextId();
    const worktree = path.join(paths.worktreesDir, `thought-${id}`);
    fs.mkdirSync(worktree, { recursive: true });
    fs.writeFileSync(path.join(worktree, 'mine.txt'), 'x');
    await stays({ id, endedAt: LONG_AGO, worktree }, /not a git work folder/);
  });

  it('a link standing where the folder should be', async () => {
    const t = await ended();
    const id = nextId();
    const link = path.join(paths.worktreesDir, `thought-${id}`);
    fs.symlinkSync(t.worktree, link, 'junction');
    await stays({ id, endedAt: LONG_AGO, worktree: link }, /does not sit in/);
    expect(fs.existsSync(t.worktree)).toBe(true);
  });

  it('a link deeper down that leads out', async () => {
    const t = await ended();
    const outside = makeTempDir('pof-outside-');
    fs.writeFileSync(path.join(outside, 'keep.txt'), 'x');
    fs.mkdirSync(path.join(t.worktree, 'deep'));
    fs.writeFileSync(path.join(t.worktree, 'deep', '.gitignore'), '*\n');
    fs.symlinkSync(outside, path.join(t.worktree, 'deep', 'link'), 'junction');
    await stays(t, /leads out/);
    expect(fs.existsSync(path.join(outside, 'keep.txt'))).toBe(true);
  });

  it('one that ended a short while ago, or whose session is still on record, is not looked at', async () => {
    const young = await ended({ endedAt: new Date().toISOString() });
    const running = await ended({ process: true });
    const r = await clean([young, running]);
    expect(r).toEqual({ removed: [], kept: [], logs: [] });
    expect([young, running].every((t) => fs.existsSync(t.worktree) && branchKept(t.id))).toBe(true);
  });
});

describe('old logs', () => {
  const old = new Date(Date.parse(LONG_AGO));
  function log(dir: string, name: string, folder: string, at: Date = old, header = '=== Claude Terminal Execution Started ===') {
    const file = path.join(dir, name);
    fs.writeFileSync(file, `[x] ${header}\n[x] Execution ID: e\n[x] Project Path: ${folder}\n[x] more\n`);
    fs.utimesSync(file, at, at);
    return file;
  }
  const NAME = (k: string) => `terminal_exec-1-${k}_2026-12-01T10-00-00-000Z.log`;

  it('only Poof\'s own old logs of old ended thoughts go', async () => {
    const dir = makeTempDir('pof-logs-');
    const t = await ended();
    const gone = log(dir, NAME('a'), t.worktree);
    const other = path.join(paths.worktreesDir, 'thought-t-00000000');
    const elsewhere = makeTempDir('pof-logs-other-');
    const kept = [
      log(dir, NAME('b'), other), // another thought's
      log(dir, NAME('c'), t.worktree, new Date()), // written lately
      log(dir, NAME('d'), t.worktree, old, 'someone else\'s file'),
      log(dir, 'notes.log', t.worktree),
      log(elsewhere, NAME('e'), t.worktree), // outside the log folder
    ];
    fs.symlinkSync(elsewhere, path.join(dir, NAME('f')), 'junction');
    const r = await clean([t], dir);
    expect(r.logs).toEqual([gone]);
    expect(kept.map((f) => fs.existsSync(f))).toEqual(kept.map(() => true));
    expect(fs.existsSync(gone)).toBe(false);
  });
});

describe('the ended thoughts of the store', () => {
  it('lists only ended ones, with when and whether a session is on record', () => {
    const game = `test-ended-${process.pid}`;
    const make = () => {
      const r = createThought(game, { kind: 'quest', text: 'a quest about a lost map', worker: 'poof' });
      if (!r.ok) throw new Error(r.error);
      return r.data.thought.id;
    };
    const live = make(), done = make();
    patchThought(game, done, { state: 'cancelled', worktree: 'C:/x/thought' });
    const list = listEndedThoughts(game);
    expect(list.map((t) => t.id)).toEqual([done]);
    expect(list[0]).toMatchObject({ worktree: 'C:/x/thought', endedAt: expect.any(String) });
    expect(list.map((t) => t.id)).not.toContain(live);
  });
});
