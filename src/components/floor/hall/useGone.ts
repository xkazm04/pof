'use client';

/**
 * Whether it may be said that a named item is not in the Hall. An item that left while open left in a read of the
 * server, so it is said at once. A link is looked for in one more read, made after the link was followed: the Hall on
 * the page can be older than what the link names.
 */
import { useEffect, useState } from 'react';

export type GoneState = 'looking' | 'gone' | 'unread';

/** The Hall's reads by number: how many were asked for, the last that answered, the last that failed. */
export interface HallReads { asked: number; answered: number; failed: number; reread: () => void }

export function useGone(missing: { id: string; linked: boolean } | null, reads: HallReads): { state: GoneState; again: () => void } {
  const need = missing?.linked ? missing.id : '';
  const [want, setWant] = useState({ id: '', after: 0 });
  if (want.id !== need) setWant({ id: need, after: reads.asked });
  const { reread } = reads;
  useEffect(() => { if (want.id) reread(); }, [want, reread]);
  const state: GoneState = !need ? 'gone' : want.id !== need ? 'looking' : reads.answered > want.after ? 'gone' : reads.failed > want.after ? 'unread' : 'looking';
  return { state, again: () => setWant({ id: need, after: reads.asked }) };
}
