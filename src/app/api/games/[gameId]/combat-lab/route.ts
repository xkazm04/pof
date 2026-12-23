/**
 * `GET /api/games/[gameId]/combat-lab?source=auto|main|<laneId>` — the combat lab's read: the weapons / enemies / powers
 * game tables and the arena's telemetry sessions (`src/lib/games/combatLab/`), from the game root and the lane worktrees
 * (`GameDef.combatLab`; the folders come from config and the lanes board, never from the query). Read-only. A table that
 * is not there is `missing` with where it is expected; a game with no combat lab is `configured: false`.
 *
 * A registered game whose root is a built-in game's folder (RTAI `rtai` = `gtai`) reads that game's lab
 * (`combatLabGameId`); `gameId` in the answer stays the id that was asked for. An id that is no game at all is a 404.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { getGame } from '@/lib/games/registry';
import { isWellFormedGameId } from '@/lib/games/types';
import { resolveGame } from '@/lib/games/registered/registeredGames';
import { gameRootFor } from '@/lib/games/gameRoot';
import { readLanesBoardLive } from '@/lib/games/runners/liveBoard';
import { readCombatLab } from '@/lib/games/combatLab/readCombatLab';
import { resolveSources } from '@/lib/games/combatLab/combatSources';
import { combatLabGameId } from '@/lib/games/combatLab/combatLabGame';
import type { CombatLabRead } from '@/lib/games/combatLab/combatTypes';

type Ctx = { params: Promise<{ gameId: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const { gameId } = await ctx.params;
    if (!isWellFormedGameId(gameId) || !resolveGame(gameId).ok) return apiError('Unknown game', 404);
    const labId = combatLabGameId(gameId);
    const ask = req.nextUrl.searchParams.get('source') ?? 'auto';
    if (!labId) {
      const none: CombatLabRead = {
        gameId, readAt: new Date().toISOString(), configured: false, reason: `${gameId} declares no combat lab (GameDef.combatLab)`,
        source: ask, sources: [], tables: [], telemetry: { dirs: [], sessions: [], expected: '' },
      };
      return apiSuccess(none);
    }
    const cfg = getGame(labId).combatLab!;
    const set = resolveSources(cfg, gameRootFor(labId), await readLanesBoardLive(labId), ask);
    if (!set) return apiError(`Unknown source "${ask}" (or its folder is not on disk)`, 404);
    return apiSuccess({ ...readCombatLab(labId, cfg, set.selected, set.pickable, ask), gameId });
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'combat-lab GET failed', 500);
  }
}
