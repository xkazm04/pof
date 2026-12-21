'use client';

/**
 * The Desk surface of a `quest` record: the quest as a script, beat by beat (scene, objective, dialogue with its
 * recordings), with what comes next, what blocks it, its cast, reward and new systems beside it.
 */
import { useRef, useState } from 'react';
import type { DeskContext } from '../L2Page';
import { Fold, RecordHead, ScrollBox, Section, StateFlag, StateLine, human, stateLook } from '../parts';
import { CastList, SceneBody, StoryRail } from './story';
import s from './story.module.css';
import d from '../L2Page.module.css';
import type { QuestItem } from '@/lib/floor/model/l2/quest';

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function voiceLine(v: QuestItem['voice']): { state: string; text: string } {
  if (!v.lines) return { state: 'unknown', text: 'No line is written.' };
  const temp = v.temp ? ` ${v.temp} play a stand-in voice.` : '';
  const ok = v.recorded ? `, ${v.approved} approved` : '';
  if (v.approved === v.lines) return { state: 'done', text: `All ${v.lines} lines have an approved recording.` };
  return { state: v.recorded || v.temp ? 'partial' : 'missing', text: `${v.recorded} of ${v.lines} lines have a final recording${ok}.${temp}` };
}

export default function QuestPage({ ctx, item }: { ctx: DeskContext; item: QuestItem }) {
  const [at, setAt] = useState(item.beats[0]?.step.key);
  const parts = useRef(new Map<string, HTMLElement>());
  const go = (key: string) => { setAt(key); parts.current.get(key)?.scrollIntoView?.({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' }); };
  const act = item.act;
  const voice = voiceLine(item.voice);
  const c = item.challenge;
  return (
    <div className={s.page} data-role="l2-quest">
      <RecordHead stamp="Quest" meta={[act?.title]} title={item.title}
        figures={[{ label: 'beats', value: item.beats.length }, { label: 'lines', value: item.voice.lines }, ...(c ? [{ label: 'minutes', value: c.minutes, note: 'Planned length of a first attempt' }] : [])]}>
        {item.logline ? <div><p>{item.logline}</p></div> : null}
      </RecordHead>
      <div className={s.columns}>
        <StoryRail heading="Beats" name={item.title} note="In play order. Progress comes from the act plan." steps={item.beats.map((b) => b.step)} current={at} onStep={go} />
        <ScrollBox label="More of the script">
          <div className={s.main}>
            {item.beats.map((b, i) => (
              <article key={b.step.key} className={s.beat} ref={(el) => { if (el) parts.current.set(b.step.key, el); }}>
                <header>
                  <h2><i>{i + 1}</i>{b.step.title}</h2>
                  <StateFlag state={b.step.state} label={b.step.state === 'unknown' ? 'Not measured' : undefined} />
                  <button type="button" className={d.textBtn} onClick={() => ctx.open('beat', b.step.key)}>Open beat</button>
                </header>
                <SceneBody ctx={ctx} scene={b.scene} bare />
              </article>
            ))}
          </div>
        </ScrollBox>
        <ScrollBox label="More about this quest">
          <div className={s.side}>
            {item.blockers.map((b) => <div key={b.title} className={s.next}><h3>Blocked</h3><b>{b.title}</b>{b.detail ? <p>{b.detail}</p> : null}</div>)}
            {item.next && !item.blockers.length ? <div className={s.next}><h3>Next</h3><b>{item.next.label}</b>{item.next.detail ? <p>{item.next.detail}</p> : null}</div> : null}
            <Section title="Production" count={`${item.production.filter((x) => stateLook(x.state).key === 'done').length} of ${item.production.length} done`}>
              {item.production.map((x) => <StateLine key={x.key} name={x.label} state={x.state}>{x.state === 'done' ? x.detail : undefined}</StateLine>)}
              <StateLine name="Voices" state={voice.state}>{voice.text}</StateLine>
            </Section>
            <Section title="Cast" count={item.cast.length}><CastList ctx={ctx} cast={item.cast} /></Section>
            {item.reward ? (
              <Section title="Reward">
                {item.reward.cash !== undefined ? <p className={s.pays}>{`$${item.reward.cash.toLocaleString('en-US')}`}</p> : null}
                <ul className={s.bullets}>{item.reward.unlocks.map((u) => <li key={`${u.type}${u.name}`}><b>{human(u.name)}</b> <small>{human(u.type)}</small></li>)}</ul>
              </Section>
            ) : null}
            {c ? <Section title="Challenge"><p>{`${c.enemies} enemies${c.waves ? ` in ${c.waves} ${c.waves === 1 ? 'wave' : 'waves'}` : ''}, heat up to ${c.heatPeak}.`}</p><p>{`It fails when: ${c.fails.join('; ')}.`}</p></Section> : null}
            {item.systems.length ? <Section title="Systems it needs" count={item.systems.length}><ul className={s.bullets}>{item.systems.map((m) => <li key={m.name}><b>{m.name}</b>{m.isNew ? <small> New</small> : null}<span>{m.summary}</span></li>)}</ul></Section> : null}
            <div>
              {item.goal || item.why ? <Fold title="Why this quest exists"><p>{item.goal}</p><br /><p>{item.why}</p></Fold> : null}
              {item.approval ? <Fold title="Owner's notes"><p>{item.approval}</p></Fold> : null}
              {act?.key ? <button type="button" className={d.textBtn} onClick={() => act.key && ctx.open('questmap', act.key)}>{`See ${act.title}`}</button> : null}
            </div>
          </div>
        </ScrollBox>
      </div>
    </div>
  );
}
