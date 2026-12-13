'use client';

/**
 * The selected thread, live: REST reads (thread + transcript, board) folded with the thread's SSE stream.
 *
 * `useStudioStream` opens ONE EventSource on `studioUrls.stream(gameId, slug, lastSeq)` inside
 * `useSuspendableEffect` — a hidden lab closes it and reopens with `after=<lastSeq>` on return. An error closes the
 * source and reopens it after `UI_TIMEOUTS.streamReconnectDelay`, then re-reads REST (the REST reads are the truth
 * after a reconnect). Events are deduped by `seq` in `applyStudioEvent`. The stream's frames are plain `data:` lines
 * (`StudioEvent` JSON); named `event:` frames are accepted too, so either server spelling reaches the reducer.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { tryApiFetch } from '@/lib/api-utils';
import { UI_TIMEOUTS } from '@/lib/constants';
import { useSuspendableEffect } from '@/hooks/useSuspend';
import { studioUrls, type StudioEvent } from '@/lib/studio/studioTypes';
import { threadReadOf } from './studioData';
import { EMPTY_SESSION, applyRestRead, applyStudioEvent, type StudioSession } from './studioSession';

const EVENT_NAMES = ['message', 'thread', 'delta', 'tool', 'board', 'refused', 'heartbeat'] as const;

function parseEvent(raw: unknown): StudioEvent | null {
  if (typeof raw !== 'string') return null;
  try {
    const v = JSON.parse(raw) as Partial<StudioEvent>;
    return v && typeof v === 'object' && typeof v.seq === 'number' && typeof v.type === 'string' ? (v as StudioEvent) : null;
  } catch {
    return null;
  }
}

/** Stream state for one thread: `connected` is false while (re)connecting. */
export function useStudioStream(gameId: string, slug: string | null, onEvent: (ev: StudioEvent) => void, onReconnect: () => void,
  lastSeq: () => number): { connected: boolean } {
  const [connected, setConnected] = useState(false);
  const handlers = useRef({ onEvent, onReconnect, lastSeq });
  useEffect(() => { handlers.current = { onEvent, onReconnect, lastSeq }; });
  useSuspendableEffect(() => {
    if (!slug || typeof EventSource === 'undefined') return;
    let es: EventSource | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let closed = false;
    const open = () => {
      es = new EventSource(studioUrls.stream(gameId, slug, handlers.current.lastSeq()));
      const take = (m: MessageEvent) => { const ev = parseEvent(m.data); if (ev) handlers.current.onEvent(ev); };
      for (const name of EVENT_NAMES) es.addEventListener(name, take as EventListener);
      es.onopen = () => setConnected(true);
      es.onerror = () => {
        es?.close();
        es = null;
        if (closed) return;
        setConnected(false);
        timer = setTimeout(() => { timer = null; if (closed) return; open(); handlers.current.onReconnect(); }, UI_TIMEOUTS.streamReconnectDelay);
      };
    };
    open();
    return () => { closed = true; if (timer) clearTimeout(timer); es?.close(); setConnected(false); };
  }, [gameId, slug]);
  return { connected };
}

/** Thread + transcript + board + live turn for `slug` (null = no thread selected). */
export function useStudioSession(gameId: string, slug: string | null): {
  session: StudioSession; error: string | null; connected: boolean; reread: () => void;
} {
  const key = slug ? `${gameId}/${slug}` : null;
  const [state, setState] = useState<{ key: string | null; session: StudioSession; error: string | null }>({ key, session: EMPTY_SESSION, error: null });
  if (state.key !== key) setState({ key, session: EMPTY_SESSION, error: null });
  // The newest applied seq per thread (read only in callbacks: the stream URL's `after`).
  const seqs = useRef(new Map<string, number>());
  const [nonce, setNonce] = useState(0);
  const reread = useCallback(() => setNonce((n) => n + 1), []);

  useSuspendableEffect(() => {
    if (!slug) return;
    let cancelled = false;
    void tryApiFetch<unknown>(studioUrls.thread(gameId, slug)).then((tr) => {
      if (cancelled) return;
      const read = tr.ok ? threadReadOf(tr.data) : null;
      if (!read) {
        setState((p) => (p.key === key ? { ...p, error: tr.ok ? 'unexpected thread shape' : tr.error } : p));
        return;
      }
      setState((p) => (p.key === key ? { key, session: applyRestRead(p.session, read), error: null } : p));
    });
    return () => { cancelled = true; };
  }, [gameId, slug, nonce]);

  const onEvent = useCallback((ev: StudioEvent) => {
    if (!key) return;
    const seen = seqs.current.get(key) ?? 0;
    if (ev.type === 'heartbeat' && ev.seq < seen) {
      // The server restarted: follow its new numbering, and take the thread's state from REST.
      seqs.current.set(key, ev.seq);
      reread();
    } else if (ev.type !== 'heartbeat' && ev.seq > seen) seqs.current.set(key, ev.seq);
    setState((p) => (p.key === key ? { ...p, session: applyStudioEvent(p.session, ev) } : p));
  }, [key, reread]);
  const { connected } = useStudioStream(gameId, slug, onEvent, reread, () => (key ? seqs.current.get(key) ?? 0 : 0));

  return { session: state.key === key ? state.session : EMPTY_SESSION, error: state.key === key ? state.error : null, connected, reread };
}
