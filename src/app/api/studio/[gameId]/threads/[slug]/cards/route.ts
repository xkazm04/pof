/**
 * `POST /api/studio/[gameId]/threads/[slug]/cards` `StudioShowRequest` - the `pof_studio_show` tool: place a card,
 * or focus/highlight a live one, through the ONE board door (`boardDoor.ts`). Behind `requireOperator` (pof-mcp
 * carries the operator token). 200 `{ op, card }` when applied; a door refusal is 409 with
 * `error: '<refusal>: <reason>'` and `details: { refusal, reason }` (the refusal is also published on the thread's
 * stream); a non-object body 400; unknown game/thread 404. The `inbox` thread is created on first use.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { requireOperator } from '@/lib/api-auth';
import { isObjectBody, routeThread } from '@/lib/studio/board/routeThread';
import { applyShow } from '@/lib/studio/boardStore';

type Ctx = { params: Promise<{ gameId: string; slug: string }> };

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const denied = requireOperator(req);
    if (denied) return denied;
    const { gameId, slug } = await ctx.params;
    const body: unknown = await req.json().catch(() => null);
    if (!isObjectBody(body)) return apiError('body must be a JSON object { view, params, title?, caption?, span?, focus? }', 400);
    const t = routeThread(gameId, slug, { createInbox: true });
    if (!t.ok) return t.response;
    const r = applyShow(gameId, slug, body, 'assistant');
    if (!r.ok) return apiError(`${r.refusal}: ${r.reason}`, r.refusal === 'unknown-thread' ? 404 : 409, { refusal: r.refusal, reason: r.reason });
    return apiSuccess({ op: r.op, ...(r.card ? { card: r.card } : {}) });
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'studio cards POST failed', 500);
  }
}
