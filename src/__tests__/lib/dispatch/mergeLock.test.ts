/**
 * One merge at a time into a game's checkout (`mergeLock.ts`): between two applies here and against another process,
 * on a temp game repo. No Claude run is spawned.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { continueThought, setRunnerDeps, stopThought, thoughtRunSettled } from '@/lib/dispatch/runner';
import { MERGE_WAIT_REASON } from '@/lib/dispatch/apply';
import { runGit } from '@/lib/dispatch/git';
import { mergeLockFile, takeMergeLock } from '@/lib/dispatch/mergeLock';
import { prepareThoughtWorktree, thoughtPathsFor, type ThoughtPaths } from '@/lib/dispatch/thoughtWorktree';
import { FakeStore, GAME, RECIPE, makeRepos, pathsDeps, type Repos } from './dispatchFixture';

let repos: Repos;
let paths: ThoughtPaths;
let restoreDeps: (() => void) | undefined;
beforeAll(async () => {
  repos = makeRepos();
  const p = await thoughtPathsFor(GAME, { env: { POF_GAME_ROOT_DEMO: repos.game }, repoRoot: repos.pof });
  if (!p.ok) throw new Error(p.error);
  paths = p.data;
});
afterAll(() => repos.restore());
afterEach(() => { restoreDeps?.(); restoreDeps = undefined; });

async function applying(store: FakeStore): Promise<string> {
  const t = store.add({ ...RECIPE, apply: { gates: [] } }, { partIndex: 2, state: 'applying' });
  t.parts[2].state = 'approved';
  const wt = await prepareThoughtWorktree(paths, t.id);
  if (!wt.ok) throw new Error(wt.error);
  fs.writeFileSync(path.join(wt.data.worktree, `${t.id}.md`), 'work\n');
  restoreDeps = setRunnerDeps({ ...store.deps(), ...pathsDeps(repos) });
  return t.id;
}

async function held(folder: string): Promise<() => void> {
  const r = await takeMergeLock(folder);
  if (!r.ok || !r.data) throw new Error('not taken');
  return r.data;
}

const head = () => repos.git(repos.game, 'rev-parse', 'HEAD').trim();
const waits = (store: FakeStore, id: string) => vi.waitFor(() => expect(store.get(id).thought.reason).toBe(MERGE_WAIT_REASON), { timeout: 20_000 });

describe('one merge at a time per game', () => {
  it('a thought whose turn is taken says so, merges nothing, and merges when the turn is free', async () => {
    const store = new FakeStore();
    const id = await applying(store);
    const release = await held(repos.game);
    const before = head();
    try {
      expect(continueThought(GAME, id, 'apply').ok).toBe(true);
      await waits(store, id);
      expect(head()).toBe(before);
      expect(store.patches.some((p) => p.note === `It ${MERGE_WAIT_REASON}`)).toBe(true);
    } finally { release(); }
    await thoughtRunSettled(GAME, id);
    const t = store.get(id).thought;
    expect([t.state, t.reason]).toEqual(['done', undefined]);
  });

  it('Stop works while it waits: nothing is merged and the waiting words are taken back', async () => {
    const store = new FakeStore();
    const id = await applying(store);
    const release = await held(repos.game);
    const before = head();
    try {
      expect(continueThought(GAME, id, 'apply').ok).toBe(true);
      await waits(store, id);
      expect(await stopThought(GAME, id)).toEqual({ ok: true, data: { stopped: true } });
    } finally { release(); }
    expect(head()).toBe(before);
    expect(store.get(id).thought.reason).toBeUndefined();
  });

  it('two applies of one game never merge at once', async () => {
    const store = new FakeStore();
    const ids = [await applying(store), await applying(store)];
    let inside = 0, most = 0;
    const undo = setRunnerDeps({
      git: async (cwd, args, ms) => {
        // From the look at the main checkout to the end of the merge.
        if (cwd === repos.game && args[0] === 'branch' && args[1] === '--show-current') most = Math.max(most, ++inside);
        const r = await runGit(cwd, args, ms);
        if (args[0] === 'merge') inside--;
        return r;
      },
    });
    try {
      for (const id of ids) expect(continueThought(GAME, id, 'apply').ok).toBe(true);
      await Promise.all(ids.map((id) => thoughtRunSettled(GAME, id)));
    } finally { undo(); }
    expect(most).toBe(1);
    expect(ids.map((id) => store.get(id).thought.state)).toEqual(['done', 'done']);
  });

  it('a link to the folder is the same folder', () => {
    const link = path.join(repos.root, 'link-to-game');
    fs.symlinkSync(repos.game, link, 'junction');
    expect(mergeLockFile(link)).toBe(mergeLockFile(repos.game));
    expect(mergeLockFile(repos.pof)).not.toBe(mergeLockFile(repos.game));
  });

  it('another process holds the turn for as long as it lives, and no longer', async () => {
    const file = mergeLockFile(repos.game);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const child = spawn(process.execPath, ['-e', `
      const Database = require(${JSON.stringify(require.resolve('better-sqlite3'))});
      const db = new Database(${JSON.stringify(file)});
      db.exec('BEGIN EXCLUSIVE');
      process.stdout.write('held');
      setTimeout(() => {}, 60000);
    `], { stdio: ['ignore', 'pipe', 'inherit'] });
    const gone = new Promise((r) => child.once('exit', r));
    try {
      await new Promise((r) => child.stdout.once('data', r));
      const stop = new AbortController();
      const seen: boolean[] = [];
      const tried = await takeMergeLock(repos.game, { signal: stop.signal, onWait: (w) => { seen.push(w); if (w) stop.abort(); } });
      expect(tried).toEqual({ ok: true, data: null });
      expect(seen).toEqual([true, false]);
    } finally { child.kill(); }
    await gone;
    (await held(repos.game))();
  });
});
