import { describe, it, expect } from 'vitest';
import { runCombatSimulation } from '@/lib/combat/simulation-engine';
import { DEFAULT_TUNING, ENEMY_ARCHETYPES, PLAYER_ABILITIES } from '@/lib/combat/definitions';
import type { CombatAbility, CombatScenario, CombatSimConfig, EnemyArchetype } from '@/types/combat-simulator';

const config: CombatSimConfig = { iterations: 40, seed: 7, maxFightDurationSec: 30 };
const scenario = (over: Partial<CombatScenario> = {}): CombatScenario => ({
  name: 'specials', playerLevel: 10, playerGear: { id: 'none', name: 'None', bonuses: {} },
  playerAbilities: PLAYER_ABILITIES.filter((a) => a.id === 'ga-melee-attack'),
  enemies: [{ archetypeId: 'elite-knight', count: 1, level: 10 }], ...over,
});
const knight = ENEMY_ARCHETYPES.find((a) => a.id === 'elite-knight')!;
const withBash = (stun: number): Map<string, EnemyArchetype> => new Map([['elite-knight', {
  ...knight, abilities: knight.abilities.map((a): CombatAbility => (a.appliesStun ? { ...a, appliesStun: stun } : a)),
}]]);

describe('enemy special attacks', () => {
  it('a special behind a cooldown is used beside a free basic attack', () => {
    const { fights } = runCombatSimulation(scenario(), DEFAULT_TUNING, config);
    const used = new Set(fights.flatMap((f) => f.damageBySource.map((d) => d.abilityId)));
    expect([...used].sort()).toEqual(['ga-knight-shield-bash', 'ga-knight-slash']);
  });

  it('a stun that lands stops the player from acting', () => {
    const swings = (stun: number) => runCombatSimulation(scenario(), DEFAULT_TUNING, config, withBash(stun)).summary;
    expect(swings(4).avgDPS).toBeLessThan(swings(0).avgDPS * 0.8);
  });
});
