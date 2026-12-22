/**
 * Enemy pages (`read/l2/enemy*`): every figure is read from the game's own tables. The rules that could mislead a
 * combat designer are pinned: which table decides what a hit costs, a planted burst, an answer that is switched off,
 * a boss whose place another boss takes, and armour that is only stated when the row has some.
 */
import { describe, expect, it, vi } from 'vitest';
import { EnemyAttackSchema, EnemyFigureSchema, EnemyAppearanceSchema } from '@/lib/floor/model/l2/enemy';
import { enemyTables, type EnemyTables, type Raw } from '@/lib/floor/read/l2/enemyTables';
import { attacksOf, figuresOf } from '@/lib/floor/read/l2/enemyAttacks';
import { appearancesOf } from '@/lib/floor/read/l2/enemyPlaces';
import { enemyCoverage } from '@/lib/floor/read/l2/enemyChecks';
import { plainDoc, traitsOf } from '@/lib/floor/read/l2/enemyWords';
import { characterOf } from '@/lib/floor/read/l2/enemy';
import type { FloorGame } from '@/lib/floor/read/game';
import type { readLanesBoard } from '@/lib/games/runners/readRunners';

const board = vi.hoisted(() => ({ asked: [] as (string | undefined)[] }));
vi.mock('@/lib/games/runners/readRunners', async (orig) => {
  const real = await orig<{ readLanesBoard: typeof readLanesBoard }>();
  return { ...real, readLanesBoard: (...[id, deps]: Parameters<typeof readLanesBoard>) => { board.asked.push(deps?.git?.('.', ['log'])); return real.readLanesBoard(id, { ...deps, git: () => '' }); } };
});

describe('the enemy tables', () => {
  it('are found without starting git for the history of every lane', () => {
    enemyTables({ dataIds: ['gtai'] } as FloorGame);
    expect(board.asked).toEqual(['']);
  });
});

const cop: Raw = { id: 'patrol_cop', hp: 1, weapon: 'pistol', alt_weapon: 'whip', telegraph_s: 0.5, alt_telegraph_s: 0.3, speed_mps: 3, production_damage: 0, tier: 1 };
const gunner: Raw = { id: 'robot_gunner', hp: 4, weapon: 'cannon', telegraph_s: 0.9, speed_mps: 2, tier: 3, signature: { kind: 'plant', burst_rounds: 5, burst_gap_s: 0.12, burst_damage_scale: 1.5 } };
const riot: Raw = { id: 'riot_cop', hp: 2, weapon: 'baton', telegraph_s: 0.5, speed_mps: 2.8, production_damage: 2.4, tier: 2 };
const war: Raw = { id: 'war_machine', hp: 26, weapon: 'war_cannon', telegraph_s: 1.2, speed_mps: 1.8, explicit_spawn: true, tier: 5 };

function tables(siblings: Record<string, Raw> = {}, squad: Raw = {}): EnemyTables {
  return {
    gameId: 'g', file: 'enemies.json', rows: [cop, riot, gunner, war],
    weapons: {
      pistol: { burst: 2, burst_gap_s: 0.25, cooldown_s: 1.6, damage: 12, melee: false, reach_m: 20 },
      whip: { burst: 1, cooldown_s: 1.6, damage: 2, melee: true, reach_m: 1.6 },
      cannon: { burst: 1, cooldown_s: 2.2, damage: 32, melee: false, reach_m: 22 },
      baton: { burst: 1, cooldown_s: 1.2, damage: 24, melee: true, reach_m: 1.6 },
      war_cannon: { burst: 1, cooldown_s: 1.2, damage: 56, melee: false, reach_m: 26, splash_damage: 36, splash_radius_m: 5 },
    },
    squad: { own_weapons: true, own_weapon_damage: { pistol: 1.2, cannon: 8 }, close_answer: 'run', close_damage: 2, aim_lock_s: 0.2, signature: 'robot_gunner', ...squad },
    sibling: (name) => siblings[name],
  };
}

describe('what a hit costs the player', () => {
  it('takes a squad gun from the squad table, not the weapon row', () => {
    const [main] = attacksOf(tables(), cop);
    expect(main.damage).toEqual({ value: 2.4, unit: 'HP', note: '2 rounds of 1.2 each.' });
    expect(main.activeS).toBe(0.25);
    expect(EnemyAttackSchema.safeParse(main).success).toBe(true);
  });
  it('takes a melee blow from the enemy row', () => {
    expect(attacksOf(tables(), riot)[0].damage?.value).toBe(2.4);
  });
  it('spreads a planted burst over its rounds only while the signature is switched on', () => {
    expect(attacksOf(tables(), gunner)[0]).toMatchObject({ rounds: 5, activeS: 0.48, damage: { value: 12 } });
    expect(attacksOf(tables({}, { signature: 'none' }), gunner)[0]).toMatchObject({ rounds: 1, activeS: 0, damage: { value: 8 } });
  });
  it('marks a close answer the squad table switches off', () => {
    expect(attacksOf(tables(), cop)[1].off).toMatch(/switched off/);
    expect(attacksOf(tables({}, { close_answer: 'answer' }), cop)[1].off).toBeUndefined();
  });
});

describe('an attack that starts too far away', () => {
  it('says so for a gun, and counts the body and the leap of a blow', () => {
    const rivet = { combat: { rivet: { radius_m: 0.6 } }, new_foes: { riot_cop: { leap_max_m: 8 } } };
    expect(attacksOf(tables(), { ...cop, attack_m: 25 })[0].short).toBe('Set to attack from 25 m, but it reaches only 20 m: from farther away it cannot hit.');
    expect(attacksOf(tables(), { ...cop, attack_m: 14 })[0].short).toBeUndefined();
    expect(attacksOf(tables({ combat: rivet.combat }), { ...riot, attack_m: 2.2 })[0].short).toBeUndefined();
    expect(attacksOf(tables({ combat: rivet.combat }), { ...riot, attack_m: 3 })[0].short).toMatch(/cannot hit/);
    expect(attacksOf(tables(rivet), { ...riot, attack_m: 8 })[0].short).toBeUndefined();
  });
});

describe('how far an enemy is', () => {
  const reg = (stages: Raw): Raw => ({ stages: [{ id: 'data' }, { id: 'dots' }, { id: 'sheets' }, { id: 'fatality', title: 'Fatality' }], kinds: [{ id: 'a', status: 'deployed', art: 'a_art', stages }] });
  const pass = { state: 'pass' };
  it('keeps a waived check apart from a pass, and never makes it the next step', () => {
    const c = enemyCoverage(reg({ data: pass, dots: { state: 'waived', reason: 'n35 baseline: 1 of 3 judges named it' }, sheets: pass, fatality: pass }), 'a');
    expect(c).toMatchObject({ state: 'partial', done: 3, total: 4, art: 'a_art', status: 'deployed' });
    expect(c?.checks[1]).toMatchObject({ state: 'partial', reason: 'Accepted without a pass: 1 of 3 judges named it.' });
    expect(c?.next).toBeUndefined();
  });
  it('tells nothing there from started and from not judged', () => {
    const c = enemyCoverage(reg({ data: pass, dots: { state: 'fail', reason: 'not judged: no judges tonight' }, sheets: { state: 'fail', reason: 'draws one card (x/y.png), not a cast_cards row' }, fatality: { state: 'fail', reason: 'no kill drawn for it; it dies the robot deaths' } }), 'a');
    expect(c?.checks.map((x) => [x.state, x.reason])).toEqual([['done', undefined], ['unknown', 'Nobody has judged it yet.'], ['partial', 'Started, but it has not passed yet.'], ['missing', 'No kill drawn for it.']]);
    expect(c?.next?.id).toBe('dots');
  });
  it('is done only when every check passes, and undefined for an enemy the register does not list', () => {
    expect(enemyCoverage(reg({ data: pass, dots: pass, sheets: pass, fatality: pass }), 'a')?.state).toBe('done');
    expect(enemyCoverage(reg({}), 'b')).toBeUndefined();
    expect(enemyCoverage(undefined, 'a')).toBeUndefined();
  });
});

describe('figures against the others', () => {
  it('holds every enemy that has the figure, lowest first, and leaves out a figure the row lacks', () => {
    const figs = figuresOf(tables(), cop, 100);
    const hp = figs.find((f) => f.key === 'hp');
    expect(hp?.others.map((o) => o.value)).toEqual([1, 2, 4, 26]);
    expect(figs.find((f) => f.key === 'turn')).toBeUndefined();
    expect(figs.every((f) => EnemyFigureSchema.safeParse(f).success)).toBe(true);
  });
});

describe('where the player meets it', () => {
  const siblings = {
    prologue_stage: { waves: [{ id: 'dale_patrol', groups: [{ archetype: 'patrol_cop', count: 1, equipment: 'pistol' }, { archetype: 'patrol_cop', count: 6 }, { archetype: 'riot_cop', count: 3 }] }] },
    gauntlet: { boss_every: 5, boss_rotation: ['torque'], roster_exclude: ['riot_cop'], tier_unlock_wave: [1, 3, 6, 9, 5] },
    arena: { pit: { squad_mix: ['x'], squad_mix_full: ['patrol_cop'] } },
  };
  it('adds up its groups in a wave and names who stands beside it', () => {
    const a = appearancesOf(tables(siblings), cop);
    expect(a[0]).toMatchObject({ place: 'Prologue', count: 7, state: 'in', with: [{ id: 'riot_cop', count: 3 }] });
    expect(a.map((x) => x.state)).toEqual(['in', 'in', 'out']);
    expect(a.every((x) => EnemyAppearanceSchema.safeParse(x).success)).toBe(true);
  });
  it('says an excluded enemy and a replaced boss are not used', () => {
    expect(appearancesOf(tables(siblings), riot).find((x) => x.place === 'Endless street')?.state).toBe('out');
    expect(appearancesOf(tables(siblings), war)[0]).toMatchObject({ state: 'out', detail: expect.stringContaining('Torque') });
  });
  it('adds no line for a table that is not there', () => {
    expect(appearancesOf(tables(), cop)).toEqual([]);
    const boss = (boss_every: number) => appearancesOf(tables({ gauntlet: { boss_every } }), war)[0].detail;
    expect([1, 2, 3, 5, 11, 21].map(boss)).toEqual(['The boss of every wave.', 'The boss of every 2nd wave.', 'The boss of every 3rd wave.', 'The boss of every 5th wave.', 'The boss of every 11th wave.', 'The boss of every 21st wave.']);
  });
});

describe('words', () => {
  it('drops the leading name and sentences that only name code', () => {
    expect(plainDoc('n39 foes (--new-foes): tow robot. Winds the arm back. WinchBrain, new_foes.json.')).toBe('Tow robot. Winds the arm back.');
  });
  it('marks a signature the squad does not run, and answers behind a switch', () => {
    const row = { ...cop, signature: { kind: 'peek', hide_s: 0.6 }, reacts: { push: { range_m: 14 } } };
    const t = traitsOf(row, { signature: 'robot_gunner' }, true);
    expect(t.map((x) => [x.name, x.off])).toEqual([['Signature move', true], ['When the player reloads', true]]);
  });
  it('finds the character record that covers an enemy by its words, plural included', () => {
    const chars = [{ id: 'z', name: 'Copperhead', role: 'patrol leader' }, { id: 'a', name: 'Sgt. Tug', role: 'patrol sergeant' }, { id: 'b', name: 'Metro / patrol cop', role: '' }, { id: 'c', name: 'Dock 9 contractors', role: 'grunts' }];
    const find = (id: string) => characterOf(chars.map((c) => ({ ...c, acts: [], facets: {} })) as Parameters<typeof characterOf>[0], id)?.id;
    expect(find('patrol_cop')).toBe('b');
    expect(find('contractor')).toBe('c');
    expect(find('winch')).toBeUndefined();
  });
});
