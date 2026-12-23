'use client';

/**
 * What changed in a room since the owner last looked, per browser and per game. The first visit notes every room as it
 * stands and marks nothing; from then on a room is compared with its own note, and opening it (by its tile, Find, a link
 * or the room keys) writes a new one. Only counts the plan already shows are compared, so a mark never claims more than the two readings say.
 */
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { fmt, type RoomSummary } from './summary';

/** `more`: how many entries were added; absent when something else moved. `words` says which. */
export interface Change { more?: number; words: string }
interface Note { n: number | null; unit: string; done: number; reported?: number; state: string; at: string }

const KEY = 'poof.floor.seen.1:';
const EVENT = 'poof:floor-seen';
/** The owner's own calendar day: just after midnight UTC still names yesterday. */
const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Money moves on its own with every run in the studio: it is no news about a room. */
const compared = (s: RoomSummary) => (s.state === 'measured' || s.state === 'partial') && !s.money;
function noteOf(s: RoomSummary, at: string): Note {
  return { n: s.value ?? null, unit: s.area.metrics[0]?.label ?? s.unit, done: s.progress?.done ?? 0, ...(s.progress?.reported ? { reported: s.progress.reported } : {}), state: s.state, at };
}

/** One room per line, tab-separated: the note is plain text, so a damaged line only loses its own room. */
export function writeNotes(notes: ReadonlyMap<string, Note>): string {
  return [...notes].map(([id, x]) => [id, x.n ?? '', x.unit.replace(/\s/g, ' '), x.done, ...(x.reported ? [`r${x.reported}`] : []), x.state, x.at].join('\t')).join('\n');
}
export function readNotes(text: string): Map<string, Note> {
  const out = new Map<string, Note>();
  for (const line of text.split('\n')) {
    // Notes from before 2027 have a seventh column, between `done` and `state`, that nothing reads.
    const cols = line.split('\t'), [id, n, unit, done, fifth] = cols, [state, at] = cols.slice(-2);
    const reported = /^r\d+$/.test(fifth) ? Number(fifth.slice(1)) : undefined;
    if (!id || cols.length < 6 || [n, done].some((x) => !Number.isFinite(Number(x)))) continue;
    out.set(id, { n: n === '' ? null : Number(n), unit, done: Number(done), ...(reported ? { reported } : {}), state, at });
  }
  return out;
}
export const firstNotes = (sums: readonly RoomSummary[], now: Date): Map<string, Note> => new Map(sums.filter(compared).map((s) => [s.id, noteOf(s, day(now))]));

const since = (at: string) => { const d = new Date(`${at}T12:00:00`); return Number.isNaN(d.getTime()) ? '' : ` since ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`; };
/** The rooms that differ from their notes. A room with no note is new since the first visit. */
export function changesSince(sums: readonly RoomSummary[], notes: ReadonlyMap<string, Note>): Map<string, Change> {
  const out = new Map<string, Change>();
  for (const s of sums.filter(compared)) {
    const old = notes.get(s.id), now = noteOf(s, '');
    if (!old) { out.set(s.id, { words: 'Counted for the first time' }); continue; }
    const from = since(old.at), same = old.unit === now.unit && old.n !== null && now.n !== null, step = same ? Math.round(((now.n ?? 0) - (old.n ?? 0)) * 10) / 10 : 0;
    const done = Math.abs(now.done - old.done);
    if (step > 0) out.set(s.id, { more: step, words: `${fmt(step)} more${from}` });
    else if (step < 0) out.set(s.id, { words: `${fmt(-step)} fewer${from}` });
    else if ((now.reported ?? 0) > (old.reported ?? 0)) out.set(s.id, { words: `${fmt((now.reported ?? 0) - (old.reported ?? 0))} more reported done${from}` });
    else if (done) out.set(s.id, { words: `${done} ${now.done > old.done ? 'more' : 'fewer'} ${s.progress?.words[0] ?? 'done'}${from}` });
  }
  return out;
}

function store(game: string): { get: () => string | null; set: (t: string) => void } {
  return {
    get: () => { try { return window.localStorage.getItem(KEY + game); } catch { return null; } },
    set: (t) => { try { window.localStorage.setItem(KEY + game, t); window.dispatchEvent(new Event(EVENT)); } catch { /* storage is off: nothing is marked */ } },
  };
}
const subscribe = (cb: () => void) => {
  window.addEventListener('storage', cb); window.addEventListener(EVENT, cb);
  return () => { window.removeEventListener('storage', cb); window.removeEventListener(EVENT, cb); };
};
const NONE: ReadonlyMap<string, Change> = new Map();

/** The changes to mark, and the call that settles a room once it is opened. `on` = false for staged data. */
export function useSeen(game: string, sums: readonly RoomSummary[], on: boolean): { changes: ReadonlyMap<string, Change>; look: (room: string) => void } {
  const text = useSyncExternalStore(subscribe, () => store(game).get(), () => null);
  useEffect(() => { if (on && sums.length && store(game).get() === null) store(game).set(writeNotes(firstNotes(sums, new Date()))); }, [game, sums, on]);
  const changes = useMemo(() => (on && text !== null ? changesSince(sums, readNotes(text)) : NONE), [on, text, sums]);
  const look = useCallback((room: string) => {
    const s = sums.find((x) => x.id === room), had = store(game).get();
    if (!on || !s || !compared(s) || had === null) return;
    const notes = readNotes(had);
    notes.set(room, noteOf(s, day(new Date())));
    store(game).set(writeNotes(notes));
  }, [game, sums, on]);
  return { changes, look };
}
