/**
 * `GET /api/games/[gameId]/nights/[night]` — one night's morning page (`NightPage`): lanes, their calls, media (served
 * by `./media`), how to play, and the owner's recorded verdicts. Read-only. A night id that is not `n<digits>` (or the
 * Studio page `studio`) is 400;
 * an unknown game, a game without nights or a night with no root is 404. A root without a page answers 200 with the
 * reason in `problems`.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { getGame, isGameId } from '@/lib/games/registry';
import { isNightId } from '@/lib/games/nights/nightsConfig';
import { readNightPage } from '@/lib/games/nights/readNights';

type Ctx = { params: Promise<{ gameId: string; night: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const { gameId, night } = await ctx.params;
    if (!isGameId(gameId)) return apiError('Unknown game', 404);
    if (!isNightId(night)) return apiError('night must look like n39 (or be studio)', 400);
    const page = readNightPage(getGame(gameId), night);
    if (!page) return apiError(`no night root for ${night} in ${gameId}`, 404);
    return apiSuccess(page);
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'night page GET failed', 500);
  }
}
