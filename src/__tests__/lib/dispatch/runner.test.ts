/**
 * The thought runner (spark floor-plan-dispatch, WP2) with an injected fake executor and an in-memory store, on temp
 * git repos (the worktree and the fence are real git). No Claude run is spawned.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  BUDGET_REASON, INTERRUPTED_REASON, continueThought, liveThoughtTurns, markInterruptedThoughts, setRunnerDeps,
  startThought, stopThought, thoughtRunSettled,
} from '@/lib/dispatch/runner';
import { runGit } from '@/lib/dispatch/git';
import { saveGameRecipe } from '@/lib/dispatch/recipes';
import { FakeExecutor, FakeStore, GAME, RECIPE, makeRepos, pathsDeps, type Repos, type TurnScript } from './dispatchFixture';

let repos: Repos;
let restoreDeps: (() => void) | undefined;
beforeAll(() => { repos = makeRepos(); });
afterAll(() => repos.restore());
afterEach(() => { restoreDeps?.(); restoreDeps = undefined; });

function wire(store: FakeStore, script: TurnScript): FakeExecutor {
  const exec = new FakeExecutor(script);
  restoreDeps = setRunnerDeps({ ...store.deps(), ...exec.deps(), ...pathsDeps(repos) });
  return exec;
}

async function settled(id: string): Promise<void> {
  const p = thoughtRunSettled(GAME, id);
  expect(p).toBeDefined();
  await p;
}

/** Until no run of the thought is live (a run may hand over to the next one). */
async function allSettled(id: string): Promise<void> {
  for (let p = thoughtRunSettled(GAME, id); p; p = thoughtRunSettled(GAME, id)) await p;
}

/** Until the first turn gave its result, and a little longer: a turn that ends there runs git for the fence at once. */
async function firstResult(exec: FakeExecutor): Promise<{ gitAfter: number }> {
  let calls = 0;
  const back = setRunnerDeps({ git: (cwd, args) => { calls++; return runGit(cwd, args); } });
  while (exec.results === 0) await new Promise((r) => setTimeout(r, 5));
  const before = calls;
  await new Promise((r) => setTimeout(r, 50));
  back();
  return { gitAfter: calls - before };
}

describe('thought runner: turns', () => {
  it('runs part by part: brief, auto chain, stop at review, next turn after approval', async () => {
    const store = new FakeStore();
    const t = store.add(RECIPE);
    const exec = wire(store, (turn) => { if (turn <= 3) store.submit(t.id); });

    expect(startThought(GAME, t.id).ok).toBe(true);
    await settled(t.id);
    // Turn 1: the first-turn brief with the owner's words and the part's produces; turn 2 chained by the auto part.
    expect(exec.spawns).toHaveLength(2);
    const [s1, s2] = exec.spawns;
    expect(s1.prompt).toContain('A turncoat knight who sells the castle gate');
    expect(s1.prompt).toContain('`lore-idea` "Lore idea"');
    expect(s1.prompt).toContain('submitPart');
    expect(s1.resume).toBeUndefined();
    expect(s1.cwd).toBe(path.join(`${repos.game}-wt`, `thought-${t.id}`));
    expect(s1.opts.mcpConfigPath).toBe('C:/fake/mcp.json');
    expect(s1.opts.logDir).toBe('C:/fake/logs');
    expect(s1.opts.attribution?.taskType).toBe('thought-part');
    expect(s2.resume).toBe('s-1');
    expect(s2.prompt).toContain('`concept` "Art concept"');
    expect(s2.prompt).toContain('Make 3 distinct variants');
    // The review part was submitted: the run waits.
    expect(store.get(t.id).thought.state).toBe('review');
    expect(store.get(t.id).thought.branch).toBe(`thought/${t.id}`);
    expect(repos.git(s1.cwd, 'branch', '--show-current').trim()).toBe(`thought/${t.id}`);

    store.approve(t.id);
    expect(continueThought(GAME, t.id, 'approved').ok).toBe(true);
    await settled(t.id);
    expect(exec.spawns).toHaveLength(3);
    expect(exec.spawns[2].prompt).toContain('`voice-line` "Voice line"');
    expect(exec.spawns[2].resume).toBe('s-1');
    expect(store.get(t.id).thought.state).toBe('review');
  });

  it('a part never submitted takes turns until its budget, then the thought is stuck', async () => {
    const store = new FakeStore();
    const t = store.add(RECIPE, { partIndex: 1 }); // the art part: budgetTurns 3
    const exec = wire(store, () => {});
    expect(startThought(GAME, t.id).ok).toBe(true);
    await settled(t.id);
    expect(exec.spawns).toHaveLength(3);
    expect(exec.spawns[1].prompt).toContain('Submit the part with submitPart');
    const after = store.get(t.id).thought;
    expect(after.state).toBe('stuck');
    expect(after.reason).toBe(BUDGET_REASON);
    expect(after.parts[1].state).toBe('stuck');

    // Resume resets the part's turns and runs again.
    let resumed = 0;
    restoreDeps?.();
    const exec2 = wire(store, () => { resumed++; store.submit(t.id); });
    expect(continueThought(GAME, t.id, 'resume').ok).toBe(true);
    await settled(t.id);
    expect(resumed).toBe(1);
    expect(exec2.spawns[0].prompt).toContain('pressed Resume');
    expect(store.get(t.id).thought.state).toBe('review');
  });

  it('the door refuses a second run of the same thought and counts live turns', async () => {
    const store = new FakeStore();
    const t = store.add(RECIPE, { partIndex: 1 });
    wire(store, () => { store.submit(t.id); });
    expect(startThought(GAME, t.id).ok).toBe(true);
    const again = startThought(GAME, t.id);
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.error).toContain('already running');
    expect(liveThoughtTurns(GAME)).toBe(1);
    expect(liveThoughtTurns('other-game')).toBe(0);
    await settled(t.id);
    expect(liveThoughtTurns()).toBe(0);
  });

  it('starts no session while Poof\u2019s tools are missing: the owner hears why at once, and Resume runs it once they are there', async () => {
    const store = new FakeStore();
    const t = store.add(RECIPE, { partIndex: 1 });
    const exec = wire(store, () => { store.submit(t.id); });
    let built = false;
    const restoreTools = setRunnerDeps({ mcpConfigPath: () => (built ? { ok: true, data: 'C:/fake/mcp.json' } : { ok: false, error: 'the tools are not built' }) });
    try {
      for (const go of [() => startThought(GAME, t.id), () => continueThought(GAME, t.id, 'resume')]) {
        expect(go()).toEqual({ ok: false, error: 'the tools are not built' });
        expect(liveThoughtTurns()).toBe(0);
        expect(store.get(t.id).thought).toMatchObject({ state: 'stuck', reason: 'the tools are not built' });
      }
      expect(exec.spawns).toHaveLength(0);
      expect(fs.existsSync(path.join(`${repos.game}-wt`, `thought-${t.id}`))).toBe(false);

      built = true;
      expect(continueThought(GAME, t.id, 'resume').ok).toBe(true);
      await settled(t.id);
      expect(exec.spawns).toHaveLength(1);
      expect(store.get(t.id).thought.state).toBe('review');
    } finally { restoreTools(); }
  });

  it('a fence breach (the main checkout changed) stops a running thought and opens a problem', async () => {
    const store = new FakeStore();
    const t = store.add(RECIPE, { partIndex: 1 });
    const stray = path.join(repos.game, 'STRAY.md');
    const exec = wire(store, () => { fs.writeFileSync(stray, 'outside the worktree\n'); });
    try {
      expect(startThought(GAME, t.id).ok).toBe(true);
      await settled(t.id);
    } finally {
      fs.rmSync(stray, { force: true });
    }
    expect(exec.spawns).toHaveLength(1);
    const after = store.get(t.id).thought;
    expect(after.state).toBe('stuck');
    expect(after.reason).toContain('Fence breach');
    expect(after.reason).toContain('STRAY.md');
    expect(store.problems).toHaveLength(1);
    expect(store.problems[0].kind).toBe('thought-fence');
    expect(store.problems[0].detail).toContain('STRAY.md');
  });

  it('a recipe Poof itself saves in the main checkout during a turn is no breach; the same path written by anyone else is', async () => {
    const saved = path.join(repos.game, 'poof', 'recipes', 'character.json');
    const turnThatSaves = async (after: () => void) => {
      const store = new FakeStore();
      const t = store.add(RECIPE, { partIndex: 1 });
      wire(store, () => {
        expect(saveGameRecipe(GAME, { ...RECIPE, kind: 'character' }, { gameRoot: () => repos.game }).ok).toBe(true);
        after();
        store.submit(t.id);
      });
      try {
        expect(startThought(GAME, t.id).ok).toBe(true);
        await settled(t.id);
      } finally {
        fs.rmSync(path.join(repos.game, 'poof'), { recursive: true, force: true });
      }
      return store.get(t.id).thought;
    };
    const own = await turnThatSaves(() => {});
    expect([own.state, own.parts[1].items]).toEqual(['review', []]);
    const edited = await turnThatSaves(() => fs.appendFileSync(saved, ' '));
    expect(edited.parts[1].items[0]?.text).toContain('poof/recipes/character.json');
  });

  it('a fence breach keeps a part that was handed in: it waits for the owner, and its card says what changed', async () => {
    const store = new FakeStore();
    const t = store.add(RECIPE, { partIndex: 1 });
    const stray = path.join(repos.game, 'STRAY.md');
    const exec = wire(store, () => { fs.writeFileSync(stray, 'outside the worktree\n'); store.submit(t.id); });
    try {
      expect(startThought(GAME, t.id).ok).toBe(true);
      await settled(t.id);
    } finally {
      fs.rmSync(stray, { force: true });
    }
    expect(exec.spawns).toHaveLength(1);
    const after = store.get(t.id).thought;
    expect([after.state, after.parts[1].state, after.reason]).toEqual(['review', 'review', undefined]);
    const card = after.parts[1].items[0];
    expect(card.label).toBe('Changed outside its work folder');
    expect(card.text).toContain('STRAY.md');
    expect(card.text).toContain('If you approve this part');
    expect(store.problems.map((p) => p.kind)).toEqual(['thought-fence']);
    expect(liveThoughtTurns(GAME)).toBe(0);
  });

  it('a part handed in for review keeps waiting for the owner when the session then ends with an error', async () => {
    const store = new FakeStore();
    const t = store.add(RECIPE, { partIndex: 1 });
    wire(store, () => { store.submit(t.id); return 'error'; });
    expect(startThought(GAME, t.id).ok).toBe(true);
    await settled(t.id);
    const after = store.get(t.id).thought;
    expect([after.state, after.parts[1].state]).toEqual(['review', 'review']);
  });

  it('a session that ends with an error and hands nothing in leaves the thought stuck, with the reason', async () => {
    const store = new FakeStore();
    const t = store.add(RECIPE, { partIndex: 1 });
    wire(store, () => 'error');
    expect(startThought(GAME, t.id).ok).toBe(true);
    await settled(t.id);
    const after = store.get(t.id).thought;
    expect([after.state, after.parts[1].state]).toEqual(['stuck', 'stuck']);
    expect(after.reason).toContain('the session reported an error result');
  });

  it("a failed turn says what the session said, not only that it failed", async () => {
    const store = new FakeStore();
    const t = store.add(RECIPE, { partIndex: 1 });
    wire(store, () => ({ detail: "You've hit your session limit, resets 3pm" }));
    expect(startThought(GAME, t.id).ok).toBe(true);
    await settled(t.id);
    expect(store.get(t.id).thought.reason).toBe("the turn failed: the session reported an error result: You've hit your session limit, resets 3pm");
  });

  it('a conversation that is gone does not end the thought: a new session gets the whole brief, the approved work and the note', async () => {
    const store = new FakeStore();
    const t = store.add(RECIPE, { partIndex: 1 });
    const exec = wire(store, () => { store.submit(t.id); });
    expect(startThought(GAME, t.id).ok).toBe(true);
    await settled(t.id);
    exec.gone.add('s-1'); // Claude Code deleted it while the part waited for the owner
    exec.sessionId = 's-2';
    store.sendBack(t.id, 'the helmet hides the scar');
    expect(continueThought(GAME, t.id, 'sent-back').ok).toBe(true);
    await settled(t.id);

    expect(exec.spawns.map((s) => s.resume)).toEqual([undefined, 's-1', undefined]);
    const { thought, run } = store.get(t.id);
    expect([thought.state, run.sessionId, run.turns]).toEqual(['review', 's-2', 1]);
    const prompt = exec.spawns[2].prompt;
    for (const s of ['A turncoat knight who sells the castle gate', '0. Lore', 'Part 1: Art', 'the helmet hides the scar', 'An earlier session worked on this thought', 'git log main..HEAD']) expect(prompt).toContain(s);
    expect(exec.spawns[0].prompt).not.toContain('the helmet hides the scar');
  });

  it('a first session that never began: Resume still hands over the owner\'s note', async () => {
    const store = new FakeStore();
    const t = store.add(RECIPE, { partIndex: 1, state: 'stuck' });
    Object.assign(store.get(t.id).thought.parts[1], { state: 'stuck', note: 'keep the scar' });
    const exec = wire(store, () => { store.submit(t.id); });
    expect(continueThought(GAME, t.id, 'resume').ok).toBe(true);
    await settled(t.id);
    expect(exec.spawns[0].resume).toBeUndefined();
    expect(exec.spawns[0].prompt).toContain('keep the scar');
  });

  it('an approval of the last part given while the session still closes starts the apply when it ends', async () => {
    const store = new FakeStore();
    const t = store.add(RECIPE, { partIndex: 2 });
    let door: ReturnType<typeof continueThought> | undefined;
    wire(store, () => {
      store.submit(t.id);
      store.approve(t.id); // the owner clicks before the session has ended
      door = continueThought(GAME, t.id, 'apply');
    });
    expect(startThought(GAME, t.id).ok).toBe(true);
    await allSettled(t.id);
    expect(door).toEqual({ ok: true, data: { started: true } });
    expect(store.get(t.id).thought.state).toBe('done');
  });

  it('a send-back given while the session still closes reaches the agent with its note', async () => {
    const store = new FakeStore();
    const t = store.add(RECIPE, { partIndex: 1 });
    const exec = wire(store, (turn) => {
      store.submit(t.id);
      if (turn > 1) return;
      store.sendBack(t.id, 'the helmet hides the scar');
      continueThought(GAME, t.id, 'sent-back');
    });
    expect(startThought(GAME, t.id).ok).toBe(true);
    await allSettled(t.id);
    expect(exec.spawns).toHaveLength(2);
    expect(exec.spawns[1].prompt).toContain('the helmet hides the scar');
    expect(store.get(t.id).thought.state).toBe('review');
  });

  it('the agent is told which variant the owner picked: on the next part, on a send-back and on Resume', async () => {
    const store = new FakeStore();
    const t = store.add(RECIPE, { partIndex: 1 });
    const pickB = () => {
      store.get(t.id).thought.parts[1].items = [{
        id: 'concept', label: 'Art concept', type: 'image', picked: 'b',
        variants: [{ id: 'a', label: 'Rusted plate' }, { id: 'b', label: 'Sea cloak', image: { path: 'art/knight-b.png' } }],
      }];
    };
    const exec = wire(store, () => { store.submit(t.id); });
    const picked = 'Art / Art concept: the owner picked `b` ("Sea cloak", art/knight-b.png)';
    expect(startThought(GAME, t.id).ok).toBe(true);
    await settled(t.id);
    pickB();
    store.sendBack(t.id, 'darker');
    expect(continueThought(GAME, t.id, 'sent-back').ok).toBe(true);
    await settled(t.id);
    expect(exec.spawns[1].prompt).toContain(picked);
    pickB();
    store.approve(t.id);
    expect(continueThought(GAME, t.id, 'approved').ok).toBe(true);
    await settled(t.id);
    expect(exec.spawns[2].prompt).toContain(picked);
    // A restart between the approval and its turn: Resume is the first word the session gets about the pick.
    Object.assign(store.get(t.id).thought, { state: 'interrupted' });
    store.get(t.id).thought.parts[2].state = 'running';
    expect(continueThought(GAME, t.id, 'resume').ok).toBe(true);
    await settled(t.id);
    expect(exec.spawns[3].prompt).toContain(picked);
  });

  it('a fence breach keeps an approval already given: Resume applies instead of redoing the part', async () => {
    const store = new FakeStore();
    const t = store.add(RECIPE, { partIndex: 2 });
    const stray = path.join(repos.game, 'STRAY.md');
    wire(store, () => {
      store.submit(t.id);
      store.approve(t.id);
      continueThought(GAME, t.id, 'apply');
      fs.writeFileSync(stray, 'outside the worktree\n');
    });
    try {
      expect(startThought(GAME, t.id).ok).toBe(true);
      await allSettled(t.id);
    } finally {
      fs.rmSync(stray, { force: true });
    }
    const after = store.get(t.id).thought;
    expect([after.state, after.parts[2].state]).toEqual(['stuck', 'approved']);
    expect(continueThought(GAME, t.id, 'resume').ok).toBe(true);
    await allSettled(t.id);
    expect(store.get(t.id).thought.state).toBe('done');
  });

  it('a turn lasts until its session has closed: the next one waits for what it left in the background', async () => {
    const store = new FakeStore();
    const t = store.add(RECIPE, { partIndex: 1 });
    const exec = wire(store, (turn) => { if (turn === 1) return 'background'; store.submit(t.id); });
    expect(startThought(GAME, t.id).ok).toBe(true);
    // Its first result is out, its subagents still write in the worktree: no fence check, no second session beside it.
    expect(await firstResult(exec)).toEqual({ gitAfter: 0 });
    expect(liveThoughtTurns(GAME)).toBe(1);
    exec.result(1);
    exec.close(1);
    await settled(t.id);
    expect(exec.spawns).toHaveLength(2);
    expect(store.get(t.id).thought.state).toBe('review');
  });

  it('the last result is the turn\u2019s: work in the background that ends in an error stops the thought', async () => {
    const store = new FakeStore();
    const t = store.add(RECIPE, { partIndex: 1 });
    const exec = wire(store, () => 'background');
    expect(startThought(GAME, t.id).ok).toBe(true);
    await firstResult(exec);
    exec.result(1, { isError: true });
    exec.close(1);
    await settled(t.id);
    expect(exec.spawns).toHaveLength(1);
    expect(store.get(t.id).thought.state).toBe('stuck');
  });

  it('an answered part ends what its session left running, before or after the result', async () => {
    for (const early of [true, false]) {
      const store = new FakeStore();
      const t = store.add(RECIPE, { partIndex: 1 });
      const answer = () => { store.approve(t.id); expect(continueThought(GAME, t.id, 'approved').ok).toBe(true); };
      const exec = wire(store, (turn) => {
        store.submit(t.id);
        if (turn > 1) return;
        if (early) answer();
        return 'background'; // a server nobody stops
      });
      expect(startThought(GAME, t.id).ok).toBe(true);
      await firstResult(exec);
      if (!early) {
        expect(exec.aborted).toEqual([]); // nobody has answered: it may go on
        answer();
      }
      await allSettled(t.id);
      expect(exec.aborted).toEqual([1]);
      expect(exec.spawns).toHaveLength(2);
      expect(exec.spawns[1].prompt).toContain('`voice-line` "Voice line"');
      restoreDeps?.();
    }
  });

  it('stopThought aborts the live turn and keeps the worktree', async () => {
    const store = new FakeStore();
    const t = store.add(RECIPE, { partIndex: 1 });
    const exec = wire(store, () => 'hang');
    expect(startThought(GAME, t.id).ok).toBe(true);
    while (exec.spawns.length === 0) await new Promise((r) => setTimeout(r, 10));
    const stopped = await stopThought(GAME, t.id);
    expect(stopped).toEqual({ ok: true, data: { stopped: true } });
    expect(liveThoughtTurns(GAME)).toBe(0);
    expect(fs.existsSync(exec.spawns[0].cwd)).toBe(true);
    expect(store.get(t.id).thought.state).toBe('running'); // the route cancels in the store
    expect(await stopThought(GAME, t.id)).toEqual({ ok: true, data: { stopped: false } });
  });

  it('a thought with no recipe gets the fit brief (default recipe, setRecipe, part 0)', async () => {
    const store = new FakeStore();
    const t = store.add(null);
    const exec = wire(store, () => { store.submit(t.id); });
    expect(startThought(GAME, t.id).ok).toBe(true);
    await settled(t.id);
    const p = exec.spawns[0].prompt;
    expect(p).toContain('fit the recipe');
    expect(p).toContain('op: "setRecipe"');
    expect(p).toContain('"format": "pof.recipe/1"');
    expect(store.get(t.id).thought.state).toBe('review');
  });
});

describe('a session that outlived a Poof restart', () => {
  const OLD = { pid: 4242, startedAt: 1_000 };
  /** An interrupted thought whose old session's process is still on record. */
  const interrupted = (store: FakeStore, partIndex = 1) => {
    const t = store.add(RECIPE, { partIndex, state: 'interrupted' });
    store.get(t.id).run.process = { ...OLD };
    return t;
  };

  it('keeps the process of a live turn on record, and clears it when the turn ends', async () => {
    const store = new FakeStore();
    const t = store.add(RECIPE, { partIndex: 1 });
    let during: unknown;
    wire(store, () => { during = store.get(t.id).run.process; store.submit(t.id); });
    const undo = setRunnerDeps({ executionProcess: () => ({ pid: 77, startedAt: 5 }) });
    expect(startThought(GAME, t.id).ok).toBe(true);
    await settled(t.id);
    undo();
    expect(during).toEqual({ pid: 77, startedAt: 5 });
    expect(store.get(t.id).run.process).toBeUndefined();
  });

  it('Resume stops the old session before it starts a new one', async () => {
    const store = new FakeStore();
    const t = interrupted(store);
    const order: string[] = [];
    wire(store, () => { order.push('new session'); store.submit(t.id); });
    setRunnerDeps({ stopLeftover: async (p) => { order.push(`stop ${p.pid}`); return { ok: true, data: 'stopped' }; } });
    expect(continueThought(GAME, t.id, 'resume').ok).toBe(true);
    await settled(t.id);
    expect(order).toEqual(['stop 4242', 'new session']);
    expect(store.get(t.id).run.process).toBeUndefined();
  });

  it('an old session that can not be stopped: no second one starts, and the thought says why', async () => {
    const store = new FakeStore();
    const t = interrupted(store);
    const exec = wire(store, () => { store.submit(t.id); });
    setRunnerDeps({ stopLeftover: async () => ({ ok: false, error: 'access denied' }) });
    expect(continueThought(GAME, t.id, 'resume').ok).toBe(true);
    await settled(t.id);
    expect(exec.spawns).toHaveLength(0);
    expect(store.get(t.id).thought.state).toBe('stuck');
    expect(store.get(t.id).thought.reason).toContain('process 4242');
    expect(store.get(t.id).run.process).toEqual(OLD);
  });

  it('cancel stops it too, and is refused when it can not be stopped', async () => {
    const store = new FakeStore();
    const t = interrupted(store);
    wire(store, () => {});
    setRunnerDeps({ stopLeftover: async () => ({ ok: false, error: 'access denied' }) });
    expect((await stopThought(GAME, t.id)).ok).toBe(false);
    setRunnerDeps({ stopLeftover: async () => ({ ok: true, data: 'stopped' }) });
    expect(await stopThought(GAME, t.id)).toEqual({ ok: true, data: { stopped: true } });
    expect(store.get(t.id).run.process).toBeUndefined();
  });
});

describe('markInterruptedThoughts', () => {
  it('flips running and applying thoughts with no live turn, and nothing else', () => {
    const store = new FakeStore();
    const running = store.add(RECIPE);
    const applying = store.add(RECIPE, { state: 'applying' });
    const review = store.add(RECIPE, { state: 'review' });
    wire(store, () => {});
    expect(markInterruptedThoughts()).toBe(2);
    expect(store.get(running.id).thought.state).toBe('interrupted');
    expect(store.get(running.id).thought.reason).toBe(INTERRUPTED_REASON);
    expect(store.get(applying.id).thought.state).toBe('interrupted');
    expect(store.get(review.id).thought.state).toBe('review');
  });
});
