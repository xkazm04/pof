'use client';

/**
 * The owner's unsent answers for one page (a night, an art round), kept in sessionStorage until they are sent, so
 * another tab, night or round does not lose them (a per-viewer convenience, never the record; the casting round
 * does the same in `voice/castingDraft.ts`). Only what differs from the recorded answers is kept, so an answer recorded
 * elsewhere meanwhile is not covered by an old copy of it.
 */
import { useCallback, useEffect, useState } from 'react';

type Entries = Record<string, object>;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const same = (a: object | undefined, b: object | undefined) => JSON.stringify(a) === JSON.stringify(b);

function read(key: string): Entries {
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    return isObj(v) ? Object.fromEntries(Object.entries(v).filter(([, a]) => isObj(a))) as Entries : {};
  } catch {
    return {}; // unreadable or blocked storage: start from the record
  }
}

function write(key: string, entries: Entries): void {
  try {
    if (Object.keys(entries).length) sessionStorage.setItem(key, JSON.stringify(entries));
    else sessionStorage.removeItem(key);
  } catch { /* storage unavailable: the draft lives in memory only */ }
}

/**
 * `recorded` is the draft the record alone gives; `blank` is an empty answer (a stored one is laid over it).
 * `sent(keys)` drops the answers a submit carried; anything else typed stays for the next one.
 */
export function useUnsentDraft<A extends object>(key: string, recorded: Record<string, A>, blank: A) {
  const [draft, setDraft] = useState<Record<string, A>>(() => {
    const kept = Object.entries(read(key)).map(([id, a]) => [id, { ...blank, ...a }] as const);
    return { ...recorded, ...Object.fromEntries(kept) };
  });
  const unsent = useCallback(
    (d: Record<string, A>) => Object.fromEntries(Object.entries(d).filter(([id, a]) => !same(a, recorded[id]))),
    [recorded],
  );
  useEffect(() => { write(key, unsent(draft)); }, [key, draft, unsent]);
  const sent = useCallback((ids: readonly string[]) => {
    const rest = unsent(draft);
    for (const id of ids) delete rest[id];
    write(key, rest);
  }, [key, draft, unsent]);
  return { draft, setDraft, sent };
}
