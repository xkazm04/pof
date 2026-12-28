/**
 * `GET /api/games/[gameId]/studio/media` - the Studio's pictures per decision (`pof.studio-media/1`, see
 * `src/lib/decision-studio/media.ts`): picked variant and current round per explored dimension, with file URLs.
 * Read-only; not guarded (same as the studio read).
 */
import { apiFault, apiSuccess } from '@/lib/api-utils';
import { routeGame, type GameCtx } from '@/lib/game-status/routeGame';
import { studioMedia } from '@/lib/decision-studio/media';

export async function GET(_req: Request, ctx: GameCtx) {
  try {
    const g = await routeGame(ctx);
    if (!g.ok) return g.res;
    return apiSuccess(studioMedia(g.gameId));
  } catch (e) {
    return apiFault(e, 'studio media failed');
  }
}
