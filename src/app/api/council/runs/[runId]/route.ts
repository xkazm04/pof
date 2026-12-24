/**
 * `/api/council/runs/[runId]` - one council run.
 *
 *  - `GET` the run with its outputs (poll it for progress). While the run is blind and not revealed, seat identity
 *    is stripped: `seats: []`, every output's `seatId: ""`; labels stay.
 *  - `DELETE` cancels a live run: every CLI child is killed by its PID before the answer. A finished run is
 *    answered unchanged. For the owner's page (page token) or an operator.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess, withRoute } from '@/lib/api-utils';
import { requireOperator } from '@/lib/api-auth';
import { statusGateRefusal } from '@/lib/game-status/gate';
import { cancelRun, getRun } from '@/lib/council/runner';

type Ctx = { params: Promise<{ runId: string }> };

export const GET = withRoute(async (_req: NextRequest, ctx: Ctx) => {
  const { runId } = await ctx.params;
  const run = getRun(runId);
  return run ? apiSuccess(run) : apiError(`no council run ${runId}`, 404);
}, 'Unable to read the council run');

export const DELETE = withRoute(async (req: NextRequest, ctx: Ctx) => {
  // The owner's Stop on the page (its token), or an operator (the agent tools).
  const denied = statusGateRefusal(req.headers) ? requireOperator(req) : null;
  if (denied) return denied;
  const { runId } = await ctx.params;
  const r = await cancelRun(runId);
  return r.ok ? apiSuccess(r.data) : apiError(r.error, 404);
}, 'Unable to cancel the council run');
