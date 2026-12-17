'use client';

/**
 * The Floor Plan's live read of one game's project status (`docs/architecture/project-status.md`):
 *  - `GET /api/games/<id>/status` (a 404 is "no status yet", not an error), re-read on demand and on every
 *    `status.changed` frame of `GET .../status/stream?after=<seq>` (one EventSource, reopened after
 *    `UI_TIMEOUTS.streamReconnectDelay` on a drop, then re-read: REST is the truth after a reconnect);
 *  - the page token from `GET .../status/gate`, minted again at half its life;
 *  - `act(body)`: the owner's click, `POST .../status/actions` with `x-poof-gate`. NEVER optimistic: the page changes
 *    only when the re-read snapshot does, and a refusal comes back as a `Result` error for the control to show.
 * Every effect is `useSuspendableEffect`, so a hidden (LRU-suspended) lab holds no stream and no timer.
 * The status library is server-only; this file talks to the routes alone and imports contract TYPES only.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { StatusSnapshot } from '@pof-std/contracts';
import { UI_TIMEOUTS } from '@/lib/constants';
import { useSuspendableEffect } from '@/hooks/useSuspend';
import { err, ok, type Result } from '@/types/result';

/** The header the actions route reads (client-safe twin of `STATUS_GATE_HEADER` in `@/lib/game-status/gate`). */
export const STATUS_GATE_HEADER = 'x-poof-gate';

export const statusUrls = {
  status: (g: string) => `/api/games/${encodeURIComponent(g)}/status`,
  stream: (g: string, after: number) => `/api/games/${encodeURIComponent(g)}/status/stream${after > 0 ? `?after=${after}` : ''}`,
  gate: (g: string) => `/api/games/${encodeURIComponent(g)}/status/gate`,
  actions: (g: string) => `/api/games/${encodeURIComponent(g)}/status/actions`,
};

export type StatusRead =
  | { kind: 'loading' }
  | { kind: 'none'; message: string }
  | { kind: 'error'; message: string }
  /** `stale`: the newest re-read failed; the last good snapshot stays on screen with the reason. */
  | { kind: 'ok'; snap: StatusSnapshot; stale: string | null };

export interface OwnerActionBody {
  kind: 'answer' | 'decide-for-me' | 'move';
  dimension?: string;
  problemId?: string;
  value?: string;
  choice?: string;
}
export interface ActionAck { inboxId: string; snapshotAt: string; supersededId?: string }

export interface GameStatus {
  read: StatusRead;
  /** The live stream is open (false while connecting or reconnecting). */
  live: boolean;
  reread: () => void;
  act: (body: OwnerActionBody) => Promise<Result<ActionAck, string>>;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export function isSnapshot(v: unknown): v is StatusSnapshot {
  return isObj(v) && v.format === 'pof.status-snapshot/3' && typeof v.gameId === 'string' && Array.isArray(v.areas)
    && isObj(v.dimensions) && Array.isArray(v.blockers) && Array.isArray(v.history) && isObj(v.readiness) && isObj(v.inbox);
}

type Fetched = { kind: 'ok'; snap: StatusSnapshot } | { kind: 'none'; message: string } | { kind: 'error'; message: string };

/** One GET, read as the envelope; the HTTP status is kept so a 404 is told apart from a failure. */
export async function fetchStatus(gameId: string): Promise<Fetched> {
  try {
    const res = await fetch(statusUrls.status(gameId), { cache: 'no-store' });
    let json: { success?: boolean; data?: unknown; error?: string } | null = null;
    try { json = await res.json(); } catch { /* an unreadable body is reported below with its HTTP status */ }
    if (json?.success) return isSnapshot(json.data) ? { kind: 'ok', snap: json.data } : { kind: 'error', message: 'unexpected status shape' };
    if (res.status === 404) return { kind: 'none', message: json?.error ?? 'no project status yet' };
    return { kind: 'error', message: json?.error || `Request failed (HTTP ${res.status})` };
  } catch (e) {
    return { kind: 'error', message: e instanceof Error ? e.message : 'Network error' };
  }
}

async function readJson<T>(res: Response): Promise<Result<T, string>> {
  let json: { success?: boolean; data?: T; error?: string } | null = null;
  try { json = await res.json(); } catch { return err(`Request failed (HTTP ${res.status})`); }
  if (json?.success) return ok(json.data as T);
  return err(json?.error || `Request failed (HTTP ${res.status})`);
}

function useStatusGate(gameId: string) {
  const token = useRef<{ token: string; expiresAt: number } | null>(null);
  const failure = useRef<string | null>(null);
  const mint = useCallback(async (): Promise<string | null> => {
    try {
      const r = await readJson<{ token: string; expiresAt: number }>(await fetch(statusUrls.gate(gameId), { cache: 'no-store' }));
      if (r.ok && typeof r.data?.token === 'string') { token.current = r.data; failure.current = null; return r.data.token; }
      failure.current = r.ok ? 'the page token answer had no token' : r.error;
    } catch (e) {
      failure.current = e instanceof Error ? e.message : 'Network error';
    }
    return null;
  }, [gameId]);
  useSuspendableEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const cycle = () => {
      void mint().then(() => {
        if (cancelled) return;
        const life = token.current ? token.current.expiresAt - Date.now() : 0;
        // Half-life refresh; a failed mint retries after the reconnect delay (the click path also mints on demand).
        timer = setTimeout(cycle, life > 0 ? life / 2 : UI_TIMEOUTS.streamReconnectDelay * 30);
      });
    };
    cycle();
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [mint]);
  /** A token that is still good, minting one when there is none. */
  return useCallback(async (): Promise<Result<string, string>> => {
    const t = token.current;
    if (t && t.expiresAt - Date.now() > UI_TIMEOUTS.streamReconnectDelay) return ok(t.token);
    const fresh = await mint();
    return fresh ? ok(fresh) : err(`Human gate: no page token (${failure.current ?? 'unknown reason'}); nothing was sent.`);
  }, [mint]);
}

export function useGameStatus(gameId: string): GameStatus {
  const [state, setState] = useState<{ gameId: string; read: StatusRead }>({ gameId, read: { kind: 'loading' } });
  if (state.gameId !== gameId) setState({ gameId, read: { kind: 'loading' } });
  const [nonce, setNonce] = useState(0);
  const reread = useCallback(() => setNonce((n) => n + 1), []);
  const [live, setLive] = useState(false);
  const lastSeq = useRef(0);
  const onChange = useRef(reread);
  useEffect(() => { onChange.current = reread; });

  useSuspendableEffect(() => {
    let cancelled = false;
    void fetchStatus(gameId).then((f) => {
      if (cancelled) return;
      setState((prev) => {
        const keep = prev.gameId === gameId && prev.read.kind === 'ok' ? prev.read : null;
        if (f.kind === 'error' && keep) return { gameId, read: { ...keep, stale: f.message } };
        return { gameId, read: f.kind === 'ok' ? { kind: 'ok', snap: f.snap, stale: null } : f };
      });
    });
    return () => { cancelled = true; };
  }, [gameId, nonce]);

  // The stream opens even before the game has a status: the agent's first write (onboarding) turns the empty state
  // into the plan.
  useSuspendableEffect(() => {
    if (typeof EventSource === 'undefined') return;
    let es: EventSource | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let closed = false;
    const open = () => {
      es = new EventSource(statusUrls.stream(gameId, lastSeq.current));
      es.onopen = () => setLive(true);
      es.onmessage = (m: MessageEvent) => {
        let ev: { type?: string; seq?: number } | null = null;
        try { ev = JSON.parse(String(m.data)); } catch { return; }
        if (ev?.type !== 'status.changed') return;
        if (typeof ev.seq === 'number') lastSeq.current = Math.max(lastSeq.current, ev.seq);
        onChange.current();
      };
      es.onerror = () => {
        es?.close();
        es = null;
        if (closed) return;
        setLive(false);
        timer = setTimeout(() => { timer = null; if (closed) return; open(); onChange.current(); }, UI_TIMEOUTS.streamReconnectDelay);
      };
    };
    open();
    return () => { closed = true; if (timer) clearTimeout(timer); es?.close(); setLive(false); };
  }, [gameId]);

  const gate = useStatusGate(gameId);
  const act = useCallback(async (body: OwnerActionBody): Promise<Result<ActionAck, string>> => {
    const t = await gate();
    if (!t.ok) return t;
    try {
      const r = await readJson<ActionAck>(await fetch(statusUrls.actions(gameId), {
        method: 'POST', headers: { 'Content-Type': 'application/json', [STATUS_GATE_HEADER]: t.data }, body: JSON.stringify(body),
      }));
      if (r.ok) reread();
      return r;
    } catch (e) {
      return err(e instanceof Error ? e.message : 'Network error');
    }
  }, [gameId, gate, reread]);

  return { read: state.gameId === gameId ? state.read : { kind: 'loading' }, live, reread, act };
}

/**
 * One control group's click state: which control is sending, and the refusal of the last one (with a retry that sends
 * the same body again). Nothing on screen changes until the snapshot does.
 */
export function useActionRunner(act: GameStatus['act']) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; key: string; body: OwnerActionBody } | null>(null);
  const run = useCallback(async (key: string, body: OwnerActionBody): Promise<boolean> => {
    setBusy(key);
    setError(null);
    const r = await act(body);
    setBusy(null);
    if (!r.ok) setError({ message: r.error, key, body });
    return r.ok;
  }, [act]);
  const retry = useCallback(() => { if (error) void run(error.key, error.body); }, [error, run]);
  return { busy, error, run, retry, dismiss: useCallback(() => setError(null), []) };
}
export type ActionRunner = ReturnType<typeof useActionRunner>;
