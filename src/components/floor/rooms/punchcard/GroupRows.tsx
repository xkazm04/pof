/**
 * Rows that stand for several records: an act's heading over its beats and quests (the same height as a row, so the
 * table's windowing stays arithmetic), and one shared coverage pattern with how many records it holds.
 */
import type { Entry } from '../model/catalog';
import { fmt, pad2, plural } from '../model/text';
import { cssVars } from '../parts/cssVars';
import { Icon } from '../parts/Icon';
import { StateWord } from '../parts/StateMark';
import { RecordLink, type RowCtx } from './PunchRow';
import t from './table.module.css';

export function ActRow({ act, number, n, open, pick, stop, href, onOpen }: {
  act: Entry; number: number; n: number; open: number; pick: number; stop: boolean; href: string | null; onOpen: (d: Entry) => void;
}) {
  const body = (
    <>
      <span className={t.actNum}>{pad2(number)}</span>
      <b>{act.name}</b>
      <span className={t.ellipsis} data-hint={act.sub} data-hint-clip="">{act.sub}</span>
      <span className={t.actCount}>{open ? <><b>{fmt(open)}</b>{` of ${fmt(n)} incomplete`}</> : `${fmt(n)} ${plural(n, 'record', 'records')}, none incomplete`}</span>
      {href && <span className={t.actOpen}>Open map<Icon name="right" size={14} /></span>}
    </>
  );
  const props = { className: t.actRow, 'data-pick': pick, 'data-key': act.index, 'data-role': 'l1-act-row', tabIndex: stop ? 0 : -1 };
  return href ? <RecordLink {...props} href={href} onOpen={() => onOpen(act)}>{body}</RecordLink> : <div {...props}>{body}</div>;
}

export function PatternRow({ sig, list, of, pick, stop, name, ctx, onPattern }: {
  sig: string; list: readonly Entry[]; of: number; pick: number; stop: boolean; name: string; ctx: RowCtx; onPattern: (sig: string) => void;
}) {
  const names = list.slice(0, 4).map((x) => x.name + (x.ref ? ' (Diablo I ref)' : '')).join(' \u00B7 ') + (list.length > 4 ? ` \u00B7 and ${fmt(list.length - 4)} more` : '');
  return (
    <button type="button" className={`${t.line} ${t.row} ${t.patternRow}`} data-pick={pick} data-key={list[0].index} data-role="l1-table-row" tabIndex={stop ? 0 : -1} onClick={() => onPattern(sig)}>
      <span className={t.item}>
        <span className={t.share} style={cssVars({ '--share': `${(list.length * 100) / of}%` })}><b>{fmt(list.length)}</b></span>
        <span className={t.stack}>
          <b className={t.ellipsis} data-hint={name} data-hint-clip="">{name}</b>
          <small className={t.ellipsis}>{names}</small>
        </span>
      </span>
      {ctx.cols.map((j) => <span key={ctx.fs[j].key} className={t.cell} data-fname={ctx.shortLabels[j]}><StateWord raw={list[0].states[j]} /></span>)}
      <span className={t.cue} aria-hidden="true"><Icon name="right" size={16} /></span>
    </button>
  );
}
