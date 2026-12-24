'use client';

/** Find's live index for the games on the page: what is searchable now, and what is still being read. */
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { FindDoc } from './docs';
import type { GameIndex } from './engine';
import type { Old } from './kept';
import { findState, loadFind, onFindState, type FindState } from './loader';

export interface FindIndexes {
  indexes: GameIndex[];
  own: GameIndex | undefined;
  version: number;
  /** Still reading: rooms read of the open game while it loads, else how many other games are left. */
  reading: { rooms?: { read: number; of: number }; games: number } | null;
  failed: number;
  /** The open game's Hall queue as documents, or why it is not known. */
  waiting: readonly FindDoc[] | 'checking' | 'unread' | undefined;
  /** The games whose Hall is being read again after a write: their old marks are not shown. */
  checking: ReadonlySet<string>;
  /** Shown although it could not be refreshed: which games, how many of their parts (0 = a whole game), from when. */
  old: (Old & { title?: string }) | null;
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
    let waiting: FindIndexes['waiting'] = typeof own?.waits === 'string' ? own.waits : undefined;
    if (Array.isArray(own?.waits)) {
      const hall = new Map<string, FindDoc>();
      for (const d of own.index?.docs ?? []) if (d.kind === 'hall' && !hall.has(d.id)) hall.set(d.id, d);
      waiting = (own.waits as readonly string[]).flatMap((id) => hall.get(id) ?? []);
    }
    const olds = ids.flatMap((id) => { const g = s.games.get(id); return g?.old ? [{ ...g.old, title: g.index?.docs[0]?.gameTitle ?? id }] : []; });
    const whole = olds.find((o) => o.parts === 0);
    return {
      waiting,
      checking: new Set(ids.filter((id) => s.games.get(id)?.waits === 'checking')),
      old: olds.length ? { parts: whole ? 0 : olds.reduce((t, o) => t + o.parts, 0), since: Math.min(...olds.map((o) => o.since)), ...(whole ? { title: whole.title } : {}) } : null,
      indexes: ids.flatMap((id) => s.games.get(id)?.index ?? []),
      own: own?.index ?? undefined,
      version: s.version,
      reading: left ? { games: left, ...(own && !own.done ? { rooms: { read: own.read, of: own.of } } : {}) } : null,
      failed: ids.reduce((t, id) => t + (s.games.get(id)?.failed ?? 0) + (s.games.get(id)?.error ? 1 : 0), 0),
    };
  }, [s, key, gameId]);
}
