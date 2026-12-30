'use client';

/**
 * When the open game may have moved on, and the page should ask: the game's status stream (one `status.changed` per
 * committed write), and the tab or window coming back after a while. A broken stream is reported (`./health`). The
 * stream is held only while the tab is visible: a browser allows six connections to one server, and a stream keeps one.
 */

import { lineBack, lineBroke, offerReopen } from './health';
import { looseObject } from '@/lib/floor/doorText';

/** Signals closer together than this are answered by one refresh. */
const SETTLE_MS = 2000;
/** Away for less than this is not worth asking about. */
const AWAY_MS = 10_000;
/** Follow from now on: opening the stream asks once, which covers what the buffered events would announce. */
const NO_REPLAY = Number.MAX_SAFE_INTEGER;

export function watchGame(gameId: string, refresh: (seriesGames: readonly string[], refreshOpen: boolean) => void): () => void {
  let es: EventSource | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let last = Date.now();
  let left = Date.now();

  const seriesGames = new Set<string>();
  let refreshOpen = false;
  const now = () => {
    timer = null;
    last = Date.now();
    const games = [...seriesGames];
    seriesGames.clear();
    const openChanged = refreshOpen || games.includes(gameId);
    refreshOpen = false;
    refresh(games, openChanged);
  };
  const soon = (openChanged = true) => {
    refreshOpen ||= openChanged;
    timer ??= setTimeout(now, Math.max(0, SETTLE_MS - (Date.now() - last)));
  };

  const open = () => {
    if (es || typeof EventSource === 'undefined') return;
    const line = new EventSource(`/api/games/${encodeURIComponent(gameId)}/status/stream?after=${NO_REPLAY}`);
    es = line;
    es.onerror = () => {
      lineBroke(gameId);
      // A refused stream is closed for good: the next retry opens a new one.
      if (line.readyState === 2 && es === line) es = null;
    };
    es.onmessage = (m) => {
      const event = looseObject(String(m.data));
      if (event?.type !== 'status.changed' && event?.type !== 'series.current' && event?.type !== 'series.changed') return;
      const series = event.series;
      if (series && typeof series === 'object' && 'games' in series && Array.isArray(series.games)) {
        for (const game of series.games) if (typeof game === 'string') seriesGames.add(game);
      }
      soon(event.type === 'status.changed');
    };
    // What was written before it opened, or while it was broken, was not announced here.
    es.onopen = () => { lineBack(gameId); soon(); };
  };
  const close = () => { es?.close(); es = null; lineBack(gameId); };
  const unoffer = offerReopen(gameId, () => {
    if (es?.readyState === 1 || document.visibilityState === 'hidden') return;
    es?.close();
    es = null;
    open();
  });
  const back = () => { if (Date.now() - left > AWAY_MS) soon(); left = Date.now(); };
  const onVisible = () => {
    if (document.visibilityState === 'visible') { open(); back(); } else { left = Date.now(); close(); }
  };
  const onBlur = () => { left = Date.now(); };

  if (document.visibilityState !== 'hidden') open();
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('focus', back);
  window.addEventListener('blur', onBlur);
  return () => {
    unoffer();
    close();
    if (timer) clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('focus', back);
    window.removeEventListener('blur', onBlur);
  };
}
