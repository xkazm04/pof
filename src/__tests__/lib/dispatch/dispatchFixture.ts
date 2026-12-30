/**
 * Fixture for the dispatch runner suites (NOT a test file: imported by them).
 *
 *  - Temp repos: `<root>/pof` (stands in for the PoF checkout) and `<root>/demo` (a game repo on `main`); thought
 *    worktrees land in `<root>/demo-wt`. Git is isolated: GIT_CONFIG_GLOBAL is a temp file holding only a test
 *    identity, system config is off, the ceiling stops discovery at the temp root. No real repo is touched.
 *  - An in-memory thought store with the WP1 signatures the runner calls, plus owner/agent moves (`submit`,
 *    `approve`) that follow the stub doc comments (a review part -> thought `review`; an auto part -> the next part).
 *  - A fake executor: records each spawn, runs a scripted behaviour for the turn, then emits init + result (or
 *    nothing, when the behaviour says `hang`; the abort then closes it).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Recipe, Thought, ThoughtPart } from '@pof-std/contracts';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';
import type { RunnerDeps } from '@/lib/dispatch/runner';
import { withOutsideNote } from '@/lib/dispatch/outsideNote';
import type { ThoughtPatch, ThoughtRunState } from '@/lib/dispatch/thoughtStore';
import type { CLIExecutionEvent, StartExecutionOptions } from '@/lib/claude-terminal/cli-service';
import type { RunFailure } from '@/lib/claude-terminal/result-metrics';
import { thoughtPathsFor } from '@/lib/dispatch/thoughtWorktree';
import type { ProblemInput } from '@/lib/game-status/writes';

export const GAME = 'demo';

const ENV_KEYS = ['GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM', 'GIT_CEILING_DIRECTORIES'] as const;

export interface Repos {
  root: string;
  pof: string;
  game: string;
  git: (cwd: string, ...args: string[]) => string;
  restore: () => void;
}

export function makeRepos(): Repos {
  const root = fs.realpathSync(makeTempDir('pof-dispatch-'));
  const saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  const cfg = path.join(root, 'test.gitconfig');
  fs.writeFileSync(cfg, '[user]\n\tname = Dispatch Test\n\temail = dispatch@test.invalid\n[commit]\n\tgpgsign = false\n');
  process.env.GIT_CONFIG_GLOBAL = cfg;
  process.env.GIT_CONFIG_NOSYSTEM = '1';
  process.env.GIT_CEILING_DIRECTORIES = root;
  const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  });
  const pof = path.join(root, 'pof');
  fs.mkdirSync(pof);
  git(pof, 'init', '-q', '-b', 'master');
  fs.writeFileSync(path.join(pof, 'README.md'), 'pof\n');
  git(pof, 'add', 'README.md');
  git(pof, 'commit', '-q', '-m', 'pof');
  const game = path.join(root, 'demo');
  fs.mkdirSync(game);
  git(game, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(game, 'README.md'), 'game\n');
  git(game, 'add', 'README.md');
  git(game, 'commit', '-q', '-m', 'game');
  const restore = () => {
    for (const k of ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  };
  return { root, pof, game, git, restore };
}

export const RECIPE: Recipe = {
  format: 'pof.recipe/1', kind: 'character', title: 'Character', room: 'characters',
  parts: [
    { id: 'lore', title: 'Lore', gate: 'auto', produces: [{ id: 'lore-idea', label: 'Lore idea', type: 'text', brief: 'who they are, in a paragraph' }] },
    { id: 'art', title: 'Art', gate: 'review', budgetTurns: 3, produces: [{ id: 'concept', label: 'Art concept', type: 'image', pick: 3 }] },
    { id: 'voice', title: 'Voice', gate: 'review', produces: [{ id: 'voice-line', label: 'Voice line', type: 'audio' }] },
  ],
  apply: { gates: [] },
};

const AT = '2026-12-19T10:00:00.000Z';

export interface StoredThought { thought: Thought; run: ThoughtRunState }

let nextThought = 0;

export class FakeStore {
  rows = new Map<string, StoredThought>();
  problems: ProblemInput[] = [];
  fixed = new Set<string>();
  patches: ThoughtPatch[] = [];

  add(recipe: Recipe | null, opts: { text?: string; partIndex?: number; state?: Thought['state'] } = {}): Thought {
    // Unique across stores in one file: a thought id names a worktree and a branch in the shared temp repo.
    const id = `t-${(0xabc00000 + nextThought++).toString(16)}`;
    const partIndex = opts.partIndex ?? 0;
    const parts: ThoughtPart[] = (recipe?.parts ?? [{ id: 'fit', title: 'Fit the recipe', gate: 'review' as const }]).map((p, index) => ({
      index, id: p.id, title: p.title, gate: p.gate, items: [], updatedAt: AT,
      state: index < partIndex ? 'approved' : index === partIndex ? 'running' : 'todo',
    }));
    const thought: Thought = {
      id, kind: 'character', text: opts.text ?? 'A turncoat knight who sells the castle gate', title: 'A turncoat knight',
      room: 'characters', state: opts.state ?? 'running', parts, partIndex, workRunId: `w-${id}`, createdAt: AT, updatedAt: AT,
    };
    this.rows.set(id, { thought, run: { recipe, turns: 0 } });
    return thought;
  }

  get(id: string): StoredThought {
    const r = this.rows.get(id);
    if (!r) throw new Error(`no ${id}`);
    return r;
  }

  /** Agent op submitPart (the current part): review -> thought review; auto -> next part running. */
  submit(id: string): void {
    const { thought: t } = this.get(id);
    const part = t.parts[t.partIndex];
    if (part.gate === 'review') { part.state = 'review'; t.state = 'review'; return; }
    part.state = 'approved';
    t.partIndex += 1;
    t.parts[t.partIndex].state = 'running';
  }

  /** Owner approve: next part running, or after the last part the thought `applying`. */
  approve(id: string): void {
    const { thought: t } = this.get(id);
    t.parts[t.partIndex].state = 'approved';
    if (t.partIndex === t.parts.length - 1) { t.state = 'applying'; return; }
    t.partIndex += 1;
    t.parts[t.partIndex].state = 'running';
    t.state = 'running';
  }

  /** Owner send-back: the part `sent-back` with the note, the thought running, its turns reset. */
  sendBack(id: string, note: string): void {
    const { thought: t, run } = this.get(id);
    Object.assign(t.parts[t.partIndex], { state: 'sent-back', note });
    t.state = 'running';
    run.turns = 0;
  }

  deps(): Pick<RunnerDeps, 'getThought' | 'getRunState' | 'patchThought' | 'listLiveThoughts' | 'openProblem' | 'problemStatus' | 'fixProblem'> {
    return {
      getThought: (_g, id) => this.rows.get(id)?.thought,
      getRunState: (_g, id) => { const r = this.rows.get(id); return r ? { ...r.run } : undefined; },
      patchThought: (_g, id, p) => {
        const r = this.rows.get(id);
        if (!r) return { ok: false, error: `no thought ${id}`, status: 404 };
        this.patches.push(p);
        const t = r.thought;
        if (p.state) t.state = p.state;
        if (p.reason === null) delete t.reason; else if (p.reason !== undefined) t.reason = p.reason;
        if (p.branch) t.branch = p.branch;
        if (p.sessionId === null) delete r.run.sessionId; else if (p.sessionId) r.run.sessionId = p.sessionId;
        if (p.worktree) r.run.worktree = p.worktree;
        if (p.turns !== undefined) r.run.turns = p.turns;
        if (p.process === null) delete r.run.process; else if (p.process) r.run.process = p.process;
        if (p.partState) t.parts[t.partIndex].state = p.partState;
        if (p.outside !== undefined) t.parts[t.partIndex].items = withOutsideNote(t.parts[t.partIndex].items, p.outside);
        return { ok: true, data: { thought: t } };
      },
      listLiveThoughts: () => [...this.rows.values()].map((r) => r.thought).filter((t) => !['done', 'failed', 'cancelled'].includes(t.state)),
      openProblem: (_g, input) => { this.problems.push(input); return { ok: true, data: { id: input.id ?? `p-${this.problems.length}`, historyId: 1 } }; },
      problemStatus: (_g, id) => (this.problems.some((p) => p.id === id) ? (this.fixed.has(id) ? 'fixed' : 'open') : undefined),
      fixProblem: (_g, { id }) => { this.fixed.add(id); return { ok: true, data: { id, historyId: 1 } }; },
    };
  }
}

export interface Spawn { cwd: string; prompt: string; resume?: string; opts: StartExecutionOptions }
/** Mutate the store, write files; `hang` = never emit a result. */
/**
 * What a turn does before it ends. `error` = the session ends with an error result (an object: what the CLI said of it);
 * `background` = it gives its result and its process works on (the test ends it with `result` and `close`). A promise is
 * awaited first.
 */
export type TurnScript = (turn: number, spawn: Spawn) => void | 'hang' | 'error' | 'background' | RunFailure | Promise<void>;

export class FakeExecutor {
  spawns: Spawn[] = [];
  /** The id a started session reports, and the conversations that were deleted since. */
  sessionId = 's-1';
  gone = new Set<string>();
  /** The turns whose process was stopped, in order. */
  aborted: number[] = [];
  private closers = new Map<string, () => void>();
  private emitters = new Map<number, (type: CLIExecutionEvent['type'], data: Record<string, unknown>) => void>();
  constructor(private script: TurnScript) {}

  /** How many results the turns gave so far. */
  results = 0;

  /** One more result of a turn whose process still runs. */
  result(turn: number, data: Record<string, unknown> = {}): void {
    this.results++;
    this.emitters.get(turn)?.('result', { sessionId: this.sessionId, ...data });
  }

  /** The turn's process ends. */
  close(turn: number): void { this.closers.get(`exec-${turn}`)?.(); }

  deps(): Pick<RunnerDeps, 'startExecution' | 'abortExecution' | 'closeGrace' | 'onExecutionClose' | 'mcpConfigPath' | 'logDir' | 'modelChoice' | 'gameTitle' | 'defaultRecipe' | 'listGameIds'> {
    return {
      startExecution: (cwd, prompt, resume, onEvent, opts) => {
        const spawn: Spawn = { cwd, prompt, ...(resume ? { resume } : {}), opts };
        this.spawns.push(spawn);
        const turn = this.spawns.length;
        const id = `exec-${turn}`;
        const ev = (type: CLIExecutionEvent['type'], data: Record<string, unknown>) => onEvent({ type, data, timestamp: Date.now() });
        this.emitters.set(turn, ev);
        setImmediate(async () => {
          // What the CLI does for a conversation it does not find: no `init`, no work, one error result.
          if (resume && this.gone.has(resume)) {
            this.result(turn, { sessionId: resume, isError: true, detail: `No conversation found with session ID: ${resume}`, conversationGone: true });
            setImmediate(() => this.close(turn));
            return;
          }
          ev('init', { sessionId: this.sessionId });
          const end = await this.script(turn, spawn);
          if (end === 'hang') return;
          this.result(turn, end === 'error' ? { isError: true } : typeof end === 'object' ? { isError: true, ...end } : {});
          if (end !== 'background') setImmediate(() => this.close(turn));
        });
        return id;
      },
      abortExecution: (id) => { this.aborted.push(Number(id.slice('exec-'.length))); const c = this.closers.get(id); if (c) setImmediate(c); return true; },
      closeGrace: () => 0,
      onExecutionClose: (id, cb) => { this.closers.set(id, cb); },
      mcpConfigPath: () => ({ ok: true, data: 'C:/fake/mcp.json' }),
      logDir: () => 'C:/fake/logs',
      modelChoice: () => ({ model: 'opus', effort: 'medium' }),
      gameTitle: () => 'Demo Game',
      defaultRecipe: () => RECIPE,
      listGameIds: () => [GAME],
    };
  }
}

export function pathsDeps(repos: Repos): Pick<RunnerDeps, 'thoughtPaths'> {
  return { thoughtPaths: (g) => thoughtPathsFor(g, { env: { POF_GAME_ROOT_DEMO: repos.game }, repoRoot: repos.pof }) };
}
