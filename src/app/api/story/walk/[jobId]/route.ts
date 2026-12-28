import { NextRequest } from 'next/server';
import { apiError, apiSuccess, withRoute } from '@/lib/api-utils';
import { requireOperator } from '@/lib/api-auth';
import { getWalkJob, stopWalkJob } from '@/lib/story/walk-jobs';

type Ctx = { params: Promise<{ jobId: string }> };

/**
 * GET /api/story/walk/:jobId — a walk job's state: `{state: queued|running|done|failed|stopped,
 * progress: {done, total}, report?, error?, durationMs?}`. The report's findings are LEADS (state
 * altitude, each with `{seed, engine, samples, state, path}`), never proven defects. Read-only, so
 * not operator-guarded. Jobs live in memory: an unknown or evicted id is a 404.
 */
export const GET = withRoute(async (_req: NextRequest, { params }: Ctx) => {
  const { jobId } = await params;
  const job = getWalkJob(jobId);
  if (!job) return apiError(`walk job ${jobId} not found`, 404);
  return apiSuccess({
    jobId: job.id,
    graphId: job.graphId,
    project: job.project,
    state: job.state,
    progress: job.progress,
    report: job.report,
    error: job.error,
    durationMs: job.durationMs,
  });
}, 'Unable to read the walk');

/**
 * DELETE /api/story/walk/:jobId — stop a walk (operator-guarded, like the start). A waiting walk ends at once, a
 * running one at its next slice; it keeps no report. Answers `{ jobId, state, progress }`; a finished walk is answered
 * as it is, an unknown one is a 404.
 */
export const DELETE = withRoute(async (req: NextRequest, { params }: Ctx) => {
  const denied = requireOperator(req);
  if (denied) return denied;
  const { jobId } = await params;
  const job = stopWalkJob(jobId);
  if (!job) return apiError(`walk job ${jobId} not found`, 404);
  return apiSuccess({ jobId: job.id, state: job.stopping ? 'stopped' : job.state, progress: job.progress });
}, 'Unable to stop the walk');
