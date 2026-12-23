import { describe, it, expect } from 'vitest';
import { runSimulation } from '@/lib/economy/simulation-engine';
import { DEFAULT_CONFIG } from '@/lib/economy/definitions';
import type { SimulationConfig } from '@/types/economy-simulator';

const produced = (philosophy: SimulationConfig['philosophy']) =>
  runSimulation({ ...DEFAULT_CONFIG, agentCount: 40, maxPlayHours: 40, philosophy }).audit.ledger.itemsProduced;

it('an economy style changes how many items drop, by its own multiplier', () => {
  const balanced = produced('balanced');
  expect(produced('loot-driven') / balanced).toBeCloseTo(1.3, 1);
  expect(produced('scarcity-based') / balanced).toBeCloseTo(0.6, 1);
});
