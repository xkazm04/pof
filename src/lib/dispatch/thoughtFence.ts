/**
 * Server-only (git): the fence around a thought's turn. Narrower than the Studio fence (`src/lib/studio/fence.ts`),
 * on purpose:
 *  - the game's main checkout is checked for UNCOMMITTED changes only (`git status --porcelain`, against the snapshot
 *    taken before the turn). Its HEAD is not: thoughts run without a cap, and another thought's apply merges into
 *    the main branch while this one works, which is not a breach;
 *  - the Poof repo is not checked: parallel sessions edit it all the time, so a diff there says nothing about this
 *    run, and the agent reaches Poof only through pof-mcp (its MCP config holds nothing else);
 *  - a recipe Poof itself saved in the game folder (the owner approved a fit meanwhile) is not a breach while the file
 *    holds exactly what Poof wrote;
 *  - the worktree must still be on `thought/<id>`.
 * Honest limit, as for the Studio: the check runs AFTER the turn (it detects, it does not prevent), and a person
 * editing the game's main checkout during the turn reads as a breach; the owner judges it and presses Resume.
 */
import path from 'node:path';
import { isSavedRecipe } from '@/lib/dispatch/recipes';
import type { GitRun } from '@/lib/studio/worktree';
import { runGit } from '@/lib/studio/worktree';
import { ok, err, type Result } from '@/types/result';

export interface ThoughtFenceRoots { gameRoot: string; worktree: string }
export interface ThoughtFenceSnapshot { gameStatus: string[] }

const lines = (s: string) => s.split(/\r?\n/).filter((l) => l.trim() !== '').sort();
const NAMED = 8;
/** `?? poof/recipes/character.json`: a changed path that is Poof's own save. */
const ownSave = (root: string, line: string) => isSavedRecipe(path.join(root, line.slice(3).replace(/^"|"$/g, '')));

async function status(root: string, git: GitRun): Promise<Result<string[], string>> {
  const r = await git(root, ['status', '--porcelain', '--untracked-files=all']);
  return r.ok ? ok(lines(r.data)) : err(`game repo ${root}: ${r.error}`);
}

export async function snapshotThoughtFence(roots: ThoughtFenceRoots, git: GitRun = runGit): Promise<Result<ThoughtFenceSnapshot, string>> {
  const s = await status(roots.gameRoot, git);
  return s.ok ? ok({ gameStatus: s.data }) : s;
}

/** Every breach, in plain words; an empty list means the fence held. */
export async function checkThoughtFence(
  roots: ThoughtFenceRoots, before: ThoughtFenceSnapshot, branch: string, git: GitRun = runGit,
): Promise<string[]> {
  const breaches: string[] = [];
  const now = await status(roots.gameRoot, git);
  if (!now.ok) breaches.push(`could not read the ${now.error}`);
  else {
    const was = new Set(before.gameStatus);
    const after = new Set(now.data);
    const changed = [...now.data.filter((l) => !was.has(l) && !ownSave(roots.gameRoot, l)), ...before.gameStatus.filter((l) => !after.has(l)).map((l) => `(was) ${l}`)];
    if (changed.length) {
      breaches.push(`game repo main checkout: ${changed.length} uncommitted path${changed.length === 1 ? '' : 's'} changed: ${changed.slice(0, NAMED).join('; ')}${changed.length > NAMED ? '; ...' : ''}`);
    }
  }
  const cur = await git(roots.worktree, ['branch', '--show-current']);
  if (!cur.ok) breaches.push(`could not read the worktree's branch: ${cur.error}`);
  else if (cur.data.trim() !== branch) breaches.push(`the worktree is on ${JSON.stringify(cur.data.trim() || '(detached HEAD)')}, not ${branch}`);
  return breaches;
}
