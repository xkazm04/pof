/**
 * The affordability index divided a price by gold that was no hourly income: all the gold of the players
 * at a level, spread over every player in the run and divided by the level number.
 */
import { expect, it } from 'vitest';
import { runSimulation } from '@/lib/economy/simulation-engine';
import { DEFAULT_CONFIG } from '@/lib/economy/definitions';

it('is the price in hours of income of the players at that level, and null when nobody is there', () => {
  const run = runSimulation(DEFAULT_CONFIG);
  expect(run.supplyDemand.length).toBeGreaterThan(0);
  for (const p of run.supplyDemand) {
    const there = run.finalSnapshots.filter((a) => a.level >= p.level);
    const perHour = there.reduce((n, a) => n + a.totalGoldEarned, 0) / there.reduce((n, a) => n + a.playTimeHours, 0);
    if (!(perHour > 0)) expect(p.affordabilityIndex).toBeNull();
    // avgPrice is rounded to a whole coin in the answer, the index to two places.
    else expect(Math.abs(p.affordabilityIndex! - p.avgPrice / perHour), `level ${p.level} ${p.category}`).toBeLessThan(0.006 + 0.5 / perHour);
  }
});
