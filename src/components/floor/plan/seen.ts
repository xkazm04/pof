'use client';

/**
 * What changed since the owner last looked, per browser and per game. The first visit notes every room as it stands and
 * marks nothing; from then on a room stays marked until the owner opens it (by its tile, Find, a link, the room keys or
 * the list: whatever puts it in the address) or marks all as seen. Nothing is dropped because time passed. The rules are
 * in `changes/compare.ts`, the notes in `changes/notes.ts`.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { FloorL0 } from '@/lib/floor/types';
import { hostRoom } from '../rooms/model/story';
import { useFloorAt } from '../shell/route';
import { compare, lost, sinceWords, type RoomChange } from './changes/compare';
import { HALL, dayOf, figuresOf, firstNotes, noteOf, readNotes, readingsOf, recounted, writeNotes, type Note, type Notes, type Reading } from './changes/notes';
import type { RoomSummary } from './summary';

/** `more`: how many entries were added; absent when something else moved. `words` says which. */
export interface Change { more?: number; words: string }

export const KEY = 'poof.floor.seen.1:';
const EVENT = 'poof:floor-seen';

/** The marks of the tiles, from the same list the owner reads. */
export function marksOf(list: readonly RoomChange[]): Map<string, Change> {
  return new Map(list.filter((x) => !x.gone && x.id !== HALL).map((x) => {
    const more = x.lines.length === 1 ? x.lines[0].more : undefined;
    return [x.id, { ...(more ? { more } : {}), words: `${x.lines.map((l) => l.text).join('; ')}${sinceWords(x.at)}` }];
  }));
}

/** The note of a room the owner has just looked at. What could not be read keeps the figures from before. */
export function settled(old: Note | undefined, now: Reading, today: string): Note {
  const before = !now.damage || !old ? undefined : old.before ?? (lost(old, now) ? figuresOf(old) : undefined);
  return { ...noteOf(now, today), ...(before ? { before } : {}) };
}

function store(game: string): { get: () => string | null; set: (t: string) => void } {
  return {
    get: () => { try { return window.localStorage.getItem(KEY + game); } catch { return null; } },
    set: (t) => { try { window.localStorage.setItem(KEY + game, t); window.dispatchEvent(new Event(EVENT)); } catch { /* storage is off or full: nothing is settled */ } },
  };
}
const subscribe = (cb: () => void) => {
  window.addEventListener('storage', cb); window.addEventListener(EVENT, cb);
  return () => { window.removeEventListener('storage', cb); window.removeEventListener(EVENT, cb); };
};

export interface Seen {
  changes: ReadonlyMap<string, Change>;
  list: RoomChange[];
  since: string;
  /** Poof counts differently than when the notes were made; say it until the owner has read it. */
  notice: boolean;
  dismiss: () => void;
  markAll: () => void;
  /** Takes "mark all as seen" back, once. */
  undo: (() => void) | null;
}

/** `on` = false for staged data. */
export function useSeen(game: string, sums: readonly RoomSummary[], on: boolean, l0?: Pick<FloorL0, 'gameId' | 'blockers'>): Seen {
  const text = useSyncExternalStore(subscribe, () => store(game).get(), () => null);
  const readings = useMemo(() => readingsOf(sums, l0), [sums, l0]);
  const notes = useMemo<Notes | null>(() => (on && text !== null ? recounted(readNotes(text), readings, dayOf(new Date())) : null), [on, text, readings]);
  const [was, setWas] = useState<string | null>(null);

  // A game opened while it is empty keeps an empty note, so its first rooms are new.
  useEffect(() => { if (on && store(game).get() === null) store(game).set(writeNotes(firstNotes(readings, new Date()))); }, [game, readings, on]);
  useEffect(() => { if (notes && text !== null && readNotes(text).counting < notes.counting) store(game).set(writeNotes(notes)); }, [game, notes, text]);

  const list = useMemo(() => (notes ? compare(readings, notes, new Set(sums.map((s) => s.id))) : []), [notes, readings, sums]);
  const changes = useMemo(() => marksOf(list), [list]);

  // A room is looked at when the address names it, once per visit: what changes while it is open stays marked.
  const at = useFloorAt();
  const open = at.layer === 'room' || at.layer === 'item' ? hostRoom(at.room, (id) => readings.has(id)) : at.layer === 'hall' ? HALL : null;
  const visit = useRef<string | null>(null);
  useEffect(() => {
    if (open !== visit.current) visit.current = null;
    const now = open ? readings.get(open) : undefined;
    if (!open || visit.current === open || !notes || !now) return;
    visit.current = open;
    // Opening a room is moving on: the offer to take "mark all" back is gone with it.
    setWas(null);
    const rooms = new Map(notes.rooms).set(open, settled(notes.rooms.get(open), now, dayOf(new Date())));
    store(game).set(writeNotes({ ...notes, rooms }));
  }, [game, open, readings, notes]);

  const markAll = useCallback(() => {
    if (!notes) return;
    const today = dayOf(new Date());
    setWas(store(game).get());
    store(game).set(writeNotes({ counting: notes.counting, since: today, rooms: new Map([...readings].map(([id, r]) => [id, settled(notes.rooms.get(id), r, today)])) }));
  }, [game, notes, readings]);
  const undo = useCallback(() => { if (was !== null) store(game).set(was); setWas(null); }, [game, was]);
  const dismiss = useCallback(() => { if (notes) store(game).set(writeNotes({ counting: notes.counting, since: notes.since, rooms: notes.rooms })); }, [game, notes]);

  return { changes, list, since: notes?.since ?? '', notice: !!notes?.notice, dismiss, markAll, undo: was === null ? null : undo };
}
