'use client';

/**
 * An info room: one whose record is not a collection. The room's own content picks the view: tech reads as
 * indicators against targets, model spend as a bill, vision as the pitch with its pillars, any other decision room as
 * full sheets (a few decisions) or rows (many). Bookkeeping ("decisions shown 25") and raw sources stay in the
 * Sources sheet. The mast's state figures filter through `info` (`all` or a raw state word).
 */
import { useDeferredValue, useMemo, type Ref } from 'react';
import type { FloorL1 } from '@/lib/floor/types';
import { DECISION_STATE } from '@/lib/floor/states';
import { cap, fmt, norm } from '../model/text';
import { Icon } from '../parts/Icon';
import { NoMatch } from '../punchcard/Paging';
import { RoomSearch } from '../punchcard/PunchControls';
import c from '../punchcard/controls.module.css';
import { decisionGroups, decisionsOf, leadFirst, matches } from './decisionModel';
import { DecisionGroup, DecisionSheets, NotMeasured, Tally, VisionView } from './DecisionViews';
import { roomPurpose } from './roomPurpose';
import { SpendView } from './SpendView';
import { TechView } from './TechView';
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
}

export function ReportView({ collection, unmeasured, info, onInfo, q, onQuery, searchRef }: ReportViewProps) {
  const all = useMemo(() => leadFirst(collection.node, decisionsOf(collection)), [collection]);
  const query = norm(useDeferredValue(q));
  const list = all.filter((d) => matches(d, query, info));
  const tech = collection.node === 'tech' && Boolean(collection.facts?.length);
  const spend = collection.node === 'llm-cost';
  const few = !tech && !spend && all.length > 0 && all.length <= FEW;
  const reset = () => { onQuery(''); onInfo('all'); };
  const word = (DECISION_STATE as Readonly<Record<string, { word: string }>>)[info]?.word ?? cap(info);

  const lone = few && all.length === 1;
  const later = <NotMeasured purpose={roomPurpose(collection.node, collection.title)} />;

  let body;
  if (tech) body = <TechView collection={collection} decisions={list} query={query} info={info} />;
  else if (spend) body = <SpendView collection={collection} decisions={list} query={query} />;
  else if (!all.length) body = <PlainRecord collection={collection} query={query} />;
  else if (!list.length) body = <div className={s.lines}><NoMatch onReset={reset} /></div>;
  else if (collection.node === 'vision') body = <VisionView room={collection.node} list={list} />;
  else if (lone) body = <div className={v.single}><DecisionSheets room={collection.node} list={list} />{later}</div>;
  else if (few) body = <DecisionSheets room={collection.node} list={list} />;
  else body = <div className={v.pane}>{decisionGroups(list).map((g) => <DecisionGroup key={g.area} room={collection.node} {...g} />)}</div>;

  return (
    <div className={s.content} data-testid="room-report">
      <div className={c.controls}>
        {!few && <RoomSearch value={q} placeholder={spend ? 'Search tasks and days' : tech ? 'Search indicators and decisions' : 'Search decisions'} onChange={onQuery} inputRef={searchRef} />}
        {info !== 'all' && <button type="button" className={c.ftag} onClick={() => onInfo('all')}>{word}<Icon name="close" /></button>}
        {all.length > 0 && !tech && !spend && <Tally gameId={collection.gameId} list={all} />}
      </div>
      {body}
      {(unmeasured || few) && all.length > 0 && !tech && !lone && later}
    </div>
  );
}

/** Facts and lists of a room with no view of its own. */
function PlainRecord({ collection, query }: { collection: FloorL1; query: string }) {
  const hit = (t: string) => !query || norm(t).includes(query);
  const facts = (collection.facts ?? []).filter((f) => hit(f.label));
  return (
    <div className={s.lines}>
      {facts.length > 0 && (
        <section><h2>Facts</h2><dl>{facts.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value === undefined ? 'Not stated' : `${typeof f.value === 'number' ? fmt(f.value) : f.value}${f.unit ? ` ${f.unit}` : ''}`}</dd></div>)}</dl></section>
      )}
      {(collection.lists ?? []).map((l) => <section key={l.title}><h2>{l.title}</h2><ul>{l.items.filter(hit).map((x) => <li key={x}>{x}</li>)}</ul></section>)}
    </div>
  );
}
