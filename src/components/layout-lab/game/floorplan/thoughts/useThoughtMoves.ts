'use client';

/**
 * The owner's moves on thoughts (`dispatch.ts` wire bodies): send one, review a part (approve / send back / pick),
 * cancel, resume. Each POST carries the human gate the status actions use: a page token minted for the click from
 * `GET .../status/gate` and sent as `x-poof-gate` (the Decision Studio's `postSubmit` approach; `useGameStatus` keeps
 * its token private, so a click mints its own). NEVER optimistic: the snapshot's `status.changed` re-read is the
 * truth; a refusal comes back as a `Result` error for the control to show.
 */
import { useCallback, useState } from 'react';
import type { CreateThoughtBody, ReviewThoughtBody, Thought } from '@pof-std/contracts';
import { err, ok, type Result } from '@/types/result';
import { STATUS_GATE_HEADER, statusUrls } from '../useGameStatus';

const base = (g: string, id?: string) => `/api/games/${encodeURIComponent(g)}/thoughts${id ? `/${encodeURIComponent(id)}` : ''}`;
export const thoughtUrls = {
  create: (g: string) => base(g),
  review: (g: string, id: string) => `${base(g, id)}/review`,
  cancel: (g: string, id: string) => `${base(g, id)}/cancel`,
  resume: (g: string, id: string) => `${base(g, id)}/resume`,
};

/** What the routes answer: the thought as stored, and the runner's message when it could not start or continue. */
export interface ThoughtAck { thought?: Thought; runner?: string }

async function call<T>(url: string, init?: RequestInit): Promise<Result<T, string>> {
  try {
    const res = await fetch(url, { cache: 'no-store', ...init });
    let json: { success?: boolean; data?: T; error?: string } | null = null;
    try { json = await res.json(); } catch { return err(`Request failed (HTTP ${res.status})`); }
    return json?.success ? ok(json.data as T) : err(json?.error || `Request failed (HTTP ${res.status})`);
  } catch (e) {
    return err(e instanceof Error ? e.message : 'Network error');
  }
}

/** One gated POST: a fresh page token, then the body. */
export async function postThoughtMove(gameId: string, url: string, body: unknown): Promise<Result<ThoughtAck, string>> {
  const t = await call<{ token: string }>(statusUrls.gate(gameId));
  if (!t.ok || typeof t.data?.token !== 'string') {
    return err(`Human gate: no page token (${t.ok ? 'the answer had no token' : t.error}); nothing was sent.`);
  }
  return call<ThoughtAck>(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json', [STATUS_GATE_HEADER]: t.data.token }, body: JSON.stringify(body ?? {}),
  });
}

/** One control group's moves: which one is in flight (`busy` = its key) and the last refusal. */
export function useThoughtMoves(gameId: string) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async (key: string, url: string, body: unknown): Promise<Result<ThoughtAck, string>> => {
    setBusy(key);
    setError(null);
    const r = await postThoughtMove(gameId, url, body);
    setBusy(null);
    if (!r.ok) setError(r.error);
    return r;
  }, [gameId]);
  return {
    busy, error, dismiss: useCallback(() => setError(null), []),
    create: (body: CreateThoughtBody) => run('create', thoughtUrls.create(gameId), body),
    review: (id: string, body: ReviewThoughtBody) => run(`review:${body.action}`, thoughtUrls.review(gameId, id), body),
    cancel: (id: string) => run('cancel', thoughtUrls.cancel(gameId, id), {}),
    resume: (id: string) => run(`resume:${id}`, thoughtUrls.resume(gameId, id), {}),
  };
}
export type ThoughtMoves = ReturnType<typeof useThoughtMoves>;
