'use client';

/**
 * Moving the lab from a Studio card — always the owner's click, never automatic (design decision: `navigate` is a
 * link card). A move PUSHES a history entry and fires `popstate`, the event the lab's own address sync and the
 * Cockpit's `room` param already listen to, so Back returns to the Studio exactly like any other lab move.
 */

/** A same-origin lab address: a path starting with one `/` (no scheme, no `//host`, no backslash). */
export function isLabHref(href: unknown): href is string {
  return typeof href === 'string' && href.startsWith('/') && !href.startsWith('//') && !href.includes('\\') && !/^\/[a-z]+:/i.test(href);
}

export function goInLab(href: string): void {
  window.history.pushState({}, '', href);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

/** The current address moved to the Cockpit (`v=cockpit`), on `room` (and the Voice room's `cast`). */
export function cockpitHref(room: string | null, cast?: string): string {
  const url = new URL(window.location.href);
  url.searchParams.set('legacy', '0');
  url.searchParams.set('v', 'cockpit');
  url.searchParams.delete('t');
  if (room) url.searchParams.set('room', room);
  else url.searchParams.delete('room');
  if (cast !== undefined) url.searchParams.set('cast', cast);
  else url.searchParams.delete('cast');
  return `${url.pathname}${url.search}${url.hash}`;
}
