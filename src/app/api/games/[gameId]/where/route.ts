/**
 * `GET /api/games/[gameId]/where` — where a game stands, for the agent (`pof_where`): the game repo's main tip, the newest
 * night with a page, open decisions and unjudged art, each COUNTED by its reader (`whereItStands.ts`). A reader that
 * fails names itself in `problems` and its figure is omitted. Read-only. A built-in game resolves from code, a
 * registered one (WP-H1) from its `pof.game.json` (`routeGame`: an unknown game is 404, a known one whose folder cannot be
 * read is 409, each with the reason).
 */
import type { NextRequest } from 'next/server';
import { apiFault, apiSuccess } from '@/lib/api-utils';
import { routeGame } from '@/lib/game-status/routeGame';
import { readWhereItStands } from '@/lib/games/whereItStands';

type Ctx = { params: Promise<{ gameId: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const g = await routeGame(ctx);
    if (!g.ok) return g.res;
    return apiSuccess(await readWhereItStands(g.game));
  } catch (e) {
    return apiFault(e, 'where GET failed');
  }
}
