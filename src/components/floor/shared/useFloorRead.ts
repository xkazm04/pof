'use client';

/**
 * A place's read model through the `FloorSource`, starting from what is held, kept when a later check fails, and read
 * again when the server says it moved. `load` and `peek` are module functions, so their identity never changes.
 */
import { useCallback, useEffect, useState } from 'react';
import type { Result } from '@/types/result';
import { subscribeFloor, type FloorSource } from '../data/floorSource';

export type PlaceRead<T> = { data: T } | { error: string };

export function useFloorRead<T>(
  source: FloorSource, gameId: string,
  load: (source: FloorSource, gameId: string) => Promise<Result<T, string>>,
  peek: (source: FloorSource, gameId: string) => T | undefined,
): { read: PlaceRead<T> | null; retry: () => void } {
  const [got, setGot] = useState<{ gameId: string; read: PlaceRead<T> } | null>(null);
  const [tries, setTries] = useState(0);
  const mine = got?.gameId === gameId ? got.read : null;
  const held = mine ? undefined : peek(source, gameId);
  useEffect(() => {
    let live = true;
    const look = () => {
      void load(source, gameId).then((r) => {
        if (!live) return;
        setGot((was) => {
          if (r.ok) return { gameId, read: { data: r.data } };
          return was?.gameId === gameId && 'data' in was.read ? was : { gameId, read: { error: r.error } };
        });
      });
    };
    look();
    const stop = subscribeFloor(gameId, look);
    return () => { live = false; stop(); };
  }, [source, gameId, load, tries]);
  const retry = useCallback(() => { setGot(null); setTries((n) => n + 1); }, []);
  return { read: mine ?? (held !== undefined ? { data: held } : null), retry };
}
