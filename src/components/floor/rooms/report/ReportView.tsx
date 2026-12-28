'use client';

/**
 * An info room: one whose record is not a collection. The room's own content picks the view: tech reads as
 * indicators against targets, model spend as a bill, vision as the pitch with its pillars, any other decision room as
 * full sheets (a few decisions) or rows (many). Bookkeeping ("decisions shown 25") and raw sources stay in the
 * Sources sheet. The mast's state figures filter through `info` (`all` or a raw state word).
 */
import { useDeferredValue, useMemo, useRef, type ReactNode, type Ref } from 'react';
import type { FloorL1 } from '@/lib/floor/types';
import { DECISION_STATE } from '@/lib/floor/states';
import { cap, fmt, norm } from '../model/text';
import { Icon } from '../parts/Icon';
import { NoMatch } from '../punchcard/Paging';
import { RoomSearch } from '../punchcard/PunchControls';
import c from '../punchcard/controls.module.css';
import { decisionsOf, leadFirst, matches } from './decisionModel';
import { DecisionPane, DecisionSheets, NotMeasured, Tally, VisionView, type DecisionRows } from './DecisionViews';
import { LaunchPlan } from './LaunchPlan';
import { roomPurpose } from './roomPurpose';
import { SpendView } from './SpendView';
import { TechView } from './TechView';
import { useInfoList } from './useInfoList';
import v from './decisions.module.css';
import s from './report.module.css';

/** A room with this many decisions or fewer shows each in full, with nothing to search. */
const FEW = 4;

export interface ReportViewProps {
  collection: FloorL1;
  /** The room has decisions but no source that measures it. */
  unmeasured: boolean;
  info: string;
  onInfo: (v: string) => void;
  q: string;
  onQuery: (q: string) => void;
  searchRef?: Ref<HTMLInputElement>;
  /** The failed checks of each decision, by key. */
  failing?: DecisionRows['failing'];
}

export function ReportView({ collection, unmeasured, info, onInfo, q, onQuery, searchRef, failing }: ReportViewProps) {
  const root = useRef<HTMLDivElement>(null);
  const leave = useInfoList({ node: collection.node, root, q, onQuery, filterKey: 'state', filter: info === 'all' ? '' : info, onFilter: onInfo });
  const rows: DecisionRows = { gameId: collection.gameId, room: collection.node, leave, failing };
  const all = useMemo(() => leadFirst(collection.node, decisionsOf(collection)), [collection]);
  const query = norm(useDeferredValue(q));
  const list = all.filter((d) => matches(d, query, info));
  const tech = collection.node === 'tech' && Boolean(collection.facts?.length || collection.checks);
  const spend = collection.node === 'llm-cost';
  const few = !tech && !spend && all.length > 0 && all.length <= FEW;
  const reset = () => { onQuery(''); onInfo('all'); };
  const word = (DECISION_STATE as Readonly<Record<string, { word: string }>>)[info]?.word ?? cap(info);

  const later = <NotMeasured purpose={roomPurpose(collection.node, collection.title)} />;

  const none = <div className={s.lines}><NoMatch q={q} onClearSearch={() => onQuery('')} filters={info === 'all' ? [] : [word]} onClearFilters={() => onInfo('all')} onReset={reset} /></div>;

  let body;
  if (tech) body = <TechView collection={collection} rows={rows} all={all} decisions={list} query={query} info={info} none={none} />;
  else if (spend) body = <SpendView collection={collection} rows={rows} all={all} decisions={list} query={query} />;
  else if (!all.length) body = <PlainRecord collection={collection} query={query} none={none} />;
  else if (!list.length) body = none;
  else if (collection.node === 'vision') body = <VisionView rows={rows} all={all} list={list} />;
  else if (few) body = <div className={v.few}><DecisionSheets rows={rows} list={list} />{later}</div>;
  else body = <DecisionPane rows={rows} all={all} list={list} />;

  // Everything the room had to say is in the band above: no search over nothing.
  if (!all.length && !collection.facts?.length && !collection.lists?.length && !collection.checks) return <div ref={root} className={s.content} data-testid="room-report" />;

  return (
    <div ref={root} className={s.content} data-testid="room-report">
      <div className={c.controls}>
        {!few && <RoomSearch value={q} placeholder={spend ? 'Search tasks and days' : tech ? 'Search checks, indicators and decisions' : all.length ? 'Search decisions' : 'Search this room'} onChange={onQuery} inputRef={searchRef} />}
        {info !== 'all' && <button type="button" className={c.ftag} onClick={() => onInfo('all')}>{word}<Icon name="close" /></button>}
        {all.length > 0 && !tech && !spend && <Tally list={all} />}
      </div>
      {collection.node === 'vision' && collection.timeline && <LaunchPlan timeline={collection.timeline} />}
      {body}
      {unmeasured && all.length > 0 && !tech && !few && collection.node !== 'vision' && later}
    </div>
  );
}

/** Facts and lists of a room with no view of its own. */
function PlainRecord({ collection, query, none }: { collection: FloorL1; query: string; none: ReactNode }) {
  const hit = (t: string) => !query || norm(t).includes(query);
  const facts = (collection.facts ?? []).filter((f) => hit(f.label));
  const lists = (collection.lists ?? []).map((l) => ({ title: l.title, items: l.items.filter(hit) })).filter((l) => l.items.length > 0);
  if (query && !facts.length && !lists.length) return none;
  return (
    // It scrolls on its own and may hold nothing to press, so the keyboard reaches the list itself.
    <div className={s.lines} role="region" aria-label={collection.title} tabIndex={0}>
      {facts.length > 0 && (
        <section><h2>Facts</h2><dl>{facts.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value === undefined ? 'Not stated' : `${typeof f.value === 'number' ? fmt(f.value) : f.value}${f.unit ? ` ${f.unit}` : ''}`}</dd></div>)}</dl></section>
      )}
      {lists.map((l) => <section key={l.title}><h2>{l.title}</h2><ul>{l.items.map((x) => <li key={x}>{x}</li>)}</ul></section>)}
    </div>
  );
}
