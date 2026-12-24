'use client';

/**
 * Text the owner typed and has not sent, one entry per field, kept in sessionStorage so a change of line or tab, a
 * refused write and a reload of the tab keep it. It goes only when the server took exactly what is there. Bounded:
 * each text is cut at `KEPT_CHARS`, and past `KEPT_ENTRIES` the field typed in longest ago is dropped.
 */
import { useCallback, useSyncExternalStore } from 'react';

const STORE = 'pof:kept-text';
export const KEPT_CHARS = 4000;
export const KEPT_ENTRIES = 60;

const listeners = new Set<() => void>();
/** Used only while the browser refuses storage: the text then lives as long as the page. */
let memory: string | null = null;

function all(): Record<string, string> {
  try {
    let raw: string | null;
    try { raw = memory ?? sessionStorage.getItem(STORE); } catch { raw = memory; }
    const v: unknown = JSON.parse(raw ?? '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, string> : {};
  } catch {
    return {};
  }
}

export const readKeptText = (key: string): string => {
  const v = all()[key];
  return typeof v === 'string' ? v : '';
};

export function setKeptText(key: string, value: string): void {
  const map = all();
  delete map[key]; // written again at the end: the order of the entries is how recently each was typed in
  if (value) map[key] = value.slice(0, KEPT_CHARS);
  const keys = Object.keys(map);
  for (const old of keys.slice(0, Math.max(0, keys.length - KEPT_ENTRIES))) delete map[old];
  const next = JSON.stringify(map);
  try { sessionStorage.setItem(STORE, next); memory = null; } catch { memory = next; }
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** `clearSent(sent)` after the server took `sent`: text typed since is not that text, and stays. */
export function useKeptText(key: string): [string, (v: string) => void, (sent: string) => void] {
  const value = useSyncExternalStore(subscribe, () => readKeptText(key), () => '');
  const set = useCallback((v: string) => setKeptText(key, v), [key]);
  const clearSent = useCallback((sent: string) => { if (readKeptText(key) === sent) setKeptText(key, ''); }, [key]);
  return [value, set, clearSent];
}
