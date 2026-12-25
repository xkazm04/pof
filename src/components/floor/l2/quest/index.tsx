'use client';

/**
 * The Desk surface of a `quest` record: the quest as a script, beat by beat (scene, objective, dialogue with its
 * recordings), with its production steps, what stops it, its cast, reward and new systems beside it.
 */
import { useEffect, useRef, useState } from 'react';
import { count } from '../../hall/format';
import type { DeskContext } from '../L2Page';
import { Fold, RecordHead, ScrollBox, Section, StateFlag, human } from '../parts';
import Production from '../Production';
import { OnStoryMap } from '../../story/OnStoryMap';
import { stepsStatus, type ProductionStep } from '../recordStatus';
import { CastList, SceneBody, StoryRail } from './story';
import { followScroll, scrollWithin } from './scrollWithin';
import s from './story.module.css';
import d from '../L2Page.module.css';
import type { QuestItem } from '@/lib/floor/model/l2/quest';
import { Findings } from './Findings';

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function QuestPage({ ctx, item }: { ctx: DeskContext; item: QuestItem }) {
  const [at, setAt] = useState(item.beats[0]?.step.key);
  const parts = useRef(new Map<string, HTMLElement>());
  /** A picked beat stays marked while the script glides to it. */
  const gliding = useRef(false);
  const go = (key: string) => { setAt(key); gliding.current = true; scrollWithin(parts.current.get(key), 'start', reduced() ? 'auto' : 'smooth'); };
  const script = useRef<HTMLDivElement>(null);
  useEffect(() => followScroll(script.current, () => [...parts.current], (key, settled) => {
    if (!gliding.current) setAt(key); else if (settled) gliding.current = false;
  }), [item]);
  const act = item.act;
  const c = item.challenge;
  const steps = item.production.map((x): ProductionStep => ({ name: x.label, state: x.state, reason: x.detail }));
  const marked = item.beats.some((b) => b.step.state !== 'unknown');
  // Nothing of an unreadable quest is known, so the heading counts and names no step of it.
  const counted = stepsStatus(steps);
  const status = item.unreadable ? { state: 'unknown' } : item.next && counted.next?.name === item.next.label ? { ...counted, next: { name: item.next.label, why: item.next.detail } } : counted;
  return (
    <div className={s.page} data-role="l2-quest">
      <RecordHead stamp="Quest" meta={[act?.title]} title={item.title}
        status={status}
        figures={item.unreadable ? [] : [{ label: 'Beats', value: item.beats.length }, { label: 'Lines', value: item.voice.lines }, ...(c ? [{ label: 'Minutes, estimated', value: c.minutes, note: 'The designer\u2019s estimate for a first attempt. Nobody has timed it.' }] : [])]}>
        {item.logline ? <div><p>{item.logline}</p></div> : null}
      </RecordHead>
      {item.copy ? <p className={s.copy} role="note">{item.copy}</p> : null}
      {item.unreadable ? <div className={s.broken} role="note"><h2>This quest can not be read</h2><p>{item.unreadable}</p></div> : <div className={s.columns}>
        <StoryRail heading="Beats" name={item.title} note={!item.beats.length ? 'None is written yet.' : marked ? 'In play order. Each state is what the act plan marks.' : 'In play order. No act plan marks how far each one is.'} steps={item.beats.map((b) => b.step)} current={at} onStep={go} />
        <ScrollBox name="The script">
          <div className={s.main} ref={script}>
            {item.beats.length ? null : <p>No beats are written yet, so nothing says what happens in this quest.</p>}
            {item.beats.map((b, i) => (
              <article key={b.step.key} className={s.beat} ref={(el) => { if (el) parts.current.set(b.step.key, el); }}>
                <header>
                  <h2><i>{i + 1}</i>{b.step.title}</h2>
                  <StateFlag state={b.step.state} />{b.twins.length ? <small>in the act plan</small> : null}
                  <button type="button" className={d.textBtn} onClick={() => ctx.open('beat', b.step.key)}>Open beat</button>
                </header>
                <SceneBody ctx={ctx} scene={b.scene} bare />
              </article>
            ))}
          </div>
        </ScrollBox>
        <ScrollBox name="Production and cast">
          <div className={s.side}>
            {item.blockers.length ? <div className={s.next}><h3>What stops it</h3>{item.blockers.map((b) => <div key={b.title} className={s.check}><b>{b.title}</b><Findings rows={b.rows} /></div>)}</div> : null}
            {item.allowed?.map((b) => <div key={b.title} className={s.next}><h3>Did not pass, let through</h3><b>{b.title}</b>{b.detail ? <p>{b.detail}</p> : null}</div>)}
            {item.warnings?.length ? <Section title="Worth a look, stops nothing" count={item.warnings.length}>{item.warnings.map((w) => <div key={w.title} className={s.check}><b>{w.title}</b><Findings rows={w.rows} /></div>)}</Section> : null}
            <Production steps={steps} />
            <Section title="Cast" count={item.cast.length || undefined}>{item.cast.length ? <CastList ctx={ctx} cast={item.cast} /> : <p className={s.gaps}>Nobody is cast yet.</p>}</Section>
            {item.reward && (item.reward.cash !== undefined || item.reward.unlocks.length) ? (
              <Section title="Reward">
                {item.reward.cash !== undefined ? <p className={s.pays}>{`$${item.reward.cash.toLocaleString('en-US')}`}</p> : null}
                <ul className={s.bullets}>{item.reward.unlocks.map((u) => <li key={`${u.type}${u.name}`}><b>{human(u.name)}</b> <small>{human(u.type)}</small></li>)}</ul>
              </Section>
            ) : null}
            {c ? <Section title="Challenge"><p>{`${count(c.enemies, 'enemy', 'enemies')}${c.waves ? ` in ${count(c.waves, 'wave')}` : ''}, heat up to ${c.heatPeak}.`}</p><p>{c.fails.length ? `It fails when: ${c.fails.join('; ')}.` : 'Nothing says yet how it can fail.'}</p></Section> : null}
            {item.systems.length ? <Section title="Systems it needs" count={item.systems.length}><ul className={s.bullets}>{item.systems.map((m) => <li key={m.name}><b>{m.name}</b>{m.isNew ? <small> New</small> : null}<span>{m.summary}</span></li>)}</ul></Section> : null}
            <div>
              {item.goal || item.why ? <Fold title="Why this quest exists">{item.goal ? <p>{item.goal}</p> : null}{item.goal && item.why ? <br /> : null}{item.why ? <p>{item.why}</p> : null}</Fold> : null}
              {item.approval ? <Fold title="Owner's notes"><p>{item.approval}</p></Fold> : null}
              <OnStoryMap source={ctx.source} gameId={ctx.gameId} pages={[{ kind: 'quest', key: ctx.page.key }]} className={d.textBtn} />
              {act?.key ? <button type="button" className={d.textBtn} onClick={() => act.key && ctx.open('questmap', act.key)}>{`See ${act.title}`}</button> : null}
            </div>
          </div>
        </ScrollBox>
      </div>}
    </div>
  );
}
