import { describe, expect, it } from 'vitest';
import { runSimulation } from '@/lib/economy/simulation-engine';
import { DEFAULT_ITEMS } from '@/lib/economy/definitions';
import type { SimulationConfig } from '@/types/economy-simulator';

const config: SimulationConfig = { agentCount: 10, maxLevel: 10, maxPlayHours: 20, philosophy: 'balanced', seed: 42 };

describe('a config that changes an item', () => {
  it('changes the prices and the drops of the simulated economy', () => {
    const shipped = runSimulation(config);
    const dear = runSimulation({ ...config, itemOverrides: DEFAULT_ITEMS.map((i) => ({ id: i.id, sellPrice: i.sellPrice * 100 })) });
    const prices = (r: typeof shipped) => r.supplyDemand.reduce((sum, p) => sum + p.avgPrice, 0);
    expect(prices(dear)).toBeGreaterThan(prices(shipped) * 5);

    // Nothing may drop before level 9: fewer items than the shipped table gives.
    const late = runSimulation({ ...config, itemOverrides: DEFAULT_ITEMS.map((i) => ({ id: i.id, minLevel: 9 })) });
    expect(late.audit.ledger.itemsProduced).toBeLessThan(shipped.audit.ledger.itemsProduced);
  });

  it('ignores an unknown item and an empty or wrong value', () => {
    const bad = [{ id: 'no-such-item', sellPrice: 1 }, { id: DEFAULT_ITEMS[0].id, sellPrice: null, name: 5 }, null] as unknown as SimulationConfig['itemOverrides'];
    expect(runSimulation({ ...config, itemOverrides: bad }).metrics).toEqual(runSimulation(config).metrics);
  });
});
