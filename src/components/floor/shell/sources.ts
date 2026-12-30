'use client';

/**
 * Picks where a game's Floor Plan is read from: `apiSource`, and a game the server cannot answer for shows its error,
 * in development too. `fixtureSource` (the prototype's staged data, labelled on every layer) is used only when the
 * address asks for it (`./sample`); it is then the whole page's source and the server's models are not read.
 *
 * What is read when: the open game's plan, its theme and the models of the place the address names, all at once and
 * from the moment this module loads (`warm`), so nothing waits in line behind the games list; the other games' plans
 * (the switcher's counts) one by one, after the open game is on the page. Everything goes through the session cache
 * (`../data/floorCache`), so reading again is free.
 *
 * `useFloorData` hands out a new `source` object when something the page shows changed (a write of the page, or a
 * change on the server heard through `../data/live`, or a file on the page replaced on disk, `../data/mediaWatch`), so
 * every effect that depends on `source` reads again by itself.
 */
import { useEffect, useState } from 'react';
import type { PofTheme } from '@pof-std/contracts';
import { apiSource, fixtureSource, invalidateFloor, refreshFloor, subscribeFloor, type FloorSource } from '../data/floorSource';
import { watchGame } from '../data/live';
import { subscribeMedia, watchMedia } from '../data/mediaWatch';
import { modelsOf, placeInAddress, prefetchPlace } from '../data/prefetch';
import { FLOOR_PATH, gameInAddress } from '@/lib/floor/url';
import { floorRoutes } from '@/lib/floor/routes';
import type { FloorL0 } from '@/lib/floor/types';
import { rememberedGame } from './paint';
import { sampleAsked } from './sample';

/** A game's plan and where it was read from (what the switcher and Find need). */
export type PickedPlan =
  | { ok: true; gameId: string; source: FloorSource; mode: 'api' | 'fixture'; l0: FloorL0 }
  | { ok: false; gameId: string; error: string };
/** The open game: its plan and its theme. */
export type Picked =
  | (Extract<PickedPlan, { ok: true }> & { theme: PofTheme | null; themeError?: string })
  | Extract<PickedPlan, { ok: false }>;

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The source and plan of a game. */
export async function pickSource(gameId: string): Promise<PickedPlan> {
  try {
    const source = sampleAsked() ? fixtureSource : apiSource;
    const l0 = await source.l0(gameId);
    return l0.ok ? { ok: true, gameId, source, mode: source === apiSource ? 'api' : 'fixture', l0: l0.data } : { ok: false, gameId, error: l0.error };
  } catch (e) {
    return { ok: false, gameId, error: messageOf(e) };
  }
}

async function pickOpen(gameId: string): Promise<Picked> {
  // Asked beside the plan, not after it; sample data reads its own theme below.
  const asked = sampleAsked() ? null : apiSource.theme(gameId);
  const p = await pickSource(gameId);
  if (!p.ok) return p;
  const th = await (p.mode === 'api' && asked ? asked : p.source.theme(gameId));
  return { ...p, theme: th.ok ? th.data : null, ...(th.ok ? {} : { themeError: th.error }) };
}

/** What the session already holds of the game, for a first frame without a loading state. */
function heldOpen(gameId: string): Picked | null {
  if (sampleAsked()) return null;
  const l0 = apiSource.peek?.l0(gameId), theme = apiSource.peek?.theme(gameId);
  return l0 && theme !== undefined ? { ok: true, gameId, source: apiSource, mode: 'api', l0, theme } : null;
}

/** The open game's first read; the switcher's reads of the other games wait for it. */
let opening: Promise<unknown> = Promise.resolve();

/** Reads the address's game before React has mounted anything. */
function warm(): void {
  if (typeof window === 'undefined' || window.location.pathname !== FLOOR_PATH || sampleAsked()) return;
  const gameId = gameInAddress(window.location.search) ?? rememberedGame();
  if (!gameId) return;
  opening = Promise.all([apiSource.l0(gameId), apiSource.theme(gameId)]);
  prefetchPlace(apiSource, gameId, placeInAddress(window.location.search));
}
warm();

/** The open game's plan: re-read when the game changes or something on the page did; `null` while first loading. */
export function useFloorData(gameId: string): Picked | null {
  const [got, setGot] = useState<Picked | null>(null);
  useEffect(() => {
    let live = true;
    let asked = 0;
    const read = (renew: boolean) => {
      const n = ++asked;
      const p = pickOpen(gameId);
      opening = p;
      void p.then((next) => {
        if (!live || n !== asked) return;
        setGot((was) => {
          const same = was?.gameId === gameId ? was : null;
          // A refresh that failed keeps the plan on the page (with the instant it was read); the next signal asks again.
          if (same?.ok && !next.ok) return same;
          if (!next.ok) return next;
          if (same?.ok && !renew && same.l0 === next.l0 && same.theme === next.theme && same.mode === next.mode) return same;
          const source = same?.ok && !renew && same.mode === next.mode ? same.source : { ...next.source };
          return { ...next, source };
        });
      });
    };
    read(false);
    // Sample data never changes, so there is nothing to follow.
    if (sampleAsked()) return () => { live = false; };
    prefetchPlace(apiSource, gameId, placeInAddress(window.location.search));
    let soon: ReturnType<typeof setTimeout> | null = null;
    const renew = () => { soon ??= setTimeout(() => { soon = null; read(true); }, 0); };
    const unsubscribe = subscribeFloor(gameId, renew);
    const unmedia = subscribeMedia(gameId, renew);
    const unwatchMedia = watchMedia(gameId);
    const unwatch = watchGame(gameId, (seriesGames, refreshOpen) => {
      if (seriesGames.includes(gameId)) invalidateFloor(gameId);
      if (refreshOpen) refreshFloor(gameId, modelsOf(gameId, placeInAddress(window.location.search)));
      for (const id of seriesGames) {
        if (id === gameId) continue;
        invalidateFloor(id);
        if (apiSource.peek?.l0(id)) refreshFloor(id, [floorRoutes.l0(id)]);
      }
    });
    return () => { live = false; unsubscribe(); unmedia(); unwatchMedia(); unwatch(); if (soon) clearTimeout(soon); };
  }, [gameId]);
  if (got?.gameId === gameId) return got;
  // Switching to a game the session holds shows it in the same frame (never on the first render: the server's was empty).
  return got ? heldOpen(gameId) : null;
}

const idle = () => new Promise<void>((go) => {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(() => go(), { timeout: 1500 }); else setTimeout(go, 200);
});

/**
 * The plans of several games (the switcher's area counts), read once per session, after the open game's. One that could
 * not be read is asked again when the owner comes back to the page.
 */
export function useFloorSummaries(ids: readonly string[]): ReadonlyMap<string, PickedPlan> {
  const [map, setMap] = useState<ReadonlyMap<string, PickedPlan>>(new Map());
  const key = ids.join('|');
  useEffect(() => {
    let live = true;
    const games = key.split('|').filter(Boolean);
    const read = async (id: string) => {
      const p = await pickSource(id);
      if (live) setMap((m) => new Map(m).set(id, p));
    };
    const stops = sampleAsked() ? [] : games.map((id) => subscribeFloor(id, (url) => {
      if (!url || url === floorRoutes.l0(id)) void read(id);
    }));
    void (async () => {
      // A tick, so the open game's own effect has asked first.
      await new Promise((go) => { setTimeout(go, 0); });
      await opening.catch(() => {});
      for (const id of games) {
        if (!live) return;
        if (apiSource.peek?.l0(id) === undefined) await idle();
        if (live) await read(id);
      }
    })();
    return () => { live = false; for (const stop of stops) stop(); };
  }, [key]);
  const failed = [...map.values()].filter((p) => !p.ok).map((p) => p.gameId).join('|');
  useEffect(() => {
    if (!failed) return;
    let live = true;
    const again = () => {
      for (const id of failed.split('|')) void pickSource(id).then((p) => { if (live && p.ok) setMap((m) => new Map(m).set(id, p)); });
    };
    window.addEventListener('focus', again);
    return () => { live = false; window.removeEventListener('focus', again); };
  }, [failed]);
  return map;
}
