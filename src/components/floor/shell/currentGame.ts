'use client';

/**
 * Which game the page shows. The address says it (`?g=`); an address without one opens the game that was open last in
 * this browser (`openGame` in `./route`, which also says how an entry without `g` compares with one that has it).
 * Choosing a game rewrites the address in place: it is a switch, not a step Back should undo. Opening a place (a Find
 * result) is a step, also into another game.
 */
import { useSyncExternalStore } from 'react';
import { decodeAt, encodeAt, gameInAddress, withGame, type FloorAt } from '@/lib/floor/url';
import { rememberGame } from './paint';
import { NAV_EVENT, navigate, noteGame, openGame, subscribePlace } from './route';

/** The game's id; `null` when neither the address nor this browser names one; `undefined` on the server's render. */
export const useCurrentGame = (): string | null | undefined => useSyncExternalStore<string | null | undefined>(subscribePlace, openGame, () => undefined);

/** Opens a game: the address names it and this browser remembers it. The place in the address (`at`) is the caller's to move. */
export function chooseGame(gameId: string): void {
  rememberGame(gameId);
  if (gameInAddress(window.location.search) === gameId) return;
  const { pathname, search, hash } = window.location;
  window.history.replaceState(window.history.state, '', `${pathname}${withGame(search, gameId)}${hash}`);
  noteGame();
  window.dispatchEvent(new Event(NAV_EVENT));
}

/** Opens a place, in this game or another, as ONE history entry; the place already open adds none. */
export function openIn(gameId: string, at: FloorAt): void {
  const here = decodeAt(new URLSearchParams(window.location.search).get('at'));
  if (gameId === openGame() && here.ok && encodeAt(here.data) === encodeAt(at)) return;
  navigate(at, 'push', gameId);
  rememberGame(gameId);
}
