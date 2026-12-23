'use client';

/**
 * Which game the page shows. The address says it (`?g=`); an address without one opens the game that was open last in
 * this browser. Choosing a game rewrites the address in place: it is a switch, not a step Back should undo.
 */
import { useSyncExternalStore } from 'react';
import { gameInAddress, withGame } from '@/lib/floor/url';
import { rememberGame, rememberedGame } from './paint';
import { NAV_EVENT, subscribePlace } from './route';

const current = (): string | null => gameInAddress(window.location.search) ?? rememberedGame();

/** The game's id; `null` when neither the address nor this browser names one; `undefined` on the server's render. */
export const useCurrentGame = (): string | null | undefined => useSyncExternalStore<string | null | undefined>(subscribePlace, current, () => undefined);

/** Opens a game: the address names it and this browser remembers it. The place in the address (`at`) is the caller's to move. */
export function chooseGame(gameId: string): void {
  rememberGame(gameId);
  if (gameInAddress(window.location.search) === gameId) return;
  const { pathname, search, hash } = window.location;
  window.history.replaceState(window.history.state, '', `${pathname}${withGame(search, gameId)}${hash}`);
  window.dispatchEvent(new Event(NAV_EVENT));
}
