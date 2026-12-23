import { describe, it, expect } from 'vitest';
import { runSensitivitySweep } from '@/lib/economy/sensitivity-sweep';
import { DEFAULT_FAUCETS } from '@/lib/economy/definitions';
import { applyFlowOverrides, PHILOSOPHY_MODS } from '@/lib/economy/simulation-engine';
import type { SimulationConfig } from '@/types/economy-simulator';

const tinyConfig: SimulationConfig = {
  agentCount: 5, maxLevel: 4, maxPlayHours: 6, philosophy: 'balanced', seed: 7,
};
const params = DEFAULT_FAUCETS.filter((f) => ['enemy-kill-gold', 'quest-reward', 'boss-kill-gold'].includes(f.id));

describe('runSensitivitySweep', () => {
  it('returns one entry per param, sorted by delta desc', () => {
    const res = runSensitivitySweep(tinyConfig, { output: 'netFlow', range: 0.5, params });
    expect(res.entries).toHaveLength(params.length);
    for (let i = 1; i < res.entries.length; i++) {
      expect(res.entries[i - 1].delta).toBeGreaterThanOrEqual(res.entries[i].delta);
    }
  });

  it('brackets the base value and reports delta as |high - low|', () => {
    const res = runSensitivitySweep(tinyConfig, { output: 'netFlow', range: 0.5, params });
    for (const e of res.entries) {
      expect(e.lowValue).toBeLessThan(e.baseValue);
      expect(e.highValue).toBeGreaterThan(e.baseValue);
      expect(e.delta).toBeCloseTo(Math.abs(e.high - e.low));
    }
  });

  it('is deterministic for the same seed', () => {
    const a = runSensitivitySweep(tinyConfig, { output: 'gini', range: 0.5, params });
    const b = runSensitivitySweep(tinyConfig, { output: 'gini', range: 0.5, params });
    expect(a).toEqual(b);
  });

  it('a stronger gold faucet yields a higher net flow at the high end', () => {
    const res = runSensitivitySweep(tinyConfig, { output: 'netFlow', range: 0.5, params });
    const ek = res.entries.find((e) => e.paramId === 'enemy-kill-gold')!;
    expect(ek.high).toBeGreaterThanOrEqual(ek.low);
    expect(ek.kind).toBe('faucet');
  });

  it('varies the amount the config runs with, not the shipped one', () => {
    const own = { ...tinyConfig, flowOverrides: [{ id: params[0].id, baseAmount: params[0].baseAmount * 10 }] };
    const [entry] = runSensitivitySweep(own, { output: 'netFlow', range: 0.5, params: [params[0]] }).entries;
    expect([entry.lowValue, entry.baseValue, entry.highValue]).toEqual([5, 10, 15].map((k) => k * params[0].baseAmount));
  });

  it('brackets the amount an economy style runs with', () => {
    const style: SimulationConfig = { ...tinyConfig, philosophy: 'loot-driven' };
    const quest = params.find((p) => p.id === 'quest-reward')!;
    const ran = applyFlowOverrides([quest], undefined, PHILOSOPHY_MODS['loot-driven'].faucetMul)[0].baseAmount;
    expect(ran).not.toBe(quest.baseAmount);
    const [entry] = runSensitivitySweep(style, { output: 'netFlow', range: 0.5, params: [quest] }).entries;
    expect(entry.baseValue).toBe(ran);
    expect([entry.lowValue, entry.highValue]).toEqual([ran * 0.5, ran * 1.5]);
  });

  it('keeps the other fields a config changes on the same source', () => {
    const own = { ...tinyConfig, flowOverrides: [{ id: params[0].id, frequencyPerHour: 0 }] };
    const [entry] = runSensitivitySweep(own, { output: 'netFlow', range: 0.5, params: [params[0]] }).entries;
    // A source that never fires can not move the result, whatever its amount is.
    expect(entry.delta).toBe(0);
  });

  it('carries the chosen output and a numeric baseline', () => {
    const res = runSensitivitySweep(tinyConfig, { output: 'criticalAlerts', range: 0.3, params });
    expect(res.output).toBe('criticalAlerts');
    expect(typeof res.baseline).toBe('number');
  });
});
