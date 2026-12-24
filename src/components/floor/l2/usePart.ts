'use client';

/**
 * The one part of the record the owner chose, kept in the address (`part=`, see `lib/floor/parts`): a reload and a
 * shared link open with it. Choosing stays one place, so it replaces the entry and Back still leaves the record.
 */
import { useCallback, useSyncExternalStore } from 'react';
import { PART_PARAM, withPart } from '@/lib/floor/url';
import { NAV_EVENT, subscribePlace } from '../shell/route';

const readPart = () => new URLSearchParams(window.location.search).get(PART_PARAM) ?? '';

/** The address's part value (`<type>:<id>`, or `''`) and the way to another, or to none. */
export function usePart(): [string, (value: string | null) => void] {
  const value = useSyncExternalStore(subscribePlace, readPart, () => '');
  const set = useCallback((next: string | null) => {
    if ((next ?? '') === readPart()) return;
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${withPart(window.location.search, next)}${window.location.hash}`);
    window.dispatchEvent(new Event(NAV_EVENT));
  }, []);
  return [value, set];
}
