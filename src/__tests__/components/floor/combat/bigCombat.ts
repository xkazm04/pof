/** An invented combat test of any size for the Combat lab's tests: the same for the same size. 18 x 12 is a real game today, 100 x 100 must still hold. */
import type { CombatValue, FloorCombat } from '@/lib/floor/model/combat';

const WEAPONS = ['Pistol', 'Shotgun', 'Rail rifle', 'Flamethrower', 'Katana', 'Mortar', 'Nail gun', 'Claw', 'Arc lance', 'Fire bottle'];
const ENEMIES = ['Watchman', 'Shield guard', 'Welder', 'Drone', 'Sergeant', 'Crusher', 'Turret', 'Hound', 'Sniper', 'Foreman'];
const name = (list: readonly string[], i: number) => `${list[i % list.length]}${i >= list.length ? ` ${Math.floor(i / list.length) + 1}` : ''}`;

export function bigCombat(weapons: number, enemies: number, gameId = 'smoke-run'): FloorCombat {
  let a = 20261224 + weapons * 1000 + enemies;
  const next = () => { a = (Math.imul(a, 1103515245) + 12345) & 0x7fffffff; return a / 0x7fffffff; };
  const value = (): CombatValue => { const r = next(); return r < 0.04 ? 'alive' : r < 0.06 ? null : Math.round(next() ** 3 * 29000) / 1000; };
  const grid = () => Array.from({ length: weapons }, () => Array.from({ length: enemies }, value));
  const front = grid(), rear = front.map((row) => row.map((v) => (typeof v === 'number' && next() < 0.3 ? Math.round(v * 500) / 1000 : v)));
  const side = (list: readonly string[], room: string) => (_: unknown, i: number) => {
    const id = `${room}-${i}`, n = name(list, i);
    return { id, name: n, page: { room, kind: 'record', key: id }, tell: { room, id, name: n } };
  };
  return {
    gameId,
    results: [{
      id: 'matrix', title: 'Every weapon against every enemy', file: 'evidence/matrix.json', ranAt: { iso: '2026-12-01T20:00:00.000Z', from: 'file' }, limit: 30,
      runs: { least: 5, most: 5 }, middle: 'median', weapons: Array.from({ length: weapons }, side(WEAPONS, 'weapons')), enemies: Array.from({ length: enemies }, side(ENEMIES, 'enemies')),
      views: [{ id: 'front', label: 'From the front', rows: front }, { id: 'rear', label: 'From behind', rows: rear }],
      older: ['The enemy table changed on 13 December 2026, after this test.'], unmeasured: { weapons: [], enemies: ['Night warden'] }, by: 'agent',
    }],
    sessions: [{ id: 'range', title: 'Shooting range', file: 'evidence/range.json', ranAt: null, facts: [{ label: 'Shots that hit', value: '41%' }] }],
    arena: [{ name: 'Shooting range', facts: [{ label: 'Places to spawn', value: '6' }] }],
    notes: [],
  };
}
