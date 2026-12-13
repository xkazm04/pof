/**
 * `GET /api/games/[gameId]/where` — the Cockpit's top strip (`WhereItStands`): the game repo's main tip, the newest
 * night with a page, open decisions and unjudged art, each COUNTED by its reader (`whereItStands.ts`). A reader that
 * fails names itself in `problems` and its figure is omitted. Read-only. An unknown game is 404.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { getGame, isGameId } from '@/lib/games/registry';
import { readWhereItStands } from '@/lib/games/whereItStands';

type Ctx = { params: Promise<{ gameId: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const { gameId } = await ctx.params;
    if (!isGameId(gameId)) return apiError('Unknown game', 404);
    return apiSuccess(await readWhereItStands(getGame(gameId)));
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'where GET failed', 500);
  }
}
