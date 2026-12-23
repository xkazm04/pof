'use client';

/**
 * What the Hall holds for a game until the page is reloaded: the log of what was sent from it, and the answers not
 * sent yet. It lives outside the Hall, so a look at the plan and back loses neither, and a write still on its way when
 * the owner leaves is in the log when they return.
 */
import { useSyncExternalStore } from 'react';
import type { LogEntry } from './HallDialogs';
import type { Draft } from './reply';

export interface HallKept { log: readonly LogEntry[]; drafts: Readonly<Record<string, Draft>> }

const NOTHING: HallKept = { log: [], drafts: {} };
const kept = new Map<string, HallKept>();
const listeners = new Set<() => void>();
const tell = () => { for (const cb of listeners) cb(); };
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };

export const hallMemory = {
  of: (gameId: string): HallKept => kept.get(gameId) ?? NOTHING,
  change(gameId: string, next: (was: HallKept) => HallKept): void { kept.set(gameId, next(hallMemory.of(gameId))); tell(); },
  /** Everything, for every game (tests: one page load per test). */
  forget(): void { kept.clear(); tell(); },
};

export const isSending = (k: HallKept): boolean => k.log.some((l) => l.status === 'sending');

export function useHallMemory(gameId: string): HallKept {
  return useSyncExternalStore(subscribe, () => hallMemory.of(gameId), () => NOTHING);
}
