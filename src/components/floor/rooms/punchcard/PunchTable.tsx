'use client';

/**
 * The Punchcard's paged, virtualised table (the prototype's `room.js` `table`): sticky headings (the entry column
 * sorts, each facet column opens its coverage filter), one page of rows, and only the rows in view mounted (with an
 * overscan), so a page costs the same at 650 rows or 65,000. An expanded row (its evidence inline) mounts the whole
 * page: a page is at most `PAGE_SIZE` rows.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Entry, RoomIndex } from '../model/catalog';
import { fmt } from '../model/text';
import { Icon } from '../parts/Icon';
import { cssVars } from '../parts/cssVars';
import { StateWord } from '../parts/StateMark';
import { PunchRow, type RowCtx } from './PunchRow';
import t from './table.module.css';

const OVERSCAN = 6;
/** Fewer rows than this mount at once (nothing to gain from windowing). */
const WINDOW_FROM = 24;

export interface PunchTableProps {
  idx: RoomIndex;
  ctx: RowCtx;
  rows: readonly Entry[];
  patterns: readonly [string, Entry[]][] | null;
  headName: string;
  sel: string | null;
  sortedByName: boolean;
  filtered: (facetKey: string) => boolean;
  linked: (d: Entry) => boolean;
  questMatrix: boolean;
  mini: boolean;
  onRow: (d: Entry) => void;
  onExpand: (d: Entry) => void;
  onPattern: (sig: string) => void;
  onAlpha: () => void;
  onLens: (i: number) => void;
  onHover: (d: Entry | null, pattern: boolean) => void;
  patternName: (d: Entry) => string;
  /** The expanded row's evidence, and what follows the last row (the planned note, the brief panel). */
  inspector: (d: Entry) => ReactNode;
  after: ReactNode;
}

export function PunchTable(p: PunchTableProps) {
  const { idx, ctx } = p;
  const group = p.patterns !== null;
  const raw = ctx.steps.length > 0 && !group;
  const wide = idx.fs.length <= 5;
  const colW = wide ? 112 : 88;
  const pre = group ? [] : ctx.pre;
  const post = group ? [] : ctx.post;
  const template = `minmax(285px,${wide ? '2.8fr' : '3.8fr'}) ${pre.map((c) => `${c.width} `).join('')}repeat(${idx.fs.length},minmax(${colW}px,1fr)) ${post.map((c) => `${c.width} `).join('')}${raw ? 'minmax(135px,1.35fr) ' : ''}36px`;
  const minWidth = 321 + idx.fs.length * colW + (pre.length + post.length) * 170 + (raw ? 135 : 0);

  const scroller = useRef<HTMLDivElement>(null);
  const [win, setWin] = useState({ top: 0, height: 900, rowH: 57, headH: 42 });
  const count = group ? (p.patterns?.length ?? 0) : p.rows.length;
  const expandedOnPage = !group && p.sel !== null && p.rows.some((d) => d.id === p.sel);
  const windowed = count > WINDOW_FROM && !expandedOnPage;

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => {
      const row = el.querySelector<HTMLElement>('[data-pick]');
      const head = el.querySelector<HTMLElement>('[data-role="l1-table-head"]');
      setWin((w) => {
        const next = { top: el.scrollTop, height: el.clientHeight || w.height, rowH: row?.offsetHeight || w.rowH, headH: head?.offsetHeight || w.headH };
        return next.top === w.top && next.height === w.height && next.rowH === w.rowH && next.headH === w.headH ? w : next;
      });
    };
    measure();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    el.addEventListener('scroll', measure, { passive: true });
    return () => { ro?.disconnect(); el.removeEventListener('scroll', measure); };
  }, [p.mini, count]);

  const first = windowed ? Math.max(0, Math.floor((win.top - win.headH) / win.rowH) - OVERSCAN) : 0;
  const last = windowed ? Math.min(count, Math.ceil((win.top + win.height) / win.rowH) + OVERSCAN) : count;

  const hover = (target: EventTarget, leaving: boolean) => {
    const line = target instanceof Element ? target.closest<HTMLElement>('[data-key]') : null;
    if (!line) return;
    if (leaving) { p.onHover(null, false); return; }
    const d = idx.entries[Number(line.dataset.key)];
    if (d) p.onHover(d, group);
  };

  return (
    <div
      ref={scroller}
      className={t.gridScroll}
      onPointerOver={(e) => hover(e.target, false)}
      onPointerOut={(e) => { if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget) && e.relatedTarget instanceof Element && e.relatedTarget.closest('[data-key]'))) hover(e.target, true); }}
      onFocus={(e) => hover(e.target, false)}
      onBlur={(e) => hover(e.target, true)}
    >
      <div className={`${t.matrix}${wide ? ` ${t.wideCols}` : ''}${p.questMatrix ? ` ${t.questMatrix}` : ''}${p.mini ? ` ${t.compact}` : ''}`} style={{ ...cssVars({ '--template': template }), minWidth }}>
        <div className={`${t.line} ${t.headings}`} data-role="l1-table-head">
          <button type="button" className={t.headName} disabled={group} onClick={p.onAlpha} aria-pressed={group ? undefined : p.sortedByName}>
            {group ? `Shared coverage \u00B7 ${fmt(count ? p.patterns?.reduce((n, [, l]) => n + l.length, 0) ?? 0 : 0)} records` : p.headName}
            {!group && <Icon name="sort" size={14} />}
          </button>
          {pre.map((c) => <span key={c.key} className={t.xhead} data-hint={c.hint}>{c.label}</span>)}
          {idx.fs.map((f, i) => (
            <button key={f.key} type="button" className={p.filtered(f.key) ? t.filtered : undefined} data-hint={`${f.label} \u00B7 Filter this column`} onClick={() => p.onLens(i)}>
              {ctx.shortLabels[i]}<Icon name="more" size={13} />
            </button>
          ))}
          {post.map((c) => <span key={c.key} className={t.xhead} data-hint={c.hint}>{c.label}</span>)}
          {raw && <span>{`Pipeline \u00B7 ${idx.steps.length}`}</span>}
          <span />
        </div>
        {windowed && first > 0 && <div aria-hidden="true" style={{ height: first * win.rowH }} />}
        {group
          ? (p.patterns ?? []).slice(first, last).map(([sig, list], i) => (
            <button key={sig} type="button" className={`${t.line} ${t.row}`} data-pick={first + i} data-key={list[0].index} data-zebra={(first + i) % 2 === 1 ? '' : undefined} onClick={() => p.onPattern(sig)} data-role="l1-table-row">
              <span className={t.item} data-hint={p.patternName(list[0])}>
                <span className={t.groupn}>{fmt(list.length)}</span>
                <span className={t.idCell}>
                  <b className={t.ellipsis}>{p.patternName(list[0])}</b>
                  <small>{list.slice(0, 4).map((x) => x.name + (x.ref ? ' (Diablo I ref)' : '')).join(' \u00B7 ')}</small>
                </span>
              </span>
              {idx.fs.map((f, j) => <span key={f.key} className={t.cell} data-fname={ctx.shortLabels[j]}><StateWord raw={list[0].states[j]} /></span>)}
              <Icon name="right" size={17} className={t.chev} />
            </button>
          ))
          : p.rows.slice(first, last).map((d, i) => (
            <RowWithPanel key={d.id} d={d} pick={first + i} ctx={ctx} linked={p.linked(d)} expanded={d.id === p.sel} onRow={p.onRow} onExpand={p.onExpand} panel={p.inspector} />
          ))}
        {windowed && last < count && <div aria-hidden="true" style={{ height: (count - last) * win.rowH }} />}
        {p.after}
      </div>
    </div>
  );
}

function RowWithPanel({ panel, ...props }: Parameters<typeof PunchRow>[0] & { panel: (d: Entry) => ReactNode }) {
  return (
    <>
      <PunchRow {...props} />
      {props.expanded && panel(props.d)}
    </>
  );
}
