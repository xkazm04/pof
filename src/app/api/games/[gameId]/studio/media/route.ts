/**
 * `GET /api/games/[gameId]/studio/media` - the Studio's pictures per decision (`pof.studio-media/1`, see
 * `src/lib/decision-studio/media.ts`): picked variant and current round per explored dimension, with file URLs.
 * Read-only; not guarded (same as the studio read).
 */
import { apiError, apiSuccess } from '@/lib/api-utils';
import { studioGame, type GameCtx } from '@/lib/decision-studio/routeHelpers';
import { studioMedia } from '@/lib/decision-studio/media';

export async function GET(_req: Request, ctx: GameCtx) {
  try {
    const g = await studioGame(ctx);
    if (!g.ok) return g.res;
    return apiSuccess(studioMedia(g.gameId));
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'studio media failed', 500);
  }
}
