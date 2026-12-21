'use client';

/**
 * Loads Find's index through each game's `FloorSource` when Find opens (never at boot): the open game first, the
 * other games after it. Each game is read once per session.
 */
import { useEffect, useState } from 'react';
import { pickSource } from '../shell/sources';
import { indexGame, type FindDoc } from './findIndex';

const cache = new Map<string, Promise<FindDoc[]>>();

async function load(gameId: string): Promise<FindDoc[]> {
  const p = await pickSource(gameId);
  if (!p.ok) return [];
  const { source, l0 } = p;
  const [l1s, l2i, lore, hall] = await Promise.all([
    Promise.all(l0.areas.map((a) => source.l1(gameId, a.id))),
    source.l2Index(gameId),
    source.lore(gameId),
    source.hall(gameId),
  ]);
  return indexGame({
    gameId, l0,
    l1: l1s.flatMap((r) => (r.ok && r.data ? [r.data] : [])),
    l2Index: l2i.ok ? l2i.data : {},
    lore: lore.ok ? lore.data : null,
    hall: hall.ok ? hall.data : undefined,
  });
}

export function gameDocs(gameId: string): Promise<FindDoc[]> {
  const hit = cache.get(gameId);
  if (hit) return hit;
  const p = load(gameId).catch(() => [] as FindDoc[]);
  cache.set(gameId, p);
  return p;
}

/** Every loaded game's documents, the open game first; `loading` until all have answered. */
export function useFindIndex(open: boolean, gameId: string, games: readonly string[]): { docs: FindDoc[]; loading: boolean } {
  const [got, setGot] = useState<{ key: string; byGame: ReadonlyMap<string, FindDoc[]> }>({ key: '', byGame: new Map() });
  const ids = [gameId, ...games.filter((g) => g !== gameId)];
  const key = ids.join('|');
  useEffect(() => {
    if (!open) return;
    let live = true;
    for (const id of key.split('|')) {
      void gameDocs(id).then((docs) => {
        if (!live) return;
        setGot((o) => {
          const byGame = new Map(o.key === key ? o.byGame : []);
          byGame.set(id, docs);
          return { key, byGame };
        });
      });
    }
    return () => { live = false; };
  }, [open, key]);
  const byGame = got.key === key ? got.byGame : new Map<string, FindDoc[]>();
  return { docs: ids.flatMap((id) => byGame.get(id) ?? []), loading: ids.some((id) => !byGame.has(id)) };
}
