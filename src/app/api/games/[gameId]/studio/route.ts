/**
 * `GET /api/games/[gameId]/studio[?dimension=<id>]` - the Decision Studio's read (`pof.studio/1`): every exploration
 * of the game (newest first, rounds and variants inline; `source` hidden on blind rounds until the exploration is
 * picked), the pending requests for the chat agent, the last 50 requests in every state with their `settledAt`
 * (`recentRequests`, so the page can show "your agent has it" / "your agent replied"), and the Studio's council runs
 * (running first). `?explorationId=` adds `fileList` (each file's whole path, its folder, `gone`) to that one
 * exploration's variants, for the agent. Landing finished council runs as rounds happens here (`syncRounds`). Read-only otherwise; not guarded.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { variantFiles } from '@/lib/decision-studio/ownerPick';
import { studioGame, type GameCtx } from '@/lib/decision-studio/routeHelpers';
import { listCouncilRuns, listExplorations, listRecentRequests, listRequests } from '@/lib/decision-studio/studio';
import { STUDIO_FORMAT } from '@/lib/decision-studio/types';

export async function GET(req: NextRequest, ctx: GameCtx) {
  try {
    const g = await studioGame(ctx);
    if (!g.ok) return g.res;
    const dimension = req.nextUrl.searchParams.get('dimension') ?? undefined;
    const full = req.nextUrl.searchParams.get('explorationId');
    const explorations = listExplorations(g.gameId, dimension ? { dimension } : {}).map((e) => (e.id !== full ? e : {
      ...e,
      rounds: e.rounds.map((r) => ({ ...r, variants: r.variants.map((v) => (v.files ? { ...v, fileList: variantFiles(g.gameId, e.id, r.id, v.files) } : v)) })),
    }));
    return apiSuccess({
      format: STUDIO_FORMAT,
      gameId: g.gameId,
      explorations,
      requests: listRequests(g.gameId, 'pending'),
      recentRequests: listRecentRequests(g.gameId),
      councilRuns: listCouncilRuns(g.gameId),
    });
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'studio GET failed', 500);
  }
}
