/**
 * The Stripboard's board model (pure; port of `app/lore.js` "the timeline" and "rows"): the story events in order
 * with their column geometry and the ink line, one row per character, place, thread and faction with its facet
 * cells and the events it sits in, and the tallies, all derived from a `pof.lore/1` document. Nothing is invented:
 * a mention of an id the document does not carry is dropped, never drawn.
 */
import type { Lore, LoreCharacter, LoreEvent, LoreEvidence, LoreFaction, LoreFacetState, LorePlace, LoreThread, LoreTimelineState } from '@pof-std/contracts';
import { DOC_RANK, familyOfKind, norm, placeFamily, statusKey, unfinishedStatus } from './words';
import { plainName } from './plain';

/** The grid column of the first story event: the name is column 1, then room for the longest facet list. */
export const FACET_COLS = 8;
export const EVENT_COL = FACET_COLS + 2;

export type Sec = 'cast' | 'places' | 'threads' | 'factions';
export const SECS: readonly { id: Sec; label: string; one: string }[] = [
  { id: 'cast', label: 'Cast', one: 'character' },
  { id: 'places', label: 'Places', one: 'place' },
  { id: 'threads', label: 'Threads', one: 'thread' },
  { id: 'factions', label: 'Factions', one: 'faction' },
];
export const THREAD_KEYS = ['setup', 'payoff', 'canon', 'proposal', 'open', 'conflict'] as const;

/** A facet cell. Thread flag columns carry `flag` and no state (they are never counted). */
export interface Cell {
  state?: LoreFacetState;
  source?: string;
  excerpt?: string;
  also?: LoreEvidence[];
  note?: string;
  /** Written only in a proposal or a draft: the cell carries a corner mark. */
  prop?: string;
  flag?: boolean;
  /** Thread payoff: the story state of the payoff. */
  tl?: LoreTimelineState;
  quotes?: LoreEvidence[];
}

export type DocMarkClass = 'ok' | 'design' | 'draft' | 'prop' | 'other' | 'none';
export interface DocMark { g: string; cls: DocMarkClass; w: string }

interface RowBase {
  n: number; id: string; key: string; name: string; kind: string; fam: string; ord: number;
  f: Record<string, Cell>; keys: readonly string[];
  /** Event indexes the row sits in, ascending. */
  ev: number[]; evSet: ReadonlySet<number>;
  docOnly: boolean; dm: DocMark;
  states: LoreFacetState[]; miss: number; part: number; unk: number; score: number; hay: string;
}
export type Row =
  | (RowBase & { sec: 'cast'; raw: LoreCharacter })
  | (RowBase & { sec: 'places'; raw: LorePlace })
  | (RowBase & { sec: 'threads'; raw: LoreThread })
  | (RowBase & { sec: 'factions'; raw: LoreFaction });

type Computed = 'n' | 'states' | 'miss' | 'part' | 'unk' | 'score' | 'hay' | 'ev';
type RowInput = Row extends infer R ? (R extends Row ? Omit<R, Computed> : never) : never;

export interface Tally { done: number; partial: number; missing: number; unknown: number; cells: number }

export interface Board {
  lore: Lore;
  /** Every id of the document: a hyphenated word that equals one is a code name, not prose. */
  ids: ReadonlySet<string>;
  ev: LoreEvent[];
  evIndex: ReadonlyMap<string, number>;
  runs: { act: string; from: number; n: number; ix: number[] }[];
  run: Readonly<Record<string, { act: string; from: number; n: number; ix: number[] }>>;
  first: ReadonlySet<number>;
  /** The last event with scene text (-1: none). */
  ink: number;
  /** grid-template-columns of the timeline (an act with one event gets a wider column, wide enough for its name). */
  cols: string;
  /** Left edge of each event column, in % of the timeline. */
  x0: number[];
  /** Width of each event column, in % of the timeline. */
  w: number[];
  /** Centre of an event column, in %. */
  xc: (i: number) => number;
  /** The right edge of the ink column, in %. */
  xInk: number;
  rows: Row[];
  byKey: ReadonlyMap<string, Row>;
  /** Rows sitting in each event. */
  evRows: number[][];
  /** What each named hole lights on the board. */
  holeRows: ReadonlyMap<string, { rows: number[]; evs: number[] }>;
  tally: { cast: Tally; places: Tally; factions: Tally; tl: Record<LoreTimelineState, number> };
  keysOf: Readonly<Record<Sec, readonly string[]>>;
}

const fileOf = (s: string | undefined) => String(s ?? '').replace(/:[\d-]+$/, '');

export function docMark(docs: readonly { status: string }[]): DocMark {
  if (!docs.length) return { g: '\u00B7', cls: 'none', w: 'no document of its own' };
  const rank = (d: { status: string }) => DOC_RANK[statusKey(d.status)] ?? 0;
  const best = docs.reduce((m, d) => (rank(d) > rank(m) ? d : m), docs[0]);
  const r = rank(best), key = statusKey(best.status);
  // An approval is only what the document says about itself: nobody here checked it.
  if (r === 6) return { g: '\u2713', cls: 'ok', w: 'the document says it is approved' };
  if (r >= 4) return { g: '\u2713', cls: 'ok', w: `the document says \u201C${best.status}\u201D` };
  if (r === 3) return { g: '\u25E6', cls: 'design', w: key === 'design' ? 'from a design document only' : `from ${key} only` };
  if (r === 2) return { g: 'D', cls: 'draft', w: 'a draft, not approved yet' };
  if (r === 1) return { g: 'P', cls: 'prop', w: 'the document calls it a proposal' };
  return { g: '?', cls: 'other', w: `the document calls its status \u201C${best.status}\u201D` };
}
const NO_MARK: DocMark = { g: '', cls: 'none', w: '' };
const written = (s: LoreFacetState) => s === 'done' || s === 'partial';

export function buildBoard(L: Lore): Board {
  const ev = L.timeline.slice().sort((a, b) => a.order - b.order);
  const evIndex = new Map(ev.map((t, i) => [t.id, i]));
  const acts: string[] = [];
  for (const t of ev) if (!acts.includes(t.act)) acts.push(t.act);
  const runs = acts.map((act) => { const ix: number[] = []; ev.forEach((t, i) => { if (t.act === act) ix.push(i); }); return { act, from: ix[0], n: ix.length, ix }; });
  const run = Object.fromEntries(runs.map((r) => [r.act, r]));
  const first = new Set(runs.map((r) => r.from));
  const ink = ev.reduce((m, t, i) => (t.state === 'written' ? i : m), -1);
  const colw = ev.map((t) => (run[t.act].n < 2 ? 4 : 1));
  const cols = colw.map((w) => `minmax(0,${w}fr)`).join(' ');
  const wsum = colw.reduce((a, b) => a + b, 0) || 1;
  const x0: number[] = [];
  colw.reduce((acc, w, i) => { x0[i] = (acc / wsum) * 100; return acc + w; }, 0);
  const w = colw.map((c) => (c / wsum) * 100);
  const xc = (i: number) => x0[i] + (colw[i] / wsum) * 50;
  const xInk = ink >= 0 ? x0[ink] + (colw[ink] / wsum) * 100 : 0;

  const rows: Row[] = [];
  const byKey = new Map<string, Row>();
  const evOf = (ids: readonly string[], also: (t: LoreEvent) => boolean) => {
    const s = new Set<number>();
    for (const id of ids) { const i = evIndex.get(id); if (i != null) s.add(i); }
    ev.forEach((t, j) => { if (also(t)) s.add(j); });
    return s;
  };
  function add(o: RowInput): void {
    const states = o.keys.map((k) => o.f[k].state).filter((s): s is LoreFacetState => !!s);
    const miss = states.filter((s) => s === 'missing').length;
    const part = states.filter((s) => s === 'partial').length;
    const raw = o.raw as { faction?: string; label?: string; name?: string };
    const r: Row = {
      ...o, n: rows.length, states, miss, part, unk: states.filter((s) => s === 'unknown').length, score: miss * 2 + part,
      ev: [...o.evSet].sort((a, b) => a - b), hay: ' ' + norm([o.name, o.id, o.kind, raw.faction ?? '', raw.label ?? raw.name ?? ''].join(' ')),
    };
    rows.push(r);
    byKey.set(r.key, r);
  }

  const ck = L.facetKeys.characters, pk = L.facetKeys.places, fk = L.facetKeys.factions;
  L.characters.forEach((c, ord) => {
    const docs = new Map(c.docs.map((d) => [fileOf(d.doc), d.status]));
    const f: Record<string, Cell> = {};
    for (const k of ck) {
      const x = (c.facets as Record<string, Cell & { state: LoreFacetState }>)[k];
      if (!x) continue;
      f[k] = { ...x, prop: written(x.state) ? unfinishedStatus(docs.get(fileOf(x.source))) : '' };
    }
    add({ sec: 'cast', id: c.id, key: 'cast:' + c.id, name: plainName(c.name), raw: c, kind: c.kind, fam: familyOfKind(c.kind), ord, f, keys: ck.filter((k) => f[k]),
      evSet: evOf(c.mentions.events, (t) => t.characters.includes(c.id)), docOnly: !c.l1, dm: docMark(c.docs) });
  });
  L.places.forEach((p, ord) => {
    const f: Record<string, Cell> = {};
    for (const k of pk) {
      const x = (p.facets as Record<string, Cell & { state: LoreFacetState }>)[k];
      if (x) f[k] = { ...x, prop: p.proposal && written(x.state) ? 'proposal' : '' };
    }
    add({ sec: 'places', id: p.id, key: 'place:' + p.id, name: plainName(p.name), raw: p, kind: p.kind, fam: placeFamily(p), ord, f, keys: pk.filter((k) => f[k]),
      evSet: evOf(p.mentions.events, (t) => t.places.includes(p.id)), docOnly: !p.l1,
      dm: p.proposal ? { g: 'P', cls: 'prop', w: 'only proposed so far' } : NO_MARK });
  });
  L.threads.forEach((t, ord) => {
    const fl = new Set<string>(t.flags);
    const pay: LoreFacetState = t.payoffState === 'written' ? 'done' : t.payoffState === 'outlined' ? 'partial' : 'missing';
    const f: Record<string, Cell> = {
      // No quoted setup is a setup nobody recorded: no document said it is missing.
      setup: { state: t.setup.length ? 'done' : 'unknown', quotes: t.setup }, payoff: { state: pay, tl: t.payoffState, quotes: t.payoff },
      canon: { flag: fl.has('protectedCanon') }, proposal: { flag: fl.has('proposal') }, open: { flag: fl.has('open') }, conflict: { flag: fl.has('conflict') },
    };
    add({ sec: 'threads', id: t.id, key: 'thread:' + t.id, name: plainName(t.label), raw: t, kind: 'thread', fam: '', ord, f, keys: THREAD_KEYS,
      evSet: evOf(t.payoffEvents, () => false), docOnly: false, dm: NO_MARK });
  });
  L.factions.forEach((x, ord) => {
    const f: Record<string, Cell> = {};
    for (const k of fk) {
      const c = (x.facets as Record<string, Cell & { state: LoreFacetState }>)[k];
      if (c) f[k] = { ...c, prop: x.proposal && written(c.state) ? 'proposal' : '' };
    }
    add({ sec: 'factions', id: x.id, key: 'faction:' + x.id, name: plainName(x.name), raw: x, kind: 'faction', fam: '', ord, f, keys: fk.filter((k) => f[k]),
      evSet: new Set<number>(), docOnly: false, dm: x.proposal ? { g: 'P', cls: 'prop', w: 'only proposed so far' } : NO_MARK });
  });

  const evRows = ev.map((_, i) => rows.filter((r) => r.evSet.has(i)).map((r) => r.n));
  const holeRows = new Map(L.gaps.map((g) => {
    const a = g.about ?? {};
    const keys = [...(a.characters ?? []).map((x) => 'cast:' + x), ...(a.places ?? []).map((x) => 'place:' + x), ...(a.threads ?? []).map((x) => 'thread:' + x)];
    return [g.id, {
      rows: keys.map((k) => byKey.get(k)).filter((r): r is Row => !!r).map((r) => r.n),
      evs: (a.timeline ?? []).map((id) => evIndex.get(id)).filter((x): x is number => x != null),
    }];
  }));
  const tallyOf = (sec: Sec): Tally => {
    const t: Tally = { done: 0, partial: 0, missing: 0, unknown: 0, cells: 0 };
    for (const r of rows) if (r.sec === sec) for (const s of r.states) { t[s]++; t.cells++; }
    return t;
  };
  const tl: Record<LoreTimelineState, number> = { written: 0, outlined: 0, missing: 0 };
  for (const t of ev) tl[t.state]++;
  return {
    lore: L, ids: new Set([L.characters, L.places, L.factions, L.threads, L.timeline].flatMap((x) => x.map((y) => y.id))), ev, evIndex, runs, run, first, ink, cols, x0, w, xc, xInk, rows, byKey, evRows, holeRows,
    tally: { cast: tallyOf('cast'), places: tallyOf('places'), factions: tallyOf('factions'), tl },
    keysOf: { cast: ck, places: pk, threads: THREAD_KEYS, factions: fk },
  };
}

/** The event column under a point of the timeline (`pct` of its width). */
export function eventAt(b: Board, pct: number): number {
  let i = b.x0.length - 1;
  while (i > 0 && b.x0[i] > pct) i--;
  return i;
}

/** A row's lifeline: solid while scenes are written (up to the ink), dashed after. Percent of the timeline. */
export function lifeline(b: Board, r: Row): { solid?: [number, number]; dashed?: [number, number] } {
  if (r.ev.length < 2) return {};
  const a = b.xc(r.ev[0]), z = b.xc(r.ev[r.ev.length - 1]);
  const out: { solid?: [number, number]; dashed?: [number, number] } = {};
  if (a < b.xInk) out.solid = [a, Math.min(z, b.xInk) - a];
  if (z > b.xInk) out.dashed = [Math.max(a, b.xInk), z - Math.max(a, b.xInk)];
  return out;
}

/** The board's show filters (prototype `pass`). */
export type Show = 'all' | 'holes' | 'missing' | 'unknown';
export function passes(r: Row, show: Show, qn: string): boolean {
  const st = r.states;
  if (show === 'holes' && !st.some((s) => s === 'missing' || s === 'partial')) return false;
  if (show === 'missing' && !st.includes('missing')) return false;
  if (show === 'unknown' && !st.includes('unknown')) return false;
  if (qn && !r.hay.includes(qn)) return false;
  return true;
}

const SORT_RANK: Record<LoreFacetState, number> = { missing: 0, partial: 1, unknown: 2, done: 3 };
export interface Order { ord: 'story' | 'holes'; fsort: { sec: Sec; key: string } | null }
/** One section's rows in view, and whether they show flat (no family headers). */
export function rowsFor(b: Board, sec: Sec, show: Show, qn: string, o: Order, only?: ReadonlySet<number> | null): { flat: boolean; rows: Row[] } {
  const rows = b.rows.filter((r) => r.sec === sec && (!only || only.has(r.n)) && passes(r, show, qn));
  if (o.fsort && o.fsort.sec === sec) {
    const k = o.fsort.key;
    rows.sort((x, y) => (SORT_RANK[x.f[k]?.state ?? 'unknown'] - SORT_RANK[y.f[k]?.state ?? 'unknown']) || x.ord - y.ord);
    return { flat: true, rows };
  }
  if (o.ord === 'holes') { rows.sort((x, y) => y.score - x.score || x.ord - y.ord); return { flat: true, rows }; }
  return { flat: !rows.some((r) => r.fam), rows };
}
