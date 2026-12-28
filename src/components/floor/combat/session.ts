/**
 * How the owner left the Combat lab (test, way of measuring, orders, scroll, lists opened in full), per game, for this browser session.
 * Never stored; the address carries the chosen thing.
 */
import { useSyncExternalStore } from 'react';
import type { SortBy } from './model';
import type { ListName } from './through';

export interface CombatView {
  /** The test run shown; `null` = the newest. */
  result: string | null;
  /** The way of measuring; `null` = the first. */
  view: string | null;
  /** The test run this one is compared with, by its id; `null` = the one before it, '' = none. */
  base: string | null;
  sortWeapons: SortBy;
  sortEnemies: SortBy;
  /** The enemy the weapons are ordered against, and the weapon the enemies are; `null` = by the middle value. */
  againstEnemy: string | null;
  againstWeapon: string | null;
  /** A phone: whether the first list is of enemies or of weapons. */
  by: 'enemy' | 'weapon';
  /** The scroll of the grid. */
  top: number;
  left: number;
  /** How far down the pane was read (on a phone the page), by what was chosen in it; '' = nothing. */
  tops: Readonly<Record<string, number>>;
  /** The list of the pane the owner went through last, and the place in it. */
  through: { list: ListName; at: number } | null;
  /** The lists of the pane shown in full. */
  full: Readonly<Record<string, boolean>>;
}
export const FRESH: CombatView = { result: null, view: null, base: null, sortWeapons: 'name', sortEnemies: 'name', againstEnemy: null, againstWeapon: null, by: 'enemy', top: 0, left: 0, tops: {}, through: null, full: {} };

const views = new Map<string, CombatView>();
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };

export const viewOf = (gameId: string): CombatView => views.get(gameId) ?? FRESH;
/** `quiet`: a scroll position nobody draws. */
export function changeView(gameId: string, patch: Partial<CombatView>, quiet = false): void {
  views.set(gameId, { ...viewOf(gameId), ...patch });
  if (!quiet) for (const cb of listeners) cb();
}
export const useCombatView = (gameId: string): CombatView => useSyncExternalStore(subscribe, () => viewOf(gameId), () => FRESH);
export const forgetCombatViews = (): void => views.clear();
