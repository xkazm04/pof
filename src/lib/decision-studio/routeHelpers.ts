/**
 * Server-only helpers shared by the `/api/games/[gameId]/studio/*` routes: game resolution and the result envelope.
 */
import { apiError, apiSuccess } from '@/lib/api-utils';
import { unknownGame } from '@/lib/game-status/gameRefusal';
import { isWellFormedGameId } from '@/lib/games/types';
import { resolveGame } from '@/lib/games/registered/registeredGames';
import type { StudioResult } from './studio';

export type GameCtx = { params: Promise<{ gameId: string }> };

/** The game id when it is well formed and resolves (built-in or registered), else the 404 response. */
export async function studioGame(ctx: GameCtx): Promise<{ ok: true; gameId: string } | { ok: false; res: Response }> {
  const { gameId } = await ctx.params;
  if (!isWellFormedGameId(gameId)) return { ok: false, res: apiError('Unknown game', 404) };
  const game = resolveGame(gameId);
  if (!game.ok) return { ok: false, res: apiError(unknownGame(gameId) ?? game.error, 404) };
  return { ok: true, gameId };
}

export function respondStudio<T>(r: StudioResult<T>, okStatus = 200): Response {
  return r.ok ? apiSuccess(r.data, okStatus) : apiError(r.error, r.status);
}
