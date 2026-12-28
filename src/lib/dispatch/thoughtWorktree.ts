/**
 * Server-only (git, fs): a thought's workspace in ANY game's repo (spark floor-plan-dispatch, WP2).
 *
 * A thought works in `<game root>-wt/thought-<id>` on branch `thought/<id>`, cut from the game's main branch. The
 * game root is `gameRootFor` (`POF_GAME_ROOT_<ID>`, a built-in's `engine.root`, or a registered game's folder), so a
 * code-registered game and a `pof.game.json` game resolve the same way. The main branch is the game's Studio `base`
 * when it declares one, else `main`, else `master`, else whatever the main checkout is on.
 *
 * Every git call goes through `dispatch/git.ts` and every failure returns its reason. A game that declares `studio.prep`
 * (gitignored files a checkout needs) gets them copied into each new worktree.
 *
 * A worktree is locked while it is prepared (checkout, submodules, prep files) and unlocked as the last step. One that
 * is still locked so was cut short or failed: no agent ever worked in it, and it is made again, never reused.
 *
 * Removal unlinks top-level links (junctions, symlinks) before `git worktree remove --force` (fleet CONVENTION
 * 2026-09-29: `--force` must never meet a node_modules junction into the shared checkout; submodules need the flag).
 */
import fs from 'node:fs';
import path from 'node:path';
import { gameRootFor, noGameRootReason } from '@/lib/games/gameRoot';
import { builtInGame } from '@/lib/games/registry';
import { resolveGamesRoot } from '@/lib/games/gamesRoot';
import { runGit, SUBMODULE_TIMEOUT_MS, WORKTREE_ADD_TIMEOUT_MS, type GitRun } from '@/lib/dispatch/git';
import { ok, err, type Result } from '@/types/result';

type Env = Readonly<Record<string, string | undefined>>;

export interface ThoughtPaths {
  gameId: string;
  /** The game repo's main checkout (the fence watches it; the merge runs in it). */
  gameRoot: string;
  /** The PoF repo root. */
  pofRoot: string;
  /** `<game root>-wt`. */
  worktreesDir: string;
  /** The branch thoughts are cut from and merged into. */
  mainBranch: string;
  /** Gitignored files copied into a new worktree (a Studio game's `studio.prep`), from `prepFrom`. */
  prepFrom?: string;
  prep: readonly string[];
}

export interface ThoughtPathsDeps {
  env?: Env;
  /** The PoF repo root. Default `resolveGamesRoot(env)`. */
  repoRoot?: string;
  git?: GitRun;
}

export const THOUGHT_ID = /^t-[0-9a-f]{8}$/;
export const thoughtBranch = (id: string) => `thought/${id}`;
export const thoughtWorktreePath = (paths: Pick<ThoughtPaths, 'worktreesDir'>, id: string) => path.join(paths.worktreesDir, `thought-${id}`);

async function branchExists(root: string, branch: string, git: GitRun): Promise<boolean> {
  const r = await git(root, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`]);
  return r.ok && r.data.trim() !== '';
}

/** The game's main branch: Studio `base`, else `main`, else `master`, else the main checkout's current branch. */
async function mainBranchOf(gameId: string, gameRoot: string, git: GitRun): Promise<Result<string, string>> {
  const declared = builtInGame(gameId)?.studio?.base;
  if (declared) return ok(declared);
  for (const b of ['main', 'master']) if (await branchExists(gameRoot, b, git)) return ok(b);
  const cur = await git(gameRoot, ['branch', '--show-current']);
  if (cur.ok && cur.data.trim()) return ok(cur.data.trim());
  return err(`cannot tell the main branch of ${gameRoot}: no main or master branch, and the checkout is on a detached HEAD`);
}

export async function thoughtPathsFor(gameId: string, deps: ThoughtPathsDeps = {}): Promise<Result<ThoughtPaths, string>> {
  const env = deps.env ?? process.env;
  const git = deps.git ?? runGit;
  const pofRoot = path.resolve(deps.repoRoot ?? resolveGamesRoot(env));
  let gameRoot: string | null;
  try {
    gameRoot = gameRootFor(gameId, { env, repoRoot: pofRoot });
  } catch (e) {
    return err(`cannot resolve the folder of ${gameId}: ${e instanceof Error ? e.message : 'resolve failed'}`);
  }
  if (!gameRoot) return err(noGameRootReason(gameId, env));
  const main = await mainBranchOf(gameId, gameRoot, git);
  if (!main.ok) return main;
  const studio = builtInGame(gameId)?.studio;
  return ok({
    gameId, gameRoot, pofRoot,
    worktreesDir: `${gameRoot.replace(/[\\/]+$/, '')}-wt`,
    mainBranch: main.data,
    ...(studio?.prepFrom ? { prepFrom: path.resolve(pofRoot, studio.prepFrom) } : {}),
    prep: studio?.prep ?? [],
  });
}

export interface PreparedThoughtWorktree {
  worktree: string;
  branch: string;
  /** True when an existing worktree (or branch) was picked up again instead of cut fresh. */
  reused: boolean;
  /** Named, non-fatal problems (a missing prep source). */
  warnings: string[];
}

function copyPrep(paths: ThoughtPaths, worktree: string): Result<string[], string> {
  const warnings: string[] = [];
  if (!paths.prep.length) return ok(warnings);
  if (!paths.prepFrom || !fs.existsSync(paths.prepFrom)) return ok([`prep source folder ${paths.prepFrom ?? '(none)'} is missing: nothing was copied`]);
  for (const rel of paths.prep) {
    if (!rel.trim() || path.isAbsolute(rel) || rel.split(/[\\/]/).includes('..')) { warnings.push(`prep path ${JSON.stringify(rel)} leaves the tree`); continue; }
    const src = path.join(paths.prepFrom, rel);
    if (!fs.existsSync(src)) { warnings.push(`prep source ${rel} is missing in ${paths.prepFrom}`); continue; }
    try {
      const dst = path.join(worktree, rel);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.cpSync(src, dst, { recursive: true });
    } catch (e) {
      return err(`copying prep ${rel} failed: ${e instanceof Error ? e.message : 'copy failed'}`);
    }
  }
  return ok(warnings);
}

/** The lock reason while Poof prepares a worktree. Git writes it before the checkout, so it outlives a crash. */
const PREPARING = 'Poof is preparing this worktree';
/** Git's own reason during the checkout of a `worktree add` that asks for no lock. */
const GIT_PREPARING = 'initializing';

/** Whether the preparation of this worktree never ended. A lock with any other reason is somebody's own. */
async function isUnfinished(worktree: string, git: GitRun): Promise<boolean> {
  const dir = await git(worktree, ['rev-parse', '--absolute-git-dir']);
  if (!dir.ok) return false;
  try {
    const reason = fs.readFileSync(path.join(dir.data.trim(), 'locked'), 'utf8').trim();
    return reason === PREPARING || reason === GIT_PREPARING;
  } catch { return false; } // no lock: it was finished
}

/** Remove a worktree that was never finished. No agent worked in it, so nothing in it is anyone's work. */
async function discardUnfinished(paths: ThoughtPaths, worktree: string, git: GitRun): Promise<Result<void, string>> {
  const next = `delete the folder ${worktree}, then press Resume`;
  try { unlinkTopLevelLinks(worktree); } catch (e) {
    return err(`the unfinished worktree cannot be read (${e instanceof Error ? e.message : 'readdir failed'}); ${next}`);
  }
  // Twice `--force`: it is still locked, and a worktree with submodules is refused without it.
  const removed = await git(paths.gameRoot, ['worktree', 'remove', '--force', '--force', worktree], WORKTREE_ADD_TIMEOUT_MS);
  return removed.ok ? ok(undefined) : err(`the unfinished worktree could not be removed (${removed.error}); ${next}`);
}

/**
 * Make (or pick up again) the thought's worktree. An existing worktree on `thought/<id>` is reused, unless it was never
 * finished: then it is made again. A kept branch with no worktree gets one again; otherwise a new branch is cut from the
 * main branch. A failed preparation removes what it left (the fresh branch included); a reused branch is never deleted.
 */
export async function prepareThoughtWorktree(paths: ThoughtPaths, id: string, git: GitRun = runGit): Promise<Result<PreparedThoughtWorktree, string>> {
  if (!THOUGHT_ID.test(id)) return err(`${JSON.stringify(id)} is not a thought id`);
  const worktree = thoughtWorktreePath(paths, id);
  const branch = thoughtBranch(id);
  if (fs.existsSync(worktree)) {
    const cur = await git(worktree, ['branch', '--show-current']);
    if (!cur.ok || cur.data.trim() !== branch) return err(`${worktree} exists but is not a worktree on ${branch}; move it away first`);
    if (!(await isUnfinished(worktree, git))) return ok({ worktree, branch, reused: true, warnings: [] });
    const gone = await discardUnfinished(paths, worktree, git);
    if (!gone.ok) return gone;
    // `-d`, not `-D`: a branch that was only just cut goes with it, one with work of its own is refused and kept.
    await git(paths.gameRoot, ['branch', '-d', branch]);
  }
  try { fs.mkdirSync(paths.worktreesDir, { recursive: true }); } catch (e) {
    return err(`cannot create ${paths.worktreesDir}: ${e instanceof Error ? e.message : 'mkdir failed'}`);
  }
  const reuseBranch = await branchExists(paths.gameRoot, branch, git);
  const undo = async (reason: string): Promise<Result<never, string>> => {
    const gone = fs.existsSync(worktree) ? await discardUnfinished(paths, worktree, git) : ok(undefined);
    if (!gone.ok) return err(`${reason}; ${gone.error}`);
    await git(paths.gameRoot, ['worktree', 'unlock', worktree]); // a locked entry without its folder is not pruned
    await git(paths.gameRoot, ['worktree', 'prune']);
    if (!reuseBranch) await git(paths.gameRoot, ['branch', '-D', branch]);
    return err(reason);
  };
  const args = reuseBranch
    ? ['worktree', 'add', '--quiet', '--lock', '--reason', PREPARING, worktree, branch]
    : ['worktree', 'add', '--quiet', '--lock', '--reason', PREPARING, worktree, '-b', branch, paths.mainBranch];
  const added = await git(paths.gameRoot, args, WORKTREE_ADD_TIMEOUT_MS);
  if (!added.ok) return undo(added.error);
  if (fs.existsSync(path.join(worktree, '.gitmodules'))) {
    const sub = await git(worktree, ['submodule', 'update', '--init'], SUBMODULE_TIMEOUT_MS);
    if (!sub.ok) return undo(sub.error);
  }
  const prep = copyPrep(paths, worktree);
  if (!prep.ok) return undo(prep.error);
  const finished = await git(paths.gameRoot, ['worktree', 'unlock', worktree]);
  if (!finished.ok) return undo(finished.error);
  return ok({ worktree, branch, reused: reuseBranch, warnings: prep.data });
}

/** Unlink every top-level link (a junctioned node_modules) so nothing below can follow it into another checkout. */
function unlinkTopLevelLinks(worktree: string): void {
  for (const name of fs.readdirSync(worktree)) {
    const p = path.join(worktree, name);
    try {
      if (fs.lstatSync(p).isSymbolicLink()) fs.unlinkSync(p);
    } catch { /* the remove below names what is left */ }
  }
}

/**
 * Remove the thought's worktree folder, keep the branch. A worktree with uncommitted or untracked work is refused, and
 * the refusal is returned as the reason.
 */
export async function removeThoughtWorktree(paths: ThoughtPaths, worktree: string, git: GitRun = runGit): Promise<Result<{ removed: string }, string>> {
  if (path.dirname(path.resolve(worktree)) !== path.resolve(paths.worktreesDir) || !path.basename(worktree).startsWith('thought-')) {
    return err(`refused to remove ${worktree}: it is not a thought worktree under ${paths.worktreesDir}`);
  }
  if (!fs.existsSync(worktree)) {
    const pruned = await git(paths.gameRoot, ['worktree', 'prune']);
    return pruned.ok ? ok({ removed: worktree }) : pruned;
  }
  try { unlinkTopLevelLinks(worktree); } catch (e) {
    return err(`cannot read ${worktree}: ${e instanceof Error ? e.message : 'readdir failed'}`);
  }
  // Uncommitted work would be lost with the folder: refuse (links are gone by now, so a
  // junctioned node_modules does not count as a change).
  const status = await git(worktree, ['status', '--porcelain']);
  if (!status.ok) return status;
  const dirty = status.data.split(/\r?\n/).filter((l) => l.trim()).length;
  if (dirty) return err(`the worktree holds ${dirty} uncommitted change${dirty === 1 ? '' : 's'}; commit them on the thought's branch first or they would be lost`);
  // `--force` is what lets git remove a worktree with submodules (a game like RTAI has them; found by the seam run).
  // Safe only because the links to shared folders (a junctioned node_modules) were unlinked just above.
  const removed = await git(paths.gameRoot, ['worktree', 'remove', '--force', worktree]);
  return removed.ok ? ok({ removed: worktree }) : removed;
}
