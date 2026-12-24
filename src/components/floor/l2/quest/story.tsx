'use client';

/**
 * The pieces the `quest` and `beat` pages share: the sequence rail (what comes before and after, with its proof), a
 * scene (what happens, the player's objective, the checkpoint, every written line with its recording), and the cast.
 * A rail's order is the order its source lists the beats in; it is labelled as an order, never as a dependency.
 */
import type { Scene, StoryCast, StoryLine, StoryStep, Twin } from '@/lib/floor/model/l2/beat';
import { count } from '../../hall/format';
import AudioPlayer from '../../media/AudioPlayer';
import type { DeskContext } from '../L2Page';
import { voicePageOf } from '../voicePage';
import { ScrollBox, Section, StateFlag, XLink, human, plain } from '../parts';
import { scrollWithin } from './scrollWithin';
import s from './story.module.css';
import { measureWords } from '../audio/words';

export function StoryRail({ heading, name, note, steps, current, onHeading, onStep }: {
  heading: string; name: string; note: string; steps: readonly StoryStep[]; current?: string; onHeading?: () => void; onStep: (key: string) => void;
}) {
  return (
    <nav className={s.rail} aria-label={`${heading}: ${name}`}>
      <header className={s.railHead}>
        {name.startsWith(heading) ? null : <h2>{heading}</h2>}
        {onHeading ? <button type="button" onClick={onHeading}>{name}</button> : null}
        <p>{note}</p>
      </header>
      <ScrollBox name="Beats">
        <ol className={s.steps}>
          {steps.map((x, i) => (
            <li key={x.key}>
              <button type="button" className={s.step} aria-current={x.key === current ? 'true' : undefined} onClick={() => onStep(x.key)}
                ref={x.key === current ? (el) => scrollWithin(el, 'nearest') : undefined}>
                <i aria-hidden="true">{i + 1}</i>
                <b>{x.title}</b>
                <small><StateFlag state={x.state} />{x.lines ? <span>{count(x.lines, 'line')}</span> : null}</small>
              </button>
            </li>
          ))}
        </ol>
      </ScrollBox>
    </nav>
  );
}

function voiceWords(l: StoryLine): string {
  // An approved take: the reader says whether it counts and whether the game has it.
  if (l.voiceNote) return l.voiceNote;
  if (l.voice === 'temporary') return 'Temporary voice';
  if (l.voice === 'none') return 'Not recorded yet';
  if (l.voice === 'unknown') return 'Not known whether it is recorded';
  return l.takes ? `${count(l.takes, 'take')} recorded, none approved` : 'Recorded, not approved';
}

export function Line({ ctx, l }: { ctx: DeskContext; l: StoryLine }) {
  return (
    <li className={s.line} data-bark={l.bark || undefined} data-role="l2-story-line">
      <b>{l.speaker}</b>
      <p>{l.text}</p>
      <small>{l.when?.length ? <span>{`Only when: ${l.when.join(', ')}`}</span> : null}{l.sound ? null : <span>{voiceWords(l)}</span>}{l.voiceFix ? <a href={voicePageOf(ctx)}>Open the Voice page</a> : null}</small>
      {l.sound ? <div><AudioPlayer src={ctx.media(l.sound.path)} label={[voiceWords(l), measureWords(l.sound)].filter(Boolean).join(' \u00b7 ')} durationS={l.sound.durationS} peaks={l.sound.peaks} /></div> : null}
    </li>
  );
}

/** What happens. `bare` leaves out the section titles (inside a quest's script the beat has its own heading). */
export function SceneBody({ ctx, scene, bare }: { ctx: DeskContext; scene: Scene; bare?: boolean }) {
  const o = scene.objective;
  const goal = o ? (
    <dl className={s.goal}>
      <div><dt>The player must</dt><dd>{human(o.verb).toLowerCase()}{o.target ? `: ${o.target}` : ''}</dd></div>
      {o.location ? <div><dt>Where</dt><dd>{o.location}</dd></div> : null}
      {o.seconds ? <div><dt>For</dt><dd>{o.seconds} s</dd></div> : null}
    </dl>
  ) : null;
  const what = <>{scene.summary ? <p className={bare ? undefined : s.lead}>{plain(scene.summary)}</p> : null}{goal}</>;
  const lines = scene.lines.length ? <ul className={s.lines}>{scene.lines.map((l) => <Line key={l.id} ctx={ctx} l={l} />)}</ul> : null;
  return (
    <>
      {bare ? <div>{what}</div> : <Section title="What happens">{what}</Section>}
      {lines ? (bare ? lines : <Section title="Dialogue" count={count(scene.lines.length, 'line')}>{lines}</Section>) : bare ? null : <Section title="Dialogue"><p className={s.gaps}>No line is written for this beat.</p></Section>}
      {scene.checkpoint ? <div className={s.save}><b>{scene.checkpoint.at === 'end' ? 'Saves here' : 'Saves as it starts'}</b><span>{scene.checkpoint.why}</span></div> : null}
    </>
  );
}

export function CastList({ ctx, cast }: { ctx: DeskContext; cast: readonly StoryCast[] }) {
  return (
    <ul className={s.cast}>
      {cast.map((c) => {
        const body = (
          <>
            {/* A game picture served as-is (thumbnail of a record); next/image would re-encode it. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {c.image ? <img src={ctx.media(c.image)} data-strip={c.strip || undefined} alt="" loading="lazy" /> : <span className={s.face} aria-hidden="true">{c.name.slice(0, 1)}</span>}
            <b>{c.name}</b>
            <small>{[c.role ? human(c.role) : '', c.lines ? count(c.lines, 'line') : '', c.voice === 'done' ? 'voice cast' : c.voice === 'missing' ? 'no voice cast yet' : ''].filter(Boolean).join(' \u00B7 ')}</small>
          </>
        );
        const key = c.character;
        return <li key={c.id}>{key ? <button type="button" className={s.who} onClick={() => ctx.open('character', key)}>{body}</button> : <div className={s.who}>{body}</div>}</li>;
      })}
    </ul>
  );
}

/** The same moment in another record: an act beat's quest scene, or the act beat that proves a quest beat. */
export function Twins({ ctx, twins }: { ctx: DeskContext; twins: readonly Twin[] }) {
  return <div className={s.stack}>{twins.map((t) => <XLink key={`${t.kind}:${t.key}`} name={t.title} sub={t.where} icon="book" onClick={() => ctx.open(t.kind, t.key)} />)}</div>;
}
