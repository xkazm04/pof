'use client';

/** Find's live index for the games on the page: what is searchable now, and what is still being read. */
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { GameIndex } from './engine';
import { findState, loadFind, onFindState, type FindState } from './loader';

export interface FindIndexes {
  indexes: GameIndex[];
  own: GameIndex | undefined;
  version: number;
  /** Still reading: rooms read of the open game while it loads, else how many other games are left. */
  reading: { rooms?: { read: number; of: number }; games: number } | null;
  failed: number;
}

const EMPTY: FindState = { games: new Map(), version: 0 };

export function useFindIndex(gameId: string, games: readonly string[], roomId?: string): FindIndexes {
  const s = useSyncExternalStore(onFindState, findState, () => EMPTY);
  const key = [gameId, ...games.filter((g) => g !== gameId)].join('|');
  useEffect(() => { void loadFind(key.split('|'), roomId); }, [key, roomId]);
  return useMemo(() => {
    const ids = key.split('|');
    const own = s.games.get(gameId);
    const left = ids.filter((id) => !s.games.get(id)?.done).length;
    return {
      indexes: ids.flatMap((id) => s.games.get(id)?.index ?? []),
      own: own?.index ?? undefined,
      version: s.version,
      reading: left ? { games: left, ...(own && !own.done ? { rooms: { read: own.read, of: own.of } } : {}) } : null,
      failed: ids.reduce((t, id) => t + (s.games.get(id)?.failed ?? 0) + (s.games.get(id)?.error ? 1 : 0), 0),
    };
  }, [s, key, gameId]);
}
