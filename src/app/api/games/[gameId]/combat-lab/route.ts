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
import { serveCombatLab } from '@/lib/games/combatLab/serveCombatLab';

type Ctx = { params: Promise<{ gameId: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const { gameId } = await ctx.params;
    const answer = await serveCombatLab(gameId, req.nextUrl.searchParams.get('source') ?? 'auto');
    return answer.ok ? apiSuccess(answer.data) : apiError(answer.error, answer.status);
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'combat-lab GET failed', 500);
  }
}
