'use client';

/**
 * Studio reads and writes (browser side). Every URL comes from `studioUrls` (the committed contract); every read
 * goes through `tryApiFetch` (the `{ success, data | error }` envelope) and is shape-checked before a view sees it.
 * Every POST is an owner act: it carries the human gate token (`x-voice-gate`, minted by `useDecisionsGate`) and is
 * only ever sent from a click or Enter handler.
 *
 * Wire shapes the contract leaves open are read leniently and named here, once:
 * - `GET threads` -> `StudioThread[]` or `{ threads: StudioThread[] }`;
 * - `GET threads/<slug>` -> `{ thread, messages, board }` (one read for the whole thread);
 * - `GET file` -> `{ path, text, truncated }` (a bare string, `content` or `diff` are read too).
 */
import { useCallback, useState } from 'react';
import { tryApiFetch } from '@/lib/api-utils';
import { useSuspendableEffect } from '@/hooks/useSuspend';
import type { Result } from '@/types/result';
import {
  studioUrls, type StudioBoard, type StudioControl, type StudioCreateThread, type StudioMessage, type StudioThread,
} from '@/lib/studio/studioTypes';
import { VOICE_GATE_HEADER } from '../game/voice/voiceGateClient';

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export function isThread(v: unknown): v is StudioThread {
  return isObj(v) && typeof v.slug === 'string' && typeof v.state === 'string' && typeof v.title === 'string';
}
export function isMessage(v: unknown): v is StudioMessage {
  return isObj(v) && typeof v.id === 'number' && typeof v.role === 'string' && typeof v.text === 'string';
}
export function isBoard(v: unknown): v is StudioBoard {
  return isObj(v) && Array.isArray(v.cards) && Array.isArray(v.ops);
}

export function threadsOf(v: unknown): StudioThread[] | null {
  const list = Array.isArray(v) ? v : isObj(v) && Array.isArray(v.threads) ? v.threads : null;
  return list && list.every(isThread) ? list : null;
}
export function threadReadOf(v: unknown): { thread: StudioThread; messages: StudioMessage[]; board?: StudioBoard } | null {
  if (!isObj(v) || !isThread(v.thread) || !Array.isArray(v.messages) || !v.messages.every(isMessage)) return null;
  return { thread: v.thread, messages: v.messages, ...(isBoard(v.board) ? { board: v.board } : {}) };
}
export interface FileText { text: string; truncated: boolean }
export function fileTextOf(v: unknown): FileText | null {
  if (typeof v === 'string') return { text: v, truncated: false };
  if (!isObj(v)) return null;
  for (const k of ['text', 'content', 'diff'] as const) if (typeof v[k] === 'string') return { text: v[k] as string, truncated: v.truncated === true };
  return null;
}

export type Read<T> = { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ok'; data: T; /** Why the last re-read failed: `data` is from before it. */ stale?: string };

/** GET + parse; `url` null = nothing to read. A failed re-read keeps the last good data and says why in `stale`. */
export function useStudioRead<T>(url: string | null, parse: (v: unknown) => T | null): { read: Read<T>; reread: () => void } {
  const [state, setState] = useState<{ url: string | null; read: Read<T> }>({ url, read: { kind: 'loading' } });
  const [attempt, setAttempt] = useState(0);
  if (state.url !== url) setState({ url, read: { kind: 'loading' } });
  useSuspendableEffect(() => {
    if (!url) return;
    let cancelled = false;
    void tryApiFetch<unknown>(url).then((r) => {
      if (cancelled) return;
      const data = r.ok ? parse(r.data) : null;
      if (data !== null) { setState({ url, read: { kind: 'ok', data } }); return; }
      const message = r.ok ? 'unexpected response shape' : r.error;
      setState((prev) => (prev.url === url && prev.read.kind === 'ok' ? { url, read: { ...prev.read, stale: message } } : { url, read: { kind: 'error', message } }));
    });
    return () => { cancelled = true; };
  }, [url, attempt]); // `parse` is a module-level function at every call site

  return { read: state.url === url ? state.read : { kind: 'loading' }, reread: useCallback(() => setAttempt((n) => n + 1), []) };
}

/** One gated owner POST. */
export function postStudio<T = unknown>(url: string, body: unknown, token: string): Promise<Result<T, string>> {
  return tryApiFetch<T>(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', [VOICE_GATE_HEADER]: token },
    body: JSON.stringify(body),
  });
}

export const createThread = (gameId: string, body: StudioCreateThread, token: string) => postStudio<unknown>(studioUrls.threads(gameId), body, token);
export const sendMessage = (gameId: string, slug: string, text: string, token: string) => postStudio<unknown>(studioUrls.messages(gameId, slug), { text }, token);
export const sendControl = (gameId: string, slug: string, body: StudioControl, token: string) => postStudio<unknown>(studioUrls.control(gameId, slug), body, token);

/** A file read for doc/code/diff cards: `?path=` and, for a diff, `&diff=1[&base=]`. */
export function fileUrl(gameId: string, slug: string, q: { path?: string; diff?: boolean; base?: string }): string {
  const p = new URLSearchParams();
  if (q.path) p.set('path', q.path);
  if (q.diff) p.set('diff', '1');
  if (q.base) p.set('base', q.base);
  const qs = p.toString();
  return `${studioUrls.file(gameId, slug)}${qs ? `?${qs}` : ''}`;
}

/** "Bossart lane" -> "bossart-lane": the slug a title suggests (the owner may edit it). */
export function slugFromTitle(title: string): string {
  return title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
}
