/**
 * `POST /api/council/runs/[runId]/reveal` - lift a blind run's blind: every later read shows seat identity.
 * Idempotent (the first reveal time is kept). Operator-guarded.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess, withRoute } from '@/lib/api-utils';
import { requireOperator } from '@/lib/api-auth';
import { revealRun } from '@/lib/council/runner';

type Ctx = { params: Promise<{ runId: string }> };

export const POST = withRoute(async (req: NextRequest, ctx: Ctx) => {
  const denied = requireOperator(req);
  if (denied) return denied;
  const { runId } = await ctx.params;
  const r = revealRun(runId);
  return r.ok ? apiSuccess(r.data) : apiError(r.error, 404);
}, 'Unable to reveal the council run');
