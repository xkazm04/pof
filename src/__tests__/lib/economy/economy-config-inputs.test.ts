import { describe, expect, it } from 'vitest';
import { normalizeSimulationConfig } from '@/lib/economy/normalize-config';
import { applyFlowOverrides } from '@/lib/economy/simulation-engine';
import { DEFAULT_FAUCETS } from '@/lib/economy/definitions';

describe('an empty number in an economy config', () => {
  it.each([null, '', '  '])('keeps the default size, not the smallest one (%j)', (v) => {
    expect(normalizeSimulationConfig({ agentCount: v, maxLevel: v, maxPlayHours: v })).toMatchObject({ agentCount: 100, maxLevel: 25, maxPlayHours: 80 });
  });

  it('keeps the shipped amount of a gold source, not 0', () => {
    const [flow] = DEFAULT_FAUCETS;
    // JSON has no NaN: a cleared field arrives as null.
    const empty = { id: flow.id, baseAmount: null, frequencyPerHour: null } as unknown as Partial<typeof flow>;
    expect(applyFlowOverrides([flow], [empty], 1)[0]).toEqual(flow);
  });

  it('still takes a real 0', () => {
    expect(applyFlowOverrides([DEFAULT_FAUCETS[0]], [{ id: DEFAULT_FAUCETS[0].id, baseAmount: 0 }], 1)[0].baseAmount).toBe(0);
    expect(normalizeSimulationConfig({ agentCount: 0 }).agentCount).toBe(1);
  });
});
