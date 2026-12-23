import { NextRequest } from 'next/server';
import { apiSuccess, apiError } from '@/lib/api-utils';
import { requireOperator } from '@/lib/api-auth';
import { getOriginFromRequest } from '@/lib/constants';
import {
  startDrainWorker, stopDrainWorker, getWorkerStatus, parseDrainFilter, MIN_WORKER_INTERVAL_MS,
} from '@/lib/test-gate-runner';
import { invalidRunOptions } from '@/lib/test-gate-runner/drainRequest';
import { unparsedScopeKeys } from '@/app/api/pipeline-artifacts/_lib/drainScope';

/** GET /api/pipeline-artifacts/drain/worker → current worker status. */
export async function GET() {
  return apiSuccess(getWorkerStatus());
}

/**
 * POST /api/pipeline-artifacts/drain/worker — operator toggle for the always-on
 * drain worker. Body: { action:'start'|'stop', intervalMs?, cooldownMs?, executor?,
 * port?, tier?, catalogId?, entityId? }.
 */
export async function POST(req: NextRequest) {
  try {
    const denied = requireOperator(req);
    if (denied) return denied;
    const body = (await req.json().catch(() => undefined)) as {
      action?: 'start' | 'stop'; intervalMs?: number; cooldownMs?: number;
      executor?: 'bridge' | 'spawn'; port?: number;
      // Scope keys are read through `parseDrainFilter` (tier/catalogId/entityId/entityIds),
      // so the worker accepts the same entity-set batch the drain route does.
      tier?: string; catalogId?: string; entityId?: string; entityIds?: string[];
    } | null | undefined;
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return apiError('Request body must be a JSON object', 400);
    }
    if (body.action === 'stop') return apiSuccess(stopDrainWorker());
    if (body.action !== 'start') return apiError("action must be 'start' or 'stop'", 400);
    // `Math.max(MIN, "abc")` is NaN and `setInterval(fn, NaN)` fires ~every millisecond — a
    // non-numeric interval used to start a drain hot-loop against the shared editor.
    for (const knob of ['intervalMs', 'cooldownMs'] as const) {
      const v: unknown = body[knob];
      if (v !== undefined && (typeof v !== 'number' || !Number.isFinite(v) || v < 0)) {
        return apiError(`${knob} must be a non-negative number of milliseconds`, 400);
      }
    }

    const badOptions = invalidRunOptions(body);
    if (badOptions.length > 0) return apiError(`${badOptions.join(', ')} must be a positive integer`, 400);

    const filter = parseDrainFilter((k) => body[k]);
    // Same rule as the drain route: dropping a scope key that did not parse would leave a worker
    // draining a whole catalog (or everything) on a timer when one entity was named.
    const unparsed = unparsedScopeKeys((k) => body[k], filter);
    if (unparsed.length > 0) {
      return apiError(`worker scope key(s) ${unparsed.join(', ')} did not parse: refused, so the worker does not drain more than it was given`, 400);
    }
    return apiSuccess(startDrainWorker({
      // A start through this route is always an OPERATOR action — the boot-time
      // auto-start in instrumentation.ts stamps `autostart` instead, so the status
      // read can never present a background worker as something a human asked for.
      origin: 'operator',
      intervalMs: Math.max(MIN_WORKER_INTERVAL_MS, body.intervalMs ?? 30_000),
      ...(body.cooldownMs != null ? { cooldownMs: body.cooldownMs } : {}),
      ...(Object.keys(filter).length ? { filter } : {}),
      executor: {
        executor: body.executor === 'spawn' ? 'spawn' : 'bridge',
        ...(body.port ? { port: body.port } : {}),
        appOrigin: getOriginFromRequest(req),
      },
    }));
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'drain worker toggle failed', 500);
  }
}
