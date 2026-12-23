'use client';

/**
 * A picture, sound, video or model that was replaced on disk under the same name, seen on an open page. No write to
 * Poof need announce it, so the page asks: every `POLL_MS`, while visible, one request names the media files that are
 * on the page now and answers their time and size (`POST /files/stamps`: a stat each, no file is read, nothing is
 * watched). A file that changed gets `&r=<stamp>` in its address from then on (`revisionOf`, used by
 * `apiSource.mediaUrl`), so only that file is downloaded again and every other address stays as it was.
 *
 * An element says which file it shows with `src` or `poster`; one that loads by script says it with `data-media`.
 */
import { floorRoutes } from '@/lib/floor/routes';
import type { ApiResponse } from '@/types/api';

export const POLL_MS = 10_000;

type Stamps = { now: number; files: Record<string, [stamp: string, changedMs: number]> };

interface Game { seen: Map<string, string>; revised: Map<string, string>; checkedAt?: number; listeners: Set<() => void> }
const games = new Map<string, Game>();

function gameOf(gameId: string): Game {
  let g = games.get(gameId);
  if (!g) games.set(gameId, (g = { seen: new Map(), revised: new Map(), listeners: new Set() }));
  return g;
}

/** The revision of a file that was seen to change, or undefined: its address is the plain one. */
export const revisionOf = (gameId: string, path: string): string | undefined => games.get(gameId)?.revised.get(path);

/** The same file whatever its version: what an element is keyed on, so a new version replaces the picture in place. */
export const fileOf = (url: string): string => url.replace(/&[rv]=[^&]*/g, '');

/** Called after at least one file of the game got a new revision. */
export function subscribeMedia(gameId: string, cb: () => void): () => void {
  const { listeners } = gameOf(gameId);
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

/** The game's media files that the page shows now. */
export function mediaOnPage(gameId: string, root: ParentNode = document): string[] {
  const route = floorRoutes.media(gameId, '').split('?')[0];
  const paths = new Set<string>();
  for (const el of root.querySelectorAll('[src], [poster], [data-media]')) {
    for (const name of ['src', 'poster', 'data-media']) {
      const url = el.getAttribute(name);
      if (!url?.startsWith(`${route}?`)) continue;
      const path = new URLSearchParams(url.slice(route.length + 1)).get('path');
      if (path) paths.add(path);
    }
  }
  return [...paths];
}

async function check(gameId: string): Promise<void> {
  const paths = mediaOnPage(gameId);
  if (!paths.length) return;
  const res = await fetch(`/api/games/${encodeURIComponent(gameId)}/files/stamps`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paths }),
  });
  const body = (await res.json()) as ApiResponse<Stamps>;
  if (!body.success) return;
  const g = gameOf(gameId);
  const before = g.checkedAt ?? performance.timeOrigin;
  let changed = false;
  for (const [path, [stamp, changedMs]] of Object.entries(body.data.files)) {
    const was = g.seen.get(path);
    g.seen.set(path, stamp);
    // Seen for the first time and written since the last look: the element may hold the version before.
    if (was === undefined ? changedMs > before : was !== stamp) {
      g.revised.set(path, stamp.replace(/[^0-9]/g, '.'));
      changed = true;
    }
  }
  g.checkedAt = body.data.now;
  if (changed) for (const cb of [...g.listeners]) cb();
}

/** Looks while the page is visible: every `POLL_MS`, and at once when it is shown again. */
export function watchMedia(gameId: string): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let busy = false, stopped = false;
  const stop = () => { if (timer) clearTimeout(timer); timer = null; };
  const arm = () => { stop(); if (!stopped && document.visibilityState !== 'hidden') timer = setTimeout(look, POLL_MS); };
  const look = () => {
    if (busy) return;
    busy = true;
    // A server that does not answer is said by the page's own notice, not here.
    void check(gameId).catch(() => {}).finally(() => { busy = false; arm(); });
  };
  const onVisible = () => { if (document.visibilityState === 'hidden') stop(); else look(); };
  arm();
  document.addEventListener('visibilitychange', onVisible);
  return () => { stopped = true; stop(); document.removeEventListener('visibilitychange', onVisible); };
}
