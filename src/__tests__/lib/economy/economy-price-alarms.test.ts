import { it, expect } from 'vitest';
import { runSimulation } from '@/lib/economy/simulation-engine';
import { DEFAULT_CONFIG, DEFAULT_ITEMS } from '@/lib/economy/definitions';

it('every unaffordable legendary item has its own alarm', () => {
  const run = runSimulation({ ...DEFAULT_CONFIG, agentCount: 5, maxPlayHours: 2 });
  const named = run.alerts.filter((a) => a.metric === 'legendaryAffordability').map((a) => a.message.split(' costs ')[0]);
  expect(named.sort()).toEqual(DEFAULT_ITEMS.filter((i) => i.rarity === 'legendary').map((i) => i.name).sort());
});
