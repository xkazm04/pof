'use client';

/**
 * The paid runs of the page (generate for a line, design for a character), kept outside the form that started them:
 * the form goes with a change of line or tab, and a button that came back idle would be pressed, and paid, twice.
 * The server refuses the second one anyway; this is what the owner sees.
 */
import { useCallback, useSyncExternalStore } from 'react';

export interface Run { busy: boolean; msg: { ok: boolean; text: string } | null }

const IDLE: Run = { busy: false, msg: null };
const runs = new Map<string, Run>();
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

function put(key: string, run: Run): void {
  runs.set(key, run);
  listeners.forEach((l) => l());
}

/** `start(work)` does nothing while a run of `key` is on its way. Its result stays until the next one. */
export function useRun(key: string): [Run, (work: () => Promise<NonNullable<Run['msg']>>) => void] {
  const run = useSyncExternalStore(subscribe, () => runs.get(key) ?? IDLE, () => IDLE);
  const start = useCallback((work: () => Promise<NonNullable<Run['msg']>>) => {
    if (runs.get(key)?.busy) return;
    put(key, { busy: true, msg: null });
    void work()
      .catch((e: unknown) => ({ ok: false, text: e instanceof Error ? e.message : String(e) }))
      .then((msg) => put(key, { busy: false, msg }));
  }, [key]);
  return [run, start];
}
