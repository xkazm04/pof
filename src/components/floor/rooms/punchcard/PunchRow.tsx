/**
 * One Punchcard row, one line high: its picture or number, its name, what it is, the room's field columns, one cell
 * per coverage column (mark and word; a column nothing measures is named in the mast instead) and the pipeline spark. A row
 * with a record page IS a link to it (so Ctrl+click, middle click and "copy link" work) and ends in the one cue, a
 * chevron; a row without one opens its evidence in place and its chevron points down. Memoised: a page re-renders
 * only the rows whose inputs changed.
 */
import { memo, type MouseEvent, type ReactNode } from 'react';
import type { Facet } from '@/lib/floor/types';
import { COVERAGE_STATE, normalizeState } from '@/lib/floor/states';
import type { Entry } from '../model/catalog';
import { attributeText, lineWithout, type AttributeColumn } from '../model/columns';
import { label, pad2, sentence } from '../model/text';
import { Icon } from '../parts/Icon';
import { StateGlyph, StateWord } from '../parts/StateMark';
import { SHOWS_WORD, showsOf, Thumb } from '../parts/Thumb';
import { StoryCell, type ColumnSpec, type StoryContext } from './StoryCells';
import t from './table.module.css';

export interface RowCtx {
  fs: readonly Facet[];
  /** Per coverage column: something measures it. */
  measured: readonly boolean[];
  /** The measured columns, by index: a table shows these; the mast names the others once. */
  cols: readonly number[];
  /** The longest step chain a row carries (a quest's production steps), drawn beside its first state. */
  chain: number;
  /** The position in `cols` of the column those steps explain. */
  chainAt: number;
  /** A long table: Missing stands back. */
  quiet: boolean;
  shortLabels: readonly string[];
  steps: readonly Facet[];
  pre: readonly ColumnSpec[];
  post: readonly ColumnSpec[];
  story: StoryContext;
  /** Library rooms show the entry's line; others its description. */
  library: boolean;
  /** Quests and acts: the row's kind and order lead its line. */
  storyRoom: boolean;
  questRoom: boolean;
  imageUrl: (path: string, w?: number) => string;
  /** The record page's address, or null for a row without one. */
  hrefOf: (d: Entry) => string | null;
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
/** The widths a row's picture is drawn at: a strip is cropped to its first pose, so a thumbnail asks for more than its slot. */
export const PICTURE_W = { thumb: 96, tile: 190, card: 380 } as const;
export const pictureOf = (d: Entry, ctx: Pick<RowCtx, 'imageUrl'>, w?: number): string | null => (str(d.row.image) ? ctx.imageUrl(str(d.row.image), w) : null);

/** The model its picture can be drawn from, when nobody kept one. */
export const drawFromOf = (d: Entry): string | undefined => (showsOf(d.row.shows) === 'model' && !str(d.row.image) ? str(d.row.drawFrom) || undefined : undefined);

export function describeEntry(d: Entry, ctx: Pick<RowCtx, 'library' | 'storyRoom'>): string {
  const r = d.row;
  const lead = ctx.storyRoom && r.kind ? label(String(r.kind)) : '';
  const body = ctx.library ? d.sub : str(r.description) || d.sub;
  return [lead, sentence(body)].filter(Boolean).join(' \u00B7 ');
}

/** A story record's place in its act or quest (none stated = none shown); any other row's place in the source. */
const numberOf = (d: Entry, ctx: Pick<RowCtx, 'storyRoom'>): string =>
  ctx.storyRoom && d.row.kind !== 'quest' ? (typeof d.row.order === 'number' ? pad2(d.row.order) : '\u2013') : ctx.storyRoom ? '' : pad2(d.index + 1);

/** What a cell can add to its word: the row's own evidence, item by item. Where it comes from is under Sources. */
export function cellDetail(f: Facet, d: Entry): string {
  const st = d.row.coverage[f.key];
  const why = d.row.detail?.[f.key]?.replace(/; /g, '\n');
  return [`${f.label}: ${(st ? COVERAGE_STATE[normalizeState(st)].word : COVERAGE_STATE.unknown.word).toLowerCase()}`, why].filter(Boolean).join('\n');
}

export function Reference({ d }: { d: Entry }) {
  return d.ref ? <span className={t.ref} data-hint={'Diablo I reference values only \u00B7 Do not ship'}>Diablo I ref</span> : null;
}

/** A row that opens its record page: a real link, handled in place on a plain click only. */
export function RecordLink({ href, onOpen, children, ...rest }: { href: string; onOpen: () => void; children: ReactNode } & Omit<React.ComponentProps<'a'>, 'href' | 'onClick'>) {
  const go = (e: MouseEvent) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onOpen();
  };
  return <a {...rest} href={href} draggable={false} onClick={go}>{children}</a>;
}

export interface PunchRowProps {
  d: Entry;
  pick: number;
  ctx: RowCtx;
  attrs: readonly AttributeColumn[];
  /** The room has a line to show beside the name. */
  lined: boolean;
  /** States as marks (the head names them), and no pipeline bars where they would not fit. */
  compact: boolean;
  spark: boolean;
  /** The table's one tab stop is this row. */
  stop: boolean;
  picked: boolean;
  onRow: (d: Entry) => void;
}

export const PunchRow = memo(function PunchRow({ d, pick, ctx, attrs, lined, compact, spark, stop, picked, onRow }: PunchRowProps) {
  const r = d.row;
  const href = ctx.hrefOf(d);
  const beat = ctx.questRoom && r.kind === 'quest-beat';
  const steps = Array.isArray(r.steps) ? r.steps : null;
  const line = describeEntry(d, ctx), shows = showsOf(r.shows);
  const unshown = lined ? '' : lineWithout(line, r, attrs);
  const chain = steps ? (
    <span className={t.chain} aria-hidden="true">
      {steps.map((x, i) => {
        const o = typeof x === 'object' && x !== null && !Array.isArray(x) ? x : {};
        return <i key={i} data-state={normalizeState(str(o.status))} data-hint={`${str(o.label)}: ${COVERAGE_STATE[normalizeState(str(o.status))].word}`} />;
      })}
    </span>
  ) : null;
  const props = {
    className: `${t.line} ${t.row}${picked ? ` ${t.picked}` : ''}${beat ? ` ${t.beat}` : ''}`,
    'data-pick': pick,
    'data-key': d.index,
    'data-role': 'l1-table-row',
    'data-damaged': d.damaged || undefined,
    tabIndex: stop ? 0 : -1,
    'aria-label': [d.name, shows && SHOWS_WORD[shows], line, ...ctx.cols.map((i) => `${ctx.shortLabels[i]}: ${COVERAGE_STATE[normalizeState(d.states[i])].word}`)].filter(Boolean).join(', '),
  };
  const cells = (
    <>
      <span className={t.item}>
        <Thumb src={pictureOf(d, ctx, PICTURE_W.thumb)} large={pictureOf(d, ctx, PICTURE_W.card)} name={d.name} number={numberOf(d, ctx)} from={str(r.imageFrom) || undefined} shows={shows} />
        <b className={t.ellipsis} data-hint={unshown ? `${d.name}\n${unshown}` : d.name} data-hint-clip={unshown ? undefined : ''}>{d.name}</b>
        <Reference d={d} />
        {d.damaged && !lined && <span className={t.damaged}>Can not be read</span>}
      </span>
      {lined && <span className={`${t.about} ${t.ellipsis}`} data-hint={line} data-hint-clip="">{lineWithout(line, r, attrs)}</span>}
      {attrs.map((a) => <span key={a.key} className={`${t.attr} ${t.ellipsis}`} data-numeric={a.numeric ? '' : undefined}>{attributeText(r, a.key)}</span>)}
      {ctx.pre.map((c) => <span key={c.key} className={`${t.cell} ${t.xcell}`} data-fname={c.label}><StoryCell col={c.key} row={r} ctx={ctx.story} /></span>)}
      {ctx.cols.map((j, at) => (
        <span key={ctx.fs[j].key} className={t.cell} data-fname={ctx.shortLabels[j]} data-hint={cellDetail(ctx.fs[j], d)}>
          {compact ? <StateGlyph raw={d.states[j]} role="l1-facet-cell" /> : <StateWord raw={d.states[j]} role="l1-facet-cell" quiet={ctx.quiet} />}
          {!compact && at === ctx.chainAt && chain}
        </span>
      ))}
      {ctx.post.map((c) => <span key={c.key} className={`${t.cell} ${t.xcell}`} data-fname={c.label}><StoryCell col={c.key} row={r} ctx={ctx.story} /></span>)}
      {spark && (
        <span className={t.spark}>
          {ctx.steps.map((f) => <i key={f.key} data-state={normalizeState(r.coverage[f.key])} data-hint={cellDetail(f, d)} />)}
        </span>
      )}
      <span className={t.cue} data-role={href ? 'l1-open-cue' : 'l1-expand-cue'} aria-hidden="true"><Icon name={href ? 'right' : 'more'} size={16} /></span>
    </>
  );
  if (href) return <RecordLink {...props} href={href} onOpen={() => onRow(d)}>{cells}</RecordLink>;
  return <button type="button" {...props} aria-expanded={picked} onClick={() => onRow(d)}>{cells}</button>;
});
