/**
 * `GET /api/games/[gameId]/thoughts/[id]` (`requireOperator`, like the inbox): one thought in full for its worker,
 * `{ thought, brief? }`. `brief` is the text the owner's own session works from, built from the thought as it is now;
 * a thought Poof's own run works has none. With a brief, the handed-over records are in it and not in `thought`. The agent reads it with `poof_status_get { gameId, thought }`.
 */
import type { NextRequest } from 'next/server';
import { requireOperator } from '@/lib/api-auth';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { sessionBrief } from '@/lib/dispatch/sessionBrief';
import { getThought } from '@/lib/dispatch/thoughtStore';
import { resolveGame } from '@/lib/games/registered/registeredGames';
import { isWellFormedGameId } from '@/lib/games/types';

type Ctx = { params: Promise<{ gameId: string; id: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const denied = requireOperator(req);
    if (denied) return denied;
    const { gameId, id } = await ctx.params;
    if (!isWellFormedGameId(gameId)) return apiError('Unknown game', 404);
    const game = resolveGame(gameId);
    if (!game.ok) return apiError(game.error, 404);
    const thought = getThought(gameId, id);
    if (!thought) return apiError(`no thought ${JSON.stringify(id)} for ${gameId}`, 404);
    const brief = sessionBrief(gameId, id);
    if (!brief) return apiSuccess({ thought });
    // The brief names the handed-over records; sending them twice would push a long answer past what a client reads.
    const { records, ...rest } = thought;
    return apiSuccess({ thought: records ? rest : thought, brief });
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'reading the thought failed', 500);
  }
}
