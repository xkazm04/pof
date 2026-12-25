/**
 * The rules of casting a voice, one for the Voice page and the Hall. A cast saves the voice at the provider, so Cast is
 * off until the owner has played that voice through; iterate and decline stay free. Once one voice is cast, the voices
 * left unmarked are sent as declined; with nobody cast, every voice is marked first. Which voices were played through
 * is kept for this tab, per round, so a listen in either place counts in both.
 */
'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { HEARD_FRACTION } from './voiceAudio';

export const CAST_UNHEARD = 'Play it through first';

/**
 * Whether the recording was played through: `HEARD_FRACTION` of it has really sounded, so a jump to the end (or the
 * Hall's linked time) does not count. Where the browser does not say what was played, the position stands for it.
 */
export function playedThrough(a: HTMLMediaElement, ended = false): boolean {
  const d = a.duration, played = a.played;
  if (!played) return ended || (d > 0 && a.currentTime / d >= HEARD_FRACTION);
  let s = 0;
  for (let i = 0; i < played.length; i++) s += played.end(i) - played.start(i);
  return d > 0 && s / d >= HEARD_FRACTION;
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
