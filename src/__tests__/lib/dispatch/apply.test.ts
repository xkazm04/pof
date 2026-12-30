/**
 * The apply step and the thought worktree (spark floor-plan-dispatch, WP2) on a temp game repo: gates in the
 * worktree, the merge from the main checkout, worktree removal without --force, the branch kept.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { continueThought, setRunnerDeps, stopThought, thoughtRunSettled } from '@/lib/dispatch/runner';
import { runGit } from '@/lib/dispatch/git';
import { boundedReason, runGateCommand } from '@/lib/dispatch/apply';
import { prepareThoughtWorktree, removeThoughtWorktree, thoughtPathsFor, type ThoughtPaths } from '@/lib/dispatch/thoughtWorktree';
import { FakeExecutor, FakeStore, GAME, RECIPE, makeRepos, pathsDeps, type Repos } from './dispatchFixture';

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

const ok = (cmd: string) => `node -e "${cmd}"`;

/** A thought waiting to apply, with a worktree holding one committed and one uncommitted file. */
async function applyingThought(store: FakeStore, gates: string[]): Promise<{ id: string; worktree: string }> {
  const t = store.add({ ...RECIPE, apply: { gates } }, { partIndex: 2, state: 'applying' });
  t.parts[2].state = 'approved';
  const wt = await prepareThoughtWorktree(paths, t.id);
  if (!wt.ok) throw new Error(wt.error);
  fs.writeFileSync(path.join(wt.data.worktree, `${t.id}-lore.md`), 'lore\n');
  repos.git(wt.data.worktree, 'add', '.');
  repos.git(wt.data.worktree, 'commit', '-q', '-m', 'lore');
  fs.writeFileSync(path.join(wt.data.worktree, `${t.id}-voice.md`), 'voice\n');
  restoreDeps = setRunnerDeps({ ...store.deps(), ...new FakeExecutor(() => {}).deps(), ...pathsDeps(repos) });
  return { id: t.id, worktree: wt.data.worktree };
}

async function apply(id: string): Promise<void> {
  const r = continueThought(GAME, id, 'apply');
  expect(r.ok).toBe(true);
  await thoughtRunSettled(GAME, id);
}

const branchExists = (id: string) => repos.git(repos.game, 'branch', '--list', `thought/${id}`).trim() !== '';

describe('apply', () => {
  it('green gates: commits the worktree, merges into main, removes the worktree, keeps the branch', async () => {
    const store = new FakeStore();
    const { id, worktree } = await applyingThought(store, [ok('process.exit(0)')]);
    await apply(id);
    const t = store.get(id).thought;
    expect(t.state).toBe('done');
    expect(t.reason).toBeUndefined();
    expect(fs.existsSync(path.join(repos.game, `${id}-lore.md`))).toBe(true);
    expect(fs.existsSync(path.join(repos.game, `${id}-voice.md`))).toBe(true);
    expect(repos.git(repos.game, 'branch', '--show-current').trim()).toBe('main');
    expect(repos.git(repos.game, 'status', '--porcelain').trim()).toBe('');
    expect(fs.existsSync(worktree)).toBe(false);
    expect(branchExists(id)).toBe(true);
    expect(store.problems).toHaveLength(0);
  });

  it('a red gate: stuck with the command and its output, branch and worktree kept, a problem opened', async () => {
    const store = new FakeStore();
    const { id, worktree } = await applyingThought(store, [ok('process.exit(0)'), ok("console.log('boom-at-the-gate');process.exit(3)")]);
    const mainBefore = repos.git(repos.game, 'rev-parse', 'HEAD').trim();
    await apply(id);
    const t = store.get(id).thought;
    expect([t.state, t.parts[t.partIndex].state]).toEqual(['stuck', 'approved']);
    expect(t.reason).toContain('exited 3');
    expect(t.reason).toContain('send the last part back');
    expect(t.reason).toContain('boom-at-the-gate');
    expect((t.reason ?? '').length).toBeLessThanOrEqual(400);
    expect(repos.git(repos.game, 'rev-parse', 'HEAD').trim()).toBe(mainBefore);
    expect(fs.existsSync(worktree)).toBe(true);
    expect(branchExists(id)).toBe(true);
    expect(store.problems.map((p) => p.kind)).toEqual(['thought-apply']);
  });

  it('a dirty main checkout: stuck with the reason, nothing merged; Resume merges once it is clean', async () => {
    const store = new FakeStore();
    const { id } = await applyingThought(store, []);
    const readme = path.join(repos.game, 'README.md');
    fs.writeFileSync(readme, 'game, edited by hand\n');
    try {
      const mainBefore = repos.git(repos.game, 'rev-parse', 'HEAD').trim();
      await apply(id);
      const t = store.get(id).thought;
      expect([t.state, t.parts[t.partIndex].state]).toEqual(['stuck', 'approved']);
      expect(t.reason).toBe(`the game's main checkout is not clean; branch thought/${id} is ready to merge. Clean it, then resume`);
      expect(store.problems.map((p) => p.kind)).toEqual(['thought-apply']);
      expect(repos.git(repos.game, 'rev-parse', 'HEAD').trim()).toBe(mainBefore);
      expect(branchExists(id)).toBe(true);
    } finally {
      repos.git(repos.game, 'checkout', '--', 'README.md');
    }
    expect(continueThought(GAME, id, 'resume').ok).toBe(true);
    await thoughtRunSettled(GAME, id);
    expect(store.get(id).thought.state).toBe('done');
  });

  it('stopThought while the checks run: the check is ended, nothing is merged and the thought is left to the caller', async () => {
    const store = new FakeStore();
    const { id, worktree } = await applyingThought(store, ['slow check']);
    const mainBefore = repos.git(repos.game, 'rev-parse', 'HEAD').trim();
    let started = () => {};
    const running = new Promise<void>((r) => { started = r; });
    const undo = setRunnerDeps({
      runGate: (_command, _cwd, _ms, signal) => new Promise((r) => {
        signal?.addEventListener('abort', () => r({ code: 1, output: 'ended', timedOut: false }));
        started();
      }),
    });
    try {
      expect(continueThought(GAME, id, 'apply').ok).toBe(true);
      await running;
      expect(await stopThought(GAME, id)).toEqual({ ok: true, data: { stopped: true } });
    } finally { undo(); }
    expect(store.get(id).thought.state).toBe('applying'); // the route cancels it in the store
    expect(repos.git(repos.game, 'rev-parse', 'HEAD').trim()).toBe(mainBefore);
    expect(fs.existsSync(worktree)).toBe(true);
    expect(store.problems).toHaveLength(0);
  });

  it('stopThought once the merge has begun: refused, so the caller can not call merged work cancelled', async () => {
    const store = new FakeStore();
    const { id } = await applyingThought(store, []);
    let stop: Promise<Awaited<ReturnType<typeof stopThought>>> | undefined;
    const undo = setRunnerDeps({
      git: (cwd, args, ms) => {
        if (args[0] === 'merge') stop = stopThought(GAME, id);
        return runGit(cwd, args, ms);
      },
    });
    try { await apply(id); } finally { undo(); }
    expect(await stop).toMatchObject({ ok: false });
    expect(store.get(id).thought.state).toBe('done');
  });

  it('refuses to apply a thought that is not applying', () => {
    const store = new FakeStore();
    const t = store.add(RECIPE, { state: 'review' });
    restoreDeps = setRunnerDeps({ ...store.deps(), ...pathsDeps(repos) });
    const r = continueThought(GAME, t.id, 'apply');
    expect(r.ok).toBe(false);
  });
});

describe('runGateCommand', () => {
  it('a check that times out leaves no process of its own running', async () => {
    const dir = fs.mkdtempSync(path.join(repos.root, 'gate-'));
    const beat = path.join(dir, 'beat.txt');
    // A child of the shell that writes every 50 ms and gives up by itself after 20 s.
    fs.writeFileSync(path.join(dir, 'beat.mjs'), [
      "import fs from 'node:fs';",
      `setInterval(() => fs.appendFileSync(${JSON.stringify(beat)}, '.'), 50);`,
      'setTimeout(() => process.exit(0), 20_000);',
    ].join('\n'));
    const r = await runGateCommand('node beat.mjs', dir, 2_500);
    expect(r).toMatchObject({ timedOut: true });
    expect(r.code).not.toBe(0);
    await new Promise((ok) => setTimeout(ok, 700)); // let the kill land
    const at = fs.statSync(beat).size;
    await new Promise((ok) => setTimeout(ok, 700));
    expect(fs.statSync(beat).size).toBe(at);
  });

  it('a check gets no provider key and not Poof\'s token; the rest of the environment stays', async () => {
    const names = ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'ELEVENLABS_API_KEY', 'LEONARDO_API_KEY', 'POF_OPERATOR_TOKEN', 'POF_GATE_KEEP'];
    const before = names.map((n) => process.env[n]);
    for (const n of names) process.env[n] = 'set';
    try {
      const r = await runGateCommand(`node -e "const e=process.env;console.log(${JSON.stringify(names).replaceAll('"', "'")}.filter((n)=>e[n]).join()+'|'+Boolean(e.PATH||e.Path)+'|'+e.CI)"`, repos.root, 60_000);
      expect(r.output.trim()).toBe('POF_GATE_KEEP|true|1');
    } finally {
      names.forEach((n, i) => { if (before[i] === undefined) delete process.env[n]; else process.env[n] = before[i]; });
    }
  });

  it('reports the exit code and both streams of a check that ends by itself', async () => {
    const r = await runGateCommand(`node -e "console.log('out');console.error('err');process.exit(4)"`, repos.root, 60_000);
    expect(r).toMatchObject({ code: 4, timedOut: false });
    expect(r.output).toContain('out');
    expect(r.output).toContain('err');
  });
});

describe('thought worktree', () => {
  it('resolves the paths of any game root: <root>-wt, main branch detected', () => {
    expect(paths.worktreesDir).toBe(`${repos.game}-wt`);
    expect(paths.mainBranch).toBe('main');
    expect(paths.gameRoot).toBe(repos.game);
  });

  it('reuses an existing worktree, and removal unlinks a junction instead of following it', async () => {
    const store = new FakeStore();
    const t = store.add(RECIPE);
    const first = await prepareThoughtWorktree(paths, t.id);
    if (!first.ok) throw new Error(first.error);
    expect(first.data.reused).toBe(false);
    const again = await prepareThoughtWorktree(paths, t.id);
    expect(again.ok && again.data.reused).toBe(true);

    // A shared folder linked in as node_modules: removal must not delete through it.
    const shared = path.join(repos.root, 'shared-node-modules');
    fs.mkdirSync(shared, { recursive: true });
    fs.writeFileSync(path.join(shared, 'keep.txt'), 'shared\n');
    fs.symlinkSync(shared, path.join(first.data.worktree, 'node_modules'), 'junction');
    fs.writeFileSync(path.join(first.data.worktree, '.git-info-exclude-check'), '');
    // An untracked file blocks the remove (uncommitted work would be lost): the reason is returned.
    const refused = await removeThoughtWorktree(paths, first.data.worktree);
    expect(refused.ok).toBe(false);
    fs.rmSync(path.join(first.data.worktree, '.git-info-exclude-check'));
    const removed = await removeThoughtWorktree(paths, first.data.worktree);
    expect(removed.ok).toBe(true);
    expect(fs.existsSync(first.data.worktree)).toBe(false);
    expect(fs.readFileSync(path.join(shared, 'keep.txt'), 'utf8')).toBe('shared\n');
    expect(branchExists(t.id)).toBe(true);

    // A kept branch with no worktree gets one again.
    const back = await prepareThoughtWorktree(paths, t.id);
    expect(back.ok && back.data.reused).toBe(true);
  });

  /** The game's own ignored packages, two folders down, and a thought's worktree whose agent linked them in. */
  async function linkedDeep(): Promise<{ worktree: string; keep: string; link: string }> {
    const packages = path.join(repos.game, 'apps', 'web', 'node_modules');
    const keep = path.join(packages, 'pkg', 'keep.txt');
    fs.mkdirSync(path.dirname(keep), { recursive: true });
    fs.writeFileSync(keep, 'packages of the main checkout\n');
    fs.appendFileSync(path.join(repos.game, '.git', 'info', 'exclude'), 'node_modules\n');
    const wt = await prepareThoughtWorktree(paths, new FakeStore().add(RECIPE).id);
    if (!wt.ok) throw new Error(wt.error);
    const link = path.join(wt.data.worktree, 'apps', 'web', 'node_modules');
    fs.mkdirSync(path.dirname(link), { recursive: true });
    fs.symlinkSync(packages, link, 'junction');
    return { worktree: wt.data.worktree, keep, link };
  }

  it('removal never deletes through a link further down: the main checkout keeps its packages', async () => {
    const { worktree, keep } = await linkedDeep();
    expect(await removeThoughtWorktree(paths, worktree)).toMatchObject({ ok: true });
    expect(fs.existsSync(worktree)).toBe(false);
    expect(fs.existsSync(keep)).toBe(true);
  });

  it('a link the game or its submodule tracks does not read as a change, and does not keep the worktree', async (ctx) => {
    const linked = (dir: string) => {
      fs.symlinkSync(repos.pof, path.join(dir, 'shared'), 'dir');
      repos.git(dir, 'add', 'shared');
      repos.git(dir, 'commit', '-q', '-m', 'a tracked link');
    };
    vi.stubEnv('GIT_CONFIG_COUNT', '2');
    vi.stubEnv('GIT_CONFIG_KEY_0', 'core.symlinks').stubEnv('GIT_CONFIG_VALUE_0', 'true');
    vi.stubEnv('GIT_CONFIG_KEY_1', 'protocol.file.allow').stubEnv('GIT_CONFIG_VALUE_1', 'always');
    try {
      const wt = await prepareThoughtWorktree(paths, new FakeStore().add(RECIPE).id);
      if (!wt.ok) throw new Error(wt.error);
      const { worktree } = wt.data;
      const engine = path.join(repos.root, 'engine');
      fs.mkdirSync(engine);
      repos.git(engine, 'init', '-q', '-b', 'main');
      // Windows lets a program make a symlink only in developer mode or as administrator.
      try { linked(engine); } catch { return ctx.skip(); }
      linked(worktree);
      repos.git(worktree, 'submodule', '--quiet', 'add', engine, 'engine');
      repos.git(worktree, 'commit', '-q', '-m', 'a submodule');
      expect(fs.lstatSync(path.join(worktree, 'engine', 'shared')).isSymbolicLink()).toBe(true);
      expect(await removeThoughtWorktree(paths, worktree)).toMatchObject({ ok: true });
      expect(fs.existsSync(worktree)).toBe(false);
      expect(fs.existsSync(path.join(repos.pof, 'README.md'))).toBe(true);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('a link that can not be taken out keeps the worktree, and says which one', async () => {
    const { worktree, keep, link } = await linkedDeep();
    const unlink = vi.spyOn(fs.promises, 'unlink').mockRejectedValue(new Error('EPERM: in use'));
    const refused = await removeThoughtWorktree(paths, worktree);
    unlink.mockRestore();
    expect(refused).toMatchObject({ ok: false, error: expect.stringContaining(link) });
    expect([fs.existsSync(link), fs.existsSync(keep)]).toEqual([true, true]);
  });

  it('refuses to remove a folder that is not a thought worktree', async () => {
    const r = await removeThoughtWorktree(paths, repos.game);
    expect(r.ok).toBe(false);
  });
});

describe('boundedReason', () => {
  it('keeps the head and the tail of the output within 400 characters', () => {
    const r = boundedReason('gate `npm test` exited 1', `${'x'.repeat(1000)} the last line`);
    expect(r.length).toBeLessThanOrEqual(400);
    expect(r.startsWith('gate `npm test` exited 1: ...')).toBe(true);
    expect(r.endsWith('the last line')).toBe(true);
  });
});
