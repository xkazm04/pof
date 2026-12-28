/**
 * The board of the Story map, worked out from `FloorStory` and nothing else: acts across, places down (else storylines,
 * else one row), one mark for one quest in the order the story lists them. Every number counts from `quests`.
 */
import { COVERAGE_STATE, COVERAGE_STATES, type CoverageState } from '@/lib/floor/states';
import type { FloorStory, StoryProblem, StoryQuest } from '@/lib/floor/model/story';

export interface Column { id: string | null; title: string; count: number }
export interface BoardRow {
  key: string;
  kind: 'main' | 'place' | 'line' | 'all';
  name: string;
  note: string;
  quests: readonly StoryQuest[];
  /** The quests of each column, in the columns' order. */
  cells: readonly (readonly StoryQuest[])[];
  /** A place's storylines, shown when it is open. */
  subs?: readonly BoardRow[];
}
export interface Board { columns: readonly Column[]; rows: readonly BoardRow[]; colOf: (q: StoryQuest) => number }

export const count = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
export const NO_ACT = 'No act recorded';
export const NO_PLACE = 'No place recorded';
export const NO_LINE = 'No storyline recorded';

export function buildBoard(story: FloorStory): Board {
  const { acts, places, lines, quests } = story;
  const actAt = new Map(acts.map((a, i) => [a.id, i]));
  const loose = quests.some((q) => q.act === null || !actAt.has(q.act));
  const colOf = (q: StoryQuest) => (q.act !== null ? actAt.get(q.act) ?? acts.length : acts.length);
  const columns: Column[] = [...acts.map((a) => ({ id: a.id as string | null, title: a.title })), ...(loose ? [{ id: null, title: NO_ACT }] : [])]
    .map((c) => ({ ...c, count: 0 }));
  for (const q of quests) columns[colOf(q)].count += 1;

  const row = (key: string, kind: BoardRow['kind'], name: string, note: string, list: readonly StoryQuest[], subs?: BoardRow[]): BoardRow => {
    const cells: StoryQuest[][] = columns.map(() => []);
    for (const q of list) cells[colOf(q)].push(q);
    return { key, kind, name, note, quests: list, cells, ...(subs ? { subs } : {}) };
  };
  const placeIds = new Set(places.map((p) => p.id)), lineIds = new Set(lines.map((l) => l.id));
  const group = (list: readonly StoryQuest[], keyOf: (q: StoryQuest) => string): Map<string, StoryQuest[]> => {
    const m = new Map<string, StoryQuest[]>();
    for (const q of list) { const k = keyOf(q); const g = m.get(k); if (g) g.push(q); else m.set(k, [q]); }
    return m;
  };
  const lineRows = (list: readonly StoryQuest[], prefix: string): BoardRow[] => {
    const by = group(list, (q) => (q.line !== null && lineIds.has(q.line) ? q.line : ''));
    return [...lines.map((l) => [l.id, l.name] as const), ['', NO_LINE] as const].flatMap(([id, name]) => {
      const qs = by.get(id);
      return qs ? [row(`${prefix}l:${id}`, 'line', name, count(qs.length, 'quest'), qs)] : [];
    });
  };

  const main = quests.filter((q) => q.kind === 'main'), rest = quests.filter((q) => q.kind !== 'main');
  const rows: BoardRow[] = main.length ? [row('main', 'main', 'Main story', count(main.length, 'scene'), main)] : [];
  if (rest.some((q) => q.place !== null && placeIds.has(q.place))) {
    const by = group(rest, (q) => (q.place !== null && placeIds.has(q.place) ? q.place : ''));
    for (const [id, name] of [...places.map((p) => [p.id, p.name] as const), ['', NO_PLACE] as const]) {
      const qs = by.get(id);
      if (!qs) continue;
      const subs = lineRows(qs, `p:${id}/`), own = subs.filter((s) => !s.key.endsWith('/l:')).length;
      rows.push(row(`p:${id}`, 'place', name, `${count(qs.length, 'quest')}${own ? `, ${count(own, 'storyline')}` : ''}`, qs, subs));
    }
  } else if (rest.some((q) => q.line !== null && lineIds.has(q.line))) rows.push(...lineRows(rest, ''));
  else if (rest.length) rows.push(row('all', 'all', 'Quests', count(rest.length, 'quest'), rest));
  return { columns, rows, colOf };
}

/** Up to this many quests every name fits on a screen or two; above it the marks alone show the shape of the story. */
export const NAMED_UP_TO = 60;
/** Whether the board names its quests: what the owner set, else by size. A phone has no pointer to ask a mark for its name. */
export const namesShown = (set: boolean | undefined, quests: number, phone: boolean): boolean => set ?? (phone || quests <= NAMED_UP_TO);

/* ------------------------------------------------------------ filters */

export type Filter = 'you' | 'stuck' | CoverageState;
export const passes = (q: StoryQuest, f: Filter): boolean => (f === 'you' ? !!q.you : f === 'stuck' ? !!q.stuck : q.state === f);

export const filterWord = (f: Filter): string => (f === 'you' ? 'Waits for you' : f === 'stuck' ? 'Can not be reached' : COVERAGE_STATE[f].word);

/** The chips: each counts what it filters, and one that would show 0 is not drawn. */
export function chipsOf(quests: readonly StoryQuest[]): { id: Filter; label: string; n: number }[] {
  return (['you', 'stuck', ...COVERAGE_STATES] as const)
    .map((id) => ({ id, label: filterWord(id), n: quests.reduce((k, q) => k + (passes(q, id) ? 1 : 0), 0) })).filter((c) => c.n > 0);
}

/** The quests one walks through, and in words what they are: those of the filter, act by act and down the board; else those a problem starts at. */
export interface Listing { ids: readonly string[]; said: string }
export function listingOf(story: FloorStory, board: Board, filter: Filter | null): Listing {
  if (filter) return { said: '', ids: board.columns.flatMap((_, c) => board.rows.flatMap((r) => r.cells[c].filter((q) => passes(q, filter)).map((q) => q.id))) };
  const there = new Set(story.quests.map((q) => q.id));
  return { said: 'with a problem', ids: [...new Set(story.problems.flatMap((p) => p.quests.find((id) => there.has(id)) ?? []))] };
}

/**
 * What the problems say about one quest beyond its own "can not be reached" line: what the story's check found in it, the
 * circle it waits in, and any second reason. A quest a problem only mentions is not its subject.
 */
export function problemsOf(story: FloorStory, q: StoryQuest): StoryProblem[] {
  const own = story.problems.filter((p) => p.quests[0] === q.id || (p.kind === 'loop' && p.quests.includes(q.id)));
  const reason = q.stuck?.kind === 'cause' ? own.find((p) => p.kind !== 'story-check') : undefined;
  return own.filter((p) => p !== reason || p.kind === 'loop');
}

/* ------------------------------------------------------------ words */

export interface Names { act: (q: StoryQuest) => string; line: (q: StoryQuest) => string; place: (q: StoryQuest) => string }
export function namesOf(story: FloorStory): Names {
  const acts = new Map(story.acts.map((a) => [a.id, a.title])), lines = new Map(story.lines.map((l) => [l.id, l.name]));
  const places = new Map(story.places.map((p) => [p.id, p.name]));
  return {
    act: (q) => (q.act !== null ? acts.get(q.act) : undefined) ?? NO_ACT,
    line: (q) => (q.line !== null ? lines.get(q.line) : undefined) ?? (q.kind === 'main' ? 'Main story' : NO_LINE),
    place: (q) => (q.place !== null ? places.get(q.place) : undefined) ?? NO_PLACE,
  };
}
/** What a screen reader hears for a mark, and the tip under the pointer. */
export function saysOf(q: StoryQuest, n: Names): string {
  return `${q.title}. ${n.act(q)}, ${n.line(q)}, ${COVERAGE_STATE[q.state].word}${q.stuck ? ', can not be reached' : ''}${q.you ? ', waits for you' : ''}`;
}

/* ------------------------------------------------------------ search */

export const FOUND_MAX = 8;
/** Quests whose title, storyline (a person) or place holds every word typed. */
export function findQuests(story: FloorStory, names: Names, text: string): StoryQuest[] {
  const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return story.quests.filter((q) => {
    const hay = `${q.title} ${names.line(q)} ${names.place(q)}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
