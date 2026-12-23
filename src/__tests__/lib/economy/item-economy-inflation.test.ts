import { describe, it, expect, vi } from 'vitest';
import type * as Definitions from '@/lib/economy/definitions';
import { runItemEconomySim, DEFAULT_ITEM_ECON_CONFIG } from '@/lib/economy/item-economy-engine';
import { economyVerdicts } from '@/lib/economy/item-economy-verdicts';

/** A table that floods the late game: one scarce rare from level 1, a heavily weighted one from level 6. */
const flood = vi.hoisted(() => ({ on: false }));
vi.mock('@/lib/economy/definitions', async (load) => {
  const real = await load<typeof Definitions>();
  const item = real.DEFAULT_ITEMS.find((i) => i.id === 'sword-common')!;
  const table = [
    { ...item, id: 'c', dropWeight: 95 }, { ...item, id: 'r1', rarity: 'rare' as const, dropWeight: 5 },
    { ...item, id: 'r6', rarity: 'rare' as const, dropWeight: 100, minLevel: 6 },
  ];
  return { ...real, get DEFAULT_ITEMS() { return flood.on ? table : real.DEFAULT_ITEMS; } };
});

const run = (over = {}) => runItemEconomySim({ ...DEFAULT_ITEM_ECON_CONFIG, playerCount: 100, maxLevel: 10, ...over });

describe('rarity inflation', () => {
  it('a level reports the items that dropped at that level', () => {
    flood.on = false;
    const r = run();
    // The table drops no rare gear before level 9.
    expect(r.brackets[0].rarityDistribution.rare).toBe(0);
    expect(r.brackets[9].rarityDistribution.rare).toBeGreaterThan(0.05);
    expect(r.rarityBaseline).toEqual({ from: 9, to: 10 });
  });

  it('a table that floods the endgame with rare items raises the alarm', () => {
    flood.on = true;
    const r = run();
    expect(r.rarityBaseline).toEqual({ from: 1, to: 5 });
    expect(r.rarityInflation).toBeGreaterThan(5);
    expect(r.alerts.map((a) => a.type)).toContain('rarity-inflation');
    expect(economyVerdicts(r).find((v) => v.family === 'rarity-inflation')?.state).toBe('critical');
  });

  it('counts each rolled affix once in the global pool', () => {
    flood.on = false;
    const shares = Object.values(run().globalAffixSaturation);
    expect(shares.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
  });
});
