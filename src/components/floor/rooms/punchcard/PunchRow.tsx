/**
 * One Punchcard row (the prototype's `room.js` `table` row): the entry (picture or number, name, its line), the
 * "Open >" cue when the row has an L2 page, one facet cell per owner facet (mark + word), the story extra cells,
 * the pipeline spark of raw steps, and the quest acceptance chain. A row with an L2 opens it on click; a row without
 * one expands its evidence. Memoised: a page re-renders only the rows whose inputs changed.
 */
import { memo } from 'react';
import type { Facet } from '@/lib/floor/types';
import { COVERAGE_STATE, normalizeState } from '@/lib/floor/states';
import type { Entry } from '../model/catalog';
import { label, pad2 } from '../model/text';
import { Icon } from '../parts/Icon';
import { StateWord } from '../parts/StateMark';
import { ArtImg } from '../parts/ArtImg';
import { StoryCell, type ColumnSpec, type StoryContext } from './StoryCells';
import t from './table.module.css';

export interface RowCtx {
  fs: readonly Facet[];
  shortLabels: readonly string[];
  steps: readonly Facet[];
  pre: readonly ColumnSpec[];
  post: readonly ColumnSpec[];
  story: StoryContext;
  hasPic: boolean;
  /** Library rooms show the entry's line; others its description. */
  library: boolean;
  /** Quests and acts: the row's kind and order lead its line. */
  storyRoom: boolean;
  questRoom: boolean;
  panelless: boolean;
  imageUrl: (path: string) => string;
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

export function describeEntry(d: Entry, ctx: Pick<RowCtx, 'library' | 'storyRoom'>): string {
  const r = d.row;
  const order = typeof r.order === 'number' ? r.order : undefined;
  const lead = r.kind === 'quest-beat' ? `Quest beat ${order ?? ''}`.trim() : ctx.storyRoom && r.kind ? `${label(r.kind)}${order ? ` ${order}` : ''}` : '';
  const body = ctx.library ? d.sub : str(r.description) || d.sub;
  return [lead, body].filter(Boolean).join(' \u00B7 ');
}

/** A cell's evidence line: facet, state, the row's detail, the facet's source. */
export function cellDetail(f: Facet, d: Entry): string {
  const st = d.row.coverage[f.key];
  return [f.label, st ? COVERAGE_STATE[normalizeState(st)].word : '', d.row.detail?.[f.key], f.source].filter(Boolean).join(' \u00B7 ');
}

export function Reference({ d }: { d: Entry }) {
  return d.ref ? <span className={t.ref} title={'Diablo I reference values only \u00B7 Do not ship'}>Diablo I {'\u00B7'} Ref</span> : null;
}

export function Thumb({ d, ctx }: { d: Entry; ctx: Pick<RowCtx, 'imageUrl'> }) {
  const img = str(d.row.image);
  const vacant = <span className={`${t.thumb} ${t.vacant}`} aria-label={img ? 'Picture not served' : 'No supplied image'}><Icon name="photo" size={19} /></span>;
  if (img) return <ArtImg className={t.thumb} src={ctx.imageUrl(img)} lazy vacant={vacant} />;
  return vacant;
}

export interface PunchRowProps {
  d: Entry;
  pick: number;
  ctx: RowCtx;
  linked: boolean;
  expanded: boolean;
  onRow: (d: Entry) => void;
  onExpand: (d: Entry) => void;
}

export const PunchRow = memo(function PunchRow({ d, pick, ctx, linked, expanded, onRow, onExpand }: PunchRowProps) {
  const r = d.row;
  const beat = ctx.questRoom && r.kind === 'quest-beat';
  const steps = Array.isArray(r.steps) ? r.steps : null;
  const chain = steps ? (
    <span className={t.chain} aria-hidden="true">
      {steps.map((x, i) => {
        const o = typeof x === 'object' && x !== null && !Array.isArray(x) ? x : {};
        const status = str(o.status);
        return <i key={i} data-state={normalizeState(status)} title={`${str(o.label)} \u00B7 ${status}`} />;
      })}
    </span>
  ) : null;
  const row = (
    <button
      type="button"
      className={`${t.line} ${t.row}${expanded ? ` ${t.picked}` : ''}${beat ? ` ${t.beat}` : ''}`}
      data-pick={pick}
      data-key={d.index}
      data-zebra={pick % 2 === 1 ? '' : undefined}
      aria-expanded={linked ? undefined : expanded}
      data-role="l1-table-row"
      onClick={() => onRow(d)}
    >
      <span className={t.item} data-hint={`${d.name}\n${describeEntry(d, ctx)}${d.ref ? '\nDiablo I reference only' : ''}`}>
        {ctx.hasPic ? <Thumb d={d} ctx={ctx} /> : <span className={t.indexn}>{pad2(d.index + 1)}</span>}
        <span className={t.idCell}>
          <span><b className={t.ellipsis}>{d.name}</b><Reference d={d} /></span>
          <small>{describeEntry(d, ctx)}</small>
        </span>
        {linked && <span className={t.openCue} aria-hidden="true" data-role="l1-open-cue">Open<Icon name="right" size={12} /></span>}
      </span>
      {ctx.pre.map((c) => <span key={c.key} className={`${t.cell} ${t.xcell}`} data-fname={c.label}><StoryCell col={c.key} row={r} ctx={ctx.story} /></span>)}
      {ctx.fs.map((f, j) => (
        <span key={f.key} className={t.cell} data-fname={ctx.shortLabels[j]} data-hint={cellDetail(f, d)}>
          <StateWord raw={d.states[j]} role="l1-facet-cell" />
          {j === 0 && chain}
        </span>
      ))}
      {ctx.post.map((c) => <span key={c.key} className={`${t.cell} ${t.xcell}`} data-fname={c.label}><StoryCell col={c.key} row={r} ctx={ctx.story} /></span>)}
      {ctx.steps.length > 0 && (
        <span className={t.spark}>
          {ctx.steps.map((f) => <i key={f.key} data-state={normalizeState(r.coverage[f.key])} data-hint={cellDetail(f, d)} />)}
        </span>
      )}
      {!linked && <Icon name={expanded ? 'more' : 'right'} size={17} className={t.chev} />}
    </button>
  );
  if (!linked) return row;
  return (
    <div className={`${t.toFile}${ctx.panelless ? ` ${t.solo}` : ''}`}>
      {row}
      {!ctx.panelless && (
        <button type="button" className={t.expander} aria-label={`Coverage evidence for ${d.name}`} title="Coverage evidence" aria-expanded={expanded} onClick={() => onExpand(d)}>
          <Icon name="more" size={16} />
        </button>
      )}
    </div>
  );
});
