/**
 * Server-only: runs thoughts. One admission door (`startThought` / `continueThought`) starts every run and counts the
 * live ones; there is no cap (owner, 2026-12-19): each part's turn budget is the bound. A thought runs in its own game
 * worktree on branch `thought/<id>`, one resumable Claude session per thought (`claude -p --resume`, permissions off,
 * pof-mcp only), the fence checked after every turn. A turn ends when its session's process has closed, not at its
 * result: the session goes on after it with what it left in the background. Then the runner reads the thought: the part was
 * submitted for review -> wait; an auto part was approved -> the next part; not submitted -> another turn until the
 * budget, then `stuck`. After the last approval: the apply step (the recipe's gates in the worktree, merge to the
 * game's main branch when green, else `stuck` with the branch and worktree kept and a problem opened; Resume applies
 * again, and the problem is settled once the merge succeeds).
 *
 * A `session` thought (the owner's own session) never comes here: the door refuses it and the restart scan skips it.
 *
 * The lock: a run (a chain of turns, or the apply) is registered SYNCHRONOUSLY in the door, before any await, so a
 * second door call for the same thought refuses. The run is also written on the thought (`thoughtDbOwner.ts`), so a
 * second Poof on the same database refuses it too and leaves it alone at its start. Every collaborator sits in `RunnerDeps`, so tests inject a fake
 * executor and an in-memory store (`setRunnerDeps`).
 */
import type { Recipe, Thought, ThoughtKind } from '@pof-std/contracts';
import { RECIPE_DEFAULT_BUDGET } from '@pof-std/contracts';
import path from 'node:path';
import {
  abortExecution as cliAbort, getExecution, startExecution as cliStart, type CLIExecutionEvent, type StartExecutionOptions,
} from '@/lib/claude-terminal/cli-service';
import { stopLeftoverProcess, type RunProcess } from '@/lib/dispatch/leftover';
import { getRunState, getThought, listLiveThoughts, patchThought, problemStatus, type ThoughtPatch, type ThoughtRunState } from '@/lib/dispatch/thoughtStore';
import { beatThought, claimThought, heldElsewhere, heldWords, releaseThought, type Holder } from '@/lib/dispatch/thoughtDbOwner';
import { UI_TIMEOUTS } from '@/lib/constants';
import { defaultRecipe as recipeDefault } from '@/lib/dispatch/recipes';
import { applyThought, boundedReason, MERGE_WAIT_REASON, runGateCommand, type GateRun } from '@/lib/dispatch/apply';
import {
  buildThoughtFreshPrompt, buildThoughtLaterPrompt, recipePartFor, type BriefContext, type LaterTurn,
} from '@/lib/dispatch/thoughtBrief';
import { prepareThoughtWorktree, removeThoughtWorktree, thoughtPathsFor, type ThoughtPaths } from '@/lib/dispatch/thoughtWorktree';
import { fixProblem, openProblem, type ProblemInput, type WriteOpts, type WriteResult } from '@/lib/game-status/writes';
import { checkThoughtFence, snapshotThoughtFence } from '@/lib/dispatch/thoughtFence';
import { runGit, type GitRun } from '@/lib/dispatch/git';
import { pofMcpConfigForTurn } from '@/lib/dispatch/pofMcpConfig';
import { resolveDbPath } from '@/lib/db';
import { resolveGame, listRegisteredGames } from '@/lib/games/registered/registeredGames';
import { BUILT_IN_GAME_IDS } from '@/lib/games/types';
import { thoughtModel } from '@/lib/model-policy';
import { logger } from '@/lib/logger';
import { ok, err, type Result } from '@/types/result';

/** Who the runner writes as (history lines, problems). */
export const RUNNER_BY = 'poof-runner';
export const INTERRUPTED_REASON = 'Poof restarted while this thought ran';
export const BUDGET_REASON = 'turn budget reached';

/** Where thought sessions' terminal logs go (never inside the game worktree): `~/.pof/dispatch/logs` by default. */
export function dispatchLogDir(env: Readonly<Record<string, string | undefined>> = process.env): string {
  return path.join(path.dirname(resolveDbPath(env)), 'dispatch', 'logs');
}

/* ------------------------------------------------------------ collaborators */

export interface RunnerDeps {
  getThought: (gameId: string, id: string) => Thought | undefined;
  getRunState: (gameId: string, id: string) => ThoughtRunState | undefined;
  patchThought: (gameId: string, id: string, patch: ThoughtPatch) => WriteResult<{ thought: Thought }>;
  listLiveThoughts: (gameId: string) => Thought[];
  /** Which other live Poof runs the thought; `claim` takes it for this one when none does. */
  heldElsewhere: (gameId: string, id: string) => Holder | null;
  claim: (gameId: string, id: string) => Holder | null;
  beat: (gameId: string, id: string) => void;
  unclaim: (gameId: string, id: string) => void;
  openProblem: (gameId: string, input: ProblemInput, opts?: WriteOpts) => WriteResult<{ id: string; historyId: number }>;
  startExecution: (cwd: string, prompt: string, resumeSessionId: string | undefined, onEvent: (e: CLIExecutionEvent) => void, opts: StartExecutionOptions) => string;
  problemStatus: (gameId: string, problemId: string) => 'open' | 'fixed' | undefined;
  fixProblem: (gameId: string, input: { id: string; by?: string; note?: string }) => WriteResult<{ id: string; historyId: number }>;
  abortExecution: (executionId: string) => boolean;
  /** How long a session may still close by itself once its part is answered, in ms. */
  closeGrace: () => number;
  /** Call `cb` once when the execution's process closes (a clean exit with no result line emits no event). */
  onExecutionClose: (executionId: string, cb: () => void) => void;
  /** The execution's process, kept so a restarted Poof can find it. Undefined when it did not start. */
  executionProcess: (executionId: string) => RunProcess | undefined;
  /** Stop a session a former Poof process left running, if it still runs. */
  stopLeftover: (p: RunProcess) => Promise<Result<'gone' | 'stopped', string>>;
  thoughtPaths: (gameId: string) => Promise<Result<ThoughtPaths, string>>;
  git: GitRun;
  runGate: GateRun;
  mcpConfigPath: () => Result<string, string>;
  logDir: () => string;
  modelChoice: () => { model?: string; effort?: string };
  gameTitle: (gameId: string) => string;
  defaultRecipe: (kind: ThoughtKind) => Recipe | null;
  /** Every game id the restart scan visits (built-in + registered). */
  listGameIds: () => string[];
}

function defaultDeps(): RunnerDeps {
  return {
    getThought: (g, id) => getThought(g, id),
    getRunState: (g, id) => getRunState(g, id),
    patchThought: (g, id, p) => patchThought(g, id, p),
    listLiveThoughts: (g) => listLiveThoughts(g),
    heldElsewhere: (g, id) => heldElsewhere(g, id),
    claim: (g, id) => claimThought(g, id),
    beat: beatThought,
    unclaim: releaseThought,
    openProblem,
    problemStatus: (g, id) => problemStatus(g, id),
    fixProblem,
    startExecution: (cwd, prompt, resume, onEvent, opts) => cliStart(cwd, prompt, resume, onEvent, opts),
    abortExecution: cliAbort,
    closeGrace: () => UI_TIMEOUTS.thoughtCloseGrace,
    onExecutionClose: (id, cb) => { getExecution(id)?.process?.once('close', () => setImmediate(cb)); },
    executionProcess: (id) => {
      const e = getExecution(id);
      return e?.process?.pid ? { pid: e.process.pid, startedAt: e.startTime } : undefined;
    },
    stopLeftover: stopLeftoverProcess,
    thoughtPaths: (g) => thoughtPathsFor(g),
    git: runGit,
    runGate: runGateCommand,
    mcpConfigPath: () => pofMcpConfigForTurn(),
    logDir: () => dispatchLogDir(),
    modelChoice: thoughtModel,
    gameTitle: (g) => { const r = resolveGame(g); return r.ok ? r.data.title : g; },
    defaultRecipe: recipeDefault,
    listGameIds: () => [...BUILT_IN_GAME_IDS, ...listRegisteredGames().map((e) => e.id)],
  };
}

let deps: RunnerDeps = defaultDeps();

/** Tests: replace collaborators; returns the restore. */
export function setRunnerDeps(over: Partial<RunnerDeps>): () => void {
  const before = deps;
  deps = { ...deps, ...over };
  return () => { deps = before; };
}

/* ------------------------------------------------------------ the live runs */

/** An owner's review of the current part, as the door receives it. */
type OwnerAnswer = 'approved' | 'sent-back' | 'apply';

interface RunCtx {
  gameId: string;
  thoughtId: string;
  job: 'turns' | 'apply';
  executionId?: string;
  stopping: boolean;
  /** The owner answered while this run's session was still closing: what `release` continues with. */
  next?: OwnerAnswer;
  /** The live turn gave a result; its process may still work on in the background. */
  resulted?: boolean;
  /** Ends that process: set once its part is answered too. */
  closing?: ReturnType<typeof setTimeout>;
  /** An apply: `stop` ends its running check; once `merging`, it can no longer be stopped. */
  stop: AbortController;
  merging?: boolean;
  /** Keeps this process's claim on the thought fresh while the run lives. */
  beating?: ReturnType<typeof setInterval>;
  done: Promise<void>;
  resolveDone: () => void;
}

const g = globalThis as typeof globalThis & { __pofThoughtRuns?: Map<string, RunCtx> };
const runs: Map<string, RunCtx> = (g.__pofThoughtRuns ??= new Map());
const keyOf = (gameId: string, id: string) => `${gameId}/${id}`;

/** Resolves when the thought's live run (its chain of turns, or the apply) has fully ended; undefined when none is live. */
export function thoughtRunSettled(gameId: string, thoughtId: string): Promise<void> | undefined {
  return runs.get(keyOf(gameId, thoughtId))?.done;
}

/** How many thought turns run right now (the admission door's count), for one game or all. An apply counts as one. */
export function liveThoughtTurns(gameId?: string): number {
  let n = 0;
  for (const r of runs.values()) if (gameId === undefined || r.gameId === gameId) n++;
  return n;
}

/* ------------------------------------------------------------ the door */

function lock(gameId: string, thoughtId: string, job: RunCtx['job']): RunCtx {
  let resolveDone = () => {};
  const done = new Promise<void>((r) => { resolveDone = r; });
  const ctx: RunCtx = { gameId, thoughtId, job, stopping: false, stop: new AbortController(), done, resolveDone };
  runs.set(keyOf(gameId, thoughtId), ctx);
  return ctx;
}

function release(ctx: RunCtx): void {
  clearInterval(ctx.beating);
  try { deps.unclaim(ctx.gameId, ctx.thoughtId); } catch (e) { logger.warn('[dispatch] could not give the thought up', e); }
  if (runs.get(keyOf(ctx.gameId, ctx.thoughtId)) === ctx) runs.delete(keyOf(ctx.gameId, ctx.thoughtId));
  if (ctx.next && !ctx.stopping) {
    const c = continueThought(ctx.gameId, ctx.thoughtId, ctx.next);
    if (!c.ok) logger.warn(`[dispatch] ${ctx.thoughtId}: the owner's answer (${ctx.next}) did not start a run: ${c.error}`);
  }
  ctx.resolveDone();
}

/** Take the lock, look for the tools a turn needs, apply the opening patch (if any), run `job` in the background. */
function admit(t: Thought, gameId: string, job: RunCtx['job'], open: ThoughtPatch | null, why: LaterTurn): Result<{ started: true }, string> {
  const ctx = lock(gameId, t.id, job);
  const holder = deps.claim(gameId, t.id);
  if (holder) { release(ctx); return err(heldWords(holder)); }
  ctx.beating = setInterval(() => {
    try { deps.beat(gameId, t.id); } catch (e) { logger.warn('[dispatch] could not renew the claim on the thought', e); }
  }, UI_TIMEOUTS.thoughtOwnerBeat);
  ctx.beating.unref?.();
  // Asked before anything is made or spent: a session without Poof's tools can hand nothing in, whatever it does.
  const tools = job === 'turns' ? deps.mcpConfigPath() : null;
  if (tools && !tools.ok) { stuck(ctx, tools.error); release(ctx); return err(tools.error); }
  if (open) {
    const p = deps.patchThought(gameId, t.id, open);
    if (!p.ok) { release(ctx); return err(`could not start the thought: ${p.error}`); }
  }
  const work = job === 'apply' ? runApply(ctx) : runTurns(ctx, why);
  void work.catch((e) => {
    logger.error('[dispatch] thought run crashed', e);
    const reason = boundedReason('the run failed inside Poof', e instanceof Error ? e.message : String(e));
    // Never `failed`: whatever broke, the branch is there and Resume tries again. An apply keeps its approval.
    deps.patchThought(gameId, t.id, job === 'apply' ? { state: 'stuck', reason } : { state: 'stuck', reason, partState: 'stuck' });
  }).finally(() => release(ctx));
  return ok({ started: true });
}

function doorThought(gameId: string, thoughtId: string): Result<Thought, string> {
  if (runs.has(keyOf(gameId, thoughtId))) return err('a turn is already running for this thought');
  const holder = deps.heldElsewhere(gameId, thoughtId);
  if (holder) return err(heldWords(holder));
  const t = deps.getThought(gameId, thoughtId);
  if (t?.worker === 'session') return err('your own session works this thought; Poof does not run it');
  return t ? ok(t) : err(`no thought ${thoughtId} for ${gameId}`);
}

/** Start a newly created thought's first part in the background. Returns at once. */
export function startThought(gameId: string, thoughtId: string): Result<{ started: true }, string> {
  const d = doorThought(gameId, thoughtId);
  if (!d.ok) return d;
  if (d.data.state !== 'running') return err(`the thought is ${d.data.state}, not running`);
  return admit(d.data, gameId, 'turns', null, { kind: 'next-part' });
}

/**
 * Run the thought on after the owner approved or sent back a part, or pressed Resume. Returns at once. An answer given
 * while the session that handed the part in is still closing is kept on that run and acted on the moment it ends.
 */
export function continueThought(gameId: string, thoughtId: string, why: OwnerAnswer | 'resume'): Result<{ started: true }, string> {
  const live = runs.get(keyOf(gameId, thoughtId));
  if (live?.job === 'turns' && !live.stopping && why !== 'resume') {
    live.next = why;
    endAnswered(live);
    return ok({ started: true });
  }
  const d = doorThought(gameId, thoughtId);
  if (!d.ok) return d;
  const t = d.data;
  const part = t.parts[t.partIndex];
  switch (why) {
    case 'approved':
    case 'sent-back': {
      if (t.state !== 'running') return err(`the thought is ${t.state}, not running`);
      const later: LaterTurn = why === 'approved' ? { kind: 'next-part' } : { kind: 'sent-back', note: part?.note ?? '' };
      return admit(t, gameId, 'turns', { turns: 0 }, later);
    }
    case 'apply':
      if (t.state !== 'applying') return err(`the thought is ${t.state}, not applying`);
      return admit(t, gameId, 'apply', null, { kind: 'resume' });
    case 'resume': {
      if (t.state !== 'stuck' && t.state !== 'interrupted') return err(`the thought is ${t.state}; only a stuck or interrupted thought resumes`);
      const last = t.parts.length - 1;
      if (t.partIndex === last && part?.state === 'approved') return admit(t, gameId, 'apply', { state: 'applying', reason: null }, { kind: 'resume' });
      if (part?.state === 'review') return err('the part waits for your review');
      return admit(t, gameId, 'turns', { state: 'running', reason: null, turns: 0, partState: 'running' }, { kind: 'resume' });
    }
  }
}

/**
 * Stop a running thought (cancel): abort the live turn, or the check an apply is running, and wait for the run to end.
 * The worktree and branch stay. Refused once the merge has begun: work that is going into the game is not cancelled.
 */
export async function stopThought(gameId: string, thoughtId: string): Promise<Result<{ stopped: boolean }, string>> {
  const ctx = runs.get(keyOf(gameId, thoughtId));
  if (!ctx) {
    // Its session is another Poof's live one, not a leftover: it is not stopped from here.
    const holder = deps.heldElsewhere(gameId, thoughtId);
    if (holder) return err(heldWords(holder));
    const left = deps.getRunState(gameId, thoughtId)?.process;
    if (!left) return ok({ stopped: false });
    const why = await clearLeftover(gameId, thoughtId);
    if (why) return err(why);
    // Resume pressed while the old session was being stopped: that run is live now, stop it as well.
    return runs.has(keyOf(gameId, thoughtId)) ? stopThought(gameId, thoughtId) : ok({ stopped: true });
  }
  if (ctx.merging) return err('the thought is being merged into the game now; it can no longer be cancelled');
  ctx.stopping = true;
  ctx.stop.abort();
  if (ctx.executionId) deps.abortExecution(ctx.executionId);
  await ctx.done;
  return ok({ stopped: true });
}

/**
 * Stop the session a former Poof process left running in this thought's worktree, if any. Returns why it could not be
 * stopped (then nothing new may start there), else null.
 */
async function clearLeftover(gameId: string, thoughtId: string): Promise<string | null> {
  const left = deps.getRunState(gameId, thoughtId)?.process;
  if (!left) return null;
  const r = await deps.stopLeftover(left);
  if (!r.ok) return `the agent session from before the restart may still run (process ${left.pid}) and could not be stopped: ${r.error}`;
  if (r.data === 'stopped') logger.warn(`[dispatch] ${thoughtId}: stopped the session a former Poof left running (process ${left.pid})`);
  deps.patchThought(gameId, thoughtId, { process: null });
  return null;
}

/** Look again after a claim could have gone stale: that Poof may have stopped, or its process id been reused. */
function scanAgain(): void {
  const s = globalThis as typeof globalThis & { __pofThoughtRescan?: ReturnType<typeof setTimeout> };
  if (s.__pofThoughtRescan) return;
  s.__pofThoughtRescan = setTimeout(() => { s.__pofThoughtRescan = undefined; markInterruptedThoughts(); }, UI_TIMEOUTS.thoughtOwnerStale);
  s.__pofThoughtRescan.unref?.();
}

/** On server start: every thought left `running` or `applying` without a live turn, here or in another Poof, becomes `interrupted`. Returns how many. */
export function markInterruptedThoughts(): number {
  let n = 0;
  let games: string[];
  try { games = deps.listGameIds(); } catch (e) {
    logger.warn('[dispatch] cannot list games for the restart scan', e);
    return 0;
  }
  for (const gameId of games) {
    let live: Thought[];
    try { live = deps.listLiveThoughts(gameId); } catch (e) {
      logger.warn(`[dispatch] cannot list live thoughts of ${gameId}`, e);
      continue;
    }
    for (const t of live) {
      // A session thought has no process of Poof's to lose: a restart changes nothing for it.
      if (t.worker === 'session' || (t.state !== 'running' && t.state !== 'applying') || runs.has(keyOf(gameId, t.id))) continue;
      if (deps.heldElsewhere(gameId, t.id)) { scanAgain(); continue; }
      const p = deps.patchThought(gameId, t.id, { state: 'interrupted', reason: INTERRUPTED_REASON });
      if (p.ok) n++;
      else logger.warn(`[dispatch] could not mark ${gameId}/${t.id} interrupted: ${p.error}`);
    }
  }
  return n;
}

/* ------------------------------------------------------------ a turn */

type TurnOutcome = { ok: true } | { ok: false; error: string; conversationGone?: boolean };

/** Poof's words for a failed turn with the CLI's own behind them: "session limit reached" is not "the run is broken". */
const failure = (what: string, data: Record<string, unknown>): TurnOutcome => ({
  ok: false, error: typeof data.detail === 'string' && data.detail ? `${what}: ${data.detail}` : what, conversationGone: data.conversationGone === true,
});

/** The part is answered and the session gave its result: a server it left running must not keep the answer waiting. */
function endAnswered(ctx: RunCtx): void {
  const { executionId } = ctx;
  if (!ctx.next || !ctx.resulted || !executionId || ctx.closing) return;
  ctx.closing = setTimeout(() => {
    if (ctx.executionId === executionId && deps.abortExecution(executionId)) logger.warn(`[dispatch] ${ctx.thoughtId}: ended what the session left running, its part is answered`);
  }, deps.closeGrace());
}

function runOneTurn(ctx: RunCtx, cwd: string, prompt: string, resume: string | undefined, label: string, mcpConfigPath: string): Promise<TurnOutcome> {
  return new Promise((resolve) => {
    let finished = false;
    /** What the last result said: the turn's outcome once the process has closed. */
    let last: TurnOutcome | undefined;
    ctx.resulted = false;
    const finish = (o: TurnOutcome) => {
      if (finished) return;
      finished = true;
      clearTimeout(ctx.closing);
      ctx.closing = undefined;
      resolve(o);
    };
    const onEvent = (e: CLIExecutionEvent) => {
      if ((e.type === 'init' || e.type === 'result') && !e.data.conversationGone) {
        const sid = e.data.sessionId;
        if (typeof sid === 'string' && sid && deps.getRunState(ctx.gameId, ctx.thoughtId)?.sessionId !== sid) {
          // Kept at once: a turn stopped mid-way still resumes the same session next time.
          deps.patchThought(ctx.gameId, ctx.thoughtId, { sessionId: sid });
        }
      }
      if (e.type === 'result') {
        last = e.data.isError === true ? failure('the session reported an error result', e.data) : { ok: true };
        ctx.resulted = true;
        endAnswered(ctx);
      } else if (e.type === 'error') finish(last ?? failure(String(e.data.message ?? 'unknown error'), e.data));
    };
    let executionId: string;
    try {
      executionId = deps.startExecution(cwd, prompt, resume, onEvent, {
        mcpConfigPath, logDir: deps.logDir(), ...deps.modelChoice(),
        attribution: { taskType: 'thought-part', taskLabel: label, sessionKey: keyOf(ctx.gameId, ctx.thoughtId) },
      });
    } catch (e) {
      finish({ ok: false, error: e instanceof Error ? e.message : 'the session did not start' });
      return;
    }
    ctx.executionId = executionId;
    const proc = deps.executionProcess(executionId);
    if (proc) deps.patchThought(ctx.gameId, ctx.thoughtId, { process: proc });
    if (ctx.stopping) deps.abortExecution(executionId);
    deps.onExecutionClose(executionId, () => finish(last ?? { ok: false, error: ctx.stopping ? 'stopped' : 'the session ended without a result' }));
  });
}

function stuck(ctx: RunCtx, reason: string): void {
  const t = deps.getThought(ctx.gameId, ctx.thoughtId);
  // An approval is the owner's: a stop never takes it back (Resume then applies instead of redoing the part).
  const approved = t?.parts[t.partIndex]?.state === 'approved';
  const p = deps.patchThought(ctx.gameId, ctx.thoughtId, { state: 'stuck', reason: boundedReason(reason), ...(approved ? {} : { partState: 'stuck' as const }) });
  if (!p.ok) logger.warn(`[dispatch] could not mark ${ctx.thoughtId} stuck (${reason}): ${p.error}`);
}

function problem(ctx: RunCtx, kind: 'thought-fence' | 'thought-apply', title: string, detail: string, id?: string): void {
  const r = deps.openProblem(ctx.gameId, {
    ...(id ? { id } : {}), kind, dimension: kind === 'thought-fence' ? 'ship.agents' : 'tech.tests',
    severity: kind === 'thought-fence' ? 'blocked' : 'attention', title: title.slice(0, 200), detail: detail.slice(0, 4000), by: RUNNER_BY,
  });
  if (!r.ok) logger.warn(`[dispatch] could not open the ${kind} problem for ${ctx.thoughtId}: ${r.error}`);
}

async function runTurns(ctx: RunCtx, firstWhy: LaterTurn): Promise<void> {
  const left = await clearLeftover(ctx.gameId, ctx.thoughtId);
  if (left) return stuck(ctx, left);
  const paths = await deps.thoughtPaths(ctx.gameId);
  if (!paths.ok) return stuck(ctx, `the thought cannot start: ${paths.error}`);
  let why = firstWhy;
  let lost = false;
  for (;;) {
    if (ctx.stopping) return;
    const t = deps.getThought(ctx.gameId, ctx.thoughtId);
    if (!t || t.state !== 'running') return;
    const rs = deps.getRunState(ctx.gameId, ctx.thoughtId);
    if (!rs) return stuck(ctx, 'the runner state of the thought is missing');

    const wt = await prepareThoughtWorktree(paths.data, t.id, deps.git);
    if (!wt.ok) return stuck(ctx, `could not prepare the worktree: ${wt.error}`);
    for (const w of wt.data.warnings) logger.warn(`[dispatch] ${t.id}: ${w}`);
    if (rs.worktree !== wt.data.worktree || t.branch !== wt.data.branch) {
      deps.patchThought(ctx.gameId, t.id, { worktree: wt.data.worktree, branch: wt.data.branch });
    }
    const roots = { gameRoot: paths.data.gameRoot, worktree: wt.data.worktree };
    const snap = await snapshotThoughtFence(roots, deps.git);
    if (!snap.ok) return stuck(ctx, `the fence snapshot failed: ${snap.error}`);
    if (ctx.stopping) return;
    const mcp = deps.mcpConfigPath();
    if (!mcp.ok) return stuck(ctx, `the turn did not start: ${mcp.error}`);

    const startIndex = t.partIndex;
    const part = t.parts[startIndex];
    const budget = recipePartFor(rs.recipe, part)?.budgetTurns ?? RECIPE_DEFAULT_BUDGET;
    const turnNo = rs.turns + 1;
    const bctx: BriefContext = {
      gameId: ctx.gameId, gameTitle: deps.gameTitle(ctx.gameId), thought: t, recipe: rs.recipe,
      defaultRecipe: deps.defaultRecipe(t.kind), worktree: wt.data.worktree, branch: wt.data.branch,
      mainBranch: paths.data.mainBranch, budget,
    };
    const begun = lost || startIndex > 0 || why.kind !== 'next-part';
    const prompt = rs.sessionId ? buildThoughtLaterPrompt(bctx, why) : buildThoughtFreshPrompt(bctx, why, begun);
    deps.patchThought(ctx.gameId, t.id, { turns: turnNo });
    const outcome = await runOneTurn(ctx, wt.data.worktree, prompt, rs.sessionId, t.title, mcp.data);
    ctx.executionId = undefined;
    if (deps.getRunState(ctx.gameId, t.id)?.process) deps.patchThought(ctx.gameId, t.id, { process: null });

    const breaches = await checkThoughtFence(roots, snap.data, wt.data.branch, deps.git);
    if (breaches.length) {
      const detail = `Fence breach: ${breaches.join(' | ')}`;
      problem(ctx, 'thought-fence', `Thought ${t.id} changed files outside its worktree`, detail);
      if (ctx.stopping) return;
      // A part handed in stays the owner's to review, with what changed on its card. Not after an answer given while
      // the session was still closing: that one was given without knowing, so nothing may run on it.
      if (!ctx.next && deps.getThought(ctx.gameId, t.id)?.state === 'review') {
        const said = deps.patchThought(ctx.gameId, t.id, { outside: breaches.join('\n') });
        if (said.ok) return;
        logger.warn(`[dispatch] ${t.id}: the breach could not be put on the review card: ${said.error}`);
      }
      return stuck(ctx, detail);
    }
    if (ctx.stopping) return;
    if (ctx.next) { // the owner has answered this part already: `release` runs the thought on
      if (!outcome.ok) logger.warn(`[dispatch] ${t.id}: the session failed after the owner answered: ${outcome.error}`);
      return;
    }
    const after = deps.getThought(ctx.gameId, t.id);
    if (!outcome.ok && outcome.conversationGone && rs.sessionId && !lost) {
      // Nothing ran, so the turn is not counted; asked again, the same conversation would be missing at every Resume.
      logger.warn(`[dispatch] ${t.id}: its conversation ${rs.sessionId} is gone; a new session goes on from the worktree`);
      deps.patchThought(ctx.gameId, t.id, { sessionId: null, turns: rs.turns });
      lost = true;
      continue;
    }
    if (!outcome.ok) {
      // A part handed in before the session failed is the owner's to review: the failure must not throw it away.
      if (after && after.state !== 'running') {
        logger.warn(`[dispatch] ${t.id}: the turn failed after the thought moved to ${after.state}: ${outcome.error}`);
        return;
      }
      return stuck(ctx, `the turn failed: ${outcome.error}`);
    }

    if (!after || after.state !== 'running') return; // review, cancelled, ...: wait for the owner
    if (after.partIndex !== startIndex) {
      // An auto part was approved inside the turn: the next part, with a fresh budget.
      deps.patchThought(ctx.gameId, t.id, { turns: 0 });
      why = { kind: 'next-part' };
      continue;
    }
    const cur = after.parts[after.partIndex];
    if (cur?.state !== 'running' && cur?.state !== 'sent-back') return;
    if (turnNo >= budget) return stuck(ctx, BUDGET_REASON);
    why = { kind: 'nudge', turn: turnNo + 1 };
  }
}

/* ------------------------------------------------------------ apply */

/** The id of a thought's apply problem: one stays open over every retry; a new one only after it was marked fixed. */
const applyProblemId = (thoughtId: string, n: number) => `thought-apply-${thoughtId}${n > 1 ? `-${n}` : ''}`;

function openApplyProblem(ctx: RunCtx, detail: string): void {
  let n = 1;
  for (; ; n++) {
    const status = deps.problemStatus(ctx.gameId, applyProblemId(ctx.thoughtId, n));
    if (status === 'open') return;
    if (status === undefined) break;
  }
  problem(ctx, 'thought-apply', `Thought ${ctx.thoughtId} did not merge`, detail, applyProblemId(ctx.thoughtId, n));
}

function settleApplyProblems(ctx: RunCtx): void {
  for (let n = 1; ; n++) {
    const id = applyProblemId(ctx.thoughtId, n);
    const status = deps.problemStatus(ctx.gameId, id);
    if (status === undefined) return;
    if (status !== 'open') continue;
    const r = deps.fixProblem(ctx.gameId, { id, by: RUNNER_BY, note: 'the thought was merged' });
    if (!r.ok) logger.warn(`[dispatch] ${ctx.thoughtId} merged; the problem ${id} stays open: ${r.error}`);
  }
}

async function runApply(ctx: RunCtx): Promise<void> {
  /** The approval stands and the branch is kept: Resume applies again from here. */
  const hold = (reason: string) => {
    stuck(ctx, reason);
    openApplyProblem(ctx, reason);
  };
  /** Ends the thought for good: only for what no Resume could ever get past. */
  const fail = (reason: string) => {
    deps.patchThought(ctx.gameId, ctx.thoughtId, { state: 'failed', reason: boundedReason(reason) });
    openApplyProblem(ctx, reason);
  };
  const t = deps.getThought(ctx.gameId, ctx.thoughtId);
  const rs = deps.getRunState(ctx.gameId, ctx.thoughtId);
  // Final: with no stored thought or run state there is nothing left to resume from.
  if (!t || !rs) return fail('the thought or its runner state is missing');
  // Final: a thought gets its recipe when it is sent or fitted; past part 0 nothing can store one.
  if (!rs.recipe) return fail('the thought has no recipe, so there are no checks to run before the merge');
  const left = await clearLeftover(ctx.gameId, ctx.thoughtId);
  if (left) return stuck(ctx, left);
  const again = 'Nothing was merged. Fix that, then press Resume';
  const paths = await deps.thoughtPaths(ctx.gameId);
  if (!paths.ok) return hold(boundedReason('cannot apply', paths.error, again));
  const wt = await prepareThoughtWorktree(paths.data, t.id, deps.git);
  if (!wt.ok) return hold(boundedReason('could not open the worktree', wt.error, again));
  const out = await applyThought(
    { paths: paths.data, thoughtId: t.id, thoughtTitle: t.title, worktree: wt.data.worktree, gates: rs.recipe.apply.gates },
    {
      git: deps.git, runGate: deps.runGate, signal: ctx.stop.signal, onMerge: () => { ctx.merging = true; },
      onWait: (waiting) => {
        const note = waiting ? `It ${MERGE_WAIT_REASON}` : 'Its turn: merging';
        deps.patchThought(ctx.gameId, t.id, { reason: waiting ? MERGE_WAIT_REASON : null, note });
      },
    },
  );
  if (ctx.stopping && !out.merged) return; // cancelled: the caller moves the thought
  if (!out.merged) return hold(out.reason);
  const done = deps.patchThought(ctx.gameId, t.id, { state: 'done', reason: null });
  if (!done.ok) logger.warn(`[dispatch] ${t.id} merged but could not be marked done: ${done.error}`);
  settleApplyProblems(ctx);
  const removed = await removeThoughtWorktree(paths.data, wt.data.worktree, deps.git);
  if (!removed.ok) logger.warn(`[dispatch] ${t.id} merged; the worktree stays: ${removed.error}`);
}
