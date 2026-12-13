/**
 * `GET /api/games/[gameId]/nights` — the game's night roots, newest first, each with whether it has a morning page and
 * how many of its calls are still open (`NightsList`, `src/lib/games/nights/nightTypes.ts`). Read-only. An unknown game
 * is 404; a game without nights is an honest `configured: false` payload with the reason.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { getGame, isGameId } from '@/lib/games/registry';
import { listNights } from '@/lib/games/nights/readNights';

type Ctx = { params: Promise<{ gameId: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const { gameId } = await ctx.params;
    if (!isGameId(gameId)) return apiError('Unknown game', 404);
    return apiSuccess(listNights(getGame(gameId)));
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'nights GET failed', 500);
  }
}
