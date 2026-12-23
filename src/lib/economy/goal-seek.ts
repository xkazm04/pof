/**
 * Economy goal-seek lever — "auto-balance the economy to a target".
 *
 * Generalizes the closed-form loot auto-balancer to a lever with no closed form:
 * a faucet/sink `baseAmount` → the seeded engine's net-flow (or Gini). Bisects via
 * the shared `solveFor` over the sweep's deterministic re-run primitive
 * (`runWithFlowOverride`), so it chases the true metric, not Monte-Carlo noise.
 */

import type { SimulationConfig } from '@/types/economy-simulator';
import { runWithFlowOverride, type SweepOutput } from './sensitivity-sweep';
import { getAllFlows } from './definitions';
import { solveFor, solveForAsync, type SolveOptions, type SolveResult } from '@/lib/balance/goal-seek';
import { yieldToEventLoop } from '@/lib/combat/simulation-engine';

export interface EconomyGoalSeekResult extends SolveResult {
  flowId: string;
  output: SweepOutput;
  /** The flow's shipped baseAmount, for reference. */
  baseValue: number;
  /** The lever range searched, [min, max] of baseAmount. */
  leverRange: [number, number];
}

type EconomySolveOptions = SolveOptions & { maxMultiplier?: number };

/** The flow and the lever range to search, or the refusal for a flow that does not exist. */
function economyLever(flowId: string, target: number, output: SweepOutput, opts: EconomySolveOptions):
  { base: Pick<EconomyGoalSeekResult, 'flowId' | 'output' | 'baseValue' | 'leverRange'>; refused?: SolveResult } {
  const flow = getAllFlows().find((f) => f.id === flowId);
  if (!flow) {
    return {
      base: { flowId, output, baseValue: 0, leverRange: [0, 0] },
      refused: { target, solvedValue: 0, achievedMetric: 0, iterations: 0, converged: false, reason: `Unknown flow "${flowId}".` },
    };
  }
  const max = Math.max(flow.baseAmount * (opts.maxMultiplier ?? 6), 1);
  return { base: { flowId, output, baseValue: flow.baseAmount, leverRange: [0, max] } };
}

/**
 * Solve for the `baseAmount` of one faucet/sink that drives `output` to `target`.
 * The lever searches [0, baseValue × maxMultiplier] (default 6×). Net-flow is
 * monotonic in a single flow's amount (a faucet raises it, a sink lowers it), so
 * bisection is well-posed.
 */
export function solveEconomyFlowForTarget(
  config: SimulationConfig,
  flowId: string,
  target: number,
  output: SweepOutput = 'netFlow',
  opts: EconomySolveOptions = {},
): EconomyGoalSeekResult {
  const { base, refused } = economyLever(flowId, target, output, opts);
  if (refused) return { ...refused, ...base };
  const [min, max] = base.leverRange;
  return { ...solveFor(target, { min, max }, (amount) => runWithFlowOverride(config, flowId, amount, output), opts), ...base };
}

/** The same solve for a server route: other requests run between simulations, and it stops when the caller has gone. */
export async function solveEconomyFlowForTargetAsync(
  config: SimulationConfig,
  flowId: string,
  target: number,
  output: SweepOutput = 'netFlow',
  opts: EconomySolveOptions & { signal?: AbortSignal } = {},
): Promise<EconomyGoalSeekResult> {
  const { base, refused } = economyLever(flowId, target, output, opts);
  if (refused) return { ...refused, ...base };
  const [min, max] = base.leverRange;
  const solved = await solveForAsync(target, { min, max }, async (amount) => {
    await yieldToEventLoop();
    opts.signal?.throwIfAborted();
    return runWithFlowOverride(config, flowId, amount, output);
  }, opts);
  return { ...solved, ...base };
}
