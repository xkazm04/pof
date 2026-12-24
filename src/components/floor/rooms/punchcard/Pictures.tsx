'use client';

/**
 * A room whose rows are pictures, as a contact sheet: every picture at a size it can be judged at, its name, and the
 * state of each measured column under it. A row with no picture keeps its place and says so. The same links, the same
 * one tab stop and the same way back as the table (the arrows move in the grid).
 */
import { useLayoutEffect, useRef, useState } from 'react';
import { COVERAGE_STATE, normalizeState } from '@/lib/floor/states';
import type { Entry } from '../model/catalog';
import type { Place } from '../model/listUrl';
import { progressOf, progressWords, type Progress } from '../model/progress';
import { Icon } from '../parts/Icon';
import { StateDot, StateWord } from '../parts/StateMark';
import { SHOWS_WORD, showsOf, type Shows } from '../parts/Thumb';
import { ModelStill } from '../../media/ModelStill';
import { describeEntry, drawFromOf, PICTURE_W, pictureOf, RecordLink, type RowCtx } from './PunchRow';
import s from './pictures.module.css';
import t from './table.module.css';

export interface PicturesProps {
  rows: readonly Entry[];
  ctx: RowCtx;
  sel: string | null;
  place: Place | null;
  /** What the list shows, in one string: another one starts at its top. */
  turn: string;
  onRow: (d: Entry, top: number) => void;
  /** A picture without a record page opens at size. */
  onImage: (d: Entry) => void;
  onHover: (d: Entry | null, pattern: boolean) => void;
}

/** "3 of 5 done", "0 of 1 done, 6 unknown". */
const doneWords = (p: Progress): string => (p.of ? progressWords(p).replace(/^(\S+ of \S+?)(?=,|$)/, '$1 done') : progressWords(p));

export function Pictures({ rows, ctx, sel, place, turn, onRow, onImage, onHover }: PicturesProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const [stop, setStop] = useState(() => Math.max(0, rows.findIndex((d) => d.id === place?.id)));
  const returned = useRef(false);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (returned.current || !el || !place) return;
    returned.current = true;
    el.scrollTop = place.top;
    el.querySelector<HTMLElement>('[data-pick][tabindex="0"]')?.focus({ preventScroll: true });
  }, [place]);
  const turned = useRef(turn);
  useLayoutEffect(() => {
    if (turned.current === turn) return;
    turned.current = turn;
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [turn]);
  const tab = stop < rows.length ? stop : 0;
  const measured = ctx.cols;
  /** Up to a dozen pictures fill the page at a larger size. */
  const few = rows.length <= 12;

  return (
    <div ref={scroller} className={s.scroll} data-role="l1-scroller" data-count={rows.length} onPointerLeave={() => onHover(null, false)}>
      <div className={s.grid} data-grid="" data-few={few ? '' : undefined}>
        {rows.map((d, i) => {
          const src = pictureOf(d, ctx, few ? PICTURE_W.card : PICTURE_W.tile);
          const href = ctx.hrefOf(d);
          const line = describeEntry(d, ctx);
          const props = {
            className: d.id === sel ? `${s.tile} ${s.picked}` : s.tile,
            'data-pick': i, 'data-key': d.index, 'data-role': 'l1-picture', 'data-damaged': d.damaged || undefined, tabIndex: i === tab ? 0 : -1,
            onFocus: () => { setStop(i); onHover(d, false); },
            onPointerEnter: () => onHover(d, false),
          };
          const body = (
            <>
              <Frame src={src} shows={showsOf(d.row.shows)} model={drawFromOf(d)} urlOf={ctx.imageUrl} />
              <span className={s.words}>
                <b data-hint={[d.name, line, d.row.imageFrom].filter(Boolean).join('\n')}>{d.name}</b>
                <span className={s.states}>
                  {d.damaged ? <span className={t.damaged}>Can not be read</span> : measured.length === 1 ? <StateWord raw={d.states[measured[0]]} /> : (
                    <span className={s.marks} data-hint={measured.map((j) => `${ctx.shortLabels[j]}: ${COVERAGE_STATE[normalizeState(d.states[j])].word}`).join('\n')}>
                      <em>{doneWords(progressOf(measured.map((j) => d.states[j])))}</em>
                      <i aria-hidden="true">{measured.map((j) => <StateDot key={ctx.fs[j].key} state={normalizeState(d.states[j])} />)}</i>
                    </span>
                  )}
                  <Icon name={href ? 'right' : 'expand'} size={14} className={s.cue} />
                </span>
              </span>
            </>
          );
          const open = () => onRow(d, scroller.current?.scrollTop ?? 0);
          return href
            ? <RecordLink key={d.id} {...props} href={href} onOpen={open}>{body}</RecordLink>
            : <button key={d.id} type="button" {...props} aria-disabled={!src} onClick={() => { if (src) onImage(d); }}>{body}</button>;
        })}
      </div>
    </div>
  );
}

/** The picture, what replaces it when there is none, and a quiet pulse while a large sheet is on its way. */
function Frame({ src, shows, model, urlOf }: { src: string | null; shows?: Shows; model?: string; urlOf: RowCtx['imageUrl'] }) {
  const [at, setAt] = useState<{ src: string; ok: boolean } | null>(null);
  const seen = at?.src === src ? at : null;
  if (shows && (!src || seen?.ok === false)) {
    const mark = <span className={s.none}><Icon name={shows} size={30} />{SHOWS_WORD[shows]}</span>;
    if (!model) return <span className={s.frame}>{mark}</span>;
    return <span className={s.frame}><ModelStill path={model} urlOf={urlOf} className={s.drawn}>{mark}</ModelStill><i className={s.shows} aria-hidden="true"><Icon name={shows} size={16} /></i></span>;
  }
  if (!src || seen?.ok === false) return <span className={s.frame}><span className={s.none}><Icon name="photo" size={22} />{src ? 'The file could not be read' : 'No picture yet'}</span></span>;
  return (
    <span className={s.frame} data-loading={seen ? undefined : ''}>
      {/* A game file served as it is by the media route; next/image would re-encode it. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" loading="lazy" decoding="async" draggable={false} onLoad={() => setAt({ src, ok: true })} onError={() => setAt({ src, ok: false })} />
      {shows ? <i className={s.shows} aria-label={SHOWS_WORD[shows]} role="img"><Icon name={shows} size={16} /></i> : null}
    </span>
  );
}
