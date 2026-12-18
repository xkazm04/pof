/**
 * The Studio's request queue for the chat agent ("more" without a council preset).
 *  - `GET ?state=pending|done|failed|all` (default `pending`) -> `{ requests }`, oldest first. Not guarded.
 *  - `POST { id, state: 'done' | 'failed', note? }` (`requireOperator`) settles a pending request -> `{ request }`;
 *    an already settled one is 409.
 */
import type { NextRequest } from 'next/server';
import { requireOperator } from '@/lib/api-auth';
import { apiError, apiSuccess, readJsonObject } from '@/lib/api-utils';
import { respondStudio, studioGame, type GameCtx } from '@/lib/decision-studio/routeHelpers';
import { isRequestState, listRequests, settleRequest } from '@/lib/decision-studio/studio';

export async function GET(req: NextRequest, ctx: GameCtx) {
  try {
    const g = await studioGame(ctx);
    if (!g.ok) return g.res;
    const state = req.nextUrl.searchParams.get('state') ?? 'pending';
    if (state !== 'all' && !isRequestState(state)) return apiError('state must be pending, done, failed or all', 400);
    return apiSuccess({ requests: listRequests(g.gameId, state) });
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'listing requests failed', 500);
  }
}

export async function POST(req: NextRequest, ctx: GameCtx) {
  try {
    const g = await studioGame(ctx);
    if (!g.ok) return g.res;
    const denied = requireOperator(req);
    if (denied) return denied;
    const body = await readJsonObject(req);
    if (!body.ok) return body.error;
    const b = body.data;
    const r = settleRequest(g.gameId, {
      id: b.id as string, state: b.state as 'done' | 'failed', ...(b.note !== undefined ? { note: b.note as string } : {}),
    });
    return r.ok ? apiSuccess({ request: r.data }) : respondStudio(r);
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'settling the request failed', 500);
  }
}
