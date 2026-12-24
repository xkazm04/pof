/**
 * A room with a handful of records, one card each side by side: a table of three rows compares nothing and leaves the
 * page empty, so each record shows what a table hides in hints: its picture at size, every column with its state and
 * what stands behind it, then its production steps (the ones nobody has started in one line). The cards share their row lines, so a column still reads across.
 * A card with a record page is a link to it, with the same chevron as a table row.
 */
import { normalizeState } from '@/lib/floor/states';
import type { Entry } from '../model/catalog';
import type { AttributeColumn } from '../model/columns';
import { attributeText } from '../model/columns';
import { cssVars } from '../parts/cssVars';
import { ArtImg } from '../parts/ArtImg';
import { Icon } from '../parts/Icon';
import { StateGlyph, StateWord } from '../parts/StateMark';
import { SHOWS_WORD, showsOf } from '../parts/Thumb';
import { ModelStill } from '../../media/ModelStill';
import { describeEntry, drawFromOf, PICTURE_W, pictureOf, RecordLink, Reference, type RowCtx } from './PunchRow';
import { StoryCell } from './StoryCells';
import s from './cards.module.css';
import t from './table.module.css';

export interface CardsProps {
  rows: readonly Entry[];
  ctx: RowCtx;
  attrs: readonly AttributeColumn[];
  sel: string | null;
  onRow: (d: Entry) => void;
  onHover: (d: Entry | null, pattern: boolean) => void;
}

/** "Sprite: done; Portrait: todo" reads as a line. */
const spell = (t: string | undefined): string => (t ?? '').replace(/; /g, ' \u00B7 ');

export function Cards({ rows, ctx, attrs, sel, onRow, onHover }: CardsProps) {
  const cols = rows.length <= 4 ? rows.length : 3;
  const pictured = rows.some((d) => pictureOf(d, ctx) !== null || showsOf(d.row.shows) !== undefined);
  /** Nothing but words and states: a list of wide lines reads better than small boxes. */
  const plain = !pictured && !ctx.steps.length;
  return (
    <div className={s.cards} style={cssVars({ '--cols': Math.max(1, cols) })} data-wide={!plain && cols <= 2 ? '' : undefined} data-plain={plain ? '' : undefined} data-role="l1-cards" onPointerLeave={() => onHover(null, false)}>
      {rows.map((d, i) => {
        const href = ctx.hrefOf(d);
        const props = {
          className: `${s.card}${d.id === sel ? ` ${s.picked}` : ''}`,
          'data-role': 'l1-card', 'data-key': d.index, 'data-pick': i, 'data-damaged': d.damaged || undefined,
          onPointerEnter: () => onHover(d, false), onFocus: () => onHover(d, false),
        };
        const face = <Face d={d} ctx={ctx} attrs={attrs} pictured={pictured} linked={href !== null} />;
        return href
          ? <RecordLink key={d.id} {...props} href={href} onOpen={() => onRow(d)}>{face}</RecordLink>
          : <article key={d.id} {...props} tabIndex={-1}>{face}</article>;
      })}
    </div>
  );
}

function Face({ d, ctx, attrs, pictured, linked }: { d: Entry; ctx: RowCtx; attrs: readonly AttributeColumn[]; pictured: boolean; linked: boolean }) {
  const src = pictureOf(d, ctx, PICTURE_W.card);
  const shows = showsOf(d.row.shows), model = drawFromOf(d);
  const without = (why: string) => <span className={s.none}><Icon name={shows ?? 'photo'} size={26} />{shows ? SHOWS_WORD[shows] : why}</span>;
  const facts: [string, string][] = attrs.map((a): [string, string] => [a.label, attributeText(d.row, a.key)]).filter(([, v]) => v !== '');
  const extra = [...ctx.pre, ...ctx.post];
  const open = ctx.steps.filter((f) => normalizeState(d.row.coverage[f.key]) === 'missing');
  const bare = ctx.fs.map((_, i) => i).filter((i) => !ctx.measured[i]);
  return (
    <>
      <header className={s.head}>
        {pictured && <span className={s.pic}>{src ? <ArtImg src={src} vacant={without('The file could not be read')} /> : model ? <ModelStill path={model} urlOf={ctx.imageUrl} className={s.drawn}>{without('')}</ModelStill> : without('No picture yet')}{shows ? <i role="img" aria-label={SHOWS_WORD[shows]}><Icon name={shows} size={17} /></i> : null}</span>}
        <span className={s.title}>
          <h2>{d.name}<Reference d={d} />{d.damaged && <span className={t.damaged}>Can not be read</span>}{linked && <Icon name="right" size={18} className={s.cue} />}</h2>
          <p>{describeEntry(d, ctx)}</p>
          {(facts.length > 0 || extra.length > 0) && (
            <dl className={s.facts}>
              {facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
              {extra.map((c) => <div key={c.key}><dt>{c.label}</dt><dd><StoryCell col={c.key} row={d.row} ctx={ctx.story} /></dd></div>)}
            </dl>
          )}
        </span>
      </header>
      <div className={s.lines}>
        {ctx.cols.map((i) => {
          const why = spell(d.row.detail?.[ctx.fs[i].key]);
          return (
            <div key={ctx.fs[i].key}>
              <b>{ctx.shortLabels[i]}</b>
              <StateWord raw={d.states[i]} role="l1-facet-cell" />
              {why && <small>{why}</small>}
            </div>
          );
        })}
        {bare.length > 0 && <div className={s.quiet}><b>Not measured</b><span>{bare.map((i) => ctx.shortLabels[i]).join(', ')}</span></div>}
      </div>
      {ctx.steps.length > 0 && (
        <div className={s.steps}>
          <h3>{`${ctx.steps.length - open.length} of ${ctx.steps.length} production steps started`}</h3>
          <ol>
            {ctx.steps.filter((f) => !open.includes(f)).map((f) => (
              <li key={f.key} data-state={normalizeState(d.row.coverage[f.key])} data-hint={spell(d.row.detail?.[f.key]) || undefined} data-hint-clip="">
                <StateGlyph raw={d.row.coverage[f.key]} />
                <b>{f.label}</b>
                <span>{spell(d.row.detail?.[f.key])}</span>
              </li>
            ))}
          </ol>
          {open.length > 0 && <p className={s.unstarted}><b>Not started</b> {open.map((f) => f.label).join(', ')}</p>}
        </div>
      )}
    </>
  );
}
