'use client';

/**
 * The Voice page's API for ONE game (`/api/games/<id>/voice/**`): the page provides the id its voice store is kept
 * under, the parts below it ask with `useVoiceApi()`. Writes go through the envelope and carry the page's
 * token; a write refused for the token alone is sent once more with a new one (`workroom/gate.ts`).
 */
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { gatedPost } from '@/components/workroom/gate';
import type { Result } from '@/types/result';

export interface VoiceApi {
  base: string;
  post: <T>(path: string, body: unknown, gate?: string | null) => Promise<Result<T, string>>;
  /** `asGame`: the take mastered the way export renders it (game voice level + the speaker's device treatment). */
  takeAudio: (takeId: string, asGame?: boolean) => string;
  previewAudio: (voiceId: string, asGame?: boolean) => string;
  castingArt: (character: string, n: number) => string;
}

export function voiceApiFor(gameId: string): VoiceApi {
  const base = `/api/games/${encodeURIComponent(gameId)}/voice`;
  const audio = (query: string, asGame: boolean) => `${base}/audio?${query}${asGame ? '&as=game' : ''}`;
  return {
    base,
    post: <T,>(path: string, body: unknown, gate?: string | null) => gatedPost<T>(`${base}${path}`, body, `${base}/gate`, gate),
    takeAudio: (takeId, asGame = false) => audio(`takeId=${encodeURIComponent(takeId)}`, asGame),
    previewAudio: (voiceId, asGame = false) => audio(`voiceId=${encodeURIComponent(voiceId)}`, asGame),
    castingArt: (character, n) => `${base}/casting/art?character=${encodeURIComponent(character)}&n=${n}`,
  };
}

const Api = createContext<VoiceApi | null>(null);

export function VoiceGame({ gameId, children }: { gameId: string; children: ReactNode }) {
  return <Api.Provider value={useMemo(() => voiceApiFor(gameId), [gameId])}>{children}</Api.Provider>;
}

export function useVoiceApi(): VoiceApi {
  const api = useContext(Api);
  if (!api) throw new Error('useVoiceApi: no <VoiceGame> above this part of the Voice page');
  return api;
}
