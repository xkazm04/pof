/**
 * A failed apply does not end a thought: it is `stuck`, Resume applies again, and the owner can send the last approved
 * part back. The first suite runs the real store and status DB with real git; only the session is a double.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Recipe } from '@pof-std/contracts';

const recipe = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('@/lib/dispatch/recipes', async (original) => ({
  ...(await original<typeof import('@/lib/dispatch/recipes')>()),
  gameRecipe: () => recipe.current,
}));

import { continueThought, setRunnerDeps, startThought, thoughtRunSettled } from '@/lib/dispatch/runner';
import { createThought, getThought, patchThought, problemStatus, reviewThought, submitPart } from '@/lib/dispatch/thoughtStore';
import { thoughtPathsFor } from '@/lib/dispatch/thoughtWorktree';
import { applyStopOf, boundedReason } from '@/lib/dispatch/apply';
import { runGit } from '@/lib/dispatch/git';
import { FakeExecutor, FakeStore, GAME, RECIPE, makeRepos, pathsDeps, type Repos, type TurnScript } from './dispatchFixture';

const ONE_PART: Recipe = {
  format: 'pof.recipe/1', kind: 'quest', title: 'A quest', room: 'story',
  parts: [{ id: 'beats', title: 'Beats', gate: 'review', produces: [{ id: 'outline', label: 'Outline', type: 'text' }] }],
  apply: { gates: [] },
};

let repos: Repos;
let restoreDeps: (() => void) | undefined;
beforeAll(() => { repos = makeRepos(); });
afterAll(() => repos.restore());
afterEach(() => { restoreDeps?.(); restoreDeps = undefined; });

async function allSettled(id: string): Promise<void> {
  for (let p = thoughtRunSettled(GAME, id); p; p = thoughtRunSettled(GAME, id)) await p;
}

function wireReal(script: TurnScript): FakeExecutor {
  const exec = new FakeExecutor(script);
  restoreDeps = setRunnerDeps({ ...exec.deps(), ...pathsDeps(repos) });
  return exec;
}

const handIn = (id: string) => {
  const r = submitPart(GAME, { thoughtId: id, partIndex: 0, items: [{ id: 'outline', label: 'Outline', type: 'text', text: 'beats' }] });
  if (!r.ok) throw new Error(r.error);
};

const commitFile = (cwd: string, name: string, text: string) => {
  fs.writeFileSync(path.join(cwd, name), text);
  repos.git(cwd, 'add', name);
  repos.git(cwd, 'commit', '-q', '-m', `${name}: ${text.trim()}`);
};

/** A thought of one part, handed in and approved, with the apply run to its end. `turnOne` is what the agent did. */
async function applied(turnOne: (cwd: string) => void, later: (turn: number, cwd: string, id: string) => void = () => {}) {
  const sent = createThought(GAME, { kind: 'quest', text: 'A heist on the lantern market', worker: 'poof' });
  if (!sent.ok) throw new Error(sent.error);
  const id = sent.data.thought.id;
  const exec = wireReal((turn, spawn) => {
    if (turn === 1) { turnOne(spawn.cwd); handIn(id); } else later(turn, spawn.cwd, id);
  });
  expect(startThought(GAME, id).ok).toBe(true);
  await allSettled(id);
  return { id, exec, approve: () => approveAndApply(id) };
}

async function approveAndApply(id: string): Promise<void> {
  const r = reviewThought(GAME, id, { action: 'approve', partIndex: 0 });
  if (!r.ok) throw new Error(r.error);
  expect(continueThought(GAME, id, 'apply').ok).toBe(true);
  await allSettled(id);
}

const sendBack = (id: string, note: string) => reviewThought(GAME, id, { action: 'send-back', partIndex: 0, note });

describe('a thought stuck in apply (real store, real git)', () => {
  beforeAll(() => { recipe.current = ONE_PART; });

  it('a merge conflict leaves main as it was; the agent merges main into its branch and the reviewed fix lands', async () => {
    const t = await applied(
      (cwd) => commitFile(cwd, 'README.md', 'from the thought\n'),
      (turn, cwd, id) => {
        expect(() => repos.git(cwd, 'merge', '--no-edit', 'main')).toThrow();
        commitFile(cwd, 'README.md', 'both\n');
        handIn(id);
      },
    );
    commitFile(repos.game, 'README.md', 'from main\n');
    const before = repos.git(repos.game, 'rev-parse', 'HEAD').trim();

    await t.approve();
    let now = getThought(GAME, t.id)!;
    expect([now.state, now.parts[0].state]).toEqual(['stuck', 'approved']);
    expect(now.reason).toContain(`the merge of thought/${t.id} into main failed (aborted)`);
    expect(now.reason).toContain('README.md');
    expect(now.reason).toContain('send the last part back with a note');
    expect(now.reason!.length).toBeLessThanOrEqual(400);
    expect(repos.git(repos.game, 'rev-parse', 'HEAD').trim()).toBe(before);
    expect(repos.git(repos.game, 'status', '--porcelain').trim()).toBe('');
    expect(fs.existsSync(path.join(repos.game, '.git', 'MERGE_HEAD'))).toBe(false);
    expect(problemStatus(GAME, `thought-apply-${t.id}`)).toBe('open');

    // Resume runs into the same conflict: stuck again, and no second problem.
    expect(continueThought(GAME, t.id, 'resume').ok).toBe(true);
    await allSettled(t.id);
    expect(getThought(GAME, t.id)!.state).toBe('stuck');
    expect(problemStatus(GAME, `thought-apply-${t.id}-2`)).toBeUndefined();

    const back = sendBack(t.id, 'keep both lines');
    expect(back).toMatchObject({ ok: true, data: { next: 'continue' } });
    now = getThought(GAME, t.id)!;
    expect([now.state, now.parts[0].state, now.reason]).toEqual(['running', 'sent-back', undefined]);
    expect(continueThought(GAME, t.id, 'sent-back').ok).toBe(true);
    await allSettled(t.id);

    const prompt = t.exec.spawns[1].prompt;
    expect(prompt).toContain('keep both lines');
    expect(prompt).toContain('the merge of thought/');
    expect(prompt).toContain('run `git merge main`');
    expect(prompt).toContain("never touch the game's main checkout");
    expect(getThought(GAME, t.id)!.state).toBe('review'); // the fence held; the owner reviews again

    await t.approve();
    expect(getThought(GAME, t.id)!.state).toBe('done');
    expect(fs.readFileSync(path.join(repos.game, 'README.md'), 'utf8').trim()).toBe('both');
    expect(problemStatus(GAME, `thought-apply-${t.id}`)).toBe('fixed');
  });

  it('sending back is refused in words for another reason, while applying and after the end', async () => {
    const t = await applied((cwd) => commitFile(cwd, 'other.md', 'x\n'));
    expect(reviewThought(GAME, t.id, { action: 'approve', partIndex: 0 }).ok).toBe(true); // applying, no run yet
    expect(sendBack(t.id, 'n')).toMatchObject({ ok: false, status: 409, error: expect.stringContaining('running now') });
    for (const reason of ["the game's main checkout is not clean; ...", 'Fence breach: x', 'could not open the worktree: x']) {
      expect(patchThought(GAME, t.id, { state: 'stuck', reason }).ok).toBe(true);
      expect(sendBack(t.id, 'n')).toMatchObject({ ok: false, status: 409, error: expect.stringContaining('does not help') });
    }
    expect(patchThought(GAME, t.id, { reason: boundedReason('could not commit the worktree', 'hook said no') }).ok).toBe(true);
    expect(sendBack(t.id, 'y'.repeat(2000))).toMatchObject({ ok: false, error: expect.stringContaining('too long') });
    expect(patchThought(GAME, t.id, { state: 'done', reason: null }).ok).toBe(true);
    expect(sendBack(t.id, 'n')).toMatchObject({ ok: false, status: 409, error: expect.stringContaining('has ended') });
  });
});

describe('every other stop of an apply', () => {
  async function ready() {
    const store = new FakeStore();
    const t = store.add(RECIPE, { partIndex: 2, state: 'applying' });
    t.parts[2].state = 'approved';
    restoreDeps = setRunnerDeps({ ...store.deps(), ...new FakeExecutor(() => {}).deps(), ...pathsDeps(repos) });
    const paths = await thoughtPathsFor(GAME, { env: { POF_GAME_ROOT_DEMO: repos.game }, repoRoot: repos.pof });
    if (!paths.ok) throw new Error(paths.error);
    const worktree = path.join(paths.data.worktreesDir, `thought-${t.id}`);
    const run = async (why: 'apply' | 'resume' = 'apply') => {
      expect(continueThought(GAME, t.id, why).ok).toBe(true);
      await allSettled(t.id);
      return store.get(t.id).thought;
    };
    return { store, t, worktree, run };
  }

  it('unreadable paths: stuck, and Resume merges once they read', async () => {
    const { store, run } = await ready();
    const undo = setRunnerDeps({ thoughtPaths: async () => ({ ok: false, error: 'the folder is not on disk' }) });
    const stuck = await run();
    expect(stuck.state).toBe('stuck');
    expect(stuck.reason).toBe('cannot apply: the folder is not on disk. Nothing was merged. Fix that, then press Resume');
    undo();
    expect((await run('resume')).state).toBe('done');
    expect([...store.fixed]).toEqual([`thought-apply-${stuck.id}`]);
  });

  it('a worktree that can not be opened: stuck with what is in the way', async () => {
    const { worktree, run } = await ready();
    fs.mkdirSync(worktree, { recursive: true });
    const stuck = await run();
    expect([stuck.state, stuck.parts[2].state]).toEqual(['stuck', 'approved']);
    expect(stuck.reason).toContain('could not open the worktree');
    expect(stuck.reason).toContain('press Resume');
  });

  it('a commit that fails: stuck; a problem marked fixed by hand is opened anew on the next failure', async () => {
    const { store, t, worktree, run } = await ready();
    repos.git(repos.game, 'worktree', 'add', '-q', worktree, '-b', `thought/${t.id}`, 'main');
    fs.writeFileSync(path.join(worktree, `${t.id}.md`), 'x\n');
    setRunnerDeps({ git: async (cwd, args, ms) => (args[0] === 'commit' ? { ok: false, error: 'hook said no' } : runGit(cwd, args, ms)) });
    const stuck = await run();
    expect(stuck.state).toBe('stuck');
    expect(applyStopOf(stuck.reason)).toBe('commit');
    expect(stuck.reason).toContain('hook said no');
    store.fixed.add(`thought-apply-${t.id}`);
    await run('resume');
    expect(store.problems.map((p) => p.id)).toEqual([`thought-apply-${t.id}`, `thought-apply-${t.id}-2`]);
  });

  it('an unfinished merge in the worktree is never committed', async () => {
    const { t, worktree, run } = await ready();
    repos.git(repos.game, 'worktree', 'add', '-q', worktree, '-b', `thought/${t.id}`, 'main');
    commitFile(worktree, 'clash.md', 'thought\n');
    commitFile(repos.game, 'clash.md', 'main\n');
    expect(() => repos.git(worktree, 'merge', '--no-edit', 'main')).toThrow();
    const head = repos.git(worktree, 'rev-parse', 'HEAD').trim();
    const stuck = await run();
    expect(stuck.reason).toContain('unfinished merge');
    expect(repos.git(worktree, 'rev-parse', 'HEAD').trim()).toBe(head);
  });

  it('a long command keeps its exit code and the next step within 400 characters', () => {
    const r = boundedReason(`gate \`${'a'.repeat(500)}\` exited 1`, 'boom', 'Press Resume');
    expect(r.length).toBeLessThanOrEqual(400);
    expect(r.endsWith('boom. Press Resume')).toBe(true);
  });
});
