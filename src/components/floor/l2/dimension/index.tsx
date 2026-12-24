'use client';

/**
 * The Desk surface of a `dimension` record: one design decision. The question is the headline's intro, the ruling is
 * the largest thing on the page (an agent's draft is named a draft), then the options it was picked from; beside it
 * what is wrong and what was checked, how it got here, and what it reaches. The rest of its area closes the first column.
 */
import { useState } from 'react';
import type { DimensionItem, DimensionRef } from '@/lib/floor/model/l2/dimension';
import { ECONOMY_KIND } from '@/lib/floor/states';
import { navigate } from '../../shell/route';
import { Icon } from '../../media/Icon';
import type { DeskContext } from '../L2Page';
import { RecordHead, ScrollBox, Section, XLink, plain, type StatItem } from '../parts';
import { BASIS_TITLE, comesNext, historyLines, longDate, rulingSize, whoWords } from './words';
import { PickStamp } from '@/components/floor/provenance/PickStamp';
import { DecisionLegend } from '@/components/floor/provenance/DecisionLegend';
import { DecisionMark, DecisionRow } from './DecisionMark';
import { HistoryList, OptionRounds, PickedPicture, ProblemList } from './sections';
import { Worded } from './Worded';
import s from './dimension.module.css';

export default function DimensionPage({ ctx, item }: { ctx: DeskContext; item: DimensionItem }) {
  const go = (r: DimensionRef) => navigate({ layer: 'item', room: r.rooms.includes(ctx.room) ? ctx.room : r.rooms[0] ?? ctx.room, kind: 'dimension', key: r.id });
  const hall = () => navigate({ layer: 'hall', item: { kind: 'decision', id: item.hallId } });
  const waiting = !item.settled;
  const open = item.problems.filter((p) => p.open);
  // A short history folds into the middle column instead of holding a column of its own.
  const brief = historyLines(item).length < 3;
  const date = longDate(item.settled ? item.decidedAt ?? item.updatedAt : item.updatedAt);
  const figures: StatItem[] = [
    ...(date ? [{ label: item.settled ? 'Settled' : 'Last changed', value: <span className={s.figure}>{date}</span> }] : []),
    ...(open.length ? [{ label: open.length === 1 ? 'Open problem' : 'Open problems', value: <span className={s.figure}>{open.length}</span> }] : []),
  ];
  return (
    <div className={s.page} data-testid="dimension-page" data-state={item.state}>
      <RecordHead stamp="Design decision" meta={[item.areaLabel]} title={item.title} intro={item.question} status={{ state: item.state, mark: <DecisionMark state={item.state} />, why: comesNext(item) }} figures={figures} />
      <div className={s.desk} data-brief={brief || undefined}>
        <div className={s.main}>
          <ScrollBox name="The decision">
            <Ruling item={item} waiting={waiting} onHall={hall} />
            {item.rounds.length > 0 && <OptionRounds item={item} ctx={ctx} />}
            {item.neighbours.length > 0 && <Family item={item} go={go} />}
          </ScrollBox>
        </div>
        <div className={s.side}>
          <ScrollBox name="Problems and reach">
            <PickedPicture item={item} ctx={ctx} />
            <ProblemList ctx={ctx} item={item} />
            <DecisionLegend current={item.state} />
            <Reach item={item} ctx={ctx} go={go} />
            {brief && <HistoryList item={item} />}
          </ScrollBox>
        </div>
        {!brief && <div className={s.side}><ScrollBox name="History"><HistoryList item={item} /></ScrollBox></div>}
      </div>
    </div>
  );
}

function Ruling({ item, waiting, onHall }: { item: DimensionItem; waiting: boolean; onHall: () => void }) {
  // Who wrote the line down is what is stored; only the owner's own name means the owner decided (B4 stamp).
  const kept = item.rounds.flatMap((r) => r.options).filter((o) => o.picked).length;
  const from = [item.pick ? `Option ${item.pick.label} in round ${item.pick.round}` : kept > 1 ? `${kept} options kept` : '', item.origin ?? ''].filter(Boolean).join(' \u00b7 ');
  return (
    <section className={s.ruling} data-basis={item.basis} data-role="dimension-ruling">
      <h2>{item.basis === 'none' && item.state === 'na' ? 'The question' : BASIS_TITLE[item.basis]}</h2>
      {item.ruling
        ? <blockquote data-size={rulingSize(item.ruling)}><Worded>{item.ruling}</Worded></blockquote>
        : <p className={s.unanswered}>{item.question}</p>}
      {(item.settled || from) && <p className={s.standing}>{item.settled && <PickStamp who={item.decidedBy} />}{item.settled && from ? ' \u00b7 ' : ''}{from}</p>}
      {item.ownerNote && <div className={s.aside}><b>Your note</b><p><Worded>{item.ownerNote}</Worded></p></div>}
      {item.reason && <div className={s.aside}><b>Why</b><p><Worded>{item.reason}</Worded></p></div>}
      {item.unproven && <div className={s.aside} data-role="dimension-unproven"><b>Not proven</b>{item.unproven.map((w) => <p key={w}><Worded>{w}</Worded></p>)}</div>}
      {item.newerDraft && <div className={s.aside}><b>A newer draft is waiting</b><p><Worded>{item.newerDraft}</Worded></p></div>}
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
        <li key={n.id}><button type="button" onClick={() => go(n)}><b>{n.label}</b><span data-none={!n.text || undefined}>{n.text ? plain(n.text) : n.state === 'na' ? 'Decided: this game does without it.' : 'Nothing is written yet.'}</span><DecisionMark state={n.state} /></button></li>
      ))}</ul>
    </Section>
  );
}
