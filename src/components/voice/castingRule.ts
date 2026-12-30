/**
 * The rules of casting a voice, one for the Voice page and the Hall. A cast saves the voice at the provider, so Cast is
 * off until the owner has played that voice through; iterate and decline stay free. Once one voice is cast, the voices
 * left unmarked are sent as declined; with nobody cast, every voice is marked first. Which voices were played through
 * is kept for this tab, per round, so a listen in either place counts in both.
 */
'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';
export const CAST_UNHEARD = 'Play it through first';

/** This much of a clip, really played, counts as heard (the last words of a line may trail into silence). */
export const HEARD_FRACTION = 0.8;

/** Has it been heard? Counts the parts that were played: moving the position to the end is not hearing it. */
export function wasHeard(a: Pick<HTMLMediaElement, 'played' | 'duration' | 'currentTime' | 'ended'>): boolean {
  if (!a.played) return false;
  // A clip whose length the browser does not know has none until it ended.
  const whole = Number.isFinite(a.duration) ? a.duration : a.ended ? a.currentTime : 0;
  let sum = 0;
  for (let i = 0; i < a.played.length; i += 1) sum += a.played.end(i) - a.played.start(i);
  return whole > 0 && sum / whole >= HEARD_FRACTION;
}

/** What is said of the voices left unmarked beside a cast; empty when there is none. */
export const declinedSaid = (n: number): string => (n ? `The ${n} ${n === 1 ? 'voice' : 'voices'} you did not mark ${n === 1 ? 'is' : 'are'} sent as declined.` : '');

const key = (roundId: string) => `pof:casting-heard:${roundId}`;
/** What this page heard where the tab keeps nothing. */
const held = new Map<string, string>();
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };

function read(roundId: string): string {
  try { return window.sessionStorage.getItem(key(roundId)) ?? ''; } catch { return held.get(roundId) ?? ''; }
}

export const heardVoices = (roundId: string): string[] => read(roundId).split('\n').filter(Boolean);

export function noteHeard(roundId: string, voiceId: string): void {
  const was = heardVoices(roundId);
  if (was.includes(voiceId)) return;
  const now = [...was, voiceId].join('\n');
  held.set(roundId, now);
  try { window.sessionStorage.setItem(key(roundId), now); } catch { /* this page remembers it */ }
  for (const cb of listeners) cb();
}

/** The voices of a round played through in this tab, and the way to add one. */
export function useHeard(roundId: string): { heard: readonly string[]; note: (voiceId: string) => void } {
  const all = useSyncExternalStore(subscribe, () => read(roundId), () => '');
  const heard = useMemo(() => all.split('\n').filter(Boolean), [all]);
  const note = useCallback((voiceId: string) => noteHeard(roundId, voiceId), [roundId]);
  return { heard, note };
}
