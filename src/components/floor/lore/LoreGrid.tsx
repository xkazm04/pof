/**
 * The Stripboard's board: the sticky header board (section jumps, act band, one strip per story event, the ink line,
 * the read-out) and the four sections with their sticky heads, sortable facet headings, family sub-headers and rows.
 * Clicks are delegated to the board (`Stripboard`) through `data-*` attributes.
 */
import { Fragment, memo, useMemo } from 'react';
import { EVENT_COL, FACET_COLS, SECS, rowsFor, type Board, type Order, type Row, type Sec, type Show } from '@/lib/floor/lore/model';
import { LoreRow, shortName, type RowMark } from './LoreRow';
import { ActBand, Strips, type StripMarks } from './StoryHead';
import { useHot, type HotStore } from './hot';
import { FAMILY_NAME, FAMILY_ORDER, actLabel, facetLong, facetShort, facetWord, plural, timelineWord } from '@/lib/floor/lore/words';
import { noteWords, quoteWords } from '@/lib/floor/lore/cite';
import { plainQuote } from '@/lib/floor/lore/plain';
import { cx } from './select';
import s from './LoreBoard.module.css';

export interface HeadMarks extends StripMarks {
  actOn: string | null;
  /** The event the read-out describes at rest (-1: where the writing stops). */
  cap: number;
}

/** How far one column of a section is, in cells. */
function countWords(b: Board, sec: Sec, k: string): string {
  const c = { done: 0, partial: 0, missing: 0, unknown: 0 };
  for (const r of b.rows) if (r.sec === sec) c[r.f[k]?.state ?? 'unknown']++;
  return `${c.done} written, ${c.partial} started, ${c.missing} missing, ${c.unknown} unknown`;
}

const plain = (t: string | undefined) => (t ?? '').replace(/[*`_]/g, '');

/** One line that says what is under the pointer, or, at rest, where the writing stops. */
function ReadOut({ b, cap, hot }: { b: Board; cap: number; hot: HotStore }) {
  const h = useHot(hot);
  if (h.facet) {
    const r = b.rows[h.facet.n], x = r.f[h.facet.k];
    const st = x.state ?? null;
    const excerpt = x.excerpt ?? x.quotes?.[0]?.excerpt;
    const say = noteWords(x.note, b.ids) || (excerpt && plain(plainQuote(quoteWords(excerpt), b.ids) ?? undefined))
      || (st !== 'unknown' ? '' : r.sec === 'threads' ? 'Where it is planted is not recorded.' : 'No document has a place for it.');
    return (
      <>
        <span className={cx(s, 'lx-cst', st ? `c-${st}` : 'c-unknown')}>{x.tl ? timelineWord(x.tl) : st ? facetWord(st) : x.flag ? 'yes' : 'no'}</span>
        <span className={s['lx-ctext']}><b>{r.name} · {facetLong(h.facet.k)}</b>{x.prop ? ` (only in a ${x.prop})` : ''}{say ? ` · ${say}` : ''}</span>
      </>
    );
  }
  if (h.act) {
    const r = b.run[h.act], w = r.ix.filter((x) => b.ev[x].state === 'written').length;
    return <span className={s['lx-ctext']}><b>{actLabel(h.act)[1]}</b>: {w} of {plural(r.n, 'event')} written as a scene. This counts writing, not what is built in the game.</span>;
  }
  if (h.head) {
    const { sec, k } = h.head, one = SECS.find((x) => x.id === sec);
    return <span className={s['lx-ctext']}><b>{one?.label} · {facetLong(k)}</b>{sec === 'threads' && k !== 'setup' && k !== 'payoff' ? '' : `: ${countWords(b, sec, k)}`}</span>;
  }
  const i = h.col >= 0 ? h.col : cap;
  if (i < 0) {
    if (b.ink < 0) return <span className={s['lx-ctext']}>No event has scene text yet.</span>;
    const t = b.ev[b.ink], after = b.ev.slice(b.ink + 1), miss = after.filter((x) => x.state === 'missing').length, plan = after.length - miss;
    if (!after.length) return <span className={s['lx-ctext']}>The writing reaches the last event, <b>#{t.order} {t.label.split(':')[0]}</b>.</span>;
    return (
      <span className={s['lx-ctext']}>
        The writing stops at <b>#{t.order} {t.label.split(':')[0]}</b>. Of the {plural(after.length, 'event')} after it, <b>{plan}</b> {plan === 1 ? 'is' : 'are'} only outlined{miss ? <> and <b className={s.m}>{miss}</b> {miss === 1 ? 'is' : 'are'} missing</> : null}.
      </span>
    );
  }
  const t = b.ev[i], on = h.row >= 0 ? b.rows[h.row] : null;
  return (
    <>
      <span className={cx(s, 'lx-cst', `t-${t.state}`)}>{timelineWord(t.state)}</span>
      {t.open && <span className={s['lx-cflag']}>◆ open question</span>}
      {t.proposal && <span className={cx(s, 'lx-cflag', 'soft')}>+ only proposed</span>}
      <span className={s['lx-ctext']}><b>#{t.order}</b> {actLabel(t.act)[1]} · {t.label}</span>
      <span className={s['lx-cnum']}>{on && on.sec !== 'factions' && !on.evSet.has(i) ? <b>{on.sec === 'threads' ? 'This thread does not pay off here' : `${shortName(on)} is not in this event`}</b> : `${plural(b.evRows[i].length, 'row')} in it`}</span>
    </>
  );
}

export const LoreHead = memo(function LoreHead({ b, m, hot }: { b: Board; m: HeadMarks; hot: HotStore }) {
  return (
    <div className={s['lx-head']} role="presentation" data-head="">
      <div className={cx(s, 'lx-hrow', 'lx-hacts')} role="row">
        <div className={cx(s, 'lx-hl', 'lx-jump')} role="gridcell" aria-colindex={1} aria-colspan={FACET_COLS + 1} aria-label="Jump to a section">
          {SECS.map((sec) => <button key={sec.id} type="button" data-jump={sec.id}>{sec.label} <b>{b.rows.filter((r) => r.sec === sec.id).length}</b></button>)}
        </div>
        <ActBand b={b} on={m.actOn} />
      </div>
      <div className={cx(s, 'lx-hrow', 'lx-hstrips')} role="row">
        <div className={cx(s, 'lx-hl', 'lx-hkey')} role="rowheader" aria-colindex={1} aria-colspan={FACET_COLS + 1}>
          <div><b className={s['lx-tlword']}>Story order →</b>{b.ink >= 0 && <span className={s['lx-inkword']}><i />writing stops here</span>}</div>
          <div>
            <span><i className={cx(s, 'k', 't-written')} />written</span>
            <span><i className={cx(s, 'k', 't-outlined')} />outlined</span>
            <span><i className={cx(s, 'k', 't-missing')} />missing</span>
          </div>
        </div>
        <Strips b={b} m={m} hot={hot} />
      </div>
      <div role="row">
        <div className={s['lx-cap']} data-role="lore-readout" role="gridcell" aria-colindex={1} aria-colspan={EVENT_COL + b.ev.length - 1}><ReadOut b={b} cap={m.cap} hot={hot} /></div>
      </div>
    </div>
  );
});

/** What the heading letters stand for, on the line where they are used. */
export function Letters({ keys }: { keys: readonly string[] }) {
  return <span className={s['lx-letters']}>{keys.map((k) => <span key={k}><b>{facetShort(k)}</b>{facetLong(k).toLowerCase()}</span>)}</span>;
}

const SecHead = memo(function SecHead({ b, sec, shown, total, order }: { b: Board; sec: (typeof SECS)[number]; shown: number; total: number; order: Order }) {
  return (
    <div className={s['lx-shead']} role="row" data-shead={sec.id}>
      <div className={s['lx-sname']} role="rowheader" aria-colindex={1}><b>{sec.label}</b><span>{shown === total ? total : `${shown} of ${total}`}</span></div>
      <div className={s['lx-fs']}>
        {b.keysOf[sec.id].map((k, i) => {
          const sortable = sec.id !== 'threads' || k === 'payoff';
          const on = !!order.fsort && order.fsort.sec === sec.id && order.fsort.key === k;
          return (
            <div key={k} role="columnheader" aria-colindex={i + 2} aria-sort={on ? 'other' : undefined} aria-label={sortable ? undefined : facetLong(k)} data-col={`${sec.id}|${k}`} className={cx(s, 'lx-ch', !sortable && 'lx-fh')}>
              {sortable
                ? <button type="button" className={cx(s, 'lx-fh', on && 'on')} data-sort={`${sec.id}|${k}`} aria-pressed={on} aria-label={`Sort ${sec.label} by ${facetLong(k)}`}>{facetShort(k)}</button>
                : facetShort(k)}
              <span className={s['lx-tip']} aria-hidden="true"><b>{facetLong(k)}</b>{sortable && <> · {on ? 'press for story order' : 'press to sort, least finished first'}</>}</span>
            </div>
          );
        })}
      </div>
      {/* each letter is already said in full by its own heading */}
      <div className={s['lx-stext']} aria-hidden="true"><Letters keys={b.keysOf[sec.id]} /></div>
    </div>
  );
});

/** The act boundaries and the ink line, drawn once per section instead of in every blank cell. */
export function Rules({ b }: { b: Board }) {
  return (
    <div className={s['lx-rules']} aria-hidden="true">
      {b.runs.slice(1).map((r) => <i key={r.act} style={{ left: `${b.x0[r.from].toFixed(3)}%` }} />)}
      {b.ink >= 0 && <i className={s.ink} style={{ left: `${b.xInk.toFixed(3)}%` }} />}
    </div>
  );
}

export interface LoreBodyProps {
  b: Board;
  show: Show;
  qn: string;
  order: Order;
  only: ReadonlySet<number> | null;
  marks: ReadonlyMap<number, RowMark>;
  tab: { n: number; at: string } | null;
}

interface Family { fam: string; rows: Row[]; written: number; of: number; missing: number }
interface Section { sec: (typeof SECS)[number]; total: number; rows: Row[]; fams: Family[] | null }

function sectionsOf({ b, show, qn, order, only }: Pick<LoreBodyProps, 'b' | 'show' | 'qn' | 'order' | 'only'>): Section[] {
  return SECS.map((sec) => {
    const { flat, rows } = rowsFor(b, sec.id, show, qn, order, only);
    const fams = flat ? null : FAMILY_ORDER.map((fam) => {
      const rs = rows.filter((r) => r.fam === fam);
      return { fam, rows: rs, written: rs.reduce((n, r) => n + r.states.filter((x) => x === 'done').length, 0), of: rs.reduce((n, r) => n + r.states.length, 0), missing: rs.reduce((n, r) => n + r.miss, 0) };
    }).filter((f) => f.rows.length);
    return { sec, total: b.rows.filter((r) => r.sec === sec.id).length, rows, fams };
  });
}

/** The sections, in board order. What is in them is worked out once per filter, not once per selection. */
export const LoreBody = memo(function LoreBody({ b, show, qn, order, only, marks, tab }: LoreBodyProps) {
  const sections = useMemo(() => sectionsOf({ b, show, qn, order, only }), [b, show, qn, order, only]);
  const row = (r: Row) => <LoreRow key={r.n} b={b} r={r} mark={marks.get(r.n) ?? ''} tab={tab && tab.n === r.n ? tab.at : ''} />;
  return (
    <>
      {sections.map(({ sec, total, rows, fams }) => {
        // a search or "only these rows" shows the sections it reached; a filter says which section has none
        if (!rows.length && (qn || only)) return null;
        return (
          <div key={sec.id} className={s['lx-sec']} role="rowgroup" aria-label={sec.label} data-sec={sec.id}>
            {sec.id !== 'factions' && rows.length > 0 && <Rules b={b} />}
            <SecHead b={b} sec={sec} shown={rows.length} total={total} order={order} />
            {!rows.length ? <div role="row"><div className={s['lx-none']} role="gridcell">No {sec.label.toLowerCase()} in this view</div></div>
              : !fams ? rows.map(row)
                : fams.map((f) => (
                  <Fragment key={f.fam}>
                    <div role="row"><div className={s['lx-fam']} role="rowheader"><span>{FAMILY_NAME[f.fam]}</span><small>{plural(f.rows.length, sec.one)} · {f.written} of {f.of} details written{f.missing ? <> · <b className={s.m}>{f.missing} missing</b></> : ''}</small></div></div>
                    {f.rows.map(row)}
                  </Fragment>
                ))}
          </div>
        );
      })}
    </>
  );
});

/** Every row in view, in board order (sections, then families or the chosen sort). */
export function rowsInView(b: Board, show: Show, qn: string, order: Order, only: ReadonlySet<number> | null): Row[] {
  return SECS.flatMap((sec) => {
    const { flat, rows } = rowsFor(b, sec.id, show, qn, order, only);
    return flat ? rows : FAMILY_ORDER.flatMap((fam) => rows.filter((r) => r.fam === fam));
  });
}
