/**
 * Server-only: one git call in a game repo. `execFile` (no shell), bounded by a timeout, and every failure returns
 * its reason.
 *
 * Timeouts: plain git calls vs a checkout and a submodule init. `worktree add` CHECKS OUT the whole tree: on the gtai
 * repo (33,759 files, measured 2026-12-13) it ran past the old 60 s plain-call bound at 88 % and left a locked,
 * half-made worktree behind.
 */
import { execFile } from 'node:child_process';
import { ok, err, type Result } from '@/types/result';

export const GIT_TIMEOUT_MS = 60_000;
export const WORKTREE_ADD_TIMEOUT_MS = 15 * 60_000;
export const SUBMODULE_TIMEOUT_MS = 10 * 60_000;

export type GitRun = (cwd: string, args: string[], timeoutMs?: number) => Promise<Result<string, string>>;

/** `git -C <cwd> <args>` via execFile (no shell); the error names the command and git's own stderr. */
export const runGit: GitRun = (cwd, args, timeoutMs = GIT_TIMEOUT_MS) => new Promise((resolve) => {
  execFile('git', ['-C', cwd, ...args], {
    encoding: 'utf8', timeout: timeoutMs, windowsHide: true, maxBuffer: 16 * 1024 * 1024,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  }, (e, stdout, stderr) => {
    if (e) {
      // Progress meters (`Updating files: 12% ...`) are \r-separated noise: keep git's real last lines only.
      // A merge conflict and "nothing to commit" are printed on stdout, with stderr empty.
      const detail = (stderr.trim() || stdout.trim() || e.message).split(/\r\n|\r|\n/)
        .filter((l) => l.trim() && !/^(Updating files|Checking out files|Receiving objects|Resolving deltas):/.test(l.trim()))
        .slice(-3).join(' / ');
      resolve(err(`git ${args.slice(0, 3).join(' ')} failed${e.killed ? ' (timed out)' : ''}: ${detail}`));
    } else resolve(ok(stdout));
  });
});
