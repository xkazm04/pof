/** The combat alarms compared rates already rounded to two places with their limits: 29.6% won read as 30%. */
import { expect, it } from 'vitest';
import { runCombatSimulation } from '@/lib/combat/simulation-engine';
import { DEFAULT_TUNING, GEAR_LOADOUTS, PLAYER_ABILITIES } from '@/lib/combat/definitions';

it('an alarm goes by the exact share of the fights, not by the rounded one', () => {
  const run = runCombatSimulation({
    name: 'edge', playerLevel: 10, playerGear: GEAR_LOADOUTS.find((g) => g.id === 'mid-tier')!, playerAbilities: PLAYER_ABILITIES,
    enemies: [{ archetypeId: 'melee-grunt', count: 4, level: 10 }],
  }, { ...DEFAULT_TUNING, enemyDamageMul: 4.265 }, { iterations: 250, seed: 7, maxFightDurationSec: 120 });
  const won = run.fights.filter((f) => f.won).length / 250;
  // The case this test is about: under the limit, and on it once rounded.
  expect(won).toBeLessThan(0.3);
  expect(run.summary.survivalRate).toBe(0.3);
  expect(run.alerts.find((a) => a.type === 'survival-low')).toMatchObject({ value: won, threshold: 0.3 });
});
