/**
 * `GET /api/games/[gameId]/studio/option?variant=<id>` - one option whole: its full text, every file the owner can
 * open, the ones Poof can not show with the reason, and the page to play. Read only; it never names who made it.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiFault, apiSuccess } from '@/lib/api-utils';
import { routeGame, type GameCtx } from '@/lib/game-status/routeGame';
import { readOption } from '@/lib/decision-studio/optionDetail';

export async function GET(req: NextRequest, ctx: GameCtx) {
  try {
    const g = await routeGame(ctx);
    if (!g.ok) return g.res;
    const option = readOption(g.gameId, req.nextUrl.searchParams.get('variant') ?? '');
    return option ? apiSuccess(option) : apiError('There is no such option.', 404);
  } catch (e) {
    return apiFault(e, 'reading the option failed');
  }
}
