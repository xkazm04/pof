'use client';

/**
 * Going from quest to quest without the list in between: N, Shift+N and the two buttons of a chosen quest walk the quests
 * of the filter, and without one the quests a problem starts at.
 */
import { useEffect, useRef } from 'react';
import type { Listing } from './model';
import { stepToQuest } from './place';

export interface Steps { at: number; of: number; said: string; go: (dir: 1 | -1) => void }

export function useSteps(listing: Listing, chosen: string | null): Steps {
  const { ids, said } = listing, at = chosen === null ? -1 : ids.indexOf(chosen);
  // Where the walking stopped, so that a look at another quest does not start it over.
  const last = useRef<string | null>(null);
  useEffect(() => { if (at >= 0) last.current = chosen; }, [at, chosen]);
  const go = (dir: 1 | -1) => {
    if (!ids.length) return;
    const from = at >= 0 ? at : last.current === null ? -1 : ids.indexOf(last.current);
    stepToQuest(ids[from < 0 ? (dir > 0 ? 0 : ids.length - 1) : (from + dir + ids.length) % ids.length], chosen !== null);
  };
  return { at, of: ids.length, said, go };
}
