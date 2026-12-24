/**
 * What differs between the notes and what the rooms read now: the one comparison behind the marks on tiles, the groups
 * of the Overview and the list, so they always agree. Each rule has a test (`__tests__/.../changes.test.ts`).
 *
 * Worse: a check fails, something counted fell, a room lost its source, is gone or lost data, a new problem. A room
 * that can not be read now is said as that, never as a loss. Better: something counted rose towards done. New: more of
 * something, or a room that was not there.
 */
import { AREA_STATE, type AreaState } from '@/lib/floor/states';
import { fmt, one } from '../summary';
import { HALL, counted, type Note, type Notes, type Reading } from './notes';

export type Tone = 'worse' | 'better' | 'new';
export const RANK: Readonly<Record<Tone, number>> = { worse: 0, better: 1, new: 2 };
export interface Line { tone: Tone; text: string; /** Set when more entries is all a line says. */ more?: number }
export interface RoomChange { id: string; label: string; tone: Tone; lines: Line[]; at?: string; gone?: true }

const state = (s: AreaState) => AREA_STATE[s]?.word ?? s;
const many = (r: Reading) => (r.n === null ? '' : `${fmt(r.n)} ${one(r.word, r.n)}`.trim());
const move = (what: string, a: number, b: number) => `${what}: ${fmt(a)} to ${fmt(b)}`;
const fell = (what: string, a: number, b: number) => `${what} fell from ${fmt(a)} to ${fmt(b)}`;

/** The figures of a room that was counted and still is, in the same unit. */
function figureLines(old: Note, now: Reading): Line[] {
  const out: Line[] = [], say = (tone: Tone, text: string) => out.push({ tone, text });
  const step = old.n !== null && now.n !== null ? Math.round((now.n - old.n) * 10) / 10 : 0;
  if (step > 0) out.push({ tone: 'new', text: `${fmt(step)} more ${one(now.word, step)}: ${fmt(old.n ?? 0)} to ${fmt(now.n ?? 0)}`, more: step });
  if (step < 0) say('worse', `${fmt(-step)} fewer ${one(now.word, -step)}: ${fmt(old.n ?? 0)} to ${fmt(now.n ?? 0)}`);
  if (now.checksOnly) return out;
  const [done, partial, todo] = now.words, rose = now.done - old.done;
  if (rose > 0) say('better', move(done, old.done, now.done));
  if (rose < 0) say('worse', fell(done, old.done, now.done));
  if (now.reported > old.reported) say('better', move('reported done', old.reported, now.reported));
  // Reported work that got proven moved up, not away.
  else if (old.reported - now.reported > Math.max(0, rose)) say('worse', fell('reported done', old.reported, now.reported));
  if (now.todo < old.todo) say('better', move(todo || 'missing', old.todo, now.todo));
  // More entries that are still to do are only "more"; more than that means some went back.
  if (now.todo - old.todo > Math.max(0, step)) say('worse', move(todo || 'missing', old.todo, now.todo));
  if (now.partial !== old.partial && partial) say(rose < 0 ? 'worse' : rose > 0 || now.todo < old.todo ? 'better' : 'new', move(partial, old.partial, now.partial));
  return out;
}

function checkLines(old: Note, now: Reading): Line[] {
  return [
    ...now.checks.filter((c) => !old.checks.includes(c)).map((c): Line => ({ tone: 'worse', text: `check \u201C${c}\u201D fails now` })),
    // A check that can not be read has not passed.
    ...(now.damage ? [] : old.checks.filter((c) => !now.checks.includes(c)))
      .map((c): Line => ({ tone: 'better', text: `check \u201C${c}\u201D ${now.passing.includes(c) ? 'passes now' : 'no longer fails'}` })),
  ];
}

function roomLines(note: Note | undefined, now: Reading): Line[] {
  if (now.id === HALL) return [];
  if (!note) {
    if (now.damage && now.n === null) return [{ tone: 'worse', text: `could not be read: ${now.damage}` }];
    const what = counted(now.state) && now.n !== null ? many(now) : state(now.state);
    return [{ tone: 'new', text: `new room: ${what}` }, ...(now.damage ? [{ tone: 'worse' as const, text: now.damage }] : []),
      ...now.checks.map((c): Line => ({ tone: 'worse', text: `check \u201C${c}\u201D fails` }))];
  }
  // Once the data can be read again, it is compared with what it was before it could not.
  const old = note.before && !now.damage ? { ...note, ...note.before } : note;
  if (old.damage && !now.damage && !note.before && (old.n === null || !counted(old.state))) return [{ tone: 'better', text: 'can be read again' }];
  // Data that can not be read explains a figure that fell. A lost picture does not, and nor does damage already noted.
  if (now.damage && /\bread\b/.test(now.damage) && now.damage !== note.damage && lost(old, now)) return [{ tone: 'worse', text: `could not be read: ${now.damage}` }];
  const out: Line[] = [];
  if (now.damage && now.damage !== old.damage) out.push({ tone: 'worse', text: now.damage });
  if (note.damage && !now.damage) out.push({ tone: 'better', text: 'can be read again' });
  const was = counted(old.state), is = counted(now.state);
  if (was && !is) out.push({ tone: 'worse', text: `not counted any more: was ${state(old.state)}, now ${state(now.state)}` });
  else if (!was && is) out.push({ tone: 'new', text: `counted now${now.n === null ? '' : `: ${many(now)}`}` });
  else if (old.state !== now.state) out.push({ tone: now.state === 'partial' && old.state === 'measured' ? 'worse' : now.state === 'measured' && old.state === 'partial' ? 'better' : 'new', text: `now ${state(now.state)} (was ${state(old.state)})` });
  if (was && is && old.unit === now.unit) out.push(...figureLines(old, now));
  // A decision's check can fail in a room that counts nothing.
  out.push(...checkLines(old, now));
  return out;
}

/** Did a count that stood there before go down or away? */
export function lost(old: Note, now: Reading): boolean {
  return (counted(old.state) && !counted(now.state)) || (old.n !== null && (now.n === null || now.n < old.n)) || now.done < old.done || now.done + now.reported < old.done + old.reported;
}

const toneOf = (lines: readonly Line[]): Tone => lines.reduce<Tone>((t, l) => (RANK[l.tone] < RANK[t] ? l.tone : t), 'new');

/** The rooms that differ from their notes, the worst first. `shown`: every room on the plan, noted or not. */
export function compare(readings: ReadonlyMap<string, Reading>, notes: Notes, shown: ReadonlySet<string>): RoomChange[] {
  const out: RoomChange[] = [];
  const known = new Set([...notes.rooms.values()].flatMap((x) => x.problems)), open = new Set([...readings.values()].flatMap((x) => x.problems));
  const add = (id: string, label: string, lines: Line[], more: Partial<RoomChange> = {}) => {
    if (lines.length) out.push({ id, label, lines: [...lines].sort((a, b) => RANK[a.tone] - RANK[b.tone]), tone: toneOf(lines), ...more });
  };
  for (const [id, now] of readings) {
    const old = notes.rooms.get(id);
    const closed = old?.problems.filter((p) => !open.has(p)).length ?? 0;
    add(id, now.label, [
      ...roomLines(old, now),
      ...now.problems.filter((p) => !known.has(p)).map((p): Line => ({ tone: 'worse', text: `new problem: ${now.titles.get(p) ?? p}` })),
      ...(closed ? [{ tone: 'better' as const, text: closed === 1 ? '1 problem closed' : `${closed} problems closed` }] : []),
    ], old ? { at: old.at } : {});
  }
  // A lost list of parts takes the ids of its rooms with it: those rooms could not be read, they are not removed.
  const unread = shown.has('production-inventory');
  for (const [id, old] of notes.rooms) {
    if (readings.has(id) || shown.has(id)) continue;
    const closed = old.problems.filter((p) => !open.has(p)).length;
    if (id === HALL) { if (closed) add(id, 'The Hall', [{ tone: 'better', text: closed === 1 ? '1 problem closed' : `${closed} problems closed` }], { at: old.at }); continue; }
    add(id, old.label, [{ tone: 'worse', text: unread ? 'could not be read' : 'no longer on the plan' }], { at: old.at, gone: true });
  }
  return out.sort((a, b) => RANK[a.tone] - RANK[b.tone] || a.label.localeCompare(b.label));
}

export const sinceWords = (at: string | undefined): string => {
  const d = new Date(`${at}T12:00:00`);
  return !at || Number.isNaN(d.getTime()) ? '' : ` since ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;
};

/** "9 changes in 4 rooms since 22 Dec": from the oldest note among the changed rooms. */
export function headline(list: readonly RoomChange[], since: string): string {
  const n = list.reduce((s, x) => s + x.lines.length, 0), rooms = list.filter((x) => x.id !== HALL).length, hall = list.length > rooms;
  const where = [rooms ? `${rooms} ${rooms === 1 ? 'room' : 'rooms'}` : '', hall ? 'the Hall' : ''].filter(Boolean).join(' and ');
  const from = list.flatMap((x) => (x.at ? [x.at] : [])).sort()[0] ?? since;
  return `${n} ${n === 1 ? 'change' : 'changes'} in ${where}${sinceWords(from)}`;
}
