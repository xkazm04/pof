/**
 * `POST /api/games/[gameId]/status/inbox/ack` `{ id, state: 'applied' | 'failed', note?, by? }` - the agent settles one
 * owner click (`requireOperator`). An item that is already settled is never overwritten: 409 "already settled by …".
 * A Studio item of the same inbox (`rq-` request, `nt-` notice) is settled here too (`applied` = done).
 */
import type { NextRequest } from 'next/server';
import { requireOperator } from '@/lib/api-auth';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { settleStudioItem } from '@/lib/decision-studio/ownerWaiting';
import { isWellFormedGameId } from '@/lib/games/types';
import { ackInbox } from '@/lib/game-status/writes';

type Ctx = { params: Promise<{ gameId: string }> };

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const denied = requireOperator(req);
    if (denied) return denied;
    const { gameId } = await ctx.params;
    if (!isWellFormedGameId(gameId)) return apiError('Unknown game', 404);
    const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!b || typeof b !== 'object' || Array.isArray(b)) return apiError('body must be a JSON object', 400);
    if (typeof b.id !== 'string' || !b.id) return apiError('id is required', 400);
    const studio = settleStudioItem(gameId, { id: b.id, state: b.state, note: b.note });
    if (studio) return studio.ok ? apiSuccess(studio.data) : apiError(studio.error, studio.status);
    const r = ackInbox(gameId, {
      id: b.id, state: b.state as 'applied' | 'failed',
      ...(b.note !== undefined ? { note: b.note as string } : {}),
      ...(b.by !== undefined ? { by: b.by as string } : {}),
    });
    if (!r.ok) return apiError(r.error, r.status);
    return apiSuccess(r.data);
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'inbox ack failed', 500);
  }
}
