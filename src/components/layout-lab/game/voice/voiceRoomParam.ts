'use client';

/** One history entry per room move. The lab codec owns every query parameter. */
import { useMemo, useSyncExternalStore } from 'react';
import type { RoomId } from '@/lib/games/rooms';
import { labUrl, parseRoomAddress, type SheetAddress } from '@/lib/shell/labRoute';

export type { SheetAddress };

const EVENT = 'pof:room-change';

function subscribe(cb: () => void): () => void {
  window.addEventListener('popstate', cb);
  window.addEventListener(EVENT, cb);
  return () => {
    window.removeEventListener('popstate', cb);
    window.removeEventListener(EVENT, cb);
  };
}

const snapshot = () => window.location.search;
const currentHref = () => typeof window === 'undefined' ? 'http://pof.local/' : window.location.href;

function useRoomAddress() {
  const search = useSyncExternalStore(subscribe, snapshot, () => '');
  return useMemo(() => parseRoomAddress(new URLSearchParams(search)), [search]);
}

export function useRoomParam(): RoomId | null {
  return useRoomAddress().room ?? null;
}

function push(href: string): void {
  window.history.pushState({}, '', href);
  window.dispatchEvent(new Event(EVENT));
}

export function roomHref(room: RoomId | null): string {
  const href = currentHref();
  const current = parseRoomAddress(new URL(href).searchParams);
  return labUrl(href, { view: 'cockpit', room, ...(room === 'voice' && current.room === room ? current : {}) });
}

export function openRoom(room: RoomId | null): void {
  push(roomHref(room));
}

/** `?cast=<character>` — the Casting page of the Voice room ('' = the character picker); null = not open. */
export function useCastParam(): string | null {
  return useRoomAddress().cast ?? null;
}

/** Open the Casting page for `character` ('' = the picker); pushes a history entry. */
export function openCasting(character: string): void {
  push(labUrl(currentHref(), { view: 'cockpit', room: 'voice', cast: character }));
}

/** Leave the Casting page (drop `cast`), staying in the Voice room. */
export function closeCasting(): void {
  push(labUrl(currentHref(), { view: 'cockpit', room: 'voice' }));
}

export function useSheetAddress(): SheetAddress {
  const { group, character, sheet } = useRoomAddress();
  return useMemo(() => ({
    ...(group ? { group } : {}), ...(character ? { character } : {}), ...(sheet ? { sheet } : {}),
  }), [group, character, sheet]);
}

export function sheetHref(address: SheetAddress): string {
  return labUrl(currentHref(), { ...address, view: 'cockpit', room: 'cast' });
}

export function openSheet(address: SheetAddress): void {
  push(sheetHref(address));
}
