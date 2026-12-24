/**
 * The notes this browser keeps of a game's rooms, as they stood when the owner last looked: what a room reads now, the
 * same written down, and the text it is stored as. One room per line, so a damaged line only loses its own room.
 * Notes made before the header line existed are read, not thrown away.
 */
import { isAreaMeasured, type AreaState } from '@/lib/floor/states';
import type { FloorL0 } from '@/lib/floor/types';
import { seenLines } from '@/lib/floor/doorSeen';
import { placeBlockers } from '../blockers';
import { failingChecks } from '../broken';
import { targetRows } from '../planFit';
import type { RoomSummary } from '../summary';

/** Raise it whenever Poof comes to count the same facts differently: old figures are then read afresh, not compared. */
export const COUNTING = 2;
/** The problems no room holds are noted under this. */
export const HALL = '#hall';
const ROOMS_MAX = 400, LABEL = 80, CHECKS_MAX = 8, PROBLEMS_MAX = 20, DAMAGE = 160;

export interface Figures { n: number | null; done: number; reported: number; partial: number; todo: number; state: AreaState }
export interface Note extends Figures {
  id: string; label: string; unit: string; at: string; checks: string[]; problems: string[]; damage?: string;
  /** The figures from before the data could not be read, to compare with once it can. */
  before?: Figures;
}
export interface Notes { counting: number; since: string; notice?: true; rooms: Map<string, Note> }
export interface Reading extends Omit<Note, 'at' | 'before'> {
  /** The unit and the progress in the plan's words, for a sentence. */
  word: string;
  words: readonly [string, string, string];
  /** A room of targets and checks: its progress is said by the check that changed. */
  checksOnly: boolean;
  passing: string[];
  titles: Map<string, string>;
}

export const counted = (state: AreaState) => isAreaMeasured(state);
export const figuresOf = ({ n, done, reported, partial, todo, state }: Figures): Figures => ({ n, done, reported, partial, todo, state });
/** The owner's own calendar day: just after midnight UTC still names yesterday. */
export const dayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function readingOf(s: RoomSummary): Reading {
  const p = s.progress, checks = counted(s.state) ? targetRows(s) : [];
  const cut = (x: string) => x.slice(0, LABEL);
  return {
    id: s.id, label: cut(s.label), state: s.state, n: s.value ?? null, unit: cut(s.area.metrics[0]?.label ?? s.unit), word: s.unit,
    done: p?.done ?? 0, reported: p?.reported ?? 0, partial: p?.partial ?? 0, todo: p?.todo ?? 0, words: p?.words ?? ['done', 'partial', 'missing'], checksOnly: !!s.tech,
    // Missed targets and failing checks of a counted room, and the failing checks of a room's decisions.
    checks: [...new Set([...checks.filter((x) => !x.ok).map((x) => x.k), ...failingChecks(s).names].map(cut))].slice(0, CHECKS_MAX), passing: checks.filter((x) => x.ok).map((x) => cut(x.k)),
    problems: [], titles: new Map(), ...(s.area.damage ? { damage: s.area.damage.slice(0, DAMAGE) } : {}),
  };
}

/** What each room reads now. Money moves on its own with every run in the studio: it is no news about a room. */
export function readingsOf(sums: readonly RoomSummary[], l0?: Pick<FloorL0, 'gameId' | 'blockers'>): Map<string, Reading> {
  const out = new Map<string, Reading>(sums.filter((s) => !s.money).map((s) => [s.id, readingOf(s)]));
  for (const b of l0?.blockers ?? []) {
    const room = [...placeBlockers({ gameId: l0!.gameId, blockers: [b] }, sums).flags.keys()][0] ?? HALL;
    if (room === HALL && !out.has(HALL)) out.set(HALL, { id: HALL, label: 'The Hall', state: 'measured', n: null, unit: '', word: '', done: 0, reported: 0, partial: 0, todo: 0, words: ['done', 'partial', 'missing'], checksOnly: true, checks: [], passing: [], problems: [], titles: new Map() });
    const r = out.get(room);
    if (r && r.problems.length < PROBLEMS_MAX) { r.problems.push(b.id); r.titles.set(b.id, b.title); }
  }
  return out;
}

export function noteOf(r: Reading, at: string): Note {
  return { id: r.id, label: r.label, unit: r.unit, at, ...figuresOf(r), checks: r.checks, problems: r.problems, ...(r.damage ? { damage: r.damage } : {}) };
}

export const firstNotes = (readings: ReadonlyMap<string, Reading>, now: Date): Notes =>
  ({ counting: COUNTING, since: dayOf(now), rooms: new Map([...readings].map(([id, r]) => [id, noteOf(r, dayOf(now))])) });

export function writeNotes(notes: Notes): string {
  const head = { seen: 2, counting: notes.counting, since: notes.since, ...(notes.notice ? { notice: true } : {}) };
  return [head, ...[...notes.rooms.values()].slice(0, ROOMS_MAX)].map((x) => JSON.stringify(x)).join('\n');
}

/** The first notes' lines: tab-separated `id n unit done [r<reported>] state at` (one more column before 2027). */
function oldNote(line: string): Note | null {
  const cols = line.split('\t'), [id, n, unit, done, fifth] = cols, [state, at] = cols.slice(-2);
  if (!id || cols.length < 6 || [n, done].some((x) => !Number.isFinite(Number(x)))) return null;
  const reported = /^r\d+$/.test(fifth) ? Number(fifth.slice(1)) : 0;
  return { id, label: id, unit, at, n: n === '' ? null : Number(n), done: Number(done), reported, partial: 0, todo: 0, state: state as AreaState, checks: [], problems: [] };
}

export function readNotes(text: string): Notes {
  const kept = seenLines(text);
  if (kept) {
    const { counting, since, notice } = kept.head;
    return { counting, since, ...(notice ? { notice } : {}), rooms: new Map(kept.rooms.map((x) => [x.id, x])) };
  }
  const rooms = new Map(text.split('\n').flatMap((l) => { const v = oldNote(l); return v ? [[v.id, v] as const] : []; }));
  return { counting: 1, since: [...rooms.values()].map((x) => x.at).sort()[0] ?? '', rooms };
}

/**
 * Notes made under an earlier way of counting: how many entries there were and what measured them are kept; progress,
 * checks, problems and damage are read afresh, so the change of counting is never shown as a change of the game.
 */
export function recounted(notes: Notes, readings: ReadonlyMap<string, Reading>, today: string): Notes {
  if (notes.counting >= COUNTING) return notes;
  const rooms = new Map(notes.rooms);
  for (const [id, r] of readings) {
    const old = rooms.get(id), now = noteOf(r, today);
    // The first notes held counted rooms only: an uncounted one without a note is not new.
    if (old) rooms.set(id, { ...now, n: old.n, unit: old.unit, state: old.state, at: old.at });
    else if (!counted(r.state) || id === HALL) rooms.set(id, now);
  }
  return { counting: COUNTING, since: notes.since || today, notice: true, rooms };
}
