/**
 * `GET /api/games/[gameId]/studio/file?path=<explorationId>/<roundId>/<file>[&w=<width>]` - one file from the game's Studio file
 * area; pages and scripts under the policy of `@/lib/decision-studio/spikePage`; `?play=1` answers the wrapper a page is played in. Rules: `@/lib/decision-studio/fileServe`.
 * The path form `.../studio/file/<path...>` serves the same files and lets a spike's relative URLs resolve.
 */
import type { NextRequest } from 'next/server';
import { apiError } from '@/lib/api-utils';
import { serveAsk, serveStudioFile } from '@/lib/decision-studio/fileServe';
import { studioGame, type GameCtx } from '@/lib/decision-studio/routeHelpers';

export async function GET(req: NextRequest, ctx: GameCtx) {
  try {
    const g = await studioGame(ctx);
    if (!g.ok) return g.res;
    return await serveStudioFile(g.gameId, req.nextUrl.searchParams.get('path'), serveAsk(req));
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'studio file GET failed', 500);
  }
}
