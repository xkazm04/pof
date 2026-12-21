'use client';

/**
 * When the open game may have moved on, and the page should ask: the game's status stream (one `status.changed` per
 * committed status write), and the tab or window coming back after a while. The stream is held only while the tab is
 * visible: a browser allows six connections to one server, and a stream keeps one of them.
 */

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
    es = new EventSource(`/api/games/${encodeURIComponent(gameId)}/status/stream?after=${NO_REPLAY}`);
    es.onmessage = (m) => { if (String(m.data).includes('"status.changed"')) soon(); };
    // A stream that broke and came back may have missed a write.
    es.onopen = () => { if (opened) soon(); opened = true; };
  };
  const close = () => { es?.close(); es = null; opened = false; };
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
    close();
    if (timer) clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('focus', back);
    window.removeEventListener('blur', onBlur);
  };
}
