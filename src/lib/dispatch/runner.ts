/**
 * Server-only: runs thoughts. One admission door (`startThought` / `continueThought`) starts every run and counts the
 * live ones; there is no cap (owner, 2026-12-19): each part's turn budget is the bound. A thought runs in its own game
 * worktree on branch `thought/<id>`, one resumable Claude session per thought (`claude -p --resume`, permissions off,
 * pof-mcp only), the fence checked after every turn. After a turn settles the runner reads the thought: the part was
 * submitted for review -> wait; an auto part was approved -> the next part; not submitted -> another turn until the
 * budget, then `stuck`. After the last approval: the apply step (the recipe's gates in the worktree, merge to the
 * game's main branch when green, else `failed` with the branch kept and a problem opened).
 *
 * STUB (spark floor-plan-dispatch): the Director committed these signatures before the fan-out; WP2 builds them.
 */
import { err, type Result } from '@/types/result';

/** Start a newly created thought's first part in the background. Returns at once. */
export function startThought(_gameId: string, _thoughtId: string): Result<{ started: true }, string> {
  return err('the thought runner is not built yet');
}

/** Run the thought on after the owner approved or sent back a part, or pressed Resume. Returns at once. */
export function continueThought(_gameId: string, _thoughtId: string, _why: 'approved' | 'sent-back' | 'resume' | 'apply'): Result<{ started: true }, string> {
  return err('the thought runner is not built yet');
}

/** Stop a running thought (cancel): abort the live turn, keep the worktree and branch. */
export async function stopThought(_gameId: string, _thoughtId: string): Promise<Result<{ stopped: boolean }, string>> {
  return err('the thought runner is not built yet');
}

/** How many thought turns run right now (the admission door's count), for one game or all. */
export function liveThoughtTurns(_gameId?: string): number {
  return 0;
}

/** On server start: every thought left `running` or `applying` without a live turn becomes `interrupted`. Returns how many. */
export function markInterruptedThoughts(): number {
  return 0;
}
