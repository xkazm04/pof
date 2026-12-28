'use client';

/** The side pane with a quest chosen: where it is, how far, what stops it, and what it stands between. */
import type { ReactNode } from 'react';
import { COVERAGE_STATE } from '@/lib/floor/states';
import { HALL_KINDS, type FloorAt, type HallKind } from '@/lib/floor/url';
import type { StoryProblem, StoryQuest } from '@/lib/floor/model/story';
import type { StoryLinks } from '@/lib/floor/story/links';
import { hrefWithAt, navigate } from '../shell/route';
import { Choices } from './Choices';
import { count, type Names } from './model';
import type { StoryLeadItem } from '@/lib/floor/model/storyPlay';
import { Capped, QuestRow } from './QuestList';
import { markLook } from './markLook';
import type { Steps } from './useSteps';
import s from './Story.module.css';
import b from './Board.module.css';

/** A link to the Hall item, or to the Hall when the item's kind is not one it opens. */
const hallAt = (hall: NonNullable<NonNullable<StoryQuest['you']>['hall']>): FloorAt =>
  ((HALL_KINDS as readonly string[]).includes(hall.kind) ? { layer: 'hall', item: { kind: hall.kind as HallKind, id: hall.id } } : { layer: 'hall' });

function HallLink({ hall }: { hall: NonNullable<NonNullable<StoryQuest['you']>['hall']> }) {
  const at = hallAt(hall);
  return (
    <a href={hrefWithAt(at)} onClick={(e) => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); navigate(at); }}>Answer it in the Hall</a>
  );
}

export function QuestPane({ q, names, links, onPick, onClose, back, steps, problems, actions, leads }: {
  q: StoryQuest; names: Names; links: StoryLinks; onPick: (id: string) => void; onClose: () => void;
  /** What closing it leads back to. */
  back: string;
  /** The list this quest stands in, to go on from it. */
  steps: Steps;
  /** What is wrong in it, beyond what keeps the player from it. */
  problems: readonly StoryProblem[];
  actions?: ReactNode; leads?: readonly StoryLeadItem[];
}) {
  const later = links.later(q.id).size;
  const { look, sign } = markLook(q);
  const known = (ids: readonly string[]) => ids.flatMap((id) => { const x = links.by.get(id); return x ? [x] : []; });
  const list = (title: string, side: 'needs' | 'opens', ids: readonly string[], none?: string) => {
    const quests = known(ids), lost = ids.length - quests.length;
    if (!ids.length && !none) return null;
    return (
      <section className={s.sec} data-list={title}>
        <h3>{quests.length > 0 && <span className={b.side} data-rel={side} aria-hidden="true" />}{title}</h3>
        {quests.length
          ? <Capped key={q.id} items={quests} cap={6} render={(x) => <QuestRow key={x.id} q={x} sub={`${names.act(x)} \u00b7 ${names.line(x)}`} onPick={onPick} />} />
          : <p className={s.muted}>{ids.length ? '' : none}</p>}
        {lost > 0 && <p className={s.muted}>{count(lost, 'quest it names is', 'quests it names are')} not on the map.</p>}
      </section>
    );
  };
  return (
    <article data-role="story-quest" data-quest={q.id}>
      <div className={s.top}>
        <button type="button" className={s.back} onClick={onClose}>{'\u2190'} {back}</button>
        {steps.at >= 0 && steps.of > 1 && (
          <div className={s.steps} role="group" aria-label="Go through the quests of this list">
            <button type="button" aria-label="Previous quest" aria-keyshortcuts="Shift+N" onClick={() => steps.go(-1)}>{'\u2039'}</button>
            <span role="status">{steps.at + 1} of {steps.of}{steps.said ? ` ${steps.said}` : ''}<span className={s.heard}>: {q.title}</span></span>
            <button type="button" aria-label="Next quest" aria-keyshortcuts="N" onClick={() => steps.go(1)}>{'\u203A'}</button>
          </div>
        )}
      </div>
      <p className={s.muted}>{names.act(q)} {'\u00b7'} {names.line(q)}{q.kind === 'main' && q.place === null ? null : <> {'\u00b7'} {names.place(q)}</>}</p>
      <h2 tabIndex={-1}>{q.title}</h2>
      <p className={s.state}>
        <span className={`${b.mark} ${b.small}`} data-look={look} aria-hidden="true">{sign}</span>
        <b>{COVERAGE_STATE[q.state].word}</b>{q.choice ? <span> {'\u00b7'} the player chooses</span> : null}
      </p>
      {q.why && <p className={s.muted}>{q.why}</p>}
      {q.stuck && <p className={s.note} data-tone="bad"><b>Can not be reached.</b> {q.stuck.say}</p>}
      {problems.map((p) => <p key={p.id} className={s.note} data-tone="bad" data-role="story-wrong">{p.say}</p>)}
      {q.you && (
        <p className={s.note} data-tone="you"><b>Waits for you.</b> {q.you.say}{q.you.hall ? <> <HallLink hall={q.you.hall} /></> : null}</p>
      )}
      {leads?.length ? (
        <div className={s.note} data-tone="lead">
          <b>From playing it through. A lead, not proof.</b>
          {leads.map((x) => <p key={x.id}>{x.say}</p>)}
        </div>
      ) : null}
      {actions}
      <p className={s.sec}>{later ? <><b>{count(later, 'later quest')}</b> {later === 1 ? 'depends' : 'depend'} on this one, directly or further on.</> : 'No later quest depends on this one.'}</p>
      {list('It needs first', 'needs', q.needs, q.after.length ? undefined : 'Nothing recorded that comes first.')}
      {list('One of these leads here', 'needs', q.after)}
      {list('It opens', 'opens', links.opens(q.id), 'Nothing is recorded that it opens.')}
      {q.choices?.length ? <Choices key={`choices:${q.id}`} choices={q.choices} by={links.by} onPick={onPick} /> : null}
      {(q.summary || q.steps?.length) && (
        <section className={s.sec}>
          <h3>What happens in it</h3>
          {q.summary && <p>{q.summary}</p>}
          {q.steps?.length ? <ol>{q.steps.map((x, i) => <li key={`${i}${x}`}>{x}</li>)}</ol> : null}
        </section>
      )}
      <details className={s.sources}><summary>Where this was read</summary><div><p>{q.source}</p></div></details>
    </article>
  );
}
