'use client';

/**
 * "Written by agents": the history lines no decision's page shows (`read/l0/written.ts`), as one closed part of the
 * plan's changes window. The browser keeps the number of the newest line the owner has had in front of them, so lines
 * that change no room still put the quiet line at the foot of the plan. A first visit marks nothing, as for the rooms.
 */
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import c from './Changes.module.css';
import type { FloorL0 } from '@/lib/floor/types';

export type Written = FloorL0['written'];

export const WRITTEN_KEY = 'poof.floor.written.1:';
const EVENT = 'poof:floor-written';

const kept = (game: string): string | null => { try { return window.localStorage.getItem(WRITTEN_KEY + game); } catch { return null; } };
const keep = (game: string, id: number) => {
  try { window.localStorage.setItem(WRITTEN_KEY + game, String(id)); window.dispatchEvent(new Event(EVENT)); } catch { /* storage is off or full: nothing is settled */ }
};
const subscribe = (cb: () => void) => {
  window.addEventListener('storage', cb); window.addEventListener(EVENT, cb);
  return () => { window.removeEventListener('storage', cb); window.removeEventListener(EVENT, cb); };
};

/** `fresh`: an agent has written since the owner last had the lines in front of them. `seen()` says they have now. */
export function useWritten(game: string | undefined, written: Written): { fresh: boolean; seen: () => void } {
  const text = useSyncExternalStore(subscribe, () => (game ? kept(game) : null), () => null);
  const newest = written?.newest ?? 0;
  // A plan not read for this game yet (`game` absent) notes nothing.
  useEffect(() => { if (game && kept(game) === null) keep(game, newest); }, [game, newest]);
  const seen = useCallback(() => { if (game && newest) keep(game, newest); }, [game, newest]);
  return { fresh: !!game && text !== null && newest > Number(text), seen };
}

const when = (at: string) => {
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? at : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

export function WrittenByAgents({ written }: { written: NonNullable<Written> }) {
  const all = written.lines.length + written.more;
  return (
    <details className={c.written}>
      <summary>Written by agents ({all})</summary>
      <ul>
        {written.lines.map((l, i) => (
          <li key={i}>
            <span>{l.what}{l.times > 1 ? ` (${l.times} times, last time shown)` : ''}</span>
            <small>{l.who}, {when(l.at)}</small>
          </li>
        ))}
      </ul>
      {written.more > 0 && <p>{written.more} older {written.more === 1 ? 'line is' : 'lines are'} not shown.</p>}
    </details>
  );
}
