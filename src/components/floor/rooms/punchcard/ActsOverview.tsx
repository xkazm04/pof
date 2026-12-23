'use client';

/**
 * A story room's acts: one line per act with its number, title and summary, the sequence of its beats and quests in
 * source order (each a mark that opens its record, or finds its row), and how much of it is done. The act's
 * line opens its quest map where it has one; the count lists the act's records.
 */
import { useState, type ReactNode } from 'react';
import type { Entry, RoomIndex } from '../model/catalog';
import { rollupEntry } from '../model/catalog';
import { progressOf } from '../model/progress';
import { groupBy, label, pad2 } from '../model/text';
import { COVERAGE_STATE, reportedCount } from '@/lib/floor/states';
import { Icon } from '../parts/Icon';
import { StateDot } from '../parts/StateMark';
import { describeEntry, RecordLink, type RowCtx } from './PunchRow';
import s from './acts.module.css';

const BAR = ['done', 'reported', 'partial', 'missing', 'unknown'] as const;

export interface ActsOverviewProps {
  idx: RoomIndex;
  acts: readonly Entry[];
  ctx: RowCtx;
  onOpen: (d: Entry) => void;
  onAct: (act: string) => void;
  onBeat: (d: Entry) => void;
}

/** An act's marks are one tab stop: the arrows walk them (`room.stripNext`, `room.stripPrev`). */
function Sequence({ children }: { children: (stop: number, onStop: (i: number) => void) => ReactNode }) {
  const [stop, setStop] = useState(0);
  return <div className={s.sequence} data-marks="">{children(stop, setStop)}</div>;
}

export function ActsOverview({ idx, acts, ctx, onOpen, onAct, onBeat }: ActsOverviewProps) {
  return (
    <div className={s.scroll} data-role="l1-scroller" data-count={acts.length}>
      <div className={s.grid}>
        <div className={`${s.line} ${s.heading}`}><span>Act</span><span>Beats and quests, in order</span><span>Done</span></div>
        {acts.map((d, i) => {
          const act = typeof d.row.act === 'string' ? d.row.act : '';
          const children = idx.storyEntries.filter((x) => x.row.act === act);
          const stands = progressOf(children.map(rollupEntry));
          const tally = new Map<string, number>(groupBy(children, rollupEntry).map(([k, v]) => [k, v.length]));
          const part = (k: string) => tally.get(k) ?? 0;
          const minutes = typeof d.row.minutes === 'number' ? `${d.row.minutes} min` : '';
          const kinds = groupBy(children, (x) => String(x.row.kind ?? '')).map(([k, arr]) => `${arr.length} ${label(k).toLowerCase()}${arr.length === 1 ? '' : 's'}`);
          const href = ctx.hrefOf(d);
          const title = (
            <>
              <span className={s.num}>{pad2(idx.acts.indexOf(d) + 1)}</span>
              <span className={s.words}>
                <span className={s.name}><b>{d.name}</b>{href && <em>Open map<Icon name="right" size={13} /></em>}<small>{[minutes, ...kinds].filter(Boolean).join(' \u00B7 ')}</small></span>
                <span className={s.sub} data-hint={d.sub} data-hint-clip="">{d.sub}</span>
              </span>
            </>
          );
          const cell = { className: s.title, 'data-pick': i, 'data-role': 'l1-act' };
          return (
            <div key={d.id} className={s.line} data-key={d.index}>
              {href ? <RecordLink {...cell} href={href} onOpen={() => onOpen(d)}>{title}</RecordLink> : <button type="button" {...cell} onClick={() => onAct(act)}>{title}</button>}
              <Sequence>
                {(stop, onStop) => children.map((x, j) => {
                  const st = rollupEntry(x);
                  const to = ctx.hrefOf(x);
                  const mark = {
                    'data-mark': '', tabIndex: j === (stop < children.length ? stop : 0) ? 0 : -1, onFocus: () => onStop(j),
                    'data-state': st, 'aria-label': `${x.name}, ${COVERAGE_STATE[st].word}`, 'data-kind': String(x.row.kind ?? ''),
                    'data-hint': `${x.name}\n${COVERAGE_STATE[st].word} \u00B7 ${describeEntry(x, ctx)}`,
                  };
                  return to ? <RecordLink key={x.id} {...mark} href={to} onOpen={() => onOpen(x)}><StateDot state={st} /></RecordLink>
                    : <button key={x.id} type="button" {...mark} onClick={() => onBeat(x)}><StateDot state={st} /></button>;
                })}
              </Sequence>
              <button
                type="button"
                className={s.count}
                data-hint={`${part('done')} done \u00B7 ${part('reported') ? `${reportedCount(part('reported'))} \u00B7 ` : ''}${part('partial')} partial \u00B7 ${part('missing')} missing \u00B7 ${part('unknown')} unknown\nLists this act\u2019s records`}
                onClick={() => onAct(act)}
              >
                <span className={s.bar} aria-hidden="true">
                  {BAR.map((k) => (part(k) ? <i key={k} data-state={k} style={{ flex: part(k) }} /> : null))}
                </span>
                <span className={s.n}>{stands.of ? <><b>{stands.done}</b>{` of ${stands.of}`}</> : null}{stands.unknown ? <em>{`${stands.of ? ', ' : ''}${stands.unknown} unknown`}</em> : null}{stands.reported ? <em>{`, ${reportedCount(stands.reported)}`}</em> : null}</span>
                <Icon name="list" size={15} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
