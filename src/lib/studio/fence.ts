/**
 * Server-only (git): the fence around a Studio turn. Spark game-cockpit Phase B (WP-B1b).
 *
 * The session runs with permissions bypassed inside its worktree, so PoF checks after every turn that nothing
 * outside it moved: the game repo's main checkout and the PoF repo each have the same `git status --porcelain`
 * and HEAD as the snapshot taken before the turn (compared against the SNAPSHOT, never against "clean": the PoF
 * tree carries other work), and the worktree is still on `studio/<slug>`. A difference is a breach, named path by
 * path. Honest limits: the check runs AFTER the turn (it detects, it does not prevent), and a change another
 * process makes to either tree during the turn reads as a breach too; the owner judges it and clears the breach.
 */
import type { GitRun } from '@/lib/studio/worktree';
import { runGit } from '@/lib/studio/worktree';
import { ok, err, type Result } from '@/types/result';

export interface TreeState {
  head: string;
  /** Porcelain lines, sorted. */
  status: string[];
}

export interface FenceSnapshot {
  game: TreeState;
  pof: TreeState;
}

export interface FenceRoots {
  engineRoot: string;
  pofRoot: string;
  worktree: string;
}

const lines = (s: string) => s.split(/\r?\n/).filter((l) => l.trim() !== '').sort();

async function treeState(root: string, label: string, git: GitRun): Promise<Result<TreeState, string>> {
  const head = await git(root, ['rev-parse', 'HEAD']);
  if (!head.ok) return err(`${label}: ${head.error}`);
  const status = await git(root, ['status', '--porcelain', '--untracked-files=all']);
  if (!status.ok) return err(`${label}: ${status.error}`);
  return ok({ head: head.data.trim(), status: lines(status.data) });
}

export async function snapshotFence(roots: FenceRoots, git: GitRun = runGit): Promise<Result<FenceSnapshot, string>> {
  const game = await treeState(roots.engineRoot, `game repo ${roots.engineRoot}`, git);
  if (!game.ok) return game;
  const pof = await treeState(roots.pofRoot, `PoF repo ${roots.pofRoot}`, git);
  if (!pof.ok) return pof;
  return ok({ game: game.data, pof: pof.data });
}

/** At most this many changed paths are named per tree in a breach line. */
const NAMED = 8;

function diffTree(label: string, before: TreeState, after: TreeState): string[] {
  const out: string[] = [];
  if (before.head !== after.head) out.push(`${label}: HEAD moved ${before.head.slice(0, 10)} -> ${after.head.slice(0, 10)}`);
  const was = new Set(before.status);
  const now = new Set(after.status);
  const changed = [...after.status.filter((l) => !was.has(l)), ...before.status.filter((l) => !now.has(l)).map((l) => `(was) ${l}`)];
  if (changed.length) {
    const named = changed.slice(0, NAMED).join('; ');
    out.push(`${label}: ${changed.length} path${changed.length === 1 ? '' : 's'} changed: ${named}${changed.length > NAMED ? '; ...' : ''}`);
  }
  return out;
}

/** Every breach, in plain words; an empty list means the fence held. */
export async function checkFence(
  roots: FenceRoots, before: FenceSnapshot, branch: string, git: GitRun = runGit,
): Promise<string[]> {
  const breaches: string[] = [];
  const game = await treeState(roots.engineRoot, 'game repo main checkout', git);
  if (!game.ok) breaches.push(`could not read ${game.error}`);
  else breaches.push(...diffTree('game repo main checkout', before.game, game.data));
  const pof = await treeState(roots.pofRoot, 'PoF repo', git);
  if (!pof.ok) breaches.push(`could not read ${pof.error}`);
  else breaches.push(...diffTree('PoF repo', before.pof, pof.data));
  const cur = await git(roots.worktree, ['branch', '--show-current']);
  if (!cur.ok) breaches.push(`could not read the worktree's branch: ${cur.error}`);
  else if (cur.data.trim() !== branch) breaches.push(`the worktree is on ${JSON.stringify(cur.data.trim() || '(detached HEAD)')}, not ${branch}`);
  return breaches;
}
