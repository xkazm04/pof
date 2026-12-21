'use client';

/**
 * Decision cards of an info room. `DecisionGroup`: dense rows; `VisionView`: the pitch and its pillars beside the
 * production and rights rows; `DecisionSheets`: a room of a few decisions as full sheets. Each opens its own page.
 */
import { navigate } from '../../shell/route';
import { Icon } from '../parts/Icon';
import { StatePill } from '../parts/StateMark';
import { decisionGroups, type RoomDecision } from './decisionModel';
import type { RoomPurpose } from './roomPurpose';
import s from './decisions.module.css';

export const openDecision = (room: string, key: string): void => navigate({ layer: 'item', room, kind: 'dimension', key });
const unwritten = (d: RoomDecision) => (d.state === 'na' ? 'Decided: this game does without it.' : 'Nothing is written yet.');
const Words = ({ d, className }: { d: RoomDecision; className?: string }) => <p className={`${className ?? ''} ${d.text ? '' : s.unwritten}`}>{d.text ?? unwritten(d)}</p>;

export function DecisionGroup({ room, title, items }: { room: string; title: string; items: readonly RoomDecision[] }) {
  const settled = items.filter((d) => d.settled).length;
  return (
    <section className={s.group}>
      <h2>{title}<span>{settled} of {items.length} settled</span></h2>
      {items.map((d) => (
        <button key={d.key} type="button" className={s.row} data-role="l1-decision" data-hint={d.question} onClick={() => openDecision(room, d.key)}>
          <b>{d.title}</b><Words d={d} /><StatePill raw={d.state} />
        </button>
      ))}
    </section>
  );
}

export function VisionView({ room, list }: { room: string; list: readonly RoomDecision[] }) {
  const pitch = list.find((d) => d.key === 'vision.pitch');
  const pillars = list.filter((d) => d.area === 'vision' && d !== pitch);
  const rest = decisionGroups(list.filter((d) => d.area !== 'vision'));
  const core = pitch || pillars.length > 0;
  if (!core) return <div className={s.pane}>{rest.map((g) => <DecisionGroup key={g.area} room={room} {...g} />)}</div>;
  return (
    <div className={s.vision}>
      <div className={s.pane}>
        {pitch && (
          <button type="button" className={`${s.card} ${s.pitch}`} data-role="l1-decision" data-long={(pitch.text?.length ?? 0) > 260 || undefined} onClick={() => openDecision(room, pitch.key)}>
            <span>The game in one breath<StatePill raw={pitch.state} /></span><Words d={pitch} />
          </button>
        )}
        {pillars.map((d) => (
          <button key={d.key} type="button" className={`${s.card} ${s.pillar}`} data-role="l1-decision" data-hint={d.question} onClick={() => openDecision(room, d.key)}>
            <span><b>{d.title}</b><StatePill raw={d.state} /></span><Words d={d} />
          </button>
        ))}
      </div>
      <div className={s.pane}>{rest.map((g) => <DecisionGroup key={g.area} room={room} {...g} />)}</div>
    </div>
  );
}

/** A room of a few decisions: each in full, the question at its left. */
export function DecisionSheets({ room, list }: { room: string; list: readonly RoomDecision[] }) {
  return (
    <div className={s.sheets} data-count={list.length}>
      {list.map((d) => (
        <button key={d.key} type="button" className={`${s.card} ${s.sheet}`} data-role="l1-decision" data-short={(d.text?.length ?? 0) < 190 || undefined} onClick={() => openDecision(room, d.key)}>
          <span><h2>{d.title}</h2>{d.question && <span className={s.question}>{d.question}</span>}<StatePill raw={d.state} /></span>
          <Words d={d} className={s.ruling} />
        </button>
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
