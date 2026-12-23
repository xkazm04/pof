'use client';

/**
 * What the Hall holds for a game: the log of what was sent from it, and the answers not sent yet. It lives outside the
 * Hall, so a look at the plan and back loses neither, and a write still on its way when the owner leaves is in the log
 * when they return. The log ends with the page. The unsent answers are also kept in sessionStorage, so a reload of the
 * tab does not lose a half-written one (a convenience of this tab, never the record).
 */
import { useSyncExternalStore } from 'react';
import type { LogEntry } from './HallDialogs';
import { unsentAnswers, type UnsentAnswer } from '@/lib/floor/doorUnsent';
import { newDraftAt, type Draft } from './reply';

export interface HallKept { log: readonly LogEntry[]; drafts: Readonly<Record<string, Draft>> }

const NOTHING: HallKept = { log: [], drafts: {} };
const kept = new Map<string, HallKept>();
const STORE = 'pof:hall-drafts:';

/** A stored answer as a draft; `door*.ts` has already put every field right. */
const asDraft = ({ again, marks, ...v }: UnsentAnswer): Draft => ({ ...newDraftAt(v.round), ...v, marks: marks as Draft['marks'], ...(again ? { again } : {}) });

function stored(gameId: string): HallKept {
  try {
    const drafts = Object.entries(unsentAnswers(window.sessionStorage.getItem(STORE + gameId))).map(([id, v]) => [id, asDraft(v)] as const);
    return drafts.length ? { log: [], drafts: Object.fromEntries(drafts) } : NOTHING;
  } catch {
    return NOTHING; // blocked storage: the answers live in this page only
  }
}

function store(gameId: string, drafts: HallKept['drafts']): void {
  try {
    if (Object.keys(drafts).length) window.sessionStorage.setItem(STORE + gameId, JSON.stringify(drafts));
    else window.sessionStorage.removeItem(STORE + gameId);
  } catch { /* blocked or full storage: the answers live in this page only */ }
}

const listeners = new Set<() => void>();
const tell = () => { for (const cb of listeners) cb(); };
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };

export const hallMemory = {
  of(gameId: string): HallKept {
    const held = kept.get(gameId);
    if (held || typeof window === 'undefined') return held ?? NOTHING;
    const first = stored(gameId);
    kept.set(gameId, first);
    return first;
  },
  change(gameId: string, next: (was: HallKept) => HallKept): void {
    const was = hallMemory.of(gameId), now = next(was);
    kept.set(gameId, now);
    if (now.drafts !== was.drafts) store(gameId, now.drafts);
    tell();
  },
  /** The page goes away and comes back: only what the tab keeps is left (tests). */
  reload(): void { kept.clear(); tell(); },
  /** Everything, for every game (tests: one visit per test). */
  forget(): void { for (const id of kept.keys()) store(id, {}); kept.clear(); tell(); },
};

export const isSending = (k: HallKept): boolean => k.log.some((l) => l.status === 'sending');

export function useHallMemory(gameId: string): HallKept {
  return useSyncExternalStore(subscribe, () => hallMemory.of(gameId), () => NOTHING);
}
