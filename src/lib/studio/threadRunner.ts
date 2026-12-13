/**
 * Server-only: runs a Studio thread's turns (cli-service `startExecution` with `--resume`, cwd = the thread's
 * worktree, pof-mcp attached), holds the per-thread lock and the per-game running cap, runs the fence check after
 * every turn, and publishes live events. Spark game-cockpit Phase B. CONTRACT STUB committed by the Director: the
 * signatures are final, WP-B1b implements them; WP-B1a calls `startTurn` from the decisions-answer hook.
 */
import type { Result } from '@/types/result';

/** Who started the turn: the owner typing, or the owner's answer to one of the thread's asks. */
export type TurnSource = { kind: 'owner' } | { kind: 'answer'; askId: string; choice: string; note: string };

/**
 * Start a turn (refused while the thread runs, when the game already runs `STUDIO_MAX_RUNNING` threads, or when
 * the thread is not idle/interrupted). Returns the turn number at once; the turn runs in the background.
 */
export function startTurn(gameId: string, slug: string, text: string, source: TurnSource): Result<{ turn: number }, string> {
  void gameId; void slug; void text; void source;
  throw new Error('studio threadRunner.startTurn: not built yet (WP-B1b)');
}
