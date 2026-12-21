/**
 * One 19 px Stripboard row: name and document mark, the facet cells, then the row read against story time (its
 * stitches in each event it sits in, the lifeline solid until the last written scene and dashed after), or, for a
 * faction, its standing in words. Memoised: a selection change re-renders only rows whose mark or tab stop moved.
 */
import { memo, type ReactNode } from 'react';
import { facetLong, facetWord, timelineWord } from './words';
import { lifeline, type Board, type Row } from './model';
import { actLabel } from './words';
import { cx } from './select';
import s from './LoreBoard.module.css';

export type RowMark = '' | 'sel' | 'rel' | 'lit';

/** The board shows a place's or faction's name before its parenthesis; the full name is the tooltip. */
const shortName = (r: Row) => ((r.sec === 'places' || r.sec === 'factions') && /^(.{4,}?)\s*\(.*\)\s*$/.test(r.name) ? r.name.replace(/\s*\(.*\)\s*$/, '') : r.name);
const FLAG_GLYPH: Readonly<Record<string, string>> = { canon: 'C', proposal: 'P', open: '\u25C6', conflict: '\u2260' };

function FacetCell({ r, k, i, tab }: { r: Row; k: string; i: number; tab: boolean }) {
  const x = r.f[k];
  const common = { role: 'gridcell', tabIndex: tab ? 0 : -1, 'data-z': 'f', 'data-i': i, 'data-role': 'lore-facet-cell' } as const;
  if (r.sec === 'threads' && i > 1) {
    return <i {...common} className={cx(s, 'lx-c', 'lx-f', 'lx-flag', x.flag && (k === 'open' || k === 'conflict') && 'on-bad')}
      aria-label={`${facetLong(k)}: ${x.flag ? 'yes' : 'no'}`}>{x.flag ? FLAG_GLYPH[k] : ''}</i>;
  }
  if (r.sec === 'threads' && k === 'payoff' && x.tl) {
    return <i {...common} className={cx(s, 'lx-c', 'lx-f', 'lx-pay', `t-${x.tl}`)} data-hole={x.tl === 'missing' ? `p:${r.n}` : undefined} aria-label={`Payoff: ${timelineWord(x.tl)}`} />;
  }
  const st = x.state ?? 'unknown';
  return <i {...common} className={cx(s, 'lx-c', 'lx-f', `f-${st}`, x.prop && 'f-prop')} data-hole={st === 'missing' ? `f:${r.n}:${k}` : undefined}
    aria-label={`${facetLong(k)}: ${facetWord(st)}${x.prop ? `, in a ${x.prop}` : ''}`} />;
}

function Timeline({ b, r, tabAt }: { b: Board; r: Row; tabAt: number }) {
  const life = lifeline(b, r);
  const first = r.ev.length ? r.ev[0] : b.ev.length;
  const cells: ReactNode[] = [];
  for (let i = 0; i < b.ev.length; i++) {
    const on = r.evSet.has(i), t = b.ev[i];
    cells.push(
      <i key={i} role="gridcell" tabIndex={tabAt === i ? 0 : -1} data-z="e" data-i={i}
        className={cx(s, 'lx-c', 'lx-e', b.first.has(i) && 'a0', i === b.ink && 'ink', on && `s-${t.state}`, on && r.sec === 'threads' && 'pay')}
        aria-label={on ? `#${t.order} ${actLabel(t.act)[1]}, ${timelineWord(t.state)}` : undefined} />,
    );
  }
  return (
    <div className={s['lx-tl']}>
      {life.solid && <span className={cx(s, 'lx-life', 'w')} data-role="lore-lifeline" data-life="solid" style={{ left: `${life.solid[0].toFixed(2)}%`, width: `${life.solid[1].toFixed(2)}%` }} />}
      {life.dashed && <span className={cx(s, 'lx-life', 'o')} data-role="lore-lifeline" data-life="dashed" style={{ left: `${life.dashed[0].toFixed(2)}%`, width: `${life.dashed[1].toFixed(2)}%` }} />}
      {r.sec === 'threads' && <span className={s['lx-tlab']} style={{ width: `${(first < b.ev.length ? b.x0[first] : 100).toFixed(2)}%` }}>{r.name}</span>}
      {cells}
    </div>
  );
}

function FactionLine({ b, r }: { b: Board; r: Extract<Row, { sec: 'factions' }> }) {
  const x = r.raw;
  const nameOf = (id: string) => b.byKey.get(`cast:${id}`)?.name ?? id;
  const placeOf = (id: string) => b.byKey.get(`place:${id}`)?.name ?? id;
  return (
    <div className={s['lx-fline']}>
      <span>{x.leader ? <>Led by <b>{nameOf(x.leader)}</b></> : <em>No named leader</em>}</span>
      <span><b>{x.members.length}</b> member{x.members.length === 1 ? '' : 's'}</span>
      <span className={s['lx-terr']}>{x.territory.length ? `Territory: ${x.territory.map(placeOf).join(', ')}` : <em>No territory listed</em>}</span>
    </div>
  );
}

export interface LoreRowProps {
  b: Board;
  r: Row;
  mark: RowMark;
  /** The row's tab stop: `n` the name, `f:<i>` a facet, `e:<i>` an event; '' none. */
  tab: string;
}

export const LoreRow = memo(function LoreRow({ b, r, mark, tab }: LoreRowProps) {
  const title = r.name + (r.docOnly ? ' \u00B7 named only in documents' : '') + (r.dm.w ? ` \u00B7 ${r.dm.w}` : '');
  const fTab = tab.startsWith('f:') ? Number(tab.slice(2)) : -1;
  const eTab = tab.startsWith('e:') ? Number(tab.slice(2)) : -1;
  return (
    <div className={cx(s, 'lx-row', `sec-${r.sec}`, mark)} role="row" data-r={r.n} data-role="lore-lifeline-row" data-key={r.key}>
      <div className={s['lx-name']} role="rowheader">
        <button type="button" className={cx(s, 'lx-nm', r.docOnly && 'doc-only')} tabIndex={tab === 'n' ? 0 : -1} data-z="n" data-i={0} title={title}>
          <i className={cx(s, 'lx-dm', `dm-${r.dm.cls}`)} aria-hidden="true">{r.dm.g}</i>
          <span className={s['lx-nt']}>{shortName(r)}</span>
        </button>
      </div>
      <div className={s['lx-fs']}>{r.keys.map((k, i) => <FacetCell key={k} r={r} k={k} i={i} tab={fTab === i} />)}</div>
      {r.sec === 'factions' ? <FactionLine b={b} r={r} /> : <Timeline b={b} r={r} tabAt={eTab} />}
    </div>
  );
});
