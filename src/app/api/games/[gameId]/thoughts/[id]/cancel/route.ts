/**
 * `POST /api/games/[gameId]/thoughts/[id]/cancel` - HUMAN GATED (`statusGateRefusal`): the owner cancels a live
 * thought. The runner stops its live turn first (`stopThought`, the worktree and branch are kept), then the thought
 * is `cancelled` (`cancelThought`). A thought whose merge has begun can not be stopped: that is a 409 and nothing
 * changes, so merged work is never called cancelled. A `session` thought has no run: the session is told in the inbox.
 * Answers `{ thought }`; an ended thought is a 409.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { isWellFormedGameId } from '@/lib/games/types';
import { statusGateRefusal } from '@/lib/game-status/gate';
import { cancelThought, getThought } from '@/lib/dispatch/thoughtStore';
import { stopThought } from '@/lib/dispatch/runner';
import { THOUGHT_ENDED } from '@pof-std/contracts';

type Ctx = { params: Promise<{ gameId: string; id: string }> };

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const { gameId, id } = await ctx.params;
    if (!isWellFormedGameId(gameId)) return apiError('Unknown game', 404);
    const refusal = statusGateRefusal(req.headers);
    if (refusal) return apiError(refusal, 403);
    const cur = getThought(gameId, id);
    if (!cur) return apiError(`no thought ${JSON.stringify(id)} for ${gameId}`, 404);
    if (THOUGHT_ENDED.has(cur.state)) return apiError(`thought ${id} has ended (${cur.state}); nothing more can change on it`, 409);
    if (cur.worker !== 'session') {
      const stopped = await stopThought(gameId, id);
      if (!stopped.ok) return apiError(stopped.error, 409);
    }
    const r = cancelThought(gameId, id);
    if (!r.ok) return apiError(r.error, r.status);
    return apiSuccess({ thought: r.data.thought });
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'cancelling the thought failed', 500);
  }
}
