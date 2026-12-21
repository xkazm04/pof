/**
 * The Stripboard's board: the sticky header board (section jumps, act band, one strip per story event, the ink line,
 * the read-out) and the four sections with their sticky heads, sortable facet headings, family sub-headers and rows.
 * Clicks are delegated to the board (`Stripboard`) through `data-*` attributes.
 */
import { Fragment, memo } from 'react';
import { SECS, rowsFor, type Board, type Order, type Row, type Show } from './model';
import { LoreRow, type RowMark } from './LoreRow';
import { ActBand, Strips, type StripMarks } from './StoryHead';
import { useHot, type HotStore } from './hot';
import { FAMILY_NAME, FAMILY_ORDER, actLabel, facetLong, facetShort, facetWord, timelineWord } from './words';
import { noteWords } from './cite';
import { cx } from './select';
import s from './LoreBoard.module.css';

export interface HeadMarks extends StripMarks {
  actOn: string | null;
  /** The event the read-out describes at rest (-1: where the writing stops). */
  cap: number;
}

const plain = (t: string | undefined) => (t ?? '').replace(/[*`_]/g, '');

/** One line that says what is under the pointer, or, at rest, where the writing stops. */
function ReadOut({ b, cap, hot }: { b: Board; cap: number; hot: HotStore }) {
  const h = useHot(hot);
  if (h.facet) {
    const r = b.rows[h.facet.n], x = r.f[h.facet.k];
    const st = x.state ?? null;
    const say = noteWords(x.note) || plain(x.excerpt ?? x.quotes?.[0]?.excerpt) || (st === 'unknown' ? 'No document has a place for it.' : '');
    return (
      <>
        <span className={cx(s, 'lx-cst', st ? `c-${st}` : 'c-unknown')}>{x.tl ? timelineWord(x.tl) : st ? facetWord(st) : x.flag ? 'yes' : 'no'}</span>
        <span className={s['lx-ctext']}><b>{r.name} · {facetLong(h.facet.k)}</b>{x.prop ? ` (only in a ${x.prop})` : ''}{say ? ` · ${say}` : ''}</span>
      </>
    );
  }
  const i = h.col >= 0 ? h.col : cap;
  if (i < 0) {
    if (b.ink < 0) return <span className={s['lx-ctext']}>No event has scene text yet.</span>;
    const t = b.ev[b.ink], after = b.ev.slice(b.ink + 1), miss = after.filter((x) => x.state === 'missing').length;
    return (
      <span className={s['lx-ctext']}>
        The writing stops at <b>#{t.order} {t.label.split(':')[0]}</b>. Of the {after.length} events after it, <b>{after.length - miss}</b> are only outlined{miss ? <> and <b className={s.m}>{miss}</b> {miss === 1 ? 'is' : 'are'} missing</> : null}.
      </span>
    );
  }
  const t = b.ev[i];
  return (
    <>
      <span className={cx(s, 'lx-cst', `t-${t.state}`)}>{timelineWord(t.state)}</span>
      {t.open && <span className={s['lx-cflag']}>◆ open question</span>}
      {t.proposal && <span className={cx(s, 'lx-cflag', 'soft')}>+ only proposed</span>}
      <span className={s['lx-ctext']}><b>#{t.order}</b> {actLabel(t.act)[1]} · {t.label}</span>
      <span className={s['lx-cnum']}>{b.evRows[i].length} rows</span>
    </>
  );
}

export const LoreHead = memo(function LoreHead({ b, m, hot }: { b: Board; m: HeadMarks; hot: HotStore }) {
  return (
    <div className={s['lx-head']} role="presentation" data-head="">
      <div className={cx(s, 'lx-hrow', 'lx-hacts')}>
        <div className={cx(s, 'lx-hl', 'lx-jump')}>
          {SECS.map((sec) => <button key={sec.id} type="button" data-jump={sec.id}>{sec.label} <b>{b.rows.filter((r) => r.sec === sec.id).length}</b></button>)}
        </div>
        <ActBand b={b} on={m.actOn} />
      </div>
      <div className={cx(s, 'lx-hrow', 'lx-hstrips')} role="row">
        <div className={cx(s, 'lx-hl', 'lx-hkey')}>
          <div><b className={s['lx-tlword']}>Story order →</b>{b.ink >= 0 && <span className={s['lx-inkword']}><i />writing stops here</span>}</div>
          <div>
            <span><i className={cx(s, 'k', 't-written')} />written</span>
            <span><i className={cx(s, 'k', 't-outlined')} />outlined</span>
            <span><i className={cx(s, 'k', 't-missing')} />missing</span>
          </div>
        </div>
        <Strips b={b} m={m} hot={hot} />
      </div>
      <div className={s['lx-cap']} data-role="lore-readout"><ReadOut b={b} cap={m.cap} hot={hot} /></div>
    </div>
  );
});

/** What the heading letters stand for, on the line where they are used. */
export function Letters({ keys }: { keys: readonly string[] }) {
  return <span className={s['lx-letters']}>{keys.map((k) => <span key={k}><b>{facetShort(k)}</b>{facetLong(k).toLowerCase()}</span>)}</span>;
}

function SecHead({ b, sec, shown, total, order }: { b: Board; sec: (typeof SECS)[number]; shown: number; total: number; order: Order }) {
  const all = b.rows.filter((r) => r.sec === sec.id);
  return (
    <div className={s['lx-shead']} data-shead={sec.id}>
      <div className={s['lx-sname']}><b>{sec.label}</b><span>{shown === total ? total : `${shown} of ${total}`}</span></div>
      <div className={s['lx-fs']}>
        {b.keysOf[sec.id].map((k) => {
          const sortable = sec.id !== 'threads' || k === 'payoff';
          const on = !!order.fsort && order.fsort.sec === sec.id && order.fsort.key === k;
          let tip = facetLong(k);
          if (sec.id !== 'threads') {
            const c = { done: 0, partial: 0, missing: 0, unknown: 0 };
            for (const r of all) c[r.f[k]?.state ?? 'unknown']++;
            tip += ` · ${c.done} written, ${c.partial} started, ${c.missing} missing, ${c.unknown} unknown`;
          }
          return sortable
            ? <button key={k} type="button" className={cx(s, 'lx-fh', on && 'on')} data-sort={`${sec.id}|${k}`} aria-pressed={on} aria-label={`Sort ${sec.label} by ${facetLong(k)}`}
              title={tip + (on ? ' · sorted, click for story order' : ' · click to put the least finished first')}>{facetShort(k)}</button>
            : <span key={k} className={s['lx-fh']} title={tip}>{facetShort(k)}</span>;
        })}
      </div>
      <div className={s['lx-stext']}><Letters keys={b.keysOf[sec.id]} /></div>
    </div>
  );
}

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

/** The sections, in board order. */
export const LoreBody = memo(function LoreBody({ b, show, qn, order, only, marks, tab }: LoreBodyProps) {
  const row = (r: Row) => <LoreRow key={r.n} b={b} r={r} mark={marks.get(r.n) ?? ''} tab={tab && tab.n === r.n ? tab.at : ''} />;
  return (
    <>
      {SECS.map((sec) => {
        const { flat, rows } = rowsFor(b, sec.id, show, qn, order, only);
        // a search or "only these rows" shows the sections it reached; a filter says which section has none
        if (!rows.length && (qn || only)) return null;
        const total = b.rows.filter((r) => r.sec === sec.id).length;
        return (
          <div key={sec.id} className={s['lx-sec']} data-sec={sec.id}>
            {sec.id !== 'factions' && rows.length > 0 && <Rules b={b} />}
            <SecHead b={b} sec={sec} shown={rows.length} total={total} order={order} />
            {!rows.length ? <div className={s['lx-none']}>No {sec.label.toLowerCase()} in this view</div>
              : flat ? rows.map(row)
                : FAMILY_ORDER.map((fam) => {
                  const rs = rows.filter((r) => r.fam === fam);
                  if (!rs.length) return null;
                  const miss = rs.reduce((a, r) => a + r.miss, 0);
                  const w = rs.reduce((a, r) => a + r.states.filter((x) => x === 'done').length, 0);
                  const all = rs.reduce((a, r) => a + r.states.length, 0);
                  return (
                    <Fragment key={fam}>
                      <div className={s['lx-fam']}><span>{FAMILY_NAME[fam]}</span><small>{rs.length} · {w} of {all} written{miss ? <> · <b className={s.m}>{miss} missing</b></> : ''}</small></div>
                      {rs.map(row)}
                    </Fragment>
                  );
                })}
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
