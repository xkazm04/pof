/**
 * The owner's unsent thought, per game, for the life of the page, and the one send of it. It lives outside the dialog, so
 * closing it, moving to another place or a slow reply loses neither the words nor the answer, and one press is one write.
 */
import { useSyncExternalStore } from 'react';
import { THOUGHT_KINDS, THOUGHT_KIND_ROOM, type ThoughtKind, type ThoughtWorker } from '@pof-std/contracts';
import { sendNewThought, THOUGHT_UNANSWERED, type ThoughtSent } from '@/lib/floor/hallWrites';
import { invalidateFloor } from '../data/floorSource';

export interface ThoughtKept {
  text: string;
  /** The kind the owner chose; `null` = the room's, or "other". */
  kind: ThoughtKind | null;
  worker: ThoughtWorker;
  sending: boolean;
  /** Why the last send did not work; the words are still here. */
  error: string | null;
  /** The last send that the door recorded, until the owner closes its notice. */
  sent: (ThoughtSent & { worker: ThoughtWorker }) | null;
}

const EMPTY: ThoughtKept = { text: '', kind: null, worker: 'session', sending: false, error: null, sent: null };
const kept = new Map<string, ThoughtKept>();
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };

/** The kind whose room this is, when the contract's mapping names exactly one. */
export function kindOfRoom(room: string | undefined): ThoughtKind | undefined {
  const of = THOUGHT_KINDS.filter((k) => THOUGHT_KIND_ROOM[k] === room);
  return of.length === 1 ? of[0] : undefined;
}

export const thoughtMemory = {
  of: (gameId: string): ThoughtKept => kept.get(gameId) ?? EMPTY,
  change(gameId: string, patch: Partial<ThoughtKept>): void {
    kept.set(gameId, { ...thoughtMemory.of(gameId), ...patch });
    for (const cb of listeners) cb();
  },
  /** `true` = recorded. A second press while one is on its way sends nothing. */
  async send(gameId: string, kind: ThoughtKind): Promise<boolean> {
    const { text, worker, sending } = thoughtMemory.of(gameId);
    if (sending || !text.trim()) return false;
    thoughtMemory.change(gameId, { sending: true, error: null, sent: null });
    const r = await sendNewThought(gameId, { kind, text: text.trim(), worker });
    // The door changed the game, or may have when its reply was lost: what the page holds of it is read again.
    if (r.ok || r.error === THOUGHT_UNANSWERED) invalidateFloor(gameId);
    thoughtMemory.change(gameId, r.ok ? { sending: false, text: '', kind: null, sent: { ...r.data, worker } } : { sending: false, error: r.error });
    return r.ok;
  },
  /** Everything, for every game (tests: one visit per test). */
  forget(): void { kept.clear(); for (const cb of listeners) cb(); },
};

export function useThoughtMemory(gameId: string): ThoughtKept {
  return useSyncExternalStore(subscribe, () => thoughtMemory.of(gameId), () => EMPTY);
}
