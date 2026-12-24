/**
 * `/api/council/runs/[runId]/seats/[seatId]` - one seat of a council run.
 *
 *  - `DELETE` cancels that seat only (the owner descopes it): a pending seat never starts; a running seat's CLI
 *    children are killed by their own PIDs before the answer. Its output ends `failed` with
 *    `error: "cancelled: <reason>"` (a spike/image seat whose entry file exists keeps its files, `partial: true`);
 *    the other seats go on. `reason` comes from the JSON body `{ reason }` or the query `?reason=` (1-200
 *    characters; default "cancelled by the operator"). `seatId` may also be the output's blind label (`A`, `B`).
 *    A finished seat or run is answered unchanged. Answers the run. For the owner's page
 *    (page token) or an operator.
 *  - `POST` is the same cancel, for clients that cannot send DELETE (pof-mcp `pof_council_cancel_seat`).
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess, withRoute } from '@/lib/api-utils';
import { requireOperator } from '@/lib/api-auth';
import { statusGateRefusal } from '@/lib/game-status/gate';
import { cancelSeat } from '@/lib/council/runner';

type Ctx = { params: Promise<{ runId: string; seatId: string }> };

const MAX_REASON = 200;

/** The reason from the body (`{ reason }`) or the query; an empty body is fine. */
async function readReason(req: NextRequest): Promise<{ ok: true; reason?: string } | { ok: false; error: string }> {
  let reason: unknown = req.nextUrl.searchParams.get('reason') ?? undefined;
  const raw = await req.text();
  if (raw.trim() !== '') {
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return { ok: false, error: 'Invalid JSON body' };
    }
    if (body === null || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'Body must be a JSON object' };
    const b = body as Record<string, unknown>;
    if (b.reason !== undefined) reason = b.reason;
  }
  if (reason === undefined) return { ok: true };
  if (typeof reason !== 'string' || reason.trim() === '' || reason.length > MAX_REASON) {
    return { ok: false, error: `reason must be 1-${MAX_REASON} characters` };
  }
  return { ok: true, reason: reason.trim() };
}

const cancel = withRoute(async (req: NextRequest, ctx: Ctx) => {
  // The owner's Stop on the page (its token), or an operator (the agent tools).
  const denied = statusGateRefusal(req.headers) ? requireOperator(req) : null;
  if (denied) return denied;
  const { runId, seatId } = await ctx.params;
  const r = await readReason(req);
  if (!r.ok) return apiError(r.error, 400);
  const out = await cancelSeat(runId, seatId, r.reason);
  return out.ok ? apiSuccess(out.data) : apiError(out.error, 404);
}, 'Unable to cancel the council seat');

export const DELETE = cancel;
export const POST = cancel;
