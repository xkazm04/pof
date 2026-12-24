'use client';

/**
 * What of the open game could not be refreshed. The facts stay on the page; this says they may be old once that has
 * lasted `GRACE_MS`, and since when. It asks again by itself with a growing pause while the tab is visible, and at
 * once when the browser comes online, the tab returns or the owner presses Try again. A broken theme file is not old
 * facts: it is named on its own.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { floorRoutes } from '@/lib/floor/routes';
import { readFailures, refreshFloor, retryReads, subscribeFailures } from '../data/floorSource';
import { brokeAt, reopenLine, subscribeLine } from '../data/health';

/** A break shorter than this shows nothing. */
export const GRACE_MS = 5000;
export const FIRST_PAUSE_MS = 2000;
export const MAX_PAUSE_MS = 60_000;
const THEME_FILE = 'pof.theme.json';

export interface Trouble {
  /** Facts that may be old: since when, and why; null while everything was read. */
  stale: { since: number; why: string } | null;
  /** Why the game's theme file can not be used, or null. */
  theme: string | null;
  retry: () => void;
}

const plain = (error: string): string => (/failed to fetch|network|load failed|offline/i.test(error) ? 'the Poof server does not answer' : error);

function look(gameId: string) {
  const themeUrl = floorRoutes.theme(gameId);
  const all = readFailures(gameId);
  const broken = all.find((f) => f.url === themeUrl && f.error.startsWith(THEME_FILE));
  // A read that never worked is said by the surface that wanted it.
  const reads = all.filter((f) => f !== broken && (f.held || f.url === themeUrl)).sort((a, b) => a.failedAt - b.failedAt);
  const line = brokeAt(gameId);
  const starts = [...reads.map((f) => f.failedAt), ...(line === undefined ? [] : [line])];
  const read = reads[0];
  return {
    urls: all.filter((f) => f === broken || reads.includes(f)).map((f) => f.url),
    theme: broken?.error ?? null,
    started: starts.length ? Math.min(...starts) : null,
    since: Math.min(...reads.map((f) => f.checkedAt || f.failedAt), ...(line === undefined ? [] : [line])),
    why: read ? plain(read.error) : 'the live line to the Poof server is broken',
  };
}

export function useTrouble(gameId: string): Trouble {
  const [state, setState] = useState<{ gameId: string; stale: Trouble['stale']; theme: string | null }>({ gameId, stale: null, theme: null });
  const ask = useRef(() => {});
  useEffect(() => {
    let grace: ReturnType<typeof setTimeout> | null = null;
    let next: ReturnType<typeof setTimeout> | null = null;
    let pause = FIRST_PAUSE_MS;
    const again = () => {
      const { urls } = look(gameId);
      refreshFloor(gameId, urls);
      if (brokeAt(gameId) !== undefined) reopenLine(gameId);
    };
    const update = () => {
      const now = look(gameId);
      if (grace) clearTimeout(grace);
      grace = null;
      const left = now.started === null ? null : now.started + GRACE_MS - Date.now();
      if (left !== null && left > 0) grace = setTimeout(update, left);
      const stale = left !== null && left <= 0 ? { since: now.since, why: now.why } : null;
      setState((was) => (was.gameId === gameId && was.theme === now.theme && was.stale?.since === stale?.since && !was.stale === !stale ? was : { gameId, stale, theme: now.theme }));
      if (!now.urls.length && brokeAt(gameId) === undefined) {
        if (next) clearTimeout(next);
        next = null;
        pause = FIRST_PAUSE_MS;
      } else if (!next && document.visibilityState !== 'hidden') {
        next = setTimeout(() => { next = null; pause = Math.min(pause * 2, MAX_PAUSE_MS); again(); update(); }, pause);
      }
    };
    const now = () => {
      if (next) clearTimeout(next);
      next = null;
      pause = FIRST_PAUSE_MS;
      if (document.visibilityState !== 'hidden') again();
      update();
    };
    ask.current = now;
    const offReads = subscribeFailures(gameId, update);
    const offLine = subscribeLine(gameId, update);
    window.addEventListener('online', now);
    document.addEventListener('visibilitychange', now);
    update();
    return () => {
      offReads();
      offLine();
      window.removeEventListener('online', now);
      document.removeEventListener('visibilitychange', now);
      if (grace) clearTimeout(grace);
      if (next) clearTimeout(next);
    };
  }, [gameId]);
  // A press does not wait behind a read that may never answer.
  const retry = useCallback(() => { retryReads(); ask.current(); }, []);
  const mine = state.gameId === gameId;
  return { stale: mine ? state.stale : null, theme: mine ? state.theme : null, retry };
}
