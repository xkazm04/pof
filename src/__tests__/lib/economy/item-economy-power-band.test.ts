import { it, expect } from 'vitest';
import { runItemEconomySim, DEFAULT_ITEM_ECON_CONFIG } from '@/lib/economy/item-economy-engine';

it('the 10-90 band of the power curve is of the same samples as its average', () => {
  const run = runItemEconomySim({ ...DEFAULT_ITEM_ECON_CONFIG, playerCount: 100 });
  for (const b of run.brackets.filter((x) => x.agents > 0)) {
    const p = run.powerCurve[b.level - 1];
    expect(p.p10).toBeGreaterThanOrEqual(b.minItemPower);
    expect(p.p90).toBeLessThanOrEqual(b.maxItemPower);
    expect(p.p10).toBeLessThanOrEqual(p.avgPower);
  }
});
