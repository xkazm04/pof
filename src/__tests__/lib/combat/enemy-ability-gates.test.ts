import { it, expect } from 'vitest';
import { runCombatSimulation } from '@/lib/combat/simulation-engine';
import { DEFAULT_TUNING, ENEMY_ARCHETYPES, PLAYER_ABILITIES } from '@/lib/combat/definitions';
import type { CombatScenario, EnemyArchetype } from '@/types/combat-simulator';

const grunt = ENEMY_ARCHETYPES.find((a) => a.id === 'melee-grunt')!;
/** One attack, gated; the player only rolls, so each fight runs its full 30 s. */
const hits = (gate: { cooldownSec: number; manaCost: number }, mana: number) => {
  const attack = { ...grunt.abilities[0], ...gate, baseDamage: 1, attackPowerScaling: 0 };
  const enemy: EnemyArchetype = { ...grunt, attackIntervalSec: 1, abilities: [attack], baseAttributes: { ...grunt.baseAttributes, mana, maxMana: mana, critChance: 0 } };
  const scenario: CombatScenario = {
    name: 'gates', playerLevel: 10, playerGear: { id: 'none', name: 'None', bonuses: {} },
    playerAbilities: [{ ...PLAYER_ABILITIES.find((a) => a.id === 'ga-war-cry')!, manaCost: 0 }],
    enemies: [{ archetypeId: 'melee-grunt', count: 1, level: 1 }],
  };
  return runCombatSimulation(scenario, DEFAULT_TUNING, { iterations: 5, seed: 3, maxFightDurationSec: 30 }, new Map([['melee-grunt', enemy]]))
    .fights.map((f) => f.totalDamageTaken);
};

it('an enemy whose only attack is on cooldown waits for it', () => {
  for (const n of hits({ cooldownSec: 10, manaCost: 0 }, 0)) expect(n).toBeLessThanOrEqual(3);
});

it('an enemy out of mana waits for it to come back instead of attacking for free', () => {
  // 20 mana at the start and 2 per second for 30 s pay for at most 8 attacks at 10 mana.
  for (const n of hits({ cooldownSec: 0, manaCost: 10 }, 20)) expect(n).toBeLessThanOrEqual(8);
});
