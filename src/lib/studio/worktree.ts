/**
 * Server-only (git, fs): a Studio thread's workspace in the game repo. Spark game-cockpit Phase B (WP-B1b).
 *
 * `prepareWorktree` = `git -C <engine.root> worktree add <studio.worktrees>/studio-<slug> -b studio/<slug> <base>`,
 * then `git submodule update --init` (skipped without a `.gitmodules`), then a copy of each gitignored `studio.prep`
 * path from `studio.prepFrom` (files and folders; a missing source is a named warning, never a failure).
 * `removeWorktree` removes the folder and keeps the branch; it refuses a worktree holding uncommitted work.
 * Every git call is `execFile` (no shell), bounded by a timeout, and every failure returns its reason.
 *
 * Paths: `studio.*` resolve against the PoF repo root (`resolveGamesRoot`: `POF_GAMES_ROOT`, else cwd); the game
 * repo is `gameRootFor` (`POF_GAME_ROOT_<ID>`, else `engine.root`), so tests point both at temp dirs.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { getGame } from '@/lib/games/registry';
import { gameRootFor, noGameRootReason } from '@/lib/games/gameRoot';
import { resolveGamesRoot } from '@/lib/games/intake/files';
import type { GameId } from '@/lib/games/types';
import { STUDIO_SLUG } from '@/lib/studio/studioTypes';
import { ok, err, type Result } from '@/types/result';

type Env = Readonly<Record<string, string | undefined>>;

/** A game's Studio paths, resolved to absolute folders. */
export interface StudioPaths {
  gameId: GameId;
  /** The game repo's main checkout (the fence watches it). */
  engineRoot: string;
  /** The PoF repo root (the fence watches it too). */
  pofRoot: string;
  worktreesDir: string;
  base: string;
  pageRoot: string;
  prepFrom?: string;
  prep: readonly string[];
}

export function studioPathsFor(gameId: GameId, deps: { env?: Env; repoRoot?: string } = {}): Result<StudioPaths, string> {
  const env = deps.env ?? process.env;
  const studio = getGame(gameId).studio;
  if (!studio) return err(`${gameId} has no Studio (GameDef.studio is not declared)`);
  const pofRoot = path.resolve(deps.repoRoot ?? resolveGamesRoot(env));
  const engineRoot = gameRootFor(gameId, { env, repoRoot: pofRoot });
  if (!engineRoot) return err(noGameRootReason(gameId, env));
  return ok({
    gameId, engineRoot, pofRoot,
    worktreesDir: path.resolve(pofRoot, studio.worktrees),
    base: studio.base,
    pageRoot: path.resolve(pofRoot, studio.pageRoot),
    ...(studio.prepFrom ? { prepFrom: path.resolve(pofRoot, studio.prepFrom) } : {}),
    prep: studio.prep ?? [],
  });
}

export const studioBranch = (slug: string) => `studio/${slug}`;
export const worktreePathFor = (paths: Pick<StudioPaths, 'worktreesDir'>, slug: string) => path.join(paths.worktreesDir, `studio-${slug}`);

/**
 * Timeouts: plain git calls vs a checkout and a submodule init. `worktree add` CHECKS OUT the whole tree: on the gtai
 * repo (33,759 files, measured 2026-12-13) it ran past the old 60 s plain-call bound at 88 % and left a locked,
 * half-made worktree behind.
 */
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
      const detail = (stderr || e.message).trim().split(/\r\n|\r|\n/)
        .filter((l) => l.trim() && !/^(Updating files|Checking out files|Receiving objects|Resolving deltas):/.test(l.trim()))
        .slice(-3).join(' / ');
      resolve(err(`git ${args.slice(0, 3).join(' ')} failed${e.killed ? ' (timed out)' : ''}: ${detail}`));
    } else resolve(ok(stdout));
  });
});

/** A prep path must stay inside both trees: relative, no `..` segment. */
function prepPathProblem(rel: string): string | null {
  if (!rel.trim() || path.isAbsolute(rel)) return `prep path ${JSON.stringify(rel)} is not relative`;
  if (rel.split(/[\\/]/).includes('..')) return `prep path ${JSON.stringify(rel)} leaves the tree`;
  return null;
}

export interface PreparedWorktree {
  worktree: string;
  branch: string;
  /** Named, non-fatal problems (a missing prep source). */
  warnings: string[];
}

const hasBranch = async (paths: Pick<StudioPaths, 'engineRoot'>, branch: string, git: GitRun) =>
  (await git(paths.engineRoot, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`])).ok;

/** Take away a worktree that was never finished and the branch made for it. Best effort: the caller reports why. */
async function dropHalfMade(paths: StudioPaths, worktree: string, branch: string, git: GitRun): Promise<void> {
  // A killed checkout leaves the worktree LOCKED ("initializing"): unlock first, remove, prune the record.
  await git(paths.engineRoot, ['worktree', 'unlock', worktree]);
  await git(paths.engineRoot, ['worktree', 'remove', '--force', '--force', worktree]);
  await git(paths.engineRoot, ['worktree', 'prune']);
  await git(paths.engineRoot, ['branch', '-D', branch]);
  try { if (fs.existsSync(worktree)) fs.rmSync(worktree, { recursive: true, force: true }); } catch { /* the caller's next step names what is left */ }
}

/**
 * Clear what a preparation left when the server stopped in the middle of it: the thread never became ready, so nobody
 * worked there. A branch that holds a commit is refused all the same, and then nothing is removed.
 */
export async function clearHalfMade(paths: StudioPaths, slug: string, git: GitRun = runGit): Promise<Result<void, string>> {
  if (!STUDIO_SLUG.test(slug)) return err(`slug ${JSON.stringify(slug)} is not a Studio slug`);
  const branch = studioBranch(slug);
  if (await hasBranch(paths, branch, git)) {
    const ahead = await git(paths.engineRoot, ['rev-list', '--count', `${paths.base}..refs/heads/${branch}`]);
    if (!ahead.ok) return ahead;
    const n = Number(ahead.data.trim());
    if (n !== 0) return err(`branch ${branch} holds ${n} commit${n === 1 ? '' : 's'}; it was left as it is, pick another slug`);
  }
  await dropHalfMade(paths, worktreePathFor(paths, slug), branch, git);
  return ok(undefined);
}

/**
 * Make the thread's worktree. On a failure after `worktree add`, the half-made worktree and its fresh branch are removed.
 * A branch that is already there holds a closed thread's work: it is refused before anything runs, so the undo only ever
 * deletes a branch this call made.
 */
export async function prepareWorktree(paths: StudioPaths, slug: string, git: GitRun = runGit): Promise<Result<PreparedWorktree, string>> {
  if (!STUDIO_SLUG.test(slug)) return err(`slug ${JSON.stringify(slug)} is not a Studio slug`);
  const worktree = worktreePathFor(paths, slug);
  const branch = studioBranch(slug);
  if (fs.existsSync(worktree)) return err(`${worktree} already exists; remove it or pick another slug`);
  if (await hasBranch(paths, branch, git)) return err(`branch ${branch} already exists in the game repo and may hold earlier work; pick another slug`);
  try { fs.mkdirSync(paths.worktreesDir, { recursive: true }); } catch (e) {
    return err(`cannot create ${paths.worktreesDir}: ${e instanceof Error ? e.message : 'mkdir failed'}`);
  }
  const undo = async (reason: string): Promise<Result<never, string>> => {
    await dropHalfMade(paths, worktree, branch, git);
    return err(reason);
  };

  const added = await git(paths.engineRoot, ['worktree', 'add', '--quiet', worktree, '-b', branch, paths.base], WORKTREE_ADD_TIMEOUT_MS);
  if (!added.ok) return undo(added.error);

  if (fs.existsSync(path.join(worktree, '.gitmodules'))) {
    const sub = await git(worktree, ['submodule', 'update', '--init'], SUBMODULE_TIMEOUT_MS);
    if (!sub.ok) return undo(sub.error);
  }

  const warnings: string[] = [];
  if (paths.prep.length && !paths.prepFrom) warnings.push('studio.prep is declared but studio.prepFrom is not: nothing was copied');
  else if (paths.prepFrom && !fs.existsSync(paths.prepFrom)) warnings.push(`prep source folder ${paths.prepFrom} is missing: nothing was copied`);
  else if (paths.prepFrom) {
    for (const rel of paths.prep) {
      const problem = prepPathProblem(rel);
      if (problem) { warnings.push(problem); continue; }
      const src = path.join(paths.prepFrom, rel);
      if (!fs.existsSync(src)) { warnings.push(`prep source ${rel} is missing in ${paths.prepFrom}`); continue; }
      try {
        const dst = path.join(worktree, rel);
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        fs.cpSync(src, dst, { recursive: true });
      } catch (e) {
        return undo(`copying prep ${rel} failed: ${e instanceof Error ? e.message : 'copy failed'}`);
      }
    }
  }
  return ok({ worktree, branch, warnings });
}

/**
 * Remove the worktree folder, keep the branch. Refused when the worktree holds uncommitted work (tracked changes or
 * untracked files): that work would be lost, so the thread must commit it on its branch first. Ignored files (the
 * copied prep, engine caches) go with the folder; `--force` is what lets a worktree with submodules be removed.
 */
export async function removeWorktree(paths: StudioPaths, worktree: string, git: GitRun = runGit): Promise<Result<{ removed: string }, string>> {
  if (path.dirname(path.resolve(worktree)) !== path.resolve(paths.worktreesDir) || !path.basename(worktree).startsWith('studio-')) {
    return err(`refused to remove ${worktree}: it is not a Studio worktree under ${paths.worktreesDir}`);
  }
  if (fs.existsSync(worktree)) {
    const status = await git(worktree, ['status', '--porcelain']);
    if (!status.ok) return status;
    const dirty = status.data.split(/\r?\n/).filter((l) => l.trim()).length;
    if (dirty) return err(`the worktree holds ${dirty} uncommitted change${dirty === 1 ? '' : 's'}; commit them on the thread's branch first or they would be lost`);
  }
  const removed = await git(paths.engineRoot, ['worktree', 'remove', '--force', worktree]);
  if (!removed.ok) {
    // Already gone from disk: prune the stale registration instead.
    if (!fs.existsSync(worktree)) {
      const pruned = await git(paths.engineRoot, ['worktree', 'prune']);
      if (!pruned.ok) return pruned;
      return ok({ removed: worktree });
    }
    return removed;
  }
  return ok({ removed: worktree });
}
