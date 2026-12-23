import { NextRequest } from 'next/server';
import { solveEconomyFlowForTargetAsync } from '@/lib/economy/goal-seek';
import type { SweepOutput } from '@/lib/economy/sensitivity-sweep';
import { normalizeSimulationConfig } from '@/lib/economy/normalize-config';
import { apiSuccess, apiError, MALFORMED_BODY_ERROR, readJsonObjectOrNull } from '@/lib/api-utils';

export async function POST(req: NextRequest) {
  try {
    const body = (await readJsonObjectOrNull(req)) as {
      config?: { seed?: unknown }; flowId?: unknown; target?: unknown; output?: unknown;
    } | null;
    if (!body) return apiError(MALFORMED_BODY_ERROR, 400);
    const { config, flowId, target, output } = body;
    if (!config || typeof config.seed !== 'number') {
      return apiError('a SimulationConfig (with a numeric seed) is required', 400);
    }
    if (typeof flowId !== 'string' || !flowId) {
      return apiError('a flowId is required', 400);
    }
    if (typeof target !== 'number' || !Number.isFinite(target)) {
      return apiError('a numeric target is required', 400);
    }
    const out: SweepOutput = output === 'gini' || output === 'criticalAlerts' ? output : 'netFlow';
    // Each iteration is a full seeded simulation; cap the bisection so an unclamped
    // request can't amplify CPU on this single-process server (mirrors the sweep guard).
    const result = await solveEconomyFlowForTargetAsync(
      normalizeSimulationConfig(config),
      flowId,
      target,
      out,
      { maxIterations: 40, signal: req.signal },
    );
    return apiSuccess(result);
  } catch (err) {
    return apiError(err instanceof Error ? err.message : 'Goal-seek failed');
  }
}
