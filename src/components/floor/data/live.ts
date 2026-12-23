'use client';

/**
 * When the open game may have moved on, and the page should ask: the game's status stream (one `status.changed` per
 * committed write), and the tab or window coming back after a while. A broken stream is reported (`./health`). The stream is held only while the tab is
 * visible: a browser allows six connections to one server, and a stream keeps one of them.
 */

import { lineBack, lineBroke, offerReopen } from './health';

/** Signals closer together than this are answered by one refresh. */
const SETTLE_MS = 2000;
/** Away for less than this is not worth asking about. */
const AWAY_MS = 10_000;
/** Follow from now on: the page has just read the state the buffered events would announce. */
const NO_REPLAY = Number.MAX_SAFE_INTEGER;

export function watchGame(gameId: string, refresh: () => void): () => void {
  let es: EventSource | null = null;
  let opened = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let last = Date.now();
  let left = Date.now();

  const now = () => { timer = null; last = Date.now(); refresh(); };
  const soon = () => { timer ??= setTimeout(now, Math.max(0, SETTLE_MS - (Date.now() - last))); };

  const open = () => {
    if (es || typeof EventSource === 'undefined') return;
    const line = new EventSource(`/api/games/${encodeURIComponent(gameId)}/status/stream?after=${NO_REPLAY}`);
    es = line;
    es.onerror = () => {
      lineBroke(gameId);
      // What was written while it was down is read when it opens again.
      opened = true;
      // A refused stream is closed for good: the next retry opens a new one.
      if (line.readyState === 2 && es === line) es = null;
    };
    es.onmessage = (m) => { if (String(m.data).includes('"status.changed"')) soon(); };
    // A stream that broke and came back may have missed a write.
    es.onopen = () => { lineBack(gameId); if (opened) soon(); opened = true; };
  };
  const close = () => { es?.close(); es = null; opened = false; lineBack(gameId); };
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
