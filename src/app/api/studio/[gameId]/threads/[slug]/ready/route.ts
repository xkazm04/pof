/**
 * `POST /api/studio/[gameId]/threads/[slug]/ready` `StudioReadyRequest` - the `pof_studio_ready` tool: file (or
 * refile) the thread's lane on the PoF-owned Studio page `<pageRoot>/page-draft/lanes.json`, which the Night room
 * lists as night `studio` (`studioReady.ts`). Behind `requireOperator`. 200 `{ lane, op }`; a bad body or a media
 * path outside the worktree 400; a thread that may not take an op (closed, not running, op cap) or an unreadable page
 * 409; unknown game/thread 404.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { requireOperator } from '@/lib/api-auth';
import { isObjectBody, routeThread } from '@/lib/studio/board/routeThread';
import { fileStudioReady } from '@/lib/studio/studioReady';

type Ctx = { params: Promise<{ gameId: string; slug: string }> };

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const denied = requireOperator(req);
    if (denied) return denied;
    const { gameId, slug } = await ctx.params;
    const body: unknown = await req.json().catch(() => null);
    if (!isObjectBody(body)) return apiError('body must be a JSON object { verdict, got, weak, calls, media? }', 400);
    const t = routeThread(gameId, slug);
    if (!t.ok) return t.response;
    const r = await fileStudioReady(t.game, slug, body);
    if (!r.ok) return apiError(r.refusal ? `${r.refusal}: ${r.reason}` : r.reason, r.status, r.refusal ? { refusal: r.refusal, reason: r.reason } : undefined);
    return apiSuccess({ lane: r.lane, ...(r.op.ok ? { op: r.op.op } : { opRefused: { refusal: r.op.refusal, reason: r.op.reason } }) });
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'studio ready POST failed', 500);
  }
}
