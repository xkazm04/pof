/** What of the answer is on screen: the test run, the way of measuring, and the weapons and enemies in the order asked for. */
import { useMemo } from 'react';
import type { CombatResult, CombatSide, CombatValue, FloorCombat } from '@/lib/floor/model/combat';
import { median, order, rank, scaleOf, type Scale } from './model';
import type { Chosen } from './place';
import type { CombatView } from './session';

export interface WeaponRow { side: CombatSide; values: readonly CombatValue[] }
export interface Shown {
  result: CombatResult;
  view: CombatResult['views'][number];
  /** The weapons in order, each with its values in the order of `cols`. */
  rows: readonly WeaponRow[];
  cols: readonly CombatSide[];
  scale: Scale;
  /** What each order is against, by name; `null` when by the middle value. */
  againstEnemy: string | null;
  againstWeapon: string | null;
}

const indexOf = (sides: readonly CombatSide[], id: string | null) => (id === null ? -1 : sides.findIndex((x) => x.id === id));

export function useCombatShown(combat: FloorCombat, v: CombatView, chosen: Chosen | null): Shown {
  const result = combat.results.find((r) => r.id === v.result) ?? combat.results[0];
  const view = result.views.find((x) => x.id === v.view) ?? result.views[0];
  const enemyAt = indexOf(result.enemies, chosen?.kind === 'enemy' ? chosen.enemy : v.againstEnemy);
  const weaponAt = indexOf(result.weapons, chosen?.kind === 'weapon' ? chosen.weapon : v.againstWeapon);
  const eKey = v.sortWeapons === 'name' ? -1 : enemyAt, wKey = v.sortEnemies === 'name' ? -1 : weaponAt;

  const down = useMemo(() => order(result.weapons.map((x) => x.name), v.sortWeapons, (i) => (eKey >= 0 ? rank(view.rows[i][eKey]) : median(view.rows[i]))),
    [result, view, v.sortWeapons, eKey]);
  const across = useMemo(() => order(result.enemies.map((x) => x.name), v.sortEnemies, (i) => (wKey >= 0 ? rank(view.rows[wKey][i]) : median(view.rows.map((r) => r[i])))),
    [result, view, v.sortEnemies, wKey]);
  const rows = useMemo(() => down.map((w) => ({ side: result.weapons[w], values: across.map((e) => view.rows[w][e]) })), [result, view, down, across]);
  const cols = useMemo(() => across.map((e) => result.enemies[e]), [result, across]);
  const scale = useMemo(() => scaleOf(view.rows), [view]);
  return { result, view, rows, cols, scale, againstEnemy: eKey >= 0 ? result.enemies[eKey].name : null, againstWeapon: wKey >= 0 ? result.weapons[wKey].name : null };
}
