import { describe, it, expect } from 'vitest';
import { runCombatSimulation } from '@/lib/combat/simulation-engine';
import { DEFAULT_TUNING, GEAR_LOADOUTS, PLAYER_ABILITIES } from '@/lib/combat/definitions';

/** One Stone Brute with 200x health against an endgame player, stopped at 60 s: most players are alive at the end. */
const run = runCombatSimulation({
  name: 'sponge', playerLevel: 30, playerGear: GEAR_LOADOUTS.find((g) => g.id === 'endgame')!, playerAbilities: PLAYER_ABILITIES,
  enemies: [{ archetypeId: 'brute', count: 1, level: 1 }],
}, { ...DEFAULT_TUNING, enemyHealthMul: 200 }, { iterations: 100, seed: 42, maxFightDurationSec: 60 });

describe('fights that run out of time', () => {
  it('raise the too-long alarm even when the time limit is a minute or less', () => {
    expect(run.alerts.find((a) => a.type === 'too-long')?.message).toContain('ran out of time at 60s');
  });

  it('are not described as deaths', () => {
    const died = run.fights.filter((f) => f.killedBy).length;
    expect(died).toBeLessThan(100);
    const low = run.alerts.find((a) => a.type === 'survival-low');
    expect(low?.message).toContain(`${died}.0% end in a death and ${100 - died}.0% run out of time`);
    expect(low?.message).not.toContain('too punishing');
  });
});
