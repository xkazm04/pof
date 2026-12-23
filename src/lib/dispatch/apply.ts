/**
 * Server-only (shell, git): a thought's apply step (spark floor-plan-dispatch, WP2).
 *
 *  1. Each `recipe.apply.gates` command runs in the thought's worktree through the shell (15 minutes each). The first
 *     non-zero exit stops: `red`, naming the command and the tail of its output.
 *  2. All green: any uncommitted change in the worktree is committed on `thought/<id>`.
 *  3. The merge runs FROM THE GAME'S MAIN CHECKOUT, and only when it is on the main branch with no tracked change
 *     (untracked files do not block: git itself refuses a merge that would overwrite one). Fast-forward when possible,
 *     else a merge commit; a conflict is aborted and reported. The branch is always kept.
 * A cancel (`signal`) ends the running check and stops the step at any point before the merge.
 * The caller (the runner) moves the thought and removes the worktree; this module never touches the store.
 */
import { exec } from 'node:child_process';
import { killProcessTree } from '@/lib/process-tree-kill';
import { runGit, type GitRun } from '@/lib/studio/worktree';
import { thoughtBranch, type ThoughtPaths } from '@/lib/dispatch/thoughtWorktree';
import { ok, type Result } from '@/types/result';

export const GATE_TIMEOUT_MS = 15 * 60_000;
/** The reason line is bounded by the contract (`reason` <= 400). */
export const REASON_MAX = 400;

export interface GateOutcome { code: number; output: string; timedOut: boolean }
/** `signal` aborted = the owner cancelled: end the command now. */
export type GateRun = (command: string, cwd: string, timeoutMs: number, signal?: AbortSignal) => Promise<GateOutcome>;

/**
 * One gate through the platform shell; stdout and stderr together. The time limit is kept here, not by `exec`: its own
 * `timeout` ends only the shell on Windows, and the test runner under it would go on writing in the worktree.
 */
export const runGateCommand: GateRun = (command, cwd, timeoutMs, signal) => new Promise((resolve) => {
  let timedOut = false;
  const child = exec(command, { cwd, windowsHide: true, maxBuffer: 32 * 1024 * 1024, env: { ...process.env, CI: '1' } }, (e, stdout, stderr) => {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
    const output = `${stdout ?? ''}${stderr ? `\n${stderr}` : ''}`;
    if (!e && !timedOut && !signal?.aborted) return resolve({ code: 0, output, timedOut });
    const code = typeof e?.code === 'number' ? e.code : 1;
    resolve({ code: code === 0 ? 1 : code, output: output || (e?.message ?? ''), timedOut });
  });
  const stop = () => { killProcessTree(child); };
  const timer = setTimeout(() => { timedOut = true; stop(); }, timeoutMs);
  if (signal?.aborted) stop(); else signal?.addEventListener('abort', stop, { once: true });
});

/** `<head>: <tail of the output>`, cut to the contract's 400 characters. */
export function boundedReason(head: string, output = ''): string {
  const tail = output.replace(/\s+/g, ' ').trim();
  if (!tail) return head.slice(0, REASON_MAX);
  const room = REASON_MAX - head.length - 2;
  if (room < 20) return head.slice(0, REASON_MAX);
  return `${head}: ${tail.length > room ? `...${tail.slice(-(room - 3))}` : tail}`;
}

export type ApplyOutcome =
  | { merged: true; mode: 'fast-forward' | 'merge'; head: string }
  | { merged: false; stage: 'gate' | 'commit' | 'main-checkout' | 'merge' | 'stopped'; reason: string };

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
}

async function commitPending(worktree: string, message: string, git: GitRun): Promise<Result<boolean, string>> {
  const status = await git(worktree, ['status', '--porcelain']);
  if (!status.ok) return status;
  if (!status.data.trim()) return ok(false);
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
      const head = r.timedOut ? `gate \`${command}\` timed out` : `gate \`${command}\` exited ${r.code}`;
      return { merged: false, stage: 'gate', reason: boundedReason(head, r.output) };
    }
  }

  const committed = await commitPending(worktree, `thought ${thoughtId}: ${input.thoughtTitle}`.slice(0, 200), git);
  if (!committed.ok) return { merged: false, stage: 'commit', reason: boundedReason('could not commit the worktree', committed.error) };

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
    return { merged: false, stage: 'merge', reason: boundedReason(`the merge of ${branch} into ${paths.mainBranch} failed (aborted)`, merged.error) };
  }
  const head = await git(paths.gameRoot, ['rev-parse', 'HEAD']);
  const headSha = head.ok ? head.data.trim() : '';
  return { merged: true, mode: ff.ok && before.ok ? 'fast-forward' : 'merge', head: headSha };
}
