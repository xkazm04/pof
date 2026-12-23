'use client';

/**
 * The human gate as a page uses it. A gated page (Voice, Art) holds a short-lived token that the server mints only for
 * a browser's own fetch; the token is refreshed at half its life, and each owner verdict
 * carries it in `x-voice-gate`. The server side is `@/lib/voice/gate` (node:crypto, so it cannot be imported here);
 * the header and the lifetime both sides use are in `@/lib/voice/gateHeader`, and `voiceRoom.test.tsx` pins them.
 */
import { useEffect, useState } from 'react';
import { tryApiFetch } from '@/lib/api-utils';
import { VOICE_GATE_HEADER, VOICE_GATE_TTL_MS } from '@/lib/voice/gateHeader';

export { VOICE_GATE_HEADER, VOICE_GATE_TTL_MS };

/** The token (null until minted), or why there is none. */
export interface GateState { token: string | null; error: string | null }

/** The page's token, minted by the GET at `url`. */
export function useGateToken(url: string): GateState {
  const [s, setS] = useState<GateState>({ token: null, error: null });
  useEffect(() => {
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
