'use client';

/**
 * The Voice page's address: `/voice?g=<game>&from=<floor place>`, and `cast=<character>` for its Casting page ('' =
 * the character picker). A move between characters pushes one history entry and keeps every other parameter.
 */
import { useSyncExternalStore } from 'react';
import { encodeAt, type FloorAt } from '@/lib/floor/url';

const EVENT = 'pof:voice-nav';

/** The address of a work room, with the place in the Floor Plan it goes back to. */
export function voiceHref(to: { gameId: string; from?: FloorAt; cast?: string }): string {
  const from = to.from ? encodeAt(to.from) : null;
  return `/voice?g=${encodeURIComponent(to.gameId)}${from ? `&from=${from}` : ''}${to.cast === undefined ? '' : `&cast=${encodeURIComponent(to.cast)}`}`;
}

function subscribe(cb: () => void): () => void {
  window.addEventListener('popstate', cb);
  window.addEventListener(EVENT, cb);
  return () => { window.removeEventListener('popstate', cb); window.removeEventListener(EVENT, cb); };
}

function move(cast: string | null): void {
  const url = new URL(window.location.href);
  if (cast === null) url.searchParams.delete('cast'); else url.searchParams.set('cast', cast);
  window.history.pushState({}, '', url);
  window.dispatchEvent(new Event(EVENT));
}

/** The character the Casting page is open on ('' = the picker); null = the Casting page is not open. `first`: what the server read. */
export const useCastParam = (first: string | null): string | null =>
  useSyncExternalStore(subscribe, () => new URLSearchParams(window.location.search).get('cast'), () => first);

/** Open the Casting page for `character` ('' = the picker). */
export const openCasting = (character: string): void => move(character);

/** Leave the Casting page, staying on the Voice page. */
export const closeCasting = (): void => move(null);
