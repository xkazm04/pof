/**
 * The Stripboard's board: the sticky header board (section jumps, act band, open/proposal flags, one strip per story
 * event, the ink line, the caption) and the four sections with their sticky heads, tallies, sortable facet headings,
 * family sub-headers and rows. Clicks are delegated to the board (`LoreBoard`) through `data-*` attributes.
 */
import { Fragment } from 'react';
import { SECS, rowsFor, type Board, type Order, type Row, type Sec, type Show } from './model';
import { LoreRow, type RowMark } from './LoreRow';
import { FAMILY_NAME, FAMILY_ORDER, actLabel, facetLong, facetShort, timelineWord } from './words';
import { cx } from './select';
import s from './LoreBoard.module.css';

export interface HeadMarks {
  hot: number;
  csel: ReadonlySet<number>;
  lit: ReadonlySet<number>;
  rel: ReadonlySet<number>;
  found: ReadonlySet<number>;
  actOn: string | null;
  /** The event the caption describes (-1: the default sentence). */
  cap: number;
  /** The strip that holds the tab stop (-1: none). */
  tab: number;
}

function Caption({ b, i }: { b: Board; i: number }) {
  if (i < 0) {
    if (b.ink < 0) return <>No event has scene text yet.</>;
    const t = b.ev[b.ink], after = b.ev.slice(b.ink + 1);
    return <>Scene text stops at <b>#{t.order} {t.label.split(':')[0]}</b>: the <b>{after.length}</b> events after it are {after.filter((x) => x.state === 'outlined').length} outlines and {after.filter((x) => x.state === 'missing').length} open holes.</>;
  }
  const t = b.ev[i];
  return (
    <>
      <span className={cx(s, 'lx-cst', `t-${t.state}`)}>{timelineWord(t.state)}</span>
      {t.open && <span className={s['lx-cflag']}>◆ open</span>}
      {t.proposal && <span className={s['lx-cflag']}>+ proposal</span>}
      <span className={s['lx-ctext']}>{actLabel(t.act)[1]} · {t.label}</span>
      <span className={s['lx-cnum']}>{b.evRows[i].length} rows</span>
    </>
  );
}

export function LoreHead({ b, m }: { b: Board; m: HeadMarks }) {
  const colMark = (i: number) => [m.hot === i && 'hot', m.csel.has(i) && 'csel', m.lit.has(i) && 'lit'];
  return (
    <div className={s['lx-head']} role="presentation" data-head="">
      <div className={cx(s, 'lx-hrow', 'lx-hacts')}>
        <div className={cx(s, 'lx-hl', 'lx-jump')}>
          {SECS.map((sec) => <button key={sec.id} type="button" data-jump={sec.id}>{sec.label} <b>{b.rows.filter((r) => r.sec === sec.id).length}</b></button>)}
        </div>
        <div className={cx(s, 'lx-tl', 'lx-actband')}>
          {b.runs.map((r) => {
            const w = r.ix.filter((i) => b.ev[i].state === 'written').length;
            return (
              <button key={r.act} type="button" className={cx(s, 'lx-act', m.actOn === r.act && 'on')} style={{ gridColumn: `span ${r.n}` }} data-act={r.act}
                title={`${actLabel(r.act)[1]} · ${r.n} events · ${w} written`}>
                <span>{actLabel(r.act)[0]}</span><small>{w}/{r.n}</small>
              </button>
            );
          })}
        </div>
      </div>
      <div className={cx(s, 'lx-hrow', 'lx-hflags')}>
        <div className={s['lx-hl']}><span className={s['lx-tlword']}>Story order →</span><span className={s['lx-inkword']}><i />last written scene</span></div>
        <div className={s['lx-tl']} aria-hidden="true">
          {b.ev.map((t, i) => (
            <i key={t.id} className={cx(s, 'lx-e', b.first.has(i) && 'a0', i === b.ink && 'ink', ...colMark(i))}>
              {t.open ? <b className={s['fg-open']} title="open">◆</b> : t.proposal ? <b className={s['fg-prop']} title="proposal">+</b> : null}
            </i>
          ))}
        </div>
      </div>
      <div className={cx(s, 'lx-hrow', 'lx-hstrips')} role="row">
        <div className={cx(s, 'lx-hl', 'lx-hkey')}>
          <span><i className={cx(s, 'k', 't-written')} />scene</span>
          <span><i className={cx(s, 'k', 't-outlined')} />outline</span>
          <span><i className={cx(s, 'k', 't-missing')} />missing</span>
        </div>
        <div className={s['lx-tl']}>
          {b.ev.map((t, i) => (
            <button key={t.id} type="button" tabIndex={m.tab === i ? 0 : -1} data-z="h" data-i={i} data-role="lore-story-strip"
              data-hole={t.state === 'missing' ? `h:${i}` : undefined}
              className={cx(s, 'lx-e', 'lx-strip', `t-${t.state}`, b.first.has(i) && 'a0', i === b.ink && 'ink', ...colMark(i), m.rel.has(i) && 'rel', m.found.has(i) && 'found')}
              aria-label={`#${t.order} ${actLabel(t.act)[1]}: ${t.label} (${timelineWord(t.state)}${t.open ? ', open' : ''}${t.proposal ? ', proposal' : ''})`}>
              <span>{t.order}</span>
            </button>
          ))}
        </div>
      </div>
      <div className={cx(s, 'lx-hrow', 'lx-hcap')}>
        <div className={s['lx-hl']}><b>{m.cap >= 0 ? `#${b.ev[m.cap].order}` : ''}</b></div>
        <div className={s['lx-cap']} aria-live="polite"><Caption b={b} i={m.cap} /></div>
      </div>
    </div>
  );
}

function SecHead({ b, sec, shown, total, order }: { b: Board; sec: (typeof SECS)[number]; shown: number; total: number; order: Order }) {
  const t = sec.id === 'threads' ? null : b.tally[sec.id];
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
              title={tip + (on ? ' · sorted, click for story order' : ' · click to sort holes first')}>{facetShort(k)}</button>
            : <span key={k} className={s['lx-fh']} title={tip}>{facetShort(k)}</span>;
        })}
      </div>
      <div className={s['lx-stext']}>
        {t ? (
          <span className={s['lx-sum']}><b>{t.done}</b> written · <b>{t.partial}</b> started · <b className={s.m}>{t.missing}</b> missing · <b className={s.u}>{t.unknown}</b> unknown <small>of {t.cells} facets</small></span>
        ) : (
          <span className={s['lx-sum']}>Payoff on the story line · <b>{b.lore.threads.filter((x) => x.payoffState === 'outlined').length}</b> outlined · <b className={s.m}>{b.lore.threads.filter((x) => x.payoffState === 'missing').length}</b> missing · C canon-protected · P proposal · ◆ open · ≠ conflict</span>
        )}
      </div>
    </div>
  );
}

export interface LoreBodyProps {
  b: Board;
  show: Show;
  qn: string;
  order: Order;
  marks: ReadonlyMap<number, RowMark>;
  tab: { n: number; at: string } | null;
}

/** The sections, in board order; `rowsInView` is what `LoreBoard` uses for hole counting. */
export function LoreBody({ b, show, qn, order, marks, tab }: LoreBodyProps) {
  const row = (r: Row) => <LoreRow key={r.n} b={b} r={r} mark={marks.get(r.n) ?? ''} tab={tab && tab.n === r.n ? tab.at : ''} />;
  return (
    <>
      {SECS.map((sec) => {
        const { flat, rows } = rowsFor(b, sec.id, show, qn, order);
        const total = b.rows.filter((r) => r.sec === sec.id).length;
        return (
          <div key={sec.id} className={s['lx-sec']} data-sec={sec.id}>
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
                      <div className={s['lx-fam']}><span>{FAMILY_NAME[fam]}</span><small>{rs.length} · {w} of {all} facets written{miss ? ` · ${miss} missing` : ''}</small></div>
                      {rs.map(row)}
                    </Fragment>
                  );
                })}
          </div>
        );
      })}
    </>
  );
}

/** Every row in view, in board order (sections, then families or the chosen sort). */
export function rowsInView(b: Board, show: Show, qn: string, order: Order): Row[] {
  return SECS.flatMap((sec) => {
    const { flat, rows } = rowsFor(b, sec.id, show, qn, order);
    return flat ? rows : FAMILY_ORDER.flatMap((fam) => rows.filter((r) => r.fam === fam));
  });
}

export type { Sec };
