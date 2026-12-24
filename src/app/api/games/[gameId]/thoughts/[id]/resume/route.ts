/**
 * `POST /api/games/[gameId]/thoughts/[id]/resume` - HUMAN GATED (`statusGateRefusal`): the owner presses Resume on a
 * thought that is `stuck` (its part ran out of turns) or `interrupted` (the server restarted under it). The runner
 * runs it on (`continueThought(..., 'resume')`) and moves its state. Answers `{ thought, runner? }`: a runner that
 * refuses leaves the thought as it was and says why. Any other state is a 409. A `session` thought is not run: it is
 * set going again and the session is told in the inbox; a `running` or `applying` one is told again once the session has
 * read every message, else 409 (`resumeSessionThought`). A resume that leads to the recipe's commands takes
 * `{ commandsSeen }`, the fingerprint of the list the page showed; another list, or none, is a 409 (`gateCommands.ts`).
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { getOriginFromRequest } from '@/lib/constants';
import { ensurePofMcpConfig } from '@/lib/dispatch/pofMcpConfig';
import { isWellFormedGameId } from '@/lib/games/types';
import { statusGateRefusal } from '@/lib/game-status/gate';
import { getRunState, getThought, resumeSessionThought } from '@/lib/dispatch/thoughtStore';
import { commandsRefusal } from '@/lib/dispatch/gateCommands';
import { continueThought } from '@/lib/dispatch/runner';

type Ctx = { params: Promise<{ gameId: string; id: string }> };

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const { gameId, id } = await ctx.params;
    if (!isWellFormedGameId(gameId)) return apiError('Unknown game', 404);
    const refusal = statusGateRefusal(req.headers);
    if (refusal) return apiError(refusal, 403);
    const cur = getThought(gameId, id);
    if (!cur) return apiError(`no thought ${JSON.stringify(id)} for ${gameId}`, 404);
    const sent = await req.json().catch(() => null) as { commandsSeen?: unknown } | null;
    const stale = commandsRefusal(cur, getRunState(gameId, id)?.recipe?.apply.gates ?? [], 'resume', sent?.commandsSeen);
    if (stale) return apiError(stale, 409);
    if (cur.worker === 'session') {
      const r = resumeSessionThought(gameId, id);
      return r.ok ? apiSuccess({ thought: r.data.thought }) : apiError(r.error, r.status);
    }
    if (cur.state !== 'stuck' && cur.state !== 'interrupted') {
      return apiError(`only a stuck or interrupted thought can be resumed (this one is ${cur.state})`, 409);
    }
    ensurePofMcpConfig(getOriginFromRequest(req)); // the run's tools call back to the address the owner is on
    const c = continueThought(gameId, id, 'resume');
    const thought = getThought(gameId, id) ?? cur;
    return apiSuccess({ thought, ...(c.ok ? {} : { runner: c.error }) });
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'resuming the thought failed', 500);
  }
}
