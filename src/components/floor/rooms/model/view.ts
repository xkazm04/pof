/**
 * The Punchcard's view state and what it derives: search, coverage select, filters, sort, presentation, page. Pure:
 * the caller memoises `deriveView` on the index and the view, so a keystroke runs one pass over the index and the
 * table renders one page.
 */
import { recordMatcher } from '@/lib/game-status/recordSearch';
import { byName, groupBy } from './text';
import { compileSearch, passes, isRowGap, STATE_RANK, type Entry, type Filters, type RoomIndex } from './catalog';
import { compareField, defaultMode, type Mode } from './columns';
import type { FloorL1 } from '@/lib/floor/types';

export type { Mode };
/** Rows per page. The table mounts only the rows in view, so a page costs the same at 40 or at 100. */
export const PAGE_SIZE = 100;

export type Show = 'all' | 'gaps' | 'clear' | 'reported' | 'unknown';
/**
 * `source` (relevance while searching), `name`, `work` (most gaps), `least`; `@<facet>` = least progress first;
 * `<field>` = a row field. A leading `-` reverses any of them.
 */
export type Order = string;

export interface PunchView {
  q: string;
  filter: Filters;
  mode: Mode;
  order: Order;
  page: number;
  /** The row whose inspector is open (rows without a record page), or the row located from the strip. */
  sel: string | null;
  pattern: string | null;
  act: string | null;
  show: Show;
}

/** Up to this many rows a room fits one screen: hiding the finished ones would only empty it. */
const ONE_SCREEN = 20;

/** Some of a library's records are incomplete and some are not. */
const mixed = (idx: RoomIndex, kind: FloorL1['kindHint']) => kind === 'library' && idx.gaps > 0 && idx.gaps < idx.entries.length;

/** Libraries open on their gaps (owner: "showing by default those not completed"): a long table hides the rest. */
export function defaultShow(idx: RoomIndex, kind: FloorL1['kindHint']): Show {
  return mixed(idx, kind) && idx.entries.length > ONE_SCREEN && defaultMode(idx) === 'entries' ? 'gaps' : 'all';
}

/** ... and a room that fits one screen, or shows pictures, keeps everything and puts the gaps first. */
export function defaultOrder(idx: RoomIndex, kind: FloorL1['kindHint']): Order {
  return mixed(idx, kind) && defaultShow(idx, kind) === 'all' && defaultMode(idx) !== 'cards' ? 'work' : 'source';
}

export function initialView(idx: RoomIndex, kind: FloorL1['kindHint']): PunchView {
  return { q: '', filter: {}, mode: defaultMode(idx), order: defaultOrder(idx, kind), page: 0, sel: null, pattern: null, act: null, show: defaultShow(idx, kind) };
}

export interface Derived {
  /** Story collections with nothing narrowing them show their acts. */
  overview: boolean;
  /** Entries after search, filters, coverage select and sort. */
  visible: Entry[];
  /** Patterns of `visible`, largest first. */
  patterns: [string, Entry[]][];
  /** How many entries each coverage choice would keep, before that choice applies. */
  counts: Readonly<Record<Show, number>>;
  /** What the table pages over: entries, or patterns in pattern mode. */
  total: number;
  /** All stored records whose fields match the query, before presentation filters. */
  found?: number;
  page: number;
  pages: number;
  /** What the Incomplete choice hides (the footer says so and offers it back). */
  hidden: { complete: number; unknown: number; reported?: number };
}

const sigOf = (d: Entry) => d.sig;

export function isOverview(idx: RoomIndex, v: PunchView): boolean {
  return idx.hasActs && v.mode === 'acts' && !v.act && !v.q && !Object.keys(v.filter).length && !v.pattern && v.show === 'all';
}

/** Every record is exactly one of these: something is open, or not known, or finished by word only, or complete. */
const kindOf = (d: Entry): Exclude<Show, 'all'> => (d.gap ? 'gaps' : d.unsure ? 'unknown' : (d.record ? d.record === 'reported' : d.states.includes('reported')) ? 'reported' : 'clear');

const work = (d: Entry) => d.states.filter(isRowGap).length;

/** The sort as a comparator over scored entries; ties always fall back to source order, so an order never shuffles. */
function comparator(idx: RoomIndex, order: Order, q: string): ((x: [Entry, number], y: [Entry, number]) => number) | null {
  const desc = order.startsWith('-');
  const key = desc ? order.slice(1) : order;
  const sign = desc ? -1 : 1;
  let by: (x: Entry, y: Entry) => number;
  if (key === 'source') return q ? (x, y) => y[1] - x[1] || x[0].index - y[0].index : null;
  if (key === 'name') by = (x, y) => sign * byName(x.name, y.name);
  else if (key === 'work') by = (x, y) => sign * (work(y) - work(x));
  else if (key === 'least') by = (x, y) => sign * (work(x) - work(y));
  else if (key.startsWith('@')) {
    const i = idx.fs.findIndex((f) => f.key === key.slice(1));
    if (i < 0) return null;
    // Gaps first (missing, partial, reported done, done), reversed on the second press; what nothing measures stays last both ways.
    const rank = (d: Entry) => { const r = STATE_RANK[d.states[i]]; return r > 3 ? 9 : desc ? r : 3 - r; };
    by = (x, y) => rank(x) - rank(y);
  } else by = compareField(key, desc);
  return (x, y) => by(x[0], y[0]) || x[0].index - y[0].index;
}

export function deriveView(idx: RoomIndex, v: PunchView): Derived {
  const overview = isOverview(idx, v);
  const match = compileSearch(v.q, idx.fs, idx.collection.columns);
  const query = v.q.trim(), storedMatch = recordMatcher(query, false);
  const list = v.act ? idx.storyEntries.filter((d) => d.row.act === v.act) : overview ? idx.acts : idx.storyEntries;
  const filtered = Object.keys(v.filter).length > 0;
  let found: number | undefined;
  let scored: [Entry, number][] = [];
  const counts = { all: 0, gaps: 0, clear: 0, reported: 0, unknown: 0 };
  for (const d of list) {
    const n = query && d.row.searchWords ? (d.row.searchWords.some((words) => storedMatch(words) !== undefined) ? 1 : -1) : match(d);
    if (query && d.row.searchWords) found = (found ?? 0) + Number(n >= 0);
    if (n < 0 || (filtered && !passes(d, v.filter)) || (v.pattern && d.sig !== v.pattern)) continue;
    scored.push([d, n]);
    counts.all++;
    counts[kindOf(d)]++;
  }
  if (v.show !== 'all') scored = scored.filter(([d]) => kindOf(d) === v.show);
  const cmp = overview ? null : comparator(idx, v.order, v.q);
  if (cmp) scored.sort(cmp);
  // In the room's own order a record that can not be read comes first; a search or a chosen sort keeps its own.
  if (!v.q && (v.order === 'source' || v.order === 'work')) scored.sort((x, y) => Number(y[0].damaged) - Number(x[0].damaged));
  const visible = scored.map(([d]) => d);
  const patterns = v.mode === 'patterns' ? groupBy(visible, sigOf).sort((x, y) => y[1].length - x[1].length) : [];
  const total = v.mode === 'patterns' ? patterns.length : visible.length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = v.page * PAGE_SIZE >= total ? 0 : v.page;
  const hidden = v.show === 'gaps' && v.mode !== 'patterns' && !overview ? { complete: counts.clear, unknown: counts.unknown, ...(counts.reported ? { reported: counts.reported } : {}) } : { complete: 0, unknown: 0 };
  return { overview, visible, patterns, counts, total, found, page, pages, hidden };
}

/** The page of entries (or patterns) the table renders. */
export function pageOf<T>(items: readonly T[], page: number): T[] {
  return items.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
}

/** The view after locating one entry (the strip click, a Find hit): all entries, its page, it selected. */
export function locate(idx: RoomIndex, kind: FloorL1['kindHint'], d: Entry): PunchView {
  const first = initialView(idx, kind);
  const v: PunchView = { ...first, show: 'all', order: 'source', sel: d.id, mode: first.mode === 'acts' ? 'entries' : first.mode };
  if (idx.hasActs && d.row.kind !== 'act') v.act = typeof d.row.act === 'string' ? d.row.act : null;
  const list = v.act ? idx.storyEntries.filter((x) => x.row.act === v.act) : idx.storyEntries;
  v.page = Math.max(0, Math.floor(list.indexOf(d) / PAGE_SIZE));
  return v;
}

/** The pattern's name in words. */
export function patternName(idx: RoomIndex, d: Entry, short: (i: number) => string): string {
  const names = (s: string) => idx.fs.map((_, i) => i).filter((i) => d.states[i] === s).map(short).join(', ');
  const missing = names('missing');
  const partial = names('partial');
  if (d.damaged) return 'Can not be read';
  if (!missing && !partial && d.gap) return `Not reported: ${names('unknown')}`;
  if (!missing && !partial && names('reported')) return `Reported done: ${names('reported')}`;
  if (!missing && !partial) return d.unsure ? 'No measured gaps \u00B7 Some unknowns' : 'Everything that applies is done';
  if (d.states.every((s) => s === 'missing')) return 'Nothing started';
  if (d.states.every((s) => s === 'partial')) return 'Everything started, nothing done';
  return [missing ? `Missing ${missing}` : '', partial ? `Partial ${partial}` : ''].filter(Boolean).join(' \u00B7 ');
}
