'use client';

/**
 * The Desk surface of an `audio` record (music, effects, ambience, voice sets): a page for listening. The player is
 * first; under it the files by cue, the written lines, the design, or the code that makes the sound. Beside it: what
 * is covered, when the game plays it, and the production steps. A record without a file says so and shows what exists.
 */
import { useEffect, useRef, useState } from 'react';
import type { AudioItem, Take } from '@/lib/floor/model/l2/audio';
import AudioPlayer from '../../media/AudioPlayer';
import type { DeskContext } from '../L2Page';
import { connections } from '../connections';
import { LinksRow, RecordHead, ScrollBox, Section, StateFlag, StateLine, asRec, type StatItem } from '../parts';
import { CodeSounds, Design } from './Design';
import { Script, TakeTiles } from './Takes';
import { cueState, introOf, lengthWords, playWords, silence, takeFacts } from './words';
import s from './Audio.module.css';

export default function AudioPage({ ctx, item }: { ctx: DeskContext; item: AudioItem }) {
  const [picked, setPicked] = useState<string | undefined>(item.takes[0]?.id);
  const deck = useRef<HTMLDivElement>(null);
  const start = useRef(false);
  const take = item.takes.find((t) => t.id === picked);
  // Pressing a file plays it: the shared player mounts for it, then starts (it also stops whatever sounded before).
  useEffect(() => {
    if (!start.current) return;
    start.current = false;
    // One frame later: a player that is still mounting pauses itself (React's development double mount).
    requestAnimationFrame(() => { deck.current?.querySelector('audio')?.play().catch(() => undefined); });
  }, [picked]);
  const play = (t: Take) => {
    if (t.id === picked) { deck.current?.querySelector('button')?.click(); return; }
    start.current = true;
    setPicked(t.id);
  };
  const src = (t: Take): string => t.url ?? ctx.media(t.path ?? '');
  const total = item.takes.reduce((n, t) => n + (t.durationS ?? 0), 0);
  const spoken = item.script?.filter((l) => l.take).length ?? 0;
  const figures: StatItem[] = [
    ...(item.takes.length ? [{ label: item.takes.length === 1 ? 'Sound file' : 'Sound files', value: item.takes.length }] : []),
    ...(total ? [{ label: item.takes.length === 1 ? 'Length' : 'Length in all', value: lengthWords(total) }] : []),
    ...(item.script?.length ? [{ label: 'Lines recorded', value: `${spoken} / ${item.script.length}` }] : []),
    ...(item.design?.figures.slice(0, 5) ?? []),
  ];
  const quiet = silence(item);
  const only = !(item.script?.length || item.takes.length > 1 || item.recordings?.length || item.code?.length || item.design);
  return (
    <div className={s.page} data-role="audio-page">
      <RecordHead stamp={item.collection.label} meta={[item.act?.label]} title={item.title} intro={introOf(item.note) ?? item.subtitle} figures={figures} />
      <div className={s.work}>
        <div className={s.main} data-only={only || undefined}>
          {take ? (
            <div className={s.deck} ref={deck}>
              <AudioPlayer
                key={take.id} src={src(take)} tag={[take.speaker, take.speaker ? undefined : take.name, take.temp ? 'temporary voice' : undefined].filter(Boolean).join(' \u00b7 ')}
                label={takeFacts(take)} transcript={take.text} peaks={take.peaks} durationS={take.durationS} dataRole="audio-now"
              />
              {take.text ? <p className={s.facts1}>{takeFacts(take)}</p> : null}
            </div>
          ) : <div className={s.silent} data-role="audio-silent"><div><b>{quiet.title}</b><p>{quiet.text}</p></div></div>}
          {only ? null : <ScrollBox>
            <div className={s.body}>
              {item.script?.length ? <Script lines={item.script} takes={item.takes} current={picked} onPlay={play} /> : null}
              {item.takes.length > 1 && !item.script?.length ? <TakeTiles item={item} current={picked} onPlay={play} /> : null}
              {item.recordings?.length ? (
                <Section title="Recordings of the game" count={item.recordings.length} dataRole="audio-recordings">
                  <p className={s.quiet}>Poof keeps these for this game. No record says which sounds they hold, so they are here only to listen to.</p>
                  <div className={s.recs}>{item.recordings.map((t) => <div key={t.id}><AudioPlayer src={src(t)} tag={t.name} label={takeFacts(t)} peaks={t.peaks} durationS={t.durationS} /></div>)}</div>
                </Section>
              ) : null}
              {item.code?.length ? <CodeSounds code={item.code} /> : null}
              {item.design ? <Design design={item.design} /> : null}
            </div>
          </ScrollBox>}
        </div>
        <section className={s.facts} aria-label="What is known about it"><ScrollBox><Facts ctx={ctx} item={item} take={take} /></ScrollBox></section>
      </div>
      <Rest ctx={ctx} item={item} />
    </div>
  );
}

function Facts({ ctx, item, take }: { ctx: DeskContext; item: AudioItem; take?: Take }) {
  const cues = item.cues ?? [];
  const links = connections(ctx.dir, asRec(item), ctx.page.key);
  // The cue of the file that is up, else every cue: "when does the game play this?".
  const here = cues.filter((c) => c.plays?.length && c.name === take?.group);
  const shown = here.length ? here : cues.filter((c) => c.plays?.length);
  return (
    <div className={s.factsIn}>
      {item.state ? <Section title="State"><StateLine state={item.state} /></Section> : null}
      {cues.length > 1 || cues.some((c) => c.stated !== undefined) ? (
        <Section title="Files against the plan" dataRole="audio-coverage">{cues.map((c) => { const st = cueState(c); return <StateLine key={c.id} name={c.name} state={st.state} label={st.text}>{undefined}</StateLine>; })}</Section>
      ) : null}
      {shown.map((c) => (
        <Section key={c.id} title={`When it plays: ${c.name}`} count={(c.plays?.length ?? 0) + (c.morePlays ?? 0)} dataRole="audio-plays">
          <ul className={s.plays}>{c.plays?.map((p) => <li key={p.name} title={p.text}><b>{p.name}</b>{p.text || p.sound ? <span>{[p.text ? playWords(p.text) : undefined, p.sound ? `Uses ${p.sound}` : undefined].filter(Boolean).join(' \u00b7 ')}</span> : null}</li>)}</ul>
          {c.morePlays ? <p className={s.quiet}>{c.morePlays} more in the game{'\u2019'}s sound table.</p> : null}
        </Section>
      ))}
      {item.steps?.length ? (
        <Section title="Production steps" count={`${item.steps.filter((x) => x.state === 'done').length} / ${item.steps.length}`} dataRole="audio-steps">
          <ol className={s.steps}>{item.steps.map((x) => <li key={x.label}>{x.label}<StateFlag state={x.state} /></li>)}</ol>
        </Section>
      ) : null}
      {links.length ? <Section title="Connected"><LinksRow links={links} onOpen={ctx.open} /></Section> : null}
    </div>
  );
}

/** The rest of the collection; the open record is marked. */
function Rest({ ctx, item }: { ctx: DeskContext; item: AudioItem }) {
  if (item.siblings.length < 2) return <span hidden />;
  return (
    <section className={s.rest} aria-label={`${item.collection.label}, the whole collection`} data-role="audio-rest">
      <header><h2>{item.collection.label}</h2><span>{item.siblings.length}</span></header>
      <ol>
        {item.siblings.map((x) => (
          <li key={x.key}><button type="button" aria-current={x.key === ctx.page.key || undefined} onClick={() => ctx.open('audio', x.key)}>{x.name}<StateFlag state={x.state} /></button></li>
        ))}
      </ol>
    </section>
  );
}
