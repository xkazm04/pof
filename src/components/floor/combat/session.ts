/**
 * How the owner left the Combat lab (test, way of measuring, orders, scroll), per game, for this browser session.
 * Never stored; the address carries the chosen thing.
 */
import { useSyncExternalStore } from 'react';
import type { SortBy } from './model';

export interface CombatView {
  /** The test run shown; `null` = the newest. */
  result: string | null;
  /** The way of measuring; `null` = the first. */
  view: string | null;
  sortWeapons: SortBy;
  sortEnemies: SortBy;
  /** The enemy the weapons are ordered against, and the weapon the enemies are; `null` = by the middle value. */
  againstEnemy: string | null;
  againstWeapon: string | null;
  /** A phone: whether the first list is of enemies or of weapons. */
  by: 'enemy' | 'weapon';
  top: number;
  left: number;
}
export const FRESH: CombatView = { result: null, view: null, sortWeapons: 'name', sortEnemies: 'name', againstEnemy: null, againstWeapon: null, by: 'enemy', top: 0, left: 0 };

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
