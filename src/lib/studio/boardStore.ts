/**
 * Server-only: the Studio board (tables `studio_cards`, `studio_ops`) behind the ONE validation door
 * (`applyShow` / `applyOwnerControl`). Spark game-cockpit Phase B. CONTRACT STUB committed by the Director: the
 * signatures are final, WP-B1a implements them; WP-B1b calls `readBoard` and `restoreBeforeTurn` (Stop).
 */
import type { StudioBoard } from '@/lib/studio/studioTypes';

export function readBoard(gameId: string, slug: string): StudioBoard {
  void gameId; void slug;
  throw new Error('studio boardStore.readBoard: not built yet (WP-B1a)');
}

/**
 * Stop: put every card back exactly as it was before turn `turn`'s first op (ops of that turn are marked undone,
 * newest first). Returns how many ops were rolled back (0 = "Stopped. Nothing changed.").
 */
export function restoreBeforeTurn(threadId: number, turn: number): number {
  void threadId; void turn;
  throw new Error('studio boardStore.restoreBeforeTurn: not built yet (WP-B1a)');
}
