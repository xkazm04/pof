'use client';

/**
 * Reads everything a room page shows through `FloorSource` (never `fetch`): the plan (for the wing and the rail), the
 * room's collection, a merged guest's collection (Quests reads its Dialogue lines and the TEMP voice notes), which rows
 * open an L2, and the game's theme for its symbol art. One request per (game, room); a stale answer is dropped. What the
 * session already holds is the first frame (back, forward and a prefetched room open without a loading state); when the
 * source is renewed the room stays on the page until the new collection is here. A part that cannot be read keeps what
 * the page already has of it; with nothing to keep the room says so (`failed`), never that it is empty.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PofTheme } from '@pof-std/contracts';
import type { FloorHall, FloorL0, FloorL1, FloorL2Index } from '@/lib/floor/types';
import type { FloorSource } from '../data/floorSource';
import { guestOf, hostRoom } from './model/story';

export interface RoomData {
  /** The room shown: a merged room opens as its host (`dialogue` -> `quests`). */
  room: string;
  /** The URL named the merged guest: open on its view. */
  openedAsGuest: boolean;
  l0: FloorL0 | null;
  /** `null` = the game has nothing for this room; when the read failed instead, `failed` says why. */
  collection: FloorL1 | null;
  failed: string | null;
  guest: FloorL1 | null;
  voice: FloorL1 | null;
  index: FloorL2Index;
  /** The game's Graphics page has pictures. */
  graphics: boolean;
  theme: PofTheme | null;
  /** What the Hall holds, for what of this room waits for the owner; `null` = it could not be read. */
  hall: FloorHall | null;
}

export type RoomLoad = { status: 'loading' } | { status: 'error'; error: string } | { status: 'ready'; data: RoomData };

/** The per-quest voice notes ("all N voiced TEMP") the Quests room reads its TEMP counts from. */
const VOICE_ROOM = 'voice-lines';

const value = <T,>(r: { ok: true; data: T } | { ok: false; error: string }, fallback: T): T => (r.ok ? r.data : fallback);

/** The parts RoomPage can render as the room body. */
function hasRoomContent(data: RoomData | null): boolean {
  const c = data?.collection;
  return Boolean(c && (c.rows.length || c.facts?.length || c.lists?.length || c.cards?.length));
}

/** `kept`: what the page shows of this room now, asked for once the answers are here. */
async function load(source: FloorSource, gameId: string, asked: string, theme: PofTheme | null | undefined, kept: () => RoomData | null): Promise<RoomLoad> {
  const l0r = await source.l0(gameId);
  const l0 = value(l0r, kept()?.l0 ?? null);
  const room = l0 ? hostRoom(asked, (r) => l0.areas.some((a) => a.id === r)) : asked;
  const onPlan = (r: string) => !l0 || l0.areas.some((a) => a.id === r);
  // A merged guest is never on the plan (L0 folds `dialogue` into Quests): ask for it whenever its host room is.
  // A room no source fills reads `null`, an absence, not an error.
  const guest = guestOf(room);
  const guestId = guest && onPlan(room) ? guest : null;
  const none = Promise.resolve({ ok: true as const, data: null });
  const [c, g, v, ix, th, h] = await Promise.all([
    source.l1(gameId, room),
    guestId ? source.l1(gameId, guestId) : none,
    guestId && onPlan(VOICE_ROOM) ? source.l1(gameId, VOICE_ROOM) : none,
    source.l2Index(gameId),
    theme === undefined ? source.theme(gameId) : Promise.resolve({ ok: true as const, data: theme }),
    source.hall(gameId),
  ]);
  // The index came with the directory, so this answers from what is already held.
  const dir = source.directory ? await source.directory(gameId) : null;
  const now = kept(), was = now?.room === room ? now : null;
  if (!c.ok && !l0) return { status: 'error', error: c.error };
  return {
    status: 'ready',
    data: {
      room, openedAsGuest: room !== asked, l0,
      collection: value(c, was?.collection ?? null), failed: c.ok || hasRoomContent(was) ? null : c.error,
      guest: value(g, was?.guest ?? null), voice: value(v, was?.voice ?? null), index: value(ix, was?.index ?? {}),
      graphics: dir?.ok ? Boolean(dir.data.graphics) : was?.graphics ?? false, theme: value(th, was?.theme ?? null), hall: value(h, was?.hall ?? null),
    },
  };
}

/** The same models again (the cache answers with the same objects): nothing to draw. */
function sameLoad(a: RoomLoad, b: RoomLoad): boolean {
  if (a.status !== 'ready' || b.status !== 'ready') return false;
  const x = a.data, y = b.data;
  return x.room === y.room && x.l0 === y.l0 && x.collection === y.collection && x.failed === y.failed && x.guest === y.guest && x.voice === y.voice && x.index === y.index && x.graphics === y.graphics && x.theme === y.theme && x.hall === y.hall;
}

/** The room from what the source already holds, or null when any part of it must still be read. */
function heldRoom(source: FloorSource, gameId: string, asked: string, theme: PofTheme | null | undefined): RoomLoad | null {
  const peek = source.peek;
  const l0 = peek?.l0(gameId), index = peek?.l2Index(gameId);
  if (!peek || !l0 || !index) return null;
  const on = (r: string) => l0.areas.some((a) => a.id === r);
  const room = hostRoom(asked, on);
  const guest = guestOf(room);
  const guestId = guest && on(room) ? guest : null;
  const collection = peek.l1(gameId, room);
  const g = guestId ? peek.l1(gameId, guestId) : null;
  const voice = guestId && on(VOICE_ROOM) ? peek.l1(gameId, VOICE_ROOM) : null;
  const th = theme === undefined ? peek.theme(gameId) : theme;
  const hall = peek.hall(gameId);
  if (collection === undefined || g === undefined || voice === undefined || th === undefined || hall === undefined) return null;
  return { status: 'ready', data: { room, openedAsGuest: room !== asked, l0, collection, failed: null, guest: g, voice, index, graphics: Boolean(peek.directory(gameId)?.graphics), theme: th, hall } };
}

/**
 * `theme`: the theme the shell has switched on (its art set), `null` when the owner switched the game theme off;
 * `undefined` = read the game's own theme from the source. `attempt`: another number reads again.
 */
export function useRoomData(source: FloorSource, gameId: string, room: string, theme: PofTheme | null | undefined, attempt = 0): RoomLoad {
  const key = `${gameId}/${room}/${theme === undefined ? 'src' : theme ? theme.art?.set ?? 'game' : 'none'}`;
  const [state, setState] = useState<{ key: string; load: RoomLoad }>({ key: '', load: { status: 'loading' } });
  const read = state.key === key;
  const held = useMemo(() => (read ? null : heldRoom(source, gameId, room, theme)), [read, source, gameId, room, theme]);
  const now: RoomLoad = read ? state.load : held ?? { status: 'loading' };
  const shown = useRef<{ key: string; data: RoomData | null }>({ key, data: null });
  useEffect(() => { shown.current = { key, data: now.status === 'ready' ? now.data : null }; });
  useEffect(() => {
    let live = true;
    const kept = () => (shown.current.key === key ? shown.current.data : null);
    load(source, gameId, room, theme, kept).then(
      (r) => { if (live) setState((was) => (was.key === key && sameLoad(was.load, r) ? was : { key, load: r })); },
      (e: unknown) => {
        if (!live) return;
        const data = kept();
        if (hasRoomContent(data)) return;
        const error = e instanceof Error ? e.message : String(e);
        setState({ key, load: data ? { status: 'ready', data: { ...data, failed: error } } : { status: 'error', error } });
      },
    );
    return () => { live = false; };
  }, [source, gameId, room, theme, key, attempt]);
  return now;
}
