'use client';

/**
 * The human gate as a page uses it. A gated page (Voice, Art) holds a short-lived token that the server mints only for
 * a browser's own fetch; the token is refreshed at half its life while the page is shown, and each owner verdict
 * carries it in `x-voice-gate`. The server side is `@/lib/voice/gate` (node:crypto, so it cannot be imported here):
 * keep the header and the lifetime in step with `GATE_HEADER` / `GATE_TTL_MS` there; `voiceRoom.test.tsx` pins both.
 */
import { useState } from 'react';
import { tryApiFetch } from '@/lib/api-utils';
import { useSuspendableEffect } from '@/hooks/useSuspend';

export const VOICE_GATE_HEADER = 'x-voice-gate';
export const VOICE_GATE_TTL_MS = 10 * 60 * 1000;

/** The token (null until minted), or why there is none. */
export interface GateState { token: string | null; error: string | null }

/** The page's token, minted by the GET at `url`. */
export function useGateToken(url: string): GateState {
  const [s, setS] = useState<GateState>({ token: null, error: null });
  useSuspendableEffect(() => {
    let cancelled = false;
    const mint = () => {
      void tryApiFetch<{ token: string }>(url).then((r) => {
        if (cancelled) return;
        setS(r.ok ? { token: r.data.token, error: null } : { token: null, error: r.error });
      });
    };
    mint();
    const id = setInterval(mint, VOICE_GATE_TTL_MS / 2);
    return () => { cancelled = true; clearInterval(id); };
  }, [url]);
  return s;
}

/** Headers of a JSON write; with a token, one that carries the owner's gate. */
export function gatedJson(token?: string | null): Record<string, string> {
  return { 'Content-Type': 'application/json', ...(token ? { [VOICE_GATE_HEADER]: token } : {}) };
}
