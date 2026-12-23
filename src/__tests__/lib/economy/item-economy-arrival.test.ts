import { it, expect } from 'vitest';
import { runItemEconomySim, DEFAULT_ITEM_ECON_CONFIG } from '@/lib/economy/item-economy-engine';

it('hours to reach a level are arrival times: nobody needs an hour to reach level 1', () => {
  const run = runItemEconomySim({ ...DEFAULT_ITEM_ECON_CONFIG, playerCount: 1, maxLevel: 10 });
  const sampled = run.brackets.filter((b) => b.agents > 0 && b.level < 10);
  expect(sampled[0].avgHoursToReach).toBe(0);
  // One player reaches levels at whole hours, one after another; a mean over the stay is fractional and late.
  for (const b of sampled) expect(Number.isInteger(b.avgHoursToReach)).toBe(true);
});
