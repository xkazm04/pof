'use client';

/**
 * The Floor Plan's ONE history model (Q0 risk 2): the address's `at` is the truth for which layer shows, read through
 * `@/lib/floor/url` (never parsed here). Opening a deeper layer PUSHES one entry; Esc and the browser's Back both walk
 * back one layer: Back pops the entry; Esc pops it when this session pushed it, else REPLACES it with the parent layer
 * (a deep link arrival has nothing of ours to pop). Going sideways to another room by a click pushes too, so Back returns to
 * the room before; `[` and `]` replace, being one place however many steps they take. Every other parameter of the address is kept.
 *
 * A way back of the page's own (Esc, the header, a button that names a place above) never changes the game: it pops only
 * onto an entry of the game that is open, else it replaces this entry. The browser's Back goes wherever the owner was.
 * An opened record therefore has Esc one step back (to the record or place it was opened from) within its game.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { PART_PARAM, STEP_PARAM, decodeAt, encodeAt, gameInAddress, withGame, type FloorAt } from '@/lib/floor/url';
import { withoutPlace } from '../rooms/model/listUrl';
import { keepList, withList } from './listMemory';
import { rememberedGame } from './paint';

export const NAV_EVENT = 'pof:floor-nav';
const DEPTH = 'floorDepth';
/** The place the entry was pushed from (`''` = the plan), so a named way back knows whether Back leads there. */
const FROM = 'floorFrom';
/** The game of that entry. */
const FROM_GAME = 'floorFromGame';

/**
 * The open game: the address names it, else it is the one this browser had open last. An entry without `g` therefore
 * belongs to whichever game is open: popping onto it can not change the game, and it compares equal to any.
 */
export const openGame = (): string | null => gameInAddress(window.location.search) ?? rememberedGame();

/**
 * Each entry's game by depth, as last written. `FROM_GAME` is what was true at the push; a switch made later on the
 * entry below (Back, switch, Forward) is known only here. After a reload `FROM_GAME` answers.
 */
const gameAt = new Map<number, string | null>();
/** Notes the current entry's game; call after rewriting it. */
export const noteGame = (): void => { gameAt.set(depth(), gameInAddress(window.location.search)); };

/** Calls back when the address changes: Back, Forward, or a move of our own. */
export function subscribePlace(cb: () => void): () => void {
  window.addEventListener('popstate', cb);
  window.addEventListener(NAV_EVENT, cb);
  return () => { window.removeEventListener('popstate', cb); window.removeEventListener(NAV_EVENT, cb); };
}
const readAt = () => new URLSearchParams(window.location.search).get('at') ?? '';

/** The layer the address names (`plan` for none or for an `at` that does not parse). */
export function useFloorAt(): FloorAt {
  const raw = useSyncExternalStore(subscribePlace, readAt, () => '');
  return useMemo(() => {
    const r = decodeAt(raw || null);
    return r.ok ? r.data : { layer: 'plan' };
  }, [raw]);
}

/**
 * The address arrived naming a place that can not be read: it is rewritten to the plan (which is what shows), and the
 * page says so until the owner moves.
 */
export function useUnreadPlace(): boolean {
  const [said, setSaid] = useState(() => typeof window !== 'undefined' && !decodeAt(readAt() || null).ok);
  useEffect(() => {
    const clean = (): boolean => {
      if (decodeAt(readAt() || null).ok) return false;
      window.history.replaceState(window.history.state, '', hrefWithAt({ layer: 'plan' }));
      return true;
    };
    clean();
    return subscribePlace(() => setSaid(clean()));
  }, []);
  return said;
}

/** The current address with `at` set (or removed for the plan); `/` and `:` stay readable. A step and a part belong to the record left behind. */
export function hrefWithAt(at: FloorAt, href = window.location.href): string {
  const url = new URL(href);
  url.searchParams.delete('at');
  url.searchParams.delete(STEP_PARAM);
  url.searchParams.delete(PART_PARAM);
  const enc = encodeAt(at);
  const rest = url.searchParams.toString();
  const query = [rest, enc === null ? '' : `at=${enc}`].filter(Boolean).join('&');
  return `${url.pathname}${query ? `?${query}` : ''}${url.hash}`;
}

const depth = (): number => {
  const st: unknown = window.history.state;
  if (st && typeof st === 'object' && DEPTH in st) {
    const d = (st as Record<string, unknown>)[DEPTH];
    return typeof d === 'number' ? d : 0;
  }
  return 0;
};

const roomOf = (at: FloorAt): string | null => (at.layer === 'room' || at.layer === 'item' ? at.room : null);

const stateNow = (): Record<string, unknown> => {
  const st: unknown = window.history.state;
  return st && typeof st === 'object' ? (st as Record<string, unknown>) : {};
};

/** `game` opens the place in another game, in the same one write (`currentGame.openIn`). */
export function navigate(at: FloorAt, mode: 'push' | 'replace' = 'push', game?: string): void {
  const open = openGame(), moved = !!game && game !== open;
  const from = readAt(), was = decodeAt(from || null), room = roomOf(at), left = was.ok ? roomOf(was.data) : null;
  // An entry left for another game must keep naming its own, or Back would show it in the new one.
  if (moved && open && !gameInAddress(window.location.search)) window.history.replaceState(window.history.state, '', `${window.location.pathname}${withGame(window.location.search, open)}${window.location.hash}`);
  noteGame();
  const fromGame = gameInAddress(window.location.search);
  let href = hrefWithAt(at);
  let prev: unknown = window.history.state;
  if (moved || left !== room) {
    // Another room: the one left behind keeps its list for later, the one entered gets back its own.
    if (left) keepList(window.location.search, left);
    const url = new URL(window.location.href);
    if (moved) url.search = withGame(url.search, game);
    url.search = withList(url.search, room);
    href = hrefWithAt(at, url.href);
    prev = withoutPlace(prev);
  }
  const base = prev && typeof prev === 'object' ? { ...(prev as Record<string, unknown>) } : {};
  if (mode === 'push') window.history.pushState({ ...base, [DEPTH]: depth() + 1, [FROM]: from, [FROM_GAME]: fromGame }, '', href);
  else window.history.replaceState({ ...base, [DEPTH]: depth() }, '', href);
  noteGame();
  window.dispatchEvent(new Event(NAV_EVENT));
}

/** The `at` of the entry a way back may pop to; `null` when there is none of ours, or it is another game's. */
export function backTarget(): string | null {
  const d = depth();
  if (d <= 0) return null;
  const game = gameAt.has(d - 1) ? gameAt.get(d - 1) : (stateNow()[FROM_GAME] as string | null | undefined);
  if (game && game !== openGame()) return null;
  const from = stateNow()[FROM];
  return typeof from === 'string' ? from : '';
}

/** Whether one step back from a full record leads to its room (or a selection there), not to another record or place. */
export function backsOntoRoom(room: string): boolean {
  const target = backTarget(), from = target === null ? null : decodeAt(target);
  if (!from) return true;
  return from.ok && roomOf(from.data) === room && !(from.data.layer === 'item' && from.data.key.endsWith('/record'));
}

/** One step back: pop our own entry, or (a deep-link arrival, another game below) replace it with the parent layer. */
export function navigateBack(parent: FloorAt): void {
  if (backTarget() !== null) window.history.back();
  else navigate(parent, 'replace');
}

/**
 * To a NAMED place above the open one (a button that carries the room's name): Back when the entry before this one is
 * that place in this game, else this entry becomes it. After a link from one record to another, Back leads to the first record;
 * the button still leads to the room it names.
 */
export function navigateUp(to: FloorAt): void {
  if (backTarget() === (encodeAt(to) ?? '')) window.history.back();
  else navigate(to, 'replace');
}

/** The layer above a place: item -> room -> plan; the Hall -> plan. */
export function parentOf(at: FloorAt): FloorAt {
  if (at.layer === 'item') return { layer: 'room', room: at.room };
  return { layer: 'plan' };
}
