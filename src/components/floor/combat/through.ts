/** The lists of the pane as something to go through: which one the chosen pair stands in, where, and which pair comes next. Pure. */
import { alivePairs } from './model';
import type { Chosen } from './place';
import type { Shown } from './useCombatShown';

export type ListName = 'different' | 'alive';
export interface Through { list: ListName; pairs: readonly { weapon: number; enemy: number }[]; /** -1: the chosen pair is not in it. */ at: number }

/** `last`: the list the owner went through last; it is asked first, since a pair can stand in both. `null`: both are empty. */
export function throughOf({ result, view, changes }: Shown, chosen: Chosen | null, last: ListName | null): Through | null {
  const lists: [ListName, Through['pairs']][] = [['different', changes?.changes ?? []], ['alive', alivePairs(view.rows)]];
  if (last === 'alive') lists.reverse();
  const all = lists.filter(([, pairs]) => pairs.length)
    .map(([list, pairs]): Through => ({ list, pairs, at: chosen?.kind === 'pair' ? pairs.findIndex((p) => result.weapons[p.weapon].id === chosen.weapon && result.enemies[p.enemy].id === chosen.enemy) : -1 }));
  return all.find((t) => t.at >= 0) ?? all[0] ?? null;
}

/** The place `dir` steps from `from` (-1: not begun), round and round. */
export const stepFrom = (from: number, dir: 1 | -1, length: number): number => (from < 0 ? (dir > 0 ? 0 : length - 1) : (from + dir + length) % length);
