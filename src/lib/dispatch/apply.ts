/**
 * Server-only (shell, git): a thought's apply step (spark floor-plan-dispatch, WP2).
 *
 *  1. Each `recipe.apply.gates` command runs in the thought's worktree through the shell (15 minutes each). The first
 *     non-zero exit stops: `red`, naming the command and the tail of its output.
 *  2. All green: any uncommitted change in the worktree is committed on `thought/<id>`.
 *  3. The merge runs FROM THE GAME'S MAIN CHECKOUT, one at a time per checkout (`mergeLock.ts`), and only when it is on the main branch with no tracked change
 *     (untracked files do not block: git itself refuses a merge that would overwrite one). Fast-forward when possible,
 *     else a merge commit; a conflict is aborted and reported. The branch is always kept.
 * A red check, a commit error and a failed merge say what the owner can do next; `applyStopOf` reads that stage back
 * from the stored reason, so the store knows when sending the last part back can help.
 * A cancel (`signal`) ends the running check and stops the step at any point before the merge.
 * The caller (the runner) moves the thought and removes the worktree; this module never touches the store.
 */
import { exec } from 'node:child_process';
import { childEnv } from '@pof-std/bridge';
import { killProcessTree } from '@/lib/process-tree-kill';
import { runGit, type GitRun } from '@/lib/dispatch/git';
import { takeMergeLock } from '@/lib/dispatch/mergeLock';
import { thoughtBranch, type ThoughtPaths } from '@/lib/dispatch/thoughtWorktree';
import { ok, err, type Result } from '@/types/result';

export const GATE_TIMEOUT_MS = 15 * 60_000;
/** The reason line is bounded by the contract (`reason` <= 400). */
export const REASON_MAX = 400;

export interface GateOutcome { code: number; output: string; timedOut: boolean }
/** `signal` aborted = the owner cancelled: end the command now. */
export type GateRun = (command: string, cwd: string, timeoutMs: number, signal?: AbortSignal) => Promise<GateOutcome>;

/** A gate is a command an agent wrote: it gets no provider key and not Poof's own token. */
const GATE_STRIP_ENV = [
  'ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'OPENAI_API_KEY', 'CODEX_API_KEY',
  'ELEVENLABS_API_KEY', 'LEONARDO_API_KEY', 'POF_OPERATOR_TOKEN',
];

/**
 * One gate through the platform shell; stdout and stderr together. The time limit is kept here, not by `exec`: its own
 * `timeout` ends only the shell on Windows, and the test runner under it would go on writing in the worktree.
 */
export const runGateCommand: GateRun = (command, cwd, timeoutMs, signal) => new Promise((resolve) => {
  let timedOut = false;
  const since = Date.now();
  const child = exec(command, { cwd, windowsHide: true, maxBuffer: 32 * 1024 * 1024, env: { ...childEnv(GATE_STRIP_ENV), CI: '1' } }, (e, stdout, stderr) => {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
    const output = `${stdout ?? ''}${stderr ? `\n${stderr}` : ''}`;
    if (!e && !timedOut && !signal?.aborted) return resolve({ code: 0, output, timedOut });
    const code = typeof e?.code === 'number' ? e.code : 1;
    resolve({ code: code === 0 ? 1 : code, output: output || (e?.message ?? ''), timedOut });
  });
  const stop = () => { killProcessTree(child, since); };
  const timer = setTimeout(() => { timedOut = true; stop(); }, timeoutMs);
  if (signal?.aborted) stop(); else signal?.addEventListener('abort', stop, { once: true });
});

/** Room kept for the tool's output when a long head would push it out before the next step. */
const OUTPUT_ROOM = 120;

/** `<head>: <tail of the output>. <next step>`, cut to the contract's 400 characters; the next step is never cut. */
export function boundedReason(head: string, output = '', next = ''): string {
  const end = next ? `. ${next}` : '';
  const max = REASON_MAX - end.length;
  const tail = output.replace(/\s+/g, ' ').trim();
  const h = head.slice(0, next && tail ? max - OUTPUT_ROOM : max);
  const room = max - h.length - 2;
  if (!tail || room < 20) return `${h}${end}`;
  return `${h}: ${tail.length > room ? `...${tail.slice(-(room - 3))}` : tail}${end}`;
}

/** The apply stages a retry alone may not get past: the agent can change its branch and the owner reviews it again. */
export type ApplyStop = 'gate' | 'commit' | 'merge';
const STOP_HEAD: Readonly<Record<ApplyStop, string>> = {
  gate: 'gate `',
  commit: 'could not commit the worktree',
  merge: 'the merge of ',
};
const NEXT_STEP: Readonly<Record<ApplyStop, string>> = {
  gate: 'Resume runs the checks again, or send the last part back with a note',
  commit: 'Resume tries again, or send the last part back with a note',
  merge: 'Resume tries again; for a conflict, send the last part back with a note',
};

/** The apply stage a stored reason names; null for every other reason. */
export function applyStopOf(reason: string | null | undefined): ApplyStop | null {
  return (Object.keys(STOP_HEAD) as ApplyStop[]).find((s) => reason?.startsWith(STOP_HEAD[s])) ?? null;
}

/** Marks the failure Poof adds under the owner's note when an approved part is sent back after a failed apply. */
export const APPLY_FAILED_MARK = '[Poof] Applying the approved work failed:';

export type ApplyOutcome =
  | { merged: true; mode: 'fast-forward' | 'merge'; head: string }
  | { merged: false; stage: 'gate' | 'commit' | 'main-checkout' | 'merge' | 'stopped'; reason: string };

/** What a thought says while another merge into the same game has the turn. */
export const MERGE_WAIT_REASON = 'waits for another change to be merged first';

export interface ApplyInput {
  paths: ThoughtPaths;
  thoughtId: string;
  thoughtTitle: string;
  worktree: string;
  gates: readonly string[];
}

export interface ApplyDeps {
  git?: GitRun;
  runGate?: GateRun;
  gateTimeoutMs?: number;
  /** Aborted = the owner cancelled: the running check is ended and nothing is merged. */
  signal?: AbortSignal;
  /** Called in the same step as the last look at `signal`, right before the merge: from here on it can not be stopped. */
  onMerge?: () => void;
  /** True while another merge into the same checkout is waited for. */
  onWait?: (waiting: boolean) => void;
}

async function commitPending(worktree: string, message: string, git: GitRun): Promise<Result<boolean, string>> {
  const status = await git(worktree, ['status', '--porcelain']);
  if (!status.ok) return status;
  if (!status.data.trim()) return ok(false);
  // `add -A` would commit conflict markers as if they were resolved: an unfinished merge is not committed.
  const merging = await git(worktree, ['rev-parse', '--verify', '--quiet', 'MERGE_HEAD']);
  if (merging.ok) return err('the worktree has an unfinished merge');
  const added = await git(worktree, ['add', '-A']);
  if (!added.ok) return added;
  const committed = await git(worktree, ['commit', '--quiet', '-m', message]);
  return committed.ok ? ok(true) : committed;
}

export async function applyThought(input: ApplyInput, deps: ApplyDeps = {}): Promise<ApplyOutcome> {
  const git = deps.git ?? runGit;
  const runGate = deps.runGate ?? runGateCommand;
  const timeout = deps.gateTimeoutMs ?? GATE_TIMEOUT_MS;
  const { paths, thoughtId, worktree } = input;
  const branch = thoughtBranch(thoughtId);
  const { signal } = deps;
  const stopped: ApplyOutcome = { merged: false, stage: 'stopped', reason: 'cancelled before the merge' };

  for (const command of input.gates) {
    if (signal?.aborted) return stopped;
    const r = await runGate(command, worktree, timeout, signal);
    if (signal?.aborted) return stopped;
    if (r.code !== 0) {
      const shown = command.length > 120 ? `${command.slice(0, 117)}...` : command;
      const head = `${STOP_HEAD.gate}${shown}\` ${r.timedOut ? 'timed out' : `exited ${r.code}`}`;
      return { merged: false, stage: 'gate', reason: boundedReason(head, r.output, NEXT_STEP.gate) };
    }
  }

  const committed = await commitPending(worktree, `thought ${thoughtId}: ${input.thoughtTitle}`.slice(0, 200), git);
  if (!committed.ok) return { merged: false, stage: 'commit', reason: boundedReason(STOP_HEAD.commit, committed.error, NEXT_STEP.commit) };

  // The look at the main checkout and the merge into it are one step: no other apply's merge comes between them.
  const top = await git(paths.gameRoot, ['rev-parse', '--show-toplevel']);
  const turn = await takeMergeLock(top.ok && top.data.trim() ? top.data.trim() : paths.gameRoot, { signal, onWait: deps.onWait });
  if (!turn.ok) {
    return { merged: false, stage: 'main-checkout', reason: boundedReason('could not take the turn to merge', turn.error, `Branch ${branch} is ready; resume to try again`) };
  }
  if (!turn.data) return stopped;
  try {
    return await mergeIntoMain(input, git, deps, stopped);
  } finally {
    turn.data();
  }
}

async function mergeIntoMain(input: ApplyInput, git: GitRun, deps: ApplyDeps, stopped: ApplyOutcome): Promise<ApplyOutcome> {
  const { paths, thoughtId } = input;
  const branch = thoughtBranch(thoughtId);
  const { signal } = deps;
  const notReady = `the game's main checkout is not clean; branch ${branch} is ready to merge. Clean it, then resume`;
  const notMain = `the game's main checkout is not on ${paths.mainBranch}; branch ${branch} is ready to merge. Switch it back, then resume`;
  const cur = await git(paths.gameRoot, ['branch', '--show-current']);
  if (!cur.ok || cur.data.trim() !== paths.mainBranch) return { merged: false, stage: 'main-checkout', reason: notMain };
  const dirty = await git(paths.gameRoot, ['status', '--porcelain', '--untracked-files=no']);
  if (!dirty.ok || dirty.data.trim()) return { merged: false, stage: 'main-checkout', reason: notReady };

  const before = await git(paths.gameRoot, ['rev-parse', 'HEAD']);
  const ff = await git(paths.gameRoot, ['merge-base', '--is-ancestor', 'HEAD', branch]);
  if (signal?.aborted) return stopped;
  deps.onMerge?.();
  const merged = await git(paths.gameRoot, ['merge', '--no-edit', '-m', `Merge thought ${thoughtId}: ${input.thoughtTitle}`.slice(0, 200), branch]);
  if (!merged.ok) {
    await git(paths.gameRoot, ['merge', '--abort']);
    const head = `${STOP_HEAD.merge}${branch} into ${paths.mainBranch} failed (aborted)`;
    return { merged: false, stage: 'merge', reason: boundedReason(head, merged.error, NEXT_STEP.merge) };
  }
  const head = await git(paths.gameRoot, ['rev-parse', 'HEAD']);
  const headSha = head.ok ? head.data.trim() : '';
  return { merged: true, mode: ff.ok && before.ok ? 'fast-forward' : 'merge', head: headSha };
}
