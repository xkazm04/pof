'use client';

/**
 * What the Hall holds for a game: the log of what was sent from it, and the answers not sent yet. It lives outside the
 * Hall, so a look at the plan and back loses neither, and a write still on its way when the owner leaves is in the log
 * when they return. The log ends with the page. The unsent answers are also kept in sessionStorage, so a reload of the
 * tab does not lose a half-written one (a convenience of this tab, never the record).
 */
import { useSyncExternalStore } from 'react';
import type { LogEntry } from './HallDialogs';
import { newDraftAt, type Draft, type ReplyMode } from './reply';

export interface HallKept { log: readonly LogEntry[]; drafts: Readonly<Record<string, Draft>> }

const NOTHING: HallKept = { log: [], drafts: {} };
const kept = new Map<string, HallKept>();
const STORE = 'pof:hall-drafts:';
const MODES: readonly ReplyMode[] = ['pick', 'own', 'ask', 'park'];
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const texts = (v: unknown) => (isObj(v) ? Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === 'string')) : {}) as Record<string, string>;

/** One stored answer, field by field: what does not have the right shape falls back to an empty answer's. */
function asDraft(v: unknown): Draft | null {
  if (!isObj(v) || typeof v.round !== 'number') return null;
  const str = (k: string) => (typeof v[k] === 'string' ? v[k] as string : '');
  const mode = MODES.find((m) => m === v.mode) ?? 'pick';
  return { ...newDraftAt(v.round), pick: str('pick'), note: str('note'), hold: str('hold'), mode, marks: texts(v.marks) as Draft['marks'], notes: texts(v.notes), ...(v.again === true ? { again: true } : {}) };
}

function stored(gameId: string): HallKept {
  try {
    const v: unknown = JSON.parse(window.sessionStorage.getItem(STORE + gameId) ?? 'null');
    const drafts = isObj(v) ? Object.entries(v).flatMap(([id, x]) => { const d = asDraft(x); return d ? [[id, d] as const] : []; }) : [];
    return drafts.length ? { log: [], drafts: Object.fromEntries(drafts) } : NOTHING;
  } catch {
    return NOTHING; // blocked or unreadable storage: the answers live in this page only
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
