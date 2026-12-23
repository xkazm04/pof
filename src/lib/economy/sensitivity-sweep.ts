import type { SimulationConfig, SimulationResult, EconomyFlow } from '@/types/economy-simulator';
import { yieldToEventLoop } from '@/lib/combat/simulation-engine';
import { configuredFlows, runSimulation } from './simulation-engine';
import { getAllFlows } from './definitions';

export type SweepOutput = 'gini' | 'netFlow' | 'criticalAlerts';

export interface TornadoEntry {
  paramId: string;
  label: string;
  kind: EconomyFlow['type'];
  baseValue: number;
  lowValue: number;
  highValue: number;
  low: number;
  high: number;
  delta: number;
}

export interface SweepResult {
  output: SweepOutput;
  range: number;
  baseline: number;
  entries: TornadoEntry[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function extractOutput(result: SimulationResult, output: SweepOutput): number {
  const last = result.metrics[result.metrics.length - 1];
  if (output === 'gini') return last?.giniCoefficient ?? 0;
  if (output === 'netFlow') return last?.netFlowPerHour ?? 0;
  return result.alerts.filter((a) => a.severity === 'critical').length;
}

function withOverride(config: SimulationConfig, id: string, baseAmount: number): SimulationConfig {
  const own = config.flowOverrides ?? [];
  const mine = own.find((o) => o.id === id);
  return { ...config, flowOverrides: [...own.filter((o) => o.id !== id), { ...mine, id, baseAmount }] };
}

/**
 * The sweep's re-run primitive, shared: re-run the seeded engine with one flow's
 * `baseAmount` overridden and read back the chosen output. Deterministic given a
 * fixed seed. Reused by the tornado sweep and the goal-seek solver (economy lever).
 */
export function runWithFlowOverride(
  config: SimulationConfig,
  id: string,
  baseAmount: number,
  output: SweepOutput,
): number {
  return extractOutput(runSimulation(withOverride(config, id, baseAmount)), output);
}

export interface SweepOptions {
  output: SweepOutput;
  range?: number;
  params?: EconomyFlow[];
}

/** The sweep, handing control back before each full simulation it runs. */
function* sweepRuns(config: SimulationConfig, opts: SweepOptions): Generator<void, SweepResult> {
  const range = opts.range ?? 0.5;
  const params = opts.params ?? getAllFlows();
  const { faucets, sinks } = configuredFlows(config);
  const running = [...faucets, ...sinks];
  yield;
  const baseline = extractOutput(runSimulation(config), opts.output);

  const entries: TornadoEntry[] = [];
  for (const flow of params) {
    // The amount this config runs with, so low and high bracket the baseline it is compared with.
    const baseValue = running.find((f) => f.id === flow.id)?.baseAmount ?? flow.baseAmount;
    const lowValue = round2(baseValue * (1 - range));
    const highValue = round2(baseValue * (1 + range));
    yield;
    const low = runWithFlowOverride(config, flow.id, lowValue, opts.output);
    yield;
    const high = runWithFlowOverride(config, flow.id, highValue, opts.output);
    entries.push({
      paramId: flow.id,
      label: flow.name,
      kind: flow.type,
      baseValue,
      lowValue,
      highValue,
      low,
      high,
      delta: Math.abs(high - low),
    });
  }

  entries.sort((a, b) => b.delta - a.delta);
  return { output: opts.output, range, baseline, entries };
}

/**
 * Deterministic one-at-a-time sensitivity sweep over faucet/sink `baseAmount`.
 * For each parameter, re-runs the seeded economy engine at baseValue × (1 ± range),
 * measures how far the chosen output moves, and ranks parameters by that swing —
 * the data a tornado chart consumes. Pure given a fixed seed.
 */
export function runSensitivitySweep(config: SimulationConfig, opts: SweepOptions): SweepResult {
  const runs = sweepRuns(config, opts);
  let step = runs.next();
  while (!step.done) step = runs.next();
  return step.value;
}

/**
 * The same sweep for a server route: it lets other requests run between simulations, and it stops (rejecting with the
 * signal's reason) when the caller has gone.
 */
export async function runSensitivitySweepAsync(
  config: SimulationConfig,
  opts: SweepOptions & { signal?: AbortSignal },
): Promise<SweepResult> {
  const runs = sweepRuns(config, opts);
  let step = runs.next();
  while (!step.done) {
    await yieldToEventLoop();
    opts.signal?.throwIfAborted();
    step = runs.next();
  }
  return step.value;
}
