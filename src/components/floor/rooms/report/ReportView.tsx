'use client';

/**
 * An info room (tech, vision, controls, saving, AI and difficulty, spend: the prototype's `room.js` `report`): the
 * room's facts grouped by kind (each opens to its note and source), its lists, its cards grouped by decision area
 * with their state (missed targets first), and economy flows where a room carries rows. A search and a kind switch
 * narrow it; the mast's state figures filter the cards.
 */
import { useDeferredValue, useMemo, type Ref } from 'react';
import type { FloorL1 } from '@/lib/floor/types';
import { cap, fmt, groupBy, label, norm } from '../model/text';
import { Icon } from '../parts/Icon';
import { StatePill } from '../parts/StateMark';
import { Metadata } from '../punchcard/Inspector';
import { NoMatch } from '../punchcard/Paging';
import { RoomSearch } from '../punchcard/PunchControls';
import { indexRoom } from '../model/catalog';
import c from '../punchcard/controls.module.css';
import s from './report.module.css';

export type InfoKind = 'card' | 'fact' | 'line' | 'row';
export interface InfoDoc { kind: InfoKind; id: string; name: string; sub: string; text: string; source: string; group: string; state?: string; question?: string; at?: string }

const KIND_TAB: Readonly<Record<InfoKind, string>> = { card: 'Cards', fact: 'Facts', line: 'Lists', row: 'Flows' };

/** The room's records as one list (the prototype indexed cards, facts and list lines beside the rows). */
export function infoDocs(c0: FloorL1): InfoDoc[] {
  const out: InfoDoc[] = [];
  (c0.cards ?? []).forEach((r, i) => out.push({ kind: 'card', id: `c${i}`, name: r.title, sub: r.body, text: r.body, source: r.source, group: r.key ? label(r.key.split('.')[0]) : 'Targets', state: r.state, question: r.question }));
  (c0.facts ?? []).forEach((r, i) => out.push({
    kind: 'fact', id: `f${i}`, name: r.label,
    sub: r.value === undefined ? 'Not stated' : `${typeof r.value === 'number' ? fmt(r.value) : r.value}${r.unit ? ` ${r.unit}` : ''}`,
    text: r.note ?? '', source: r.source, group: r.kind ? label(r.kind) : 'Facts', at: r.at,
  }));
  (c0.lists ?? []).forEach((l, i) => l.items.forEach((line, j) => out.push({ kind: 'line', id: `l${i}-${j}`, name: line, sub: l.title, text: '', source: l.source, group: l.title })));
  return out;
}

export interface ReportViewProps {
  collection: FloorL1;
  /** An unmeasured room reads its decisions first. */
  unmeasured: boolean;
  info: string;
  onInfo: (v: string) => void;
  q: string;
  onQuery: (q: string) => void;
  searchRef?: Ref<HTMLInputElement>;
}

export function ReportView({ collection, unmeasured, info, onInfo, q, onQuery, searchRef }: ReportViewProps) {
  const docs = useMemo(() => infoDocs(collection), [collection]);
  const rows = useMemo(() => indexRoom(collection).entries, [collection]);
  const query = norm(useDeferredValue(q));
  const all = useMemo(() => [...docs.filter((d) => !unmeasured || d.kind !== 'fact')], [docs, unmeasured]);
  const hit = (t: string) => !query || norm(t).includes(query);
  const records = all.filter((d) => hit([d.name, d.sub, d.text, d.question, d.group].join(' ')) && (info === 'all' || d.kind === info || d.state === info));
  const flows = rows.filter((d) => hit(`${d.name} ${d.sub}`) && (info === 'all' || info === 'row'));
  const options = groupBy([...all, ...rows.map(() => ({ kind: 'row' as const }))], (d) => d.kind).map(([k]) => k);
  const facts = records.filter((d) => d.kind === 'fact');
  const lines = records.filter((d) => d.kind === 'line');
  const cards = records.filter((d) => d.kind === 'card').sort((x, y) => Number(y.state === 'misses') - Number(x.state === 'misses'));

  const sideParts = [
    ...groupBy(facts, (d) => d.group).map(([k, arr]) => (
      <section key={`f-${k}`} className={s.part}>
        <h2>{k}</h2>
        {arr.map((d) => (
          <details key={d.id} className={s.doc}>
            <summary><span>{d.name}</span><b>{d.sub}</b><Icon name="more" size={14} /></summary>
            <p>{d.text}</p><small>{d.source}</small>
          </details>
        ))}
      </section>
    )),
    ...groupBy(lines, (d) => d.group).map(([k, arr]) => (
      <section key={`l-${k}`} className={s.part}><h2>{k}</h2><ul>{arr.map((d) => <li key={d.id} className={s.doc}>{d.name}</li>)}</ul></section>
    )),
  ];
  const bodyParts = [
    ...groupBy(cards, (d) => d.group).map(([k, arr]) => (
      <section key={`c-${k}`} className={s.part}>
        <h2>{k}</h2>
        {arr.map((d) => (
          <article key={d.id} className={s.doc}>
            <header><h3>{d.name}</h3>{d.state && <StatePill raw={d.state} />}</header>
            {d.question && <div>{d.question}</div>}
            <p>{d.sub || 'No decision text recorded.'}</p>
            <small>{d.source}</small>
          </article>
        ))}
      </section>
    )),
    ...(flows.length ? [(
      <section key="flows" className={s.part}>
        <h2>Economy flows</h2>
        {flows.map((d) => <details key={d.id} className={s.doc}><summary><b>{d.name}</b><span>{d.sub}</span><Icon name="more" /></summary><Metadata d={d} /></details>)}
      </section>
    )] : []),
  ];
  let side = sideParts;
  let body = bodyParts;
  if (unmeasured && body.length) { side = bodyParts; body = sideParts; }
  const single = !side.length || !body.length;
  const known = options.includes(info as InfoKind) || info === 'all';
  return (
    <div className={s.content}>
      <div className={c.controls}>
        <RoomSearch value={q} placeholder="Search this record" onChange={onQuery} inputRef={searchRef} />
        {options.length > 1 && (
          <div className={c.modes}>
            <button type="button" aria-pressed={info === 'all'} onClick={() => onInfo('all')}>Everything</button>
            {options.map((k) => <button key={k} type="button" aria-pressed={info === k} onClick={() => onInfo(k)}>{KIND_TAB[k]}</button>)}
          </div>
        )}
        {!known && <button type="button" className={c.ftag} onClick={() => onInfo('all')}>{cap(info)}<Icon name="close" /></button>}
      </div>
      <div className={single ? `${s.reports} ${s.single}` : s.reports}>
        {records.length || flows.length ? (
          <>
            {side.length > 0 && <div>{side}</div>}
            {body.length > 0 && <div>{body}</div>}
          </>
        ) : <NoMatch onReset={() => { onQuery(''); onInfo('all'); }} />}
      </div>
    </div>
  );
}
