'use client';

/**
 * Picks where a game's Floor Plan is read from (brief WP-U1 item 1): `apiSource` when the server answers `/floor` for
 * the game; otherwise, in development only, `fixtureSource` (the prototype's staged data, labelled on the page). In
 * production a game the server cannot answer for shows its error, never fixtures (decision 6: fixtures are dev/test).
 */
import { useEffect, useState } from 'react';
import type { PofTheme } from '@pof-std/contracts';
import { apiSource, fixtureSource, type FloorSource } from '../data/floorSource';
import { isFixtureGameId } from '@/lib/floor/fixtures';
import type { FloorL0 } from '@/lib/floor/types';

export type Picked =
  | { ok: true; gameId: string; source: FloorSource; mode: 'api' | 'fixture'; l0: FloorL0; theme: PofTheme | null; themeError?: string }
  | { ok: false; gameId: string; error: string };

const DEV = process.env.NODE_ENV !== 'production';
const cache = new Map<string, Promise<Picked>>();

async function pick(gameId: string): Promise<Picked> {
  const api = await apiSource.l0(gameId);
  let source: FloorSource, mode: 'api' | 'fixture', l0: FloorL0;
  if (api.ok) { source = apiSource; mode = 'api'; l0 = api.data; }
  else if (DEV && isFixtureGameId(gameId)) {
    const fx = await fixtureSource.l0(gameId);
    if (!fx.ok) return { ok: false, gameId, error: fx.error };
    source = fixtureSource; mode = 'fixture'; l0 = fx.data;
  } else return { ok: false, gameId, error: api.error };
  const th = await source.theme(gameId);
  return { ok: true, gameId, source, mode, l0, theme: th.ok ? th.data : null, ...(th.ok ? {} : { themeError: th.error }) };
}

/** The source and plan of a game; `fresh` re-reads it (the open game), otherwise the session's first read is reused. */
export function pickSource(gameId: string, fresh = false): Promise<Picked> {
  const hit = cache.get(gameId);
  if (hit && !fresh) return hit;
  const p = pick(gameId).catch((e: unknown): Picked => ({ ok: false, gameId, error: e instanceof Error ? e.message : String(e) }));
  cache.set(gameId, p);
  return p;
}

/** The open game's plan: re-read when the game changes; `null` while loading. */
export function useFloorData(gameId: string): Picked | null {
  const [got, setGot] = useState<Picked | null>(null);
  useEffect(() => {
    let live = true;
    void pickSource(gameId, true).then((p) => { if (live) setGot(p); });
    return () => { live = false; };
  }, [gameId]);
  return got && got.gameId === gameId ? got : null;
}

/** The plans of several games (the switcher's area counts), read once per session. */
export function useFloorSummaries(ids: readonly string[]): ReadonlyMap<string, Picked> {
  const [map, setMap] = useState<ReadonlyMap<string, Picked>>(new Map());
  const key = ids.join('|');
  useEffect(() => {
    let live = true;
    for (const id of key.split('|').filter(Boolean)) {
      void pickSource(id).then((p) => { if (live) setMap((m) => (m.get(id) === p ? m : new Map(m).set(id, p))); });
    }
    return () => { live = false; };
  }, [key]);
  return map;
}
