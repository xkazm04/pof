/** What of the answer is on screen: the test run, the way of measuring, and the weapons and enemies in the order asked for. */
import { useMemo } from 'react';
import type { CombatResult, CombatSide, CombatValue, FloorCombat } from '@/lib/floor/model/combat';
import { comparisons, type Compared, type PairChange, type ViewChanges } from './compare';
import { median, order, rank, scaleOf, type Scale } from './model';
import type { Chosen } from './place';
import type { CombatView } from './session';

export interface WeaponRow {
  side: CombatSide;
  values: readonly CombatValue[];
  /** What is different in the test compared with, per enemy; absent when nothing in the grid is. */
  changes?: readonly (PairChange | undefined)[];
}
export interface Shown {
  /** Every test run of the game: a run is named so that it is told from the others. */
  all: readonly CombatResult[];
  result: CombatResult;
  view: CombatResult['views'][number];
  /** The weapons in order, each with its values in the order of `cols`. */
  rows: readonly WeaponRow[];
  cols: readonly CombatSide[];
  scale: Scale;
  /** What each order is against, by name; `null` when by the middle value. */
  againstEnemy: string | null;
  againstWeapon: string | null;
  /** The runs the owner can compare the shown one with, the comparison, and the part of it for the way of measuring shown. */
  others: readonly CombatResult[];
  compared: Compared | 'unknown' | null;
  changes: ViewChanges | null;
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
  const { others, with: compared } = useMemo(() => comparisons(combat.results, result, v.base), [combat, result, v.base]);
  const changes = compared && compared !== 'unknown' ? compared.views.get(view.id) ?? null : null;
  const rows = useMemo(() => {
    const at = new Map((changes?.changes ?? []).map((c) => [`${c.weapon}:${c.enemy}`, c]));
    return down.map((w) => ({ side: result.weapons[w], values: across.map((e) => view.rows[w][e]), ...(at.size ? { changes: across.map((e) => at.get(`${w}:${e}`)) } : {}) }));
  }, [result, view, down, across, changes]);
  const cols = useMemo(() => across.map((e) => result.enemies[e]), [result, across]);
  // Over every way of measuring: a shade means the same seconds from the front and from behind.
  const scale = useMemo(() => scaleOf(result.views.flatMap((x) => x.rows)), [result]);
  return { all: combat.results, result, view, rows, cols, scale, againstEnemy: eKey >= 0 ? result.enemies[eKey].name : null, againstWeapon: wKey >= 0 ? result.weapons[wKey].name : null, others, compared, changes };
}
