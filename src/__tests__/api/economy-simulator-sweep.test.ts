/**
 * The economy sweep runs 31 full simulations and a goal-seek up to 42. Both must let other requests in between runs, stop
 * when the caller has gone, and answer exactly what the synchronous versions answer.
 */
import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as sweep } from '@/app/api/economy-simulator/sweep/route';
import { POST as goalSeek } from '@/app/api/economy-simulator/goal-seek/route';
import { runSensitivitySweep } from '@/lib/economy/sensitivity-sweep';
import { solveEconomyFlowForTarget } from '@/lib/economy/goal-seek';
import { DEFAULT_FAUCETS } from '@/lib/economy/definitions';
import type { SimulationConfig } from '@/types/economy-simulator';

const config: SimulationConfig = { agentCount: 10, maxLevel: 4, maxPlayHours: 6, philosophy: 'balanced', seed: 7 };
const post = (body: unknown, signal?: AbortSignal) =>
  new NextRequest('http://localhost/api/economy-simulator', { method: 'POST', body: JSON.stringify(body), signal });

/** How often another task got a turn while `work` ran. */
async function turnsDuring<T>(work: Promise<T>): Promise<{ turns: number; value: T }> {
  let turns = 0;
  let running = true;
  const tick = () => { if (running) { turns++; setImmediate(tick); } };
  setImmediate(tick);
  const value = await work;
  running = false;
  return { turns, value };
}

describe('POST /api/economy-simulator/sweep', () => {
  it('lets other requests in between its simulations, with the same answer', async () => {
    const { turns, value } = await turnsDuring(sweep(post({ config })));
    expect((await value.json()).data).toEqual(runSensitivitySweep(config, { output: 'netFlow', range: 0.5 }));
    expect(turns).toBeGreaterThan(20);
  });

  it('stops when the caller has gone', async () => {
    const gone = new AbortController();
    gone.abort();
    expect((await (await sweep(post({ config }, gone.signal))).json()).success).toBe(false);
  });
});

describe('POST /api/economy-simulator/goal-seek', () => {
  it('lets other requests in between its simulations, with the same answer', async () => {
    const flowId = DEFAULT_FAUCETS[0].id;
    const { turns, value } = await turnsDuring(goalSeek(post({ config, flowId, target: 500 })));
    const data = (await value.json()).data;
    expect(data).toEqual(solveEconomyFlowForTarget(config, flowId, 500, 'netFlow', { maxIterations: 40 }));
    expect(turns).toBeGreaterThanOrEqual(data.iterations - 1);
  });
});
