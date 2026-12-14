'use client';

import type { RoomId } from '@/lib/games/rooms';
import { labUrl } from '@/lib/shell/labRoute';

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
export function cockpitHref(room: RoomId | null, cast?: string): string {
  return labUrl(window.location.href, { view: 'cockpit', room, ...(cast === undefined ? {} : { cast }) });
}
