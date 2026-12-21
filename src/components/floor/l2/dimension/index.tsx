'use client';

/**
 * The Desk surface of a `dimension` record: one design decision. The question is the headline's intro, the ruling is
 * the largest thing on the page (an agent's draft is named a draft), then the options it was picked from; beside it
 * what is wrong and what was checked, how it got here, and what it reaches. The strip at the foot is its area.
 */
import { useState } from 'react';
import type { DimensionItem, DimensionRef } from '@/lib/floor/model/l2/dimension';
import { DECISION_STATE, ECONOMY_KIND } from '@/lib/floor/states';
import { navigate } from '../../shell/route';
import { Icon } from '../../media/Icon';
import type { DeskContext } from '../L2Page';
import { RecordHead, ScrollBox, Section, XLink, plain, type StatItem } from '../parts';
import { BASIS_TITLE, historyLines, longDate, person, rulingSize, standing, whoWords } from './words';
import { DecisionMark, DecisionRow } from './DecisionMark';
import { HistoryList, OptionRounds, PickedPicture, ProblemList } from './sections';
import s from './dimension.module.css';

export default function DimensionPage({ ctx, item }: { ctx: DeskContext; item: DimensionItem }) {
  const go = (r: DimensionRef) => navigate({ layer: 'item', room: r.rooms.includes(ctx.room) ? ctx.room : r.rooms[0] ?? ctx.room, kind: 'dimension', key: r.id });
  const hall = () => navigate({ layer: 'hall', item: { kind: 'decision', id: item.hallId } });
  const waiting = !item.settled;
  const open = item.problems.filter((p) => p.open);
  // With no options to show, the rest of its area reads under the ruling (with their rulings) and the foot strip goes.
  const family = item.rounds.length === 0 && item.neighbours.length > 0;
  // A short history folds into the middle column instead of holding a column of its own.
  const brief = historyLines(item).length < 3;
  const date = longDate(item.settled ? item.decidedAt ?? item.updatedAt : item.updatedAt);
  const figures: StatItem[] = [
    { label: 'State', value: <DecisionMark state={item.state} /> },
    ...(date ? [{ label: item.settled ? 'Settled' : 'Last changed', value: <span className={s.figure}>{date}</span> }] : []),
    ...(open.length ? [{ label: open.length === 1 ? 'Open problem' : 'Open problems', value: <span className={s.figure}>{open.length}</span> }] : []),
  ];
  return (
    <div className={s.page} data-testid="dimension-page" data-state={item.state}>
      <RecordHead stamp="Design decision" meta={[item.areaLabel]} title={item.title} intro={item.question} figures={figures} />
      <div className={s.desk} data-brief={brief || undefined}>
        <div className={s.main}>
          <ScrollBox name="The decision">
            <Ruling item={item} waiting={waiting} onHall={hall} />
            {item.rounds.length > 0 && <OptionRounds item={item} ctx={ctx} />}
            {family && <Family item={item} go={go} />}
          </ScrollBox>
        </div>
        <div className={s.side}>
          <ScrollBox name="Problems and reach">
            <PickedPicture item={item} ctx={ctx} />
            <ProblemList item={item} />
            <Reach item={item} ctx={ctx} go={go} />
            {brief && <HistoryList item={item} />}
          </ScrollBox>
        </div>
        {!brief && <div className={s.side}><ScrollBox name="History"><HistoryList item={item} /></ScrollBox></div>}
      </div>
      {!family && <Area item={item} go={go} />}
    </div>
  );
}

function Ruling({ item, waiting, onHall }: { item: DimensionItem; waiting: boolean; onHall: () => void }) {
  const by = item.settled ? person(item.decidedBy) : undefined;
  // Who wrote the line down is what is stored; only the owner's own name means the owner decided.
  const from = [by ? (by === 'You' ? 'Settled by you' : `Recorded by ${by.replace(/^The /, 'the ')}`) : '', item.pick ? `picked option ${item.pick.label} in round ${item.pick.round}` : '', item.origin ?? ''].filter(Boolean).join(' \u00b7 ');
  return (
    <section className={s.ruling} data-basis={item.basis} data-role="dimension-ruling">
      <h2>{BASIS_TITLE[item.basis]}</h2>
      {item.ruling
        ? <blockquote data-size={rulingSize(item.ruling)}>{plain(item.ruling)}</blockquote>
        : <p className={s.unanswered}>{item.question}</p>}
      <p className={s.standing}>{standing(item)}{from ? <span>{from}</span> : null}</p>
      {item.ownerNote && <div className={s.aside}><b>Your note</b><p>{plain(item.ownerNote)}</p></div>}
      {item.reason && <div className={s.aside}><b>Why</b><p>{plain(item.reason)}</p></div>}
      {item.newerDraft && <div className={s.aside}><b>A newer draft is waiting</b><p>{plain(item.newerDraft)}</p></div>}
      <div className={s.acts}>
        <button type="button" className={waiting ? s.primary : s.quiet} onClick={onHall} data-role="dimension-hall">
          {waiting ? 'Decide in the Hall' : 'Open in the Hall'}<Icon name="open" size={15} />
        </button>
        {waiting && <span>{whoWords(item.who)}</span>}
      </div>
    </section>
  );
}

function Reach({ item, ctx, go }: { item: DimensionItem; ctx: DeskContext; go: (r: DimensionRef) => void }) {
  const [all, setAll] = useState(false);
  const items = all ? item.items : item.items.slice(0, 6);
  return (
    <>
      {item.dependsOn.length > 0 && <Section title="Rests on" count={item.dependsOn.length}><ul className={s.rows}>{item.dependsOn.map((r) => <li key={r.id}><DecisionRow r={r} onOpen={go} /></li>)}</ul></Section>}
      {item.unblocks.length > 0 && <Section title="Decides for" count={item.unblocks.length}><ul className={s.rows}>{item.unblocks.map((r) => <li key={r.id}><DecisionRow r={r} onOpen={go} /></li>)}</ul></Section>}
      {item.items.length > 0 && (
        <Section title="Items read out of it" count={item.items.length}>
          <div className={s.links}>{items.map((e) => <XLink key={e.key} name={e.name} sub={`${ECONOMY_KIND[e.kind].word}, ${e.value ?? 'value not stated'}`} onClick={() => ctx.open('economy', e.key)} />)}</div>
          {items.length < item.items.length && <button type="button" className={s.quiet} onClick={() => setAll(true)}>Show all {item.items.length}</button>}
        </Section>
      )}
      {item.rooms.length > 0 && (
        <Section title="Rooms it governs" count={item.rooms.length}>
          <div className={s.rooms}>{item.rooms.map((r) => <button key={r.id} type="button" onClick={() => navigate({ layer: 'room', room: r.id })}>{r.label}<Icon name="open" size={14} /></button>)}</div>
        </Section>
      )}
    </>
  );
}

/** The other decisions of the area with what they say: a ruling reads against its neighbours. */
function Family({ item, go }: { item: DimensionItem; go: (r: DimensionRef) => void }) {
  return (
    <Section title={`The rest of ${item.areaLabel}`} count={item.neighbours.length} dataRole="dimension-family">
      <ul className={s.family}>{item.neighbours.map((n) => (
        <li key={n.id}><button type="button" onClick={() => go(n)}><b>{n.label}</b><span data-none={!n.text || undefined}>{n.text ? plain(n.text) : 'Nothing is written yet.'}</span><DecisionMark state={n.state} /></button></li>
      ))}</ul>
    </Section>
  );
}

function Area({ item, go }: { item: DimensionItem; go: (r: DimensionRef) => void }) {
  if (!item.neighbours.length) return null;
  const settled = item.neighbours.filter((n) => n.settled).length;
  return (
    <nav className={s.area} aria-label={`Other decisions in ${item.areaLabel}`}>
      <div><b>{item.areaLabel}</b><small>{settled} of {item.neighbours.length} others settled</small></div>
      <ul>{item.neighbours.map((n) => (
        <li key={n.id}><button type="button" onClick={() => go(n)} title={DECISION_STATE[n.state].word}><DecisionMark state={n.state} bare />{n.label}</button></li>
      ))}</ul>
    </nav>
  );
}
