'use client';

/**
 * The human gate as a page uses it. A gated page (Voice, the Hall) holds a short-lived token that the server mints only for
 * a browser's own fetch; each owner verdict carries it in `x-voice-gate`. The token is renewed at half its life and when
 * the page is seen or focused again (timers sleep with the machine); a renewal that fails keeps a token that is still
 * good and asks again soon. A write refused for the token alone is sent once more with a new one. The server side is
 * `@/lib/voice/gate` (node:crypto, so it cannot be imported here); the header, the lifetime and the refusals both sides
 * use are in `@/lib/voice/gateHeader`.
 */
import { useEffect, useState } from 'react';
import { tryApiFetch } from '@/lib/api-utils';
import { GATE_TOKEN_REFUSED, OPERATOR_TOKEN_REFUSED, VOICE_GATE_HEADER, VOICE_GATE_RETRY_MS, VOICE_GATE_TTL_MS } from '@/lib/voice/gateHeader';
import type { Result } from '@/types/result';

export { VOICE_GATE_HEADER, VOICE_GATE_TTL_MS };

/** The token (null until minted, or once it ran out), or why the last mint failed. */
export interface GateState { token: string | null; error: string | null }

/** What each gate address last gave, and who is told of the next answer. */
const held = new Map<string, { token: string; until: number }>();
const watchers = new Map<string, Set<(s: GateState) => void>>();

const heldToken = (url: string): string | null => {
  const h = held.get(url);
  return h && Date.now() < h.until ? h.token : null;
};

async function renewGate(url: string): Promise<GateState> {
  const asked = Date.now(); // the server's lifetime starts no earlier than this
  const r = await tryApiFetch<{ token: string }>(url);
  if (r.ok) held.set(url, { token: r.data.token, until: asked + VOICE_GATE_TTL_MS });
  const state: GateState = r.ok ? { token: r.data.token, error: null } : { token: heldToken(url), error: r.error };
  watchers.get(url)?.forEach((w) => w(state));
  return state;
}

/** The page's token, minted by the GET at `url`. */
export function useGateToken(url: string): GateState {
  const [s, setS] = useState<GateState>({ token: null, error: null });
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    const watch = (next: GateState) => {
      setS(next);
      failures = next.error ? failures + 1 : 0;
      // With nothing in hand a refusal may be lasting (a device not allowed yet): ask less and less often.
      const wait = !next.error ? VOICE_GATE_TTL_MS / 2
        : next.token ? VOICE_GATE_RETRY_MS : Math.min(VOICE_GATE_RETRY_MS * 2 ** (failures - 1), VOICE_GATE_TTL_MS / 2);
      clearTimeout(timer);
      timer = setTimeout(() => void renewGate(url), wait);
    };
    const seen = () => { if (document.visibilityState !== 'hidden') void renewGate(url); };
    const mine = watchers.get(url) ?? new Set();
    watchers.set(url, mine.add(watch));
    window.addEventListener('focus', seen);
    document.addEventListener('visibilitychange', seen);
    void renewGate(url);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', seen);
      document.removeEventListener('visibilitychange', seen);
      mine.delete(watch);
      if (mine.size === 0) held.delete(url);
    };
  }, [url]);
  return s;
}

/** Headers of a JSON write; with a token, one that carries the owner's gate. */
export function gatedJson(token?: string | null): Record<string, string> {
  return { 'Content-Type': 'application/json', ...(token ? { [VOICE_GATE_HEADER]: token } : {}) };
}

/**
 * One write of the owner's page. Only a refusal of the token is answered with a second send, once: it comes before the
 * server takes anything. A lost reply, an unapproved device and every other refusal are returned as they came.
 */
export async function gatedPost<T>(url: string, body: unknown, gateUrl: string, token?: string | null): Promise<Result<T, string>> {
  const send = (t: string | null | undefined) => tryApiFetch<T>(url, { method: 'POST', headers: gatedJson(t), body: JSON.stringify(body) });
  const first = await send(heldToken(gateUrl) ?? token);
  if (first.ok || (first.error !== GATE_TOKEN_REFUSED && first.error !== OPERATOR_TOKEN_REFUSED)) return first;
  const next = await renewGate(gateUrl);
  return next.error || !next.token ? first : send(next.token);
}
