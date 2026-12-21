/**
 * The table's sticky headings. A heading's label sorts its column (one press, pressed again reversed, a third time
 * back to the source order: a coverage column puts its gaps first); its funnel filters it.
 */
import type { AttributeColumn } from '../model/columns';
import type { Order } from '../model/view';
import { Icon } from '../parts/Icon';
import type { RowCtx } from './PunchRow';
import type { ColumnSpec } from './StoryCells';
import t from './table.module.css';

export interface TableHeadProps {
  name: string;
  attrs: readonly AttributeColumn[];
  lined: boolean;
  pre: readonly ColumnSpec[];
  post: readonly ColumnSpec[];
  ctx: RowCtx;
  steps: number;
  sortable: boolean;
  order: Order;
  filtered: (facetKey: string) => boolean;
  onSort: (key: string) => void;
  onLens: (i: number) => void;
}

/** What a press on this heading will do next, for the hint and for a screen reader. */
const NEXT = {
  text: ['A to Z', 'Z to A', 'back to source order'],
  numeric: ['lowest first', 'highest first', 'back to source order'],
  coverage: ['gaps first', 'done first', 'back to source order'],
} as const;

export function TableHead(p: TableHeadProps) {
  const sorter = (key: string, label: string, kind: keyof typeof NEXT) => {
    const dir = p.order === key ? 1 : p.order === `-${key}` ? 2 : 0;
    if (!p.sortable) return <span className={t.sorter}>{label}</span>;
    return (
      <button type="button" className={t.sorter} data-dir={dir || undefined} aria-label={`${label}. ${dir ? `Sorted ${NEXT[kind][dir - 1]}. ` : ''}Press to sort ${NEXT[kind][dir]}`} onClick={() => p.onSort(key)}>
        {label}
        {dir > 0 && <Icon name={dir === 1 ? 'down' : 'up'} size={13} />}
      </button>
    );
  };
  return (
    <div className={`${t.line} ${t.headings}`} data-role="l1-table-head">
      <span className={t.headName}>{sorter('name', p.name, 'text')}</span>
      {p.lined && <span className={t.headName}>About</span>}
      {p.attrs.map((a) => <span key={a.key} className={t.headAttr} data-numeric={a.numeric ? '' : undefined}>{sorter(a.key, a.label, a.numeric ? 'numeric' : 'text')}</span>)}
      {p.pre.map((c) => <span key={c.key} className={t.xhead} data-hint={c.hint}>{c.label}</span>)}
      {p.ctx.cols.map((i) => {
        const f = p.ctx.fs[i];
        const l = p.ctx.shortLabels[i];
        const on = p.filtered(f.key);
        return (
          <span key={f.key} className={t.headFacet} data-filtered={on ? '' : undefined}>
            {sorter(`@${f.key}`, l, 'coverage')}
            <button type="button" className={t.funnel} aria-label={`Filter ${f.label}${on ? ' (on)' : ''}`} data-hint={`Filter ${f.label}`} onClick={() => p.onLens(i)}><Icon name="filter" size={13} /></button>
          </span>
        );
      })}
      {p.post.map((c) => <span key={c.key} className={t.xhead} data-hint={c.hint}>{c.label}</span>)}
      {p.steps > 0 && <span className={t.headBare} data-hint={`The ${p.steps} production steps, in order. Point at a bar for its state.`}>{`${p.steps} steps`}</span>}
      <span />
    </div>
  );
}
