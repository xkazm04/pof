'use client';

/**
 * The Cockpit's reads and writes (spark game-cockpit, 2026-12-13). Every URL is relative and every read goes
 * through `tryApiFetch` (the `{ success, data | error }` envelope). Reads happen on mount and on demand
 * (`reread` — a Retry, or after a submit); nothing here polls, so there is no timer to suspend. The effect is
 * still `useSuspendableEffect`, so a hidden lab does not start a read.
 *
 * Wire shapes are the committed contract (`@/lib/games/nights/nightTypes`, `art/artTypes`, `whereTypes`);
 * each read is shape-checked before it reaches a view, and a wrong shape is an error that names itself.
 */
import { useCallback, useState } from 'react';
import { tryApiFetch } from '@/lib/api-utils';
import { useSuspendableEffect } from '@/hooks/useSuspend';
import type { Result } from '@/types/result';
import type { WhereItStands } from '@/lib/games/whereTypes';
import type { NightPage, NightVerdictsSubmit, NightsList } from '@/lib/games/nights/nightTypes';
import type { ArtBoard, ArtRound, ArtVerdictsSubmit } from '@/lib/games/art/artTypes';
import { VOICE_GATE_HEADER } from '../voice/voiceGateClient';

const game = (gameId: string) => `/api/games/${encodeURIComponent(gameId)}`;

export const cockpitUrls = {
  where: (gameId: string) => `${game(gameId)}/where`,
  nights: (gameId: string) => `${game(gameId)}/nights`,
  night: (gameId: string, night: string) => `${game(gameId)}/nights/${encodeURIComponent(night)}`,
  nightVerdicts: (gameId: string, night: string) => `${game(gameId)}/nights/${encodeURIComponent(night)}/verdicts`,
  art: (gameId: string) => `${game(gameId)}/art`,
  artRound: (gameId: string, round: string) => `${game(gameId)}/art?round=${encodeURIComponent(round)}`,
};

/** One read's state. `loading` only before the first answer; a re-read keeps showing the last good data. */
export type ApiRead<T> =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ok'; data: T; /** Why the last re-read failed: `data` is from before it. */ stale?: string };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';

export function isWhere(v: unknown): v is WhereItStands {
  return isObj(v) && typeof v.gameId === 'string' && Array.isArray(v.problems);
}
export function isNightsList(v: unknown): v is NightsList {
  return isObj(v) && typeof v.configured === 'boolean' && Array.isArray(v.nights);
}
export function isNightPage(v: unknown): v is NightPage {
  return isObj(v) && typeof v.night === 'string' && Array.isArray(v.lanes) && Array.isArray(v.sharedCalls)
    && Array.isArray(v.howToPlay) && Array.isArray(v.problems);
}
export function isArtBoard(v: unknown): v is ArtBoard {
  return isObj(v) && typeof v.configured === 'boolean' && Array.isArray(v.rounds) && Array.isArray(v.problems);
}
export function isArtRound(v: unknown): v is ArtRound {
  return isObj(v) && typeof v.round === 'string' && Array.isArray(v.images) && Array.isArray(v.problems);
}

/**
 * GET `url` (null = nothing to read yet) and keep the answer. A failed re-read after a good one keeps the
 * good data on screen rather than blanking the room, and names the reason in `stale` so the room can say the data
 * is old; the first failure is an error with its reason.
 */
export function useApiRead<T>(url: string | null, guard: (v: unknown) => v is T): { read: ApiRead<T>; reread: () => void } {
  const [state, setState] = useState<{ url: string | null; read: ApiRead<T> }>({ url, read: { kind: 'loading' } });
  const [attempt, setAttempt] = useState(0);
  // A new URL starts from loading (adjust-state-during-render; no effect writes for it).
  if (state.url !== url) setState({ url, read: { kind: 'loading' } });
  useSuspendableEffect(() => {
    if (!url) return;
    let cancelled = false;
    void tryApiFetch<unknown>(url).then((r) => {
      if (cancelled) return;
      if (r.ok && guard(r.data)) { setState({ url, read: { kind: 'ok', data: r.data } }); return; }
      const message = r.ok ? 'unexpected response shape' : r.error;
      setState((prev) => (prev.url === url && prev.read.kind === 'ok' ? { url, read: { ...prev.read, stale: message } } : { url, read: { kind: 'error', message } }));
    });
    return () => { cancelled = true; };
  }, [url, attempt]);
  return { read: state.url === url ? state.read : { kind: 'loading' }, reread: useCallback(() => setAttempt((n) => n + 1), []) };
}

/**
 * The owner-verdict POSTs sit behind the human gate (fleet DECISION 2026-11-03), like the Decisions room: the
 * page token minted by `useDecisionsGate` rides in `x-voice-gate`. The header name is the client-safe twin
 * (`voiceGateClient`) — `@/lib/voice/gate` is server-only (node:crypto). Called only from a Submit click.
 */
function gatedJson(token: string): Record<string, string> {
  return { 'Content-Type': 'application/json', [VOICE_GATE_HEADER]: token };
}

/** ONE submit for the whole night: only the changed or new answers. */
export function postNightVerdicts(gameId: string, night: string, body: NightVerdictsSubmit, token: string): Promise<Result<unknown, string>> {
  return tryApiFetch<unknown>(cockpitUrls.nightVerdicts(gameId, night), { method: 'POST', headers: gatedJson(token), body: JSON.stringify(body) });
}

/** ONE submit for one art round: only the changed keep/drop + comments. */
export function postArtVerdicts(gameId: string, body: ArtVerdictsSubmit, token: string): Promise<Result<unknown, string>> {
  return tryApiFetch<unknown>(cockpitUrls.art(gameId), { method: 'POST', headers: gatedJson(token), body: JSON.stringify(body) });
}

/** The human gate as a room shows it: the token, or why Submit is unavailable. */
export type GateState = { token: string | null; error: string | null };
