/**
 * The table's sticky headings. A heading's label sorts its column (one press, pressed again reversed, a third time
 * back to the source order: a coverage column puts its gaps first); its funnel filters it. The head also says what
 * a mark without a word means: the faint ring of a missing step, and every mark once the columns are too narrow for words.
 */
import { sortKind, sortWords, type AttributeColumn, type SortKind } from '../model/columns';
import { COVERAGE_STATE, type CoverageState } from '@/lib/floor/states';
import { plural } from '../model/text';
import type { Order } from '../model/view';
import { Icon } from '../parts/Icon';
import { StateWord } from '../parts/StateMark';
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
  /** The marks this table shows without their words, to be explained here (a compact table explains them under its rows). */
  marks: readonly CoverageState[];
  /** The columns hold marks only: names need the width, so the funnels stand aside (the strip's names filter too). */
  compact: boolean;
}

/** What a press on this heading will do next, for the hint and for a screen reader. */
const pressed = (kind: SortKind, dir: number): string => (dir > 1 ? 'back to source order' : sortWords(kind, dir === 1));

export function TableHead(p: TableHeadProps) {
  const sorter = (key: string, label: string, kind: SortKind) => {
    const dir = p.order === key ? 1 : p.order === `-${key}` ? 2 : 0;
    if (!p.sortable) return <span className={t.sorter}>{label}</span>;
    return (
      <button type="button" className={t.sorter} data-dir={dir || undefined} aria-label={`${label}. ${dir ? `Sorted ${sortWords(kind, dir === 2)}. ` : ''}Press to sort ${pressed(kind, dir)}`} data-hint={dir ? `Sorted ${sortWords(kind, dir === 2)}` : undefined} onClick={() => p.onSort(key)}>
        {label}
        {dir > 0 && <Icon name={dir === 1 ? 'up' : 'down'} size={13} />}
      </button>
    );
  };
  const key = p.marks.length > 0 && (
    <span className={t.headKey} aria-label={`Marks: ${p.marks.map((m) => COVERAGE_STATE[m].word).join(', ')}`}>
      {p.marks.map((m) => <StateWord key={m} raw={m} />)}
    </span>
  );
  return (
    <div className={`${t.line} ${t.headings}`} data-role="l1-table-head" data-compact={p.compact ? '' : undefined}>
      <span className={t.headName}>{sorter('name', p.name, 'text')}{!p.lined && !p.compact && key}</span>
      {p.lined && <span className={t.headName}>About{!p.compact && key}</span>}
      {p.attrs.map((a) => <span key={a.key} className={t.headAttr} data-numeric={a.numeric ? '' : undefined}>{sorter(a.key, a.label, sortKind(a))}</span>)}
      {p.pre.map((c) => <span key={c.key} className={t.xhead} data-hint={c.hint}>{c.label}</span>)}
      {p.ctx.cols.map((i) => {
        const f = p.ctx.fs[i];
        const l = p.ctx.shortLabels[i];
        const on = p.filtered(f.key);
        return (
          <span key={f.key} className={t.headFacet} data-filtered={on ? '' : undefined}>
            {sorter(`@${f.key}`, l, 'coverage')}
            {!p.compact && <button type="button" className={t.funnel} aria-label={`Filter ${f.label}${on ? ' (on)' : ''}`} data-hint={`Filter ${f.label}`} onClick={() => p.onLens(i)}><Icon name="filter" size={13} /></button>}
          </span>
        );
      })}
      {p.post.map((c) => <span key={c.key} className={t.xhead} data-hint={c.hint}>{c.label}</span>)}
      {p.steps > 0 && <span className={t.headBare} data-hint={`The production steps, in order. Point at a bar for its state.`}>{`${p.steps} ${plural(p.steps, 'step', 'steps')}`}</span>}
      <span />
    </div>
  );
}
