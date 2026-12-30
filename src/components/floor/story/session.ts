/**
 * How the owner left the map (open places, filter, names, scroll, the act on a phone), per game, for this browser session:
 * opening a quest's page and coming back lands where the looking stopped. Never stored; the address carries the quest.
 */
import { useSyncExternalStore } from 'react';
import type { Filter } from './model';

export interface MapView {
  open: ReadonlySet<string>;
  filter: Filter | null;
  top: number;
  left: number;
  /** How far the list beside the board was scrolled. */
  paneTop: number;
  /** Names beside the marks, as the owner set it; absent: the map decides by its size (`namesShown`). */
  names?: boolean;
  /** The act shown on a phone; `undefined` = not chosen yet. `null` = the quests without an act. */
  act?: string | null;
}
export const FRESH: MapView = { open: new Set(), filter: null, top: 0, left: 0, paneTop: 0 };

const views = new Map<string, MapView>();
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };

export const viewOf = (gameId: string): MapView => views.get(gameId) ?? FRESH;
/** `quiet`: a scroll position nobody draws. */
export function changeView(gameId: string, patch: Partial<MapView>, quiet = false): void {
  views.set(gameId, { ...viewOf(gameId), ...patch });
  if (!quiet) for (const cb of listeners) cb();
}
export const useMapView = (gameId: string): MapView => useSyncExternalStore(subscribe, () => viewOf(gameId), () => FRESH);
export const useStoryFilter = (gameId: string): Filter | null => useSyncExternalStore(subscribe, () => viewOf(gameId).filter, () => null);
export const forgetStoryViews = (): void => views.clear();
