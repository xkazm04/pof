'use client';

/**
 * Whether the codex room shows the Stripboard. The Stripboard draws its own loading, error and "no lore yet", so only a
 * game whose codex is a room of records too (its area counts `entities`) has to look at the lore document to decide.
 *
 * The document is large, so it is not read at the start: a link or a click into the room reads it, a hover reads it
 * ahead (`prefetchRoom`), and otherwise it is read once the page has settled, so the room still opens at once.
 *
 * A read that failed is not "no lore": a link to a row of the story opens the Stripboard, which says so and can try again;
 * the room itself stays the catalog room and the document is asked for again when the owner comes back to the window.
 */
import { useEffect, useState } from 'react';
import type { FloorL0 } from '@/lib/floor/types';
import { LORE_SELECTION_KINDS, type FloorAt } from '@/lib/floor/url';
import { prefetchRoom } from '../data/prefetch';
import type { FloorSource } from '../data/floorSource';
import { whenIdle } from './whenIdle';

export const LORE_ROOM = 'codex';
/** The page's own reads (plan, theme, pictures, the other games' counts) go first. */
export const LORE_SETTLE_MS = 3000;
const KINDS: readonly string[] = LORE_SELECTION_KINDS;

export function useLoreRoom(source: FloorSource | null, l0: FloorL0 | null, gameId: string, at: FloorAt): boolean {
  const [read, setRead] = useState<{ gameId: string; has: boolean; failed: boolean } | null>(null);
  const area = l0?.areas.find((a) => a.id === LORE_ROOM);
  const here = (at.layer === 'room' || (at.layer === 'item' && KINDS.includes(at.kind))) && at.room === LORE_ROOM;
  const records = !!area?.metrics.some((m) => m.label === 'entities');
  const mustLook = here && records;
  useEffect(() => {
    if (!source || !mustLook) return;
    let live = true;
    let failed = false;
    const look = () => { void source.lore(gameId).then((r) => { if (live) { failed = !r.ok; setRead({ gameId, has: r.ok && !!r.data, failed }); } }); };
    const again = () => { if (failed) { failed = false; look(); } };
    look();
    window.addEventListener('focus', again);
    return () => { live = false; window.removeEventListener('focus', again); };
  }, [source, gameId, mustLook]);

  const ahead = !!source && !!area && !here;
  useEffect(() => {
    if (!ahead || !source) return;
    let cancel = () => {};
    const settle = setTimeout(() => { cancel = whenIdle(() => prefetchRoom(source, gameId, LORE_ROOM)); }, LORE_SETTLE_MS);
    return () => { clearTimeout(settle); cancel(); };
  }, [ahead, source, gameId]);

  if (!here) return false;
  return !records || (read?.gameId === gameId ? read.has || (read.failed && at.layer === 'item') : !!source?.peek?.lore(gameId));
}
