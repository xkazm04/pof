'use client';

/**
 * Decision cards of an info room. `DecisionGroup`: dense rows; `VisionView`: the pitch and its pillars beside the
 * production and rights rows; `DecisionSheets`: a room of a few decisions as full sheets. Each opens its own page.
 */
import type { ReactNode } from 'react';
import { floorHref, type FloorAt } from '@/lib/floor/url';
import { navigate } from '../../shell/route';
import { Icon } from '../parts/Icon';
import { StatePill } from '../parts/StateMark';
import { RecordLink } from '../punchcard/PunchRow';
import { decisionGroups, progress, type RoomDecision } from './decisionModel';
import type { RoomPurpose } from './roomPurpose';
import { showFocused } from './useInfoList';
import s from './decisions.module.css';

/** What a decision row needs to open its page: the game and room of its address, and `leave` for the way back. */
export interface DecisionRows { gameId: string; room: string; leave: (key: string) => void }

const unwritten = (d: RoomDecision) => (d.state === 'na' ? 'Decided: this game does without it.' : 'Nothing is written yet.');
const Words = ({ d, className }: { d: RoomDecision; className?: string }) => <p className={`${className ?? ''} ${d.text ? '' : s.unwritten}`}>{d.text ?? unwritten(d)}</p>;

/** A decision as a real link to its page (Ctrl+click opens a tab); `pick` is its place in the room for the arrow keys. */
function DecisionLink({ d, rows, pick, children, ...rest }: { d: RoomDecision; rows: DecisionRows; pick: number; children: ReactNode; className: string; 'data-long'?: true; 'data-short'?: true }) {
  const at: FloorAt = { layer: 'item', room: rows.room, kind: 'dimension', key: d.key };
  return (
    <RecordLink {...rest} href={floorHref({ gameId: rows.gameId, at })} data-role="l1-decision" data-pick={pick} data-key={d.key} data-hint={d.question} onOpen={() => { rows.leave(d.key); navigate(at); }}>
      {children}
    </RecordLink>
  );
}

/** `of`: the area's own count, whatever a search or a filter hides. */
export function DecisionGroup({ rows, title, items, of, from = 0 }: { rows: DecisionRows; title: string; items: readonly RoomDecision[]; of: { settled: number; of: number }; from?: number }) {
  return (
    <section className={s.group}>
      <h2>{title}<span>{of.settled} of {of.of} settled{items.length < of.of ? `, ${items.length} shown` : ''}</span></h2>
      {items.map((d, i) => (
        <DecisionLink key={d.key} d={d} rows={rows} pick={from + i} className={s.row}>
          <b>{d.title}</b><Words d={d} /><StatePill raw={d.state} />
        </DecisionLink>
      ))}
    </section>
  );
}

/** Decision rows under their areas, in one scrolling region. */
export function DecisionPane({ rows, all, list, from = 0 }: { rows: DecisionRows; all: readonly RoomDecision[]; list: readonly RoomDecision[]; from?: number }) {
  const groups = decisionGroups(list);
  return (
    <div className={s.pane} data-role="l1-scroller" data-count={from + list.length} onFocus={showFocused}>
      {groups.map((g, i) => <DecisionGroup key={g.area} rows={rows} title={g.title} items={g.items} of={progress(all, g.area)} from={from + groups.slice(0, i).reduce((n, x) => n + x.items.length, 0)} />)}
    </div>
  );
}

export function VisionView({ rows, all, list }: { rows: DecisionRows; all: readonly RoomDecision[]; list: readonly RoomDecision[] }) {
  const pitch = all.find((d) => d.key === 'vision.pitch');
  // A search or a filter gives one list, not two half-empty columns.
  if (!pitch || list.length < all.length) return <DecisionPane rows={rows} all={all} list={list} />;
  const pillars = list.filter((d) => d.area === 'vision' && d !== pitch);
  const core = 1 + pillars.length;
  const rest = list.filter((d) => d.area !== 'vision');
  return (
    <div className={s.vision} data-alone={!rest.length || undefined}>
      <div className={s.pane} data-role="l1-scroller" data-count={core} onFocus={showFocused}>
        <DecisionLink d={pitch} rows={rows} pick={0} className={`${s.card} ${s.pitch}`} data-long={(pitch.text?.length ?? 0) > 260 || undefined}>
          <span>The game in one breath<StatePill raw={pitch.state} /></span><Words d={pitch} />
        </DecisionLink>
        {pillars.map((d, i) => (
          <DecisionLink key={d.key} d={d} rows={rows} pick={1 + i} className={`${s.card} ${s.pillar}`}>
            <span><b>{d.title}</b><StatePill raw={d.state} /></span><Words d={d} />
          </DecisionLink>
        ))}
      </div>
      {rest.length > 0 && <DecisionPane rows={rows} all={all} list={rest} from={core} />}
    </div>
  );
}

/** A room of a few decisions: each in full, the question at its left. */
export function DecisionSheets({ rows, list }: { rows: DecisionRows; list: readonly RoomDecision[] }) {
  return (
    <div className={s.sheets} data-count={list.length} data-role="l1-scroller" onFocus={showFocused}>
      {list.map((d, i) => (
        <DecisionLink key={d.key} d={d} rows={rows} pick={i} className={`${s.card} ${s.sheet}`} data-short={(d.text?.length ?? 0) < 190 || undefined}>
          <span><h2>{d.title}</h2>{d.question && <span className={s.question}>{d.question}</span>}<StatePill raw={d.state} /></span>
          <Words d={d} className={s.ruling} />
        </DecisionLink>
      ))}
    </div>
  );
}

/** What this room has no source for yet, in one strip. */
export function NotMeasured({ purpose }: { purpose: RoomPurpose }) {
  return (
    <section className={s.later} aria-label="Not measured yet" data-role="l1-not-measured">
      <span><b>Decided on paper, not measured.</b> {purpose.why}</span>
      <span>With one, it would also show:</span>
      <ul>{purpose.shows.map((x) => <li key={x}>{x}</li>)}</ul>
    </section>
  );
}

/** How far the room is, and the next answer it waits for. */
export function Tally({ gameId, list }: { gameId: string; list: readonly RoomDecision[] }) {
  const waiting = list.filter((d) => !d.settled);
  const next = waiting.find((d) => d.text) ?? waiting[0];
  return (
    <>
      <span className={s.tally}><b>{list.length - waiting.length} of {list.length}</b> settled{waiting.length ? `, ${waiting.length} ${waiting.length === 1 ? 'waits' : 'wait'} for you` : ''}</span>
      {next && (
        <button type="button" className={s.next} onClick={() => navigate({ layer: 'hall', item: { kind: 'decision', id: `${gameId}:${next.key}` } })}>
          {`Decide \u201C${next.title}\u201D`}<Icon name="right" size={14} />
        </button>
      )}
    </>
  );
}
