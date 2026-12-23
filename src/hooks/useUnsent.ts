'use client';

/**
 * Something the owner typed and has not sent, kept in sessionStorage so that looking at another screen, a reload or a
 * crash does not lose it (a convenience of this tab, never the record). The copy remembers what it was typed over: when
 * the starting value is another one by now (a new default, a changed rule), the new start wins over the old copy.
 * `key = null` keeps nothing. `useHasUnsent` tells which places hold such text, for a control that leads back to it.
 */
import { useCallback, useState, useSyncExternalStore } from 'react';

const PREFIX = 'pof:unsent:';
interface Kept { from: unknown; now: unknown }

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };

function read<T>(key: string | null, start: T): T {
  if (key === null || typeof window === 'undefined') return start;
  try {
    const kept = JSON.parse(window.sessionStorage.getItem(PREFIX + key) ?? 'null') as Kept | null;
    return kept && same(kept.from, start) && typeof kept.now === typeof start && kept.now !== null ? kept.now as T : start;
  } catch {
    return start; // blocked or unreadable storage: the text lives in this screen only
  }
}

function write<T>(key: string | null, start: T, now: T): void {
  if (key === null || typeof window === 'undefined') return;
  try {
    if (same(start, now)) window.sessionStorage.removeItem(PREFIX + key);
    else window.sessionStorage.setItem(PREFIX + key, JSON.stringify({ from: start, now } satisfies Kept));
  } catch { /* blocked or full storage: the text lives in this screen only */ }
  for (const cb of listeners) cb();
}

/** `[value, change, forget]`: like `useState(start)`, but the value outlives the screen until it equals `start` or is forgotten. */
export function useUnsent<T>(key: string | null, start: T): [T, (next: T) => void, () => void] {
  const [held, setHeld] = useState(() => ({ key, start, value: read(key, start) }));
  // Another place under the same component: take that place's text, never carry this one's over.
  const here = held.key === key ? held : { key, start, value: read(key, start) };
  if (here !== held) setHeld(here);
  const from = here.start;
  const change = useCallback((next: T) => { write(key, from, next); setHeld({ key, start: from, value: next }); }, [key, from]);
  const forget = useCallback(() => { write(key, from, from); setHeld({ key, start: from, value: from }); }, [key, from]);
  return [here.value, change, forget];
}

/** Whether a place holds unsent text right now. */
export function useHasUnsent(): (key: string) => boolean {
  const stamp = useSyncExternalStore(subscribe, keys, () => '');
  return useCallback((key: string) => stamp.split('\n').includes(key), [stamp]);
}

function keys(): string {
  try {
    return Object.keys(window.sessionStorage).filter((k) => k.startsWith(PREFIX)).map((k) => k.slice(PREFIX.length)).sort().join('\n');
  } catch {
    return '';
  }
}
