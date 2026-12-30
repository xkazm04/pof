'use client';

/**
 * The Voice page's reads. Every read goes through `tryApiFetch` (the `{ success, data }`
 * envelope); a failed read is a visible reason, never an empty room. The queue and the open line
 * re-read every `UI_TIMEOUTS.voiceRoomPoll` while visible, so CLI-generated takes appear on their own. Writes and
 * file addresses are in `voiceApi.tsx`, the human-gate token in `workroom/gate.ts`.
 */
import { useCallback, useEffect, useState } from 'react';
import { tryApiFetch } from '@/lib/api-utils';
import { UI_TIMEOUTS } from '@/lib/constants';
import type { RoomState, LineDetail } from '@/lib/voice/room';
import type { CastingDemand, EditCost, TakeProfile } from '@/lib/voice/types';
import { useVoiceApi } from './voiceApi';

export type Read<T> = { kind: 'loading' } | { kind: 'error'; reason: string } | { kind: 'ready'; data: T; /** Why the last re-read failed: `data` is from before it. */ stale?: string };

export function useKeyedRead<T>(url: string | null, pollMs = 0): { read: Read<T>; reload: () => void } {
  const [attempt, setAttempt] = useState(0);
  // Re-read on an interval while the tab is visible (the previous data stays on screen).
  useEffect(() => {
    if (!url || pollMs <= 0) return;
    const id = setInterval(() => { if (document.visibilityState !== 'hidden') setAttempt((n) => n + 1); }, pollMs);
    return () => clearInterval(id);
  }, [url, pollMs]);
  const key = url ? `${url}#${attempt}` : '';
  const [state, setState] = useState<{ key: string; read: Read<T> }>({ key: '', read: { kind: 'loading' } });
  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    void tryApiFetch<T>(url).then((r) => {
      if (cancelled) return;
      // A failed re-read of the same address keeps what is on screen: the open line, its form and the words being typed.
      setState((prev) => ({
        key,
        read: r.ok ? { kind: 'ready', data: r.data }
          : prev.read.kind === 'ready' && prev.key.startsWith(`${url}#`) ? { ...prev.read, stale: r.error }
            : { kind: 'error', reason: r.error },
      }));
    });
    return () => { cancelled = true; };
  }, [url, key]);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  // Keep showing the previous data while a reload is in flight (no flash to "loading").
  const read = state.key === key ? state.read : state.key.startsWith(`${url}#`) ? state.read : { kind: 'loading' as const };
  return { read, reload };
}

export function useVoiceRoom() {
  return useKeyedRead<RoomState>(useVoiceApi().base, UI_TIMEOUTS.voiceRoomPoll);
}

/** The Casting page for one character (null = no character picked yet). */
export function useCasting<T>(character: string | null) {
  const { base } = useVoiceApi();
  return useKeyedRead<T>(character ? `${base}/casting?character=${encodeURIComponent(character)}` : `${base}/casting`, UI_TIMEOUTS.voiceRoomPoll);
}

/** Casting's demand (which speakers have lines and no cast voice): carried by the casting list read. */
export function useCastingDemand() {
  return useKeyedRead<{ demand: CastingDemand }>(`${useVoiceApi().base}/casting`, UI_TIMEOUTS.voiceRoomPoll);
}

/** What casting each voice that is not cast would un-prove, by voice id; a voice that is not listed changes nothing. */
export function useCastCosts() {
  return useKeyedRead<{ casts: Record<string, EditCost> }>(`${useVoiceApi().base}?view=cost`, UI_TIMEOUTS.voiceRoomPoll);
}

/** What saving `profile` on a voice would un-prove; `undefined` asks nothing (there is no edit to save). */
export function useProfileCost(voiceId: string, profile: TakeProfile | undefined) {
  const { base } = useVoiceApi();
  return useKeyedRead<{ cost: EditCost }>(profile ? `${base}?view=cost&voiceId=${encodeURIComponent(voiceId)}&profile=${encodeURIComponent(JSON.stringify(profile))}` : null);
}

export const lines = (n: number) => `${n} ${n === 1 ? 'line' : 'lines'}`;

/** The cost of an edit in words, or null when it changes nothing that is proven. */
export function costWords(c: EditCost | undefined): string | null {
  if (!c) return null;
  return [
    c.unproves ? `This un-proves ${lines(c.unproves)} you approved. One new take of each is about ${c.chars} characters.` : '',
    c.proves ? `${lines(c.proves)} you approved before ${c.proves === 1 ? 'counts' : 'count'} again.` : '',
  ].filter(Boolean).join(' ') || null;
}

/** The take models the room offers (the Generate form and a voice's take profile). */
export const TAKE_MODELS = [
  { id: 'eleven_v3', label: 'eleven_v3 (direction as audio tags)' },
  { id: 'eleven_multilingual_v2', label: 'eleven_multilingual_v2 (settings only)' },
] as const;

export interface LineKey { questId: string; lineId: string }

export function useLineDetail(sel: LineKey | null) {
  const { base } = useVoiceApi();
  const url = sel ? `${base}/lines?questId=${encodeURIComponent(sel.questId)}&lineId=${encodeURIComponent(sel.lineId)}` : null;
  return useKeyedRead<LineDetail>(url, UI_TIMEOUTS.voiceRoomPoll);
}

export const fmtMs = (ms: number | null) => (ms === null ? 'unmeasured' : `${(ms / 1000).toFixed(1)} s`);
export const fmtLufs = (l: number | null) => (l === null ? 'loudness unmeasured' : `${l.toFixed(1)} LUFS`);
export const fmtWer = (wer: number) => `${Math.round(wer * 100)} %`;
