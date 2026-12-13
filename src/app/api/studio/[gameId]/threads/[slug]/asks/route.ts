/**
 * `POST /api/studio/[gameId]/threads/[slug]/asks` `StudioAskRequest` - the `pof_studio_ask` tool: file an A/B/C
 * question on the game's decisions board (`asks/studio-<slug>-<n>.json`, lane `studio-<slug>`) and place its `ask`
 * card (`studioAsks.ts`). Behind `requireOperator`. 200 `{ askId, op, card }`; a bad body 400; a door refusal
 * before anything is written 409 with `details: { refusal, reason }`; unknown game/thread or no decision board 404.
 * If the card cannot be placed after the file landed, the ask stays on the board and `card` carries the refusal.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { requireOperator } from '@/lib/api-auth';
import { isObjectBody, routeThread } from '@/lib/studio/board/routeThread';
import { fileStudioAsk } from '@/lib/studio/studioAsks';

type Ctx = { params: Promise<{ gameId: string; slug: string }> };

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const denied = requireOperator(req);
    if (denied) return denied;
    const { gameId, slug } = await ctx.params;
    const body: unknown = await req.json().catch(() => null);
    if (!isObjectBody(body)) return apiError('body must be a JSON object { question, options, default? }', 400);
    const t = routeThread(gameId, slug, { createInbox: true });
    if (!t.ok) return t.response;
    const r = await fileStudioAsk(t.game, slug, body);
    if (!r.ok) return apiError(r.refusal ? `${r.refusal}: ${r.reason}` : r.reason, r.status, r.refusal ? { refusal: r.refusal, reason: r.reason } : undefined);
    return apiSuccess({
      askId: r.askId,
      ...(r.card.ok ? { op: r.card.op, ...(r.card.card ? { card: r.card.card } : {}) } : { card: { refused: r.card.refusal, reason: r.card.reason } }),
    });
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'studio asks POST failed', 500);
  }
}
