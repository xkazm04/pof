'use client';

/**
 * One GET whose answer is shape-checked before a view sees it. It reads on mount and on demand (`reread`: a Retry, or
 * after a submit) and never polls.
 */
import { useCallback, useEffect, useState } from 'react';
import { tryApiFetch } from '@/lib/api-utils';

/** One read's state. `loading` only before the first answer; a re-read keeps showing the last good data. */
export type ApiRead<T> =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ok'; data: T; /** Why the last re-read failed: `data` is from before it. */ stale?: string };

/**
 * GET `url` (null = nothing to read yet) and keep the answer. A failed re-read after a good one keeps the
 * good data on screen rather than blanking the room, and names the reason in `stale` so the room can say the data
 * is old; the first failure is an error with its reason. `guard` is a function of a module, not one made while rendering.
 */
export function useApiRead<T>(url: string | null, guard: (v: unknown) => v is T): { read: ApiRead<T>; reread: () => void } {
  const [state, setState] = useState<{ url: string | null; read: ApiRead<T> }>({ url, read: { kind: 'loading' } });
  const [attempt, setAttempt] = useState(0);
  // A new URL starts from loading (adjust-state-during-render; no effect writes for it).
  if (state.url !== url) setState({ url, read: { kind: 'loading' } });
  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    void tryApiFetch<unknown>(url).then((r) => {
      if (cancelled) return;
      if (r.ok && guard(r.data)) { setState({ url, read: { kind: 'ok', data: r.data } }); return; }
      const message = r.ok ? 'unexpected response shape' : r.error;
      setState((prev) => (prev.url === url && prev.read.kind === 'ok' ? { url, read: { ...prev.read, stale: message } } : { url, read: { kind: 'error', message } }));
    });
    return () => { cancelled = true; };
  }, [url, attempt, guard]);
  return { read: state.url === url ? state.read : { kind: 'loading' }, reread: useCallback(() => setAttempt((n) => n + 1), []) };
}
