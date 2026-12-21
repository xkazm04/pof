/**
 * The Punchcard's view state and what it derives (the prototype's `room.js` `initial` and `content`): search,
 * coverage select, filters, sort, entries/patterns, page. Pure: the caller memoises `deriveView` on the index and the
 * view, so a keystroke runs one pass over the index and the table renders one page.
 */
import { byName, groupBy } from './text';
import { compileSearch, passes, isRowGap, type Entry, type Filters, type RoomIndex } from './catalog';
import type { FloorL1 } from '@/lib/floor/types';

export const PAGE_SIZE = 40;

export type Show = 'all' | 'gaps' | 'clear' | 'unknown';
export type Order = 'source' | 'name' | 'work' | 'least';
export type Mode = 'entries' | 'patterns';

export interface PunchView {
  q: string;
  filter: Filters;
  mode: Mode;
  order: Order;
  page: number;
  /** The row whose inspector is open (rows without an L2), or the row located from the strip. */
  sel: string | null;
  pattern: string | null;
  act: string | null;
  show: Show;
  mini: boolean;
}

/** Libraries open on their measured gaps when any exist (owner: "showing by default those not completed"). */
export function defaultShow(idx: RoomIndex, kind: FloorL1['kindHint']): Show {
  return kind === 'library' && idx.gaps > 0 ? 'gaps' : 'all';
}

export function initialView(idx: RoomIndex, kind: FloorL1['kindHint']): PunchView {
  return { q: '', filter: {}, mode: 'entries', order: 'source', page: 0, sel: null, pattern: null, act: null, show: defaultShow(idx, kind), mini: false };
}

export interface Derived {
  /** Story collections with nothing narrowing them show their acts. */
  overview: boolean;
  /** Entries after search, filters, coverage select and sort. */
  visible: Entry[];
  /** Patterns of `visible`, largest first. */
  patterns: [string, Entry[]][];
  /** Incomplete entries before the coverage select applies (the select's count). */
  gapsBeforeShow: number;
  /** What the table pages over: entries, or patterns in pattern mode. */
  total: number;
  page: number;
  pages: number;
  /** Complete entries the default Incomplete select hides (the "N complete hidden" footer). */
  hiddenComplete: number;
}

const sigOf = (d: Entry) => d.sig;

export function isOverview(idx: RoomIndex, v: PunchView): boolean {
  return idx.hasActs && v.mode === 'entries' && !v.act && !v.q && !Object.keys(v.filter).length && !v.pattern && v.show === 'all';
}

export function deriveView(idx: RoomIndex, v: PunchView): Derived {
  const overview = isOverview(idx, v);
  const match = compileSearch(v.q, idx.fs);
  const list = v.act ? idx.storyEntries.filter((d) => d.row.act === v.act) : overview ? idx.acts : idx.entries;
  let scored: [Entry, number][] = [];
  for (const d of list) {
    const n = match(d);
    if (n >= 0 && passes(d, v.filter) && (!v.pattern || d.sig === v.pattern)) scored.push([d, n]);
  }
  const gapsBeforeShow = scored.reduce((t, [d]) => t + (d.gap ? 1 : 0), 0);
  if (v.show === 'gaps') scored = scored.filter(([d]) => d.gap);
  else if (v.show === 'unknown') scored = scored.filter(([d]) => d.unsure);
  else if (v.show === 'clear') scored = scored.filter(([d]) => !d.gap);
  const work = (d: Entry) => d.states.filter(isRowGap).length;
  if (v.order === 'name') scored.sort(([x], [y]) => byName(x.name, y.name));
  else if (v.order === 'work') scored.sort(([x], [y]) => work(y) - work(x));
  else if (v.order === 'least') scored.sort(([x], [y]) => work(x) - work(y));
  else if (v.q) scored.sort((x, y) => y[1] - x[1]);
  const visible = scored.map(([d]) => d);
  const patterns = v.mode === 'patterns' ? groupBy(visible, sigOf).sort((x, y) => y[1].length - x[1].length) : [];
  const total = v.mode === 'patterns' ? patterns.length : visible.length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = v.page * PAGE_SIZE >= total ? 0 : v.page;
  const hiddenComplete = v.show === 'gaps' && v.mode === 'entries' && !overview ? idx.entries.filter((d) => !d.gap).length : 0;
  return { overview, visible, patterns, gapsBeforeShow, total, page, pages, hiddenComplete };
}

/** The page of entries (or patterns) the table renders. */
export function pageOf<T>(items: readonly T[], page: number): T[] {
  return items.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
}

/** The view after locating one entry (the strip click, a Find hit): all entries, its page, it selected. */
export function locate(idx: RoomIndex, kind: FloorL1['kindHint'], d: Entry): PunchView {
  const v: PunchView = { ...initialView(idx, kind), show: 'all', sel: d.id };
  if (idx.hasActs && d.row.kind !== 'act') v.act = typeof d.row.act === 'string' ? d.row.act : null;
  const list = idx.hasActs ? (v.act ? idx.storyEntries.filter((x) => x.row.act === v.act) : idx.acts) : idx.entries;
  v.page = Math.max(0, Math.floor(list.indexOf(d) / PAGE_SIZE));
  return v;
}

/** The pattern's name in words (the prototype's `patternName`). */
export function patternName(idx: RoomIndex, d: Entry, short: (i: number) => string): string {
  const names = (s: string) => idx.fs.map((_, i) => i).filter((i) => d.states[i] === s).map(short).join(', ');
  const missing = names('missing');
  const partial = names('partial');
  if (!missing && !partial) return d.unsure ? 'No measured gaps \u00B7 Some unknowns' : 'All applicable facets done';
  if (d.states.every((s) => s === 'missing')) return 'All facets missing';
  if (d.states.every((s) => s === 'partial')) return 'All facets partial';
  return [missing ? `Missing ${missing}` : '', partial ? `Partial ${partial}` : ''].filter(Boolean).join(' \u00B7 ');
}
