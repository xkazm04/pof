'use client';

/**
 * Whether the codex room shows the Stripboard. The Stripboard draws its own loading, error and "no lore yet", so only a
 * game whose codex is a catalog room too (its area has `health`) has to look at the lore document to decide.
 *
 * The document is large, so it is not read at the start: a link or a click into the room reads it, a hover reads it
 * ahead (`prefetchRoom`), and otherwise it is read once the page has settled, so the room still opens at once.
 */
import { useEffect, useState } from 'react';
import type { FloorL0 } from '@/lib/floor/types';
import { LORE_SELECTION_KINDS, type FloorAt } from '@/lib/floor/url';
import { prefetchRoom } from '../data/prefetch';
import type { FloorSource } from '../data/floorSource';

export const LORE_ROOM = 'codex';
/** The page's own reads (plan, theme, pictures, the other games' counts) go first. */
export const LORE_SETTLE_MS = 3000;
const KINDS: readonly string[] = LORE_SELECTION_KINDS;

export function useLoreRoom(source: FloorSource | null, l0: FloorL0 | null, gameId: string, at: FloorAt): boolean {
  const [read, setRead] = useState<{ gameId: string; has: boolean } | null>(null);
  const area = l0?.areas.find((a) => a.id === LORE_ROOM);
  const here = (at.layer === 'room' || (at.layer === 'item' && KINDS.includes(at.kind))) && at.room === LORE_ROOM;
  const mustLook = here && !!area?.health;
  useEffect(() => {
    if (!source || !mustLook) return;
    let live = true;
    void source.lore(gameId).then((r) => { if (live) setRead({ gameId, has: r.ok && !!r.data }); });
    return () => { live = false; };
  }, [source, gameId, mustLook]);

  const ahead = !!source && !!area && !here;
  useEffect(() => {
    if (!ahead || !source) return;
    let idle = 0;
    const settle = setTimeout(() => {
      if (typeof requestIdleCallback === 'function') idle = requestIdleCallback(() => prefetchRoom(source, gameId, LORE_ROOM));
      else prefetchRoom(source, gameId, LORE_ROOM);
    }, LORE_SETTLE_MS);
    return () => { clearTimeout(settle); if (idle) cancelIdleCallback(idle); };
  }, [ahead, source, gameId]);

  if (!here) return false;
  return !area?.health || (read?.gameId === gameId ? read.has : !!source?.peek?.lore(gameId));
}
