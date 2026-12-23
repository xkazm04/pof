/** The encounter timeline and the fight simulator describe the same enemy: which attack, how often, and the stun it brings. */
import { describe, it, expect } from 'vitest';
import { simulateEncounter, type PlacedEnemy } from '@/lib/combat/choreography-sim';
import { chooseEnemyAbility } from '@/lib/combat/simulation-engine';
import { DEFAULT_TUNING, ENEMY_ARCHETYPES } from '@/lib/combat/definitions';

const COLORS = { hitstop: 'a', shake: 'b', vfx: 'c', sfx: 'd' };
/** One enemy that lives long and hits softly, so every attack it has gets its turn. */
const hitsOf = (archetypeId: string) => {
  const enemies: PlacedEnemy[] = [{ id: 'e', archetypeId, gridX: 0, gridY: 0, waveIndex: 0, level: 5 }];
  const tuning = { ...DEFAULT_TUNING, enemyHealthMul: 40, enemyDamageMul: 0.01 };
  const r = simulateEncounter(enemies, [{ spawnTimeSec: 0, label: 'Only' }], tuning, 5, COLORS);
  return { enemy: r.damageEvents.filter((e) => e.target === 'Player'), player: r.damageEvents.filter((e) => e.source === 'Player') };
};

describe('an enemy on the encounter timeline', () => {
  it.each(ENEMY_ARCHETYPES.filter((a) => a.abilities.length > 1).map((a) => [a.id, a] as const))(
    '%s uses every attack it has, and none before its cooldown is over', (id, arch) => {
      const { enemy } = hitsOf(id);
      expect([...new Set(enemy.map((e) => e.abilityName))].sort()).toEqual(arch.abilities.map((a) => a.name).sort());
      for (const ability of arch.abilities) {
        const at = enemy.filter((e) => e.abilityName === ability.name).map((e) => e.timeSec);
        for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThanOrEqual(ability.cooldownSec - 0.11);
      }
    });

  it('stops the player for as long as its stun lasts', () => {
    const stunner = ENEMY_ARCHETYPES.find((a) => a.abilities.some((x) => x.appliesStun))!;
    const stun = stunner.abilities.find((a) => a.appliesStun)!;
    const { enemy, player } = hitsOf(stunner.id);
    const hit = enemy.filter((e) => e.abilityName === stun.name);
    expect(hit.length).toBeGreaterThan(1);
    for (const h of hit) {
      expect(player.filter((p) => p.timeSec > h.timeSec && p.timeSec < h.timeSec + stun.appliesStun! - 0.11)).toEqual([]);
    }
  });
});

describe('chooseEnemyAbility — the rule both simulators use', () => {
  const basic = { id: 'basic', cooldownSec: 0, manaCost: 0 }, special = { id: 'special', cooldownSec: 6, manaCost: 5 };
  const enemy = (mana: number) => ({ abilities: [basic, special] as never, cooldowns: {} as Record<string, number>, attrs: { mana } as never });

  it('takes a ready special first, pays for it, and falls back to the basic attack while it cools down', () => {
    const e = enemy(8);
    expect(chooseEnemyAbility(e, 1)?.id).toBe('special');
    expect(e.cooldowns).toEqual({ special: 7 });
    expect(e.attrs).toEqual({ mana: 3 });
    expect(chooseEnemyAbility(e, 2)?.id).toBe('basic');
    expect(chooseEnemyAbility(e, 7)?.id).toBe('basic'); // ready again, but 3 mana does not pay for it
  });

  it('answers nothing when no attack is ready', () => {
    expect(chooseEnemyAbility({ ...enemy(0), abilities: [special] as never }, 1)).toBeUndefined();
  });
});
