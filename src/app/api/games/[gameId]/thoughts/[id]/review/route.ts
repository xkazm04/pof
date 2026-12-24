/**
 * `POST /api/games/[gameId]/thoughts/[id]/review` `{ action, partIndex, note?, itemId?, variantId?, commandsSeen? }` - HUMAN GATED
 * (`statusGateRefusal`): the owner approves, sends back (note required) or picks a variant on the current part.
 * `reviewThought` decides what comes next; on `continue` / `apply` the runner runs a `poof` thought on
 * (`continueThought`); a `session` thought's answer is queued in the inbox by the store. A runner that refuses does not undo the review: the answer carries `runner: "<why>"`.
 * A send-back is also taken on the last approved part of a thought stuck in apply (a red check, a commit or merge
 * failure). Answers `{ thought, next, runner? }`; a part that is not waiting for review is a 409, a send-back with no
 * note a 400. An approval that leads to the recipe's commands carries `commandsSeen`, the fingerprint of the list the
 * page showed: another list, or none when there are commands, is a 409 and nothing is approved (`gateCommands.ts`).
 */
import type { NextRequest } from 'next/server';
import { ReviewThoughtBodySchema, runParse } from '@pof-std/contracts';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { getOriginFromRequest } from '@/lib/constants';
import { ensurePofMcpConfig } from '@/lib/dispatch/pofMcpConfig';
import { isWellFormedGameId } from '@/lib/games/types';
import { statusGateRefusal } from '@/lib/game-status/gate';
import { issuesText } from '@/lib/game-status/writes';
import { getRunState, getThought, reviewThought } from '@/lib/dispatch/thoughtStore';
import { commandsRefusal } from '@/lib/dispatch/gateCommands';
import { continueThought } from '@/lib/dispatch/runner';

type Ctx = { params: Promise<{ gameId: string; id: string }> };

/** An approval that leads to commands answers the list the page showed; a wrong part is `reviewThought`'s to say. */
function staleCommands(gameId: string, id: string, partIndex: number, seen: unknown): string | null {
  const t = getThought(gameId, id);
  if (!t || t.partIndex !== partIndex) return null;
  return commandsRefusal(t, getRunState(gameId, id)?.recipe?.apply.gates ?? [], 'approve', seen);
}

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const { gameId, id } = await ctx.params;
    if (!isWellFormedGameId(gameId)) return apiError('Unknown game', 404);
    const refusal = statusGateRefusal(req.headers);
    if (refusal) return apiError(refusal, 403);
    const sent = await req.json().catch(() => null) as { commandsSeen?: unknown } | null;
    const { commandsSeen, ...rest } = sent ?? {};
    const body = runParse(ReviewThoughtBodySchema, sent && rest);
    if (!body.ok) return apiError(issuesText('', body.issues), 400);
    const stale = body.value.action === 'approve' ? staleCommands(gameId, id, body.value.partIndex, commandsSeen) : null;
    if (stale) return apiError(stale, 409);
    const r = reviewThought(gameId, id, body.value);
    if (!r.ok) return apiError(r.error, r.status);
    const { thought, next } = r.data;
    let runner: string | undefined;
    // A session thought is never run by Poof: the store has already told the session.
    if (thought.worker !== 'session' && (next === 'continue' || next === 'apply')) {
      ensurePofMcpConfig(getOriginFromRequest(req)); // the run's tools call back to the address the owner is on
      const why = next === 'apply' ? 'apply' : body.value.action === 'send-back' ? 'sent-back' : 'approved';
      const c = continueThought(gameId, thought.id, why);
      if (!c.ok) runner = c.error;
    }
    return apiSuccess({ thought, next, ...(runner ? { runner } : {}) });
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'the review failed', 500);
  }
}
