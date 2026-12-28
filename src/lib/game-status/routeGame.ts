/**
 * Server-only: the game a route under `/api/games/[gameId]` is asked for. Every route that needs the game itself asks
 * here, so the same id gets the same answer from all of them: an id Poof does not know is a 404 that names the one
 * probably meant, a game it knows and cannot read (moved, its drive not connected, a broken manifest) is a 409 that says
 * to keep the id. A route that only reads what Poof keeps (the status, the inbox) asks `unknownGame` instead: a moved
 * game still has that.
 */
import { apiError } from '@/lib/api-utils';
import { resolveGame } from '@/lib/games/registered/registeredGames';
import { isWellFormedGameId, type GameDef } from '@/lib/games/types';
import { unreadableGameRefusal } from './gameRefusal';

export type GameCtx = { params: Promise<{ gameId: string }> };

/** @example const g = await routeGame(ctx); if (!g.ok) return g.res; */
export async function routeGame(ctx: GameCtx): Promise<{ ok: true; gameId: string; game: GameDef } | { ok: false; res: Response }> {
  const { gameId } = await ctx.params;
  if (!isWellFormedGameId(gameId)) return { ok: false, res: apiError('Unknown game', 404) };
  const game = resolveGame(gameId);
  if (game.ok) return { ok: true, gameId, game: game.data };
  const no = unreadableGameRefusal(gameId, game.error);
  return { ok: false, res: apiError(no.error, no.status) };
}
