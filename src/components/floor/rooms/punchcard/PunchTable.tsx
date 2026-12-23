'use client';

/**
 * The Punchcard's paged, virtualised table: sticky headings (the label sorts, the funnel filters), one page of rows,
 * and only the rows in view mounted (with an overscan), so a page costs the same at 650 rows or 65,000. A story
 * room's records stand under their act. The table is one tab stop: arrows move between rows, Enter opens, and the row
 * the reader opened is focused at its old scroll offset on the way back. An expanded row (its evidence inline) mounts
 * the whole page: a page is at most `PAGE_SIZE` rows.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { rollupEntry, type Entry, type RoomIndex } from '../model/catalog';
import { progressOf, progressWords } from '../model/progress';
import { attributeColumns, lineWithout } from '../model/columns';
import { layoutTable } from '../model/tableLayout';
import { COVERAGE_STATE, normalizeState } from '@/lib/floor/states';
import { LEGEND_ORDER, StateWord } from '../parts/StateMark';
import type { Place } from '../model/listUrl';
import type { Order } from '../model/view';
import { cssVars } from '../parts/cssVars';
import { describeEntry, PunchRow, type RowCtx } from './PunchRow';
import { ActRow, PatternRow } from './GroupRows';
import { TableHead } from './TableHead';
import t from './table.module.css';

const OVERSCAN = 8;
const NONE: RowCtx['pre'] = [];
/** Fewer rows than this mount at once (nothing to gain from windowing). */
const WINDOW_FROM = 40;
const ROW_H = 36;
const PATTERN_H = 48;
const HEAD_H = 36;

type Item = { kind: 'row'; d: Entry } | { kind: 'act'; act: Entry; stands: string } | { kind: 'pattern'; sig: string; list: Entry[] };

/** The name's share of the width beside the line: by how long each is in this room (a line of dialogue is its name). */
function nameShare(idx: RoomIndex): number {
  const some = idx.storyEntries.slice(0, 200);
  const mean = (of: (d: Entry) => string) => some.reduce((n, d) => n + Math.min(90, of(d).length), 0) / Math.max(1, some.length);
  const r = mean((d) => d.name) / Math.max(1, mean((d) => (typeof d.row.description === 'string' ? d.row.description : d.sub)));
  return Math.round(Math.min(2.4, Math.max(0.6, r)) * 10) / 10;
}

/** Most names of the page are sentences: dialogue lines, not names. */
const sentences = (rows: readonly Entry[]): boolean => rows.filter((d) => d.name.length > 34).length > rows.length / 2;

/** The width the page's names need in full: picture, name, the reference tag. */
const nameNeed = (rows: readonly Entry[]): number => rows.reduce((w, d) => Math.max(w, d.name.length * 7.6 + (d.ref ? 160 : 78)), 0);

/** A page's rows with each act's heading before its first record. */
function underActs(rows: readonly Entry[], idx: RoomIndex): Item[] {
  const out: Item[] = [];
  let at: unknown = null;
  for (const d of rows) {
    if (d.row.act !== at) {
      at = d.row.act;
      const act = idx.acts.find((a) => a.row.act === at);
      const mine = idx.storyEntries.filter((x) => x.row.act === at);
      if (act) out.push({ kind: 'act', act, stands: `${progressWords(progressOf(mine.map(rollupEntry)))} done` });
    }
    out.push({ kind: 'row', d });
  }
  return out;
}

export interface PunchTableProps {
  idx: RoomIndex;
  ctx: RowCtx;
  rows: readonly Entry[];
  patterns: readonly [string, Entry[]][] | null;
  headName: string;
  sel: string | null;
  order: Order;
  /** Under their acts: a story room in source order. */
  byAct: boolean;
  filtered: (facetKey: string) => boolean;
  questMatrix: boolean;
  /** What the list shows, in one string: another one starts at its top. */
  turn: string;
  /** The row to return to, once. */
  place: Place | null;
  onRow: (d: Entry, top: number) => void;
  onPattern: (sig: string) => void;
  onSort: (key: string) => void;
  onLens: (i: number) => void;
  onHover: (d: Entry | null, pattern: boolean) => void;
  patternName: (d: Entry) => string;
  /** The expanded row's evidence, and what follows the last row (the planned note). */
  inspector: (d: Entry) => ReactNode;
  after: ReactNode;
}

export function PunchTable(p: PunchTableProps) {
  const { idx, ctx, rows, patterns, byAct, onRow, sel } = p;
  const items = useMemo<Item[]>(() => (patterns ? patterns.map(([sig, list]) => ({ kind: 'pattern', sig, list }))
    : byAct ? underActs(rows, idx) : rows.map((d) => ({ kind: 'row', d }))), [patterns, rows, byAct, idx]);
  const rowH = patterns ? PATTERN_H : ROW_H;
  const count = items.length;

  const scroller = useRef<HTMLDivElement>(null);
  const [win, setWin] = useState(() => ({ first: Math.floor((p.place?.top ?? 0) / rowH), rows: 26, width: typeof window === 'undefined' ? 1150 : window.innerWidth - 290 }));
  const [stop, setStop] = useState(0);
  const expanded = !patterns && sel !== null && rows.some((d) => d.id === sel && ctx.hrefOf(d) === null);
  const windowed = count > WINDOW_FROM && !expanded;

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return undefined;
    const measure = () => setWin((w) => {
      const next = { first: Math.max(0, Math.floor(el.scrollTop / rowH)), rows: el.clientHeight ? Math.ceil(el.clientHeight / rowH) : w.rows, width: el.clientWidth || w.width };
      return next.first === w.first && next.rows === w.rows && next.width === w.width ? w : next;
    });
    measure();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    el.addEventListener('scroll', measure, { passive: true });
    return () => { ro?.disconnect(); el.removeEventListener('scroll', measure); };
  }, [rowH, count]);

  // Back from a record: the same offset, the same row focused. Once.
  const returned = useRef(false);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (returned.current || !el || !p.place) return;
    returned.current = true;
    el.scrollTop = p.place.top;
    const d = rows.find((x) => x.id === p.place?.id);
    if (d) el.querySelector<HTMLElement>(`[data-key="${d.index}"]`)?.focus({ preventScroll: true });
  }, [p.place, rows]);

  // A turned list (another page, order, search or filter) starts at its top; a refresh of the same one stays put.
  const turned = useRef(p.turn);
  useLayoutEffect(() => {
    if (turned.current === p.turn) return;
    turned.current = p.turn;
    if (scroller.current) scroller.current.scrollTop = 0;
    setWin((w) => (w.first === 0 ? w : { ...w, first: 0 }));
  }, [p.turn]);

  // A row located from the strip comes into view.
  const at = sel === null ? -1 : items.findIndex((x) => x.kind === 'row' && x.d.id === sel);
  useEffect(() => {
    const el = scroller.current;
    if (at < 0 || !el) return;
    const y = at * rowH;
    if (y < el.scrollTop || y + rowH + HEAD_H > el.scrollTop + el.clientHeight) el.scrollTop = Math.max(0, y - el.clientHeight / 2);
  }, [at, rowH, p.turn]);

  const from = windowed ? Math.max(0, Math.min(win.first, count - win.rows) - OVERSCAN) : 0;
  const to = windowed ? Math.min(count, win.first + win.rows + OVERSCAN) : count;
  const tab = stop >= from && stop < to ? stop : Math.max(from, Math.min(win.first, count - 1));

  /* the columns: names and lines take what the coverage columns and fields leave */
  const pre = patterns ? NONE : ctx.pre;
  const post = patterns ? NONE : ctx.post;
  const steps = patterns ? 0 : idx.steps.length;
  const allAttrs = useMemo(() => attributeColumns(idx), [idx]);
  // A column that one row in ten fills is an empty column: those lines are in their name's hint instead.
  const worded = useMemo(() => {
    if (patterns) return false;
    const some = idx.storyEntries.slice(0, 400);
    return some.filter((d) => lineWithout(describeEntry(d, ctx), d.row, allAttrs) !== '').length > some.length / 10;
  }, [patterns, idx, ctx, allAttrs]);
  /** The states each column shows, for its width and for the head's key. */
  const occurring = useMemo(() => ctx.cols.map((i) => new Set(idx.storyEntries.map((d) => normalizeState(d.states[i])))), [ctx.cols, idx]);
  const { template, minWidth, attrs, lined, compact, spark } = useMemo(() => layoutTable({
    width: win.width, name: nameNeed(rows), sentence: Boolean(patterns) || sentences(rows), lined: worded, line: rows.reduce((w, d) => Math.max(w, lineWithout(describeEntry(d, ctx), d.row, allAttrs).length * 6.9 + 28), 0), share: nameShare(idx), attrs: patterns ? [] : allAttrs,
    pre: pre.map((c) => c.width), post: post.map((c) => c.width), steps,
    facets: ctx.cols.map((i, at) => ({
      label: ctx.shortLabels[i], word: Math.max(...[...occurring[at]].map((x) => COVERAGE_STATE[x].word.length)),
      sorted: p.order.endsWith(`@${ctx.fs[i].key}`), marks: at === ctx.chainAt && !patterns ? ctx.chain : 0,
    })),
  }), [win.width, patterns, rows, worded, idx, allAttrs, pre, post, steps, ctx, occurring, p.order]);
  const marks = LEGEND_ORDER.filter((x) => (compact || (x === 'missing' && ctx.quiet && !patterns)) && occurring.some((o) => o.has(x)));

  const open = useCallback((d: Entry) => onRow(d, scroller.current?.scrollTop ?? 0), [onRow]);
  const hover = (target: EventTarget, leaving: boolean) => {
    const line = target instanceof Element ? target.closest<HTMLElement>('[data-key]') : null;
    if (!line) return;
    if (leaving) { p.onHover(null, false); return; }
    const d = idx.entries[Number(line.dataset.key)];
    if (d) p.onHover(d, patterns !== null);
  };

  return (
    <div
      ref={scroller}
      className={t.gridScroll}
      data-role="l1-scroller"
      data-count={count}
      onPointerOver={(e) => hover(e.target, false)}
      onPointerOut={(e) => { if (!(e.relatedTarget instanceof Element && e.currentTarget.contains(e.relatedTarget) && e.relatedTarget.closest('[data-key]'))) hover(e.target, true); }}
      onFocus={(e) => {
        hover(e.target, false);
        const pick = e.target instanceof HTMLElement ? e.target.dataset.pick : undefined;
        if (pick !== undefined) setStop(Number(pick));
      }}
      onBlur={(e) => hover(e.target, true)}
    >
      <div className={`${t.matrix}${p.questMatrix ? ` ${t.questMatrix}` : ''}`} style={{ ...cssVars({ '--template': template }), minWidth }}>
        <TableHead
          name={patterns ? 'What the records share' : p.headName} attrs={attrs} lined={lined} pre={pre} post={post} ctx={ctx} steps={spark ? steps : 0} marks={marks} compact={compact}
          sortable={!patterns} order={p.order} filtered={p.filtered} onSort={p.onSort} onLens={p.onLens}
        />
        {from > 0 && <div aria-hidden="true" style={{ height: from * rowH }} />}
        {items.slice(from, to).map((x, i) => {
          const pick = from + i;
          if (x.kind === 'pattern') {
            return <PatternRow key={x.sig} sig={x.sig} list={x.list} of={idx.storyEntries.length} pick={pick} stop={pick === tab} name={p.patternName(x.list[0])} ctx={ctx} compact={compact} onPattern={p.onPattern} />;
          }
          if (x.kind === 'act') return <ActRow key={`act-${x.act.id}-${pick}`} act={x.act} number={idx.acts.indexOf(x.act) + 1} stands={x.stands} pick={pick} stop={pick === tab} href={ctx.hrefOf(x.act)} onOpen={open} />;
          const picked = x.d.id === sel;
          return (
            <RowWithPanel key={x.d.id} d={x.d} pick={pick} ctx={ctx} attrs={attrs} lined={lined} compact={compact} spark={spark} stop={pick === tab} picked={picked} onRow={open}
              panel={picked && expanded ? p.inspector : null} />
          );
        })}
        {to < count && <div aria-hidden="true" style={{ height: (count - to) * rowH }} />}
        {p.after}
      </div>
      {compact && <div className={t.footKey} data-role="l1-mark-key">{marks.map((m) => <StateWord key={m} raw={m} />)}</div>}
    </div>
  );
}

function RowWithPanel({ panel, ...props }: Parameters<typeof PunchRow>[0] & { panel: ((d: Entry) => ReactNode) | null }) {
  return (
    <>
      <PunchRow {...props} />
      {panel?.(props.d)}
    </>
  );
}
