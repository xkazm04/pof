'use client';

/**
 * In "What needs a look", only for a game with an imported story: play through it, and the leads of the last play under
 * their own heading. A lead is never counted as a problem.
 */
import { count } from '../model';
import type { Play } from './usePlay';
import s from '../Story.module.css';

/** A job the server no longer knows: it was restarted. */
const said = (message: string): string => (/walk job .* not found/.test(message) ? 'Poof was restarted, so the play-through is gone.' : message);

export function PlaySection({ play, name, onPick }: { play: Play; name: string; onPick: (quest: string) => void }) {
  const { phase, leads, old } = play;
  const busy = phase.kind === 'starting' || phase.kind === 'running' || play.reading;
  const again = phase.kind === 'failed' || phase.kind === 'stopped' || !!leads;
  return (
    <section className={s.sec} data-role="story-play" aria-label="Playing through the story">
      {leads && !old && <h3>Leads from playing it through</h3>}
      {leads && !old && (
        <>
          <p className={s.muted}>
            {count(leads.plays, 'play')} of {'\u201C'}{name}{'\u201D'}. {leads.items.length || leads.elsewhere
              ? 'These are leads, not proof: look at each before you trust it.'
              : 'Nothing to look at was found. That is not proof that nothing is wrong.'}
          </p>
          {leads.rough && <p className={s.muted}>Some conditions of this story are free text, and the plays passed through them.</p>}
          {leads.items.map((x) => (
            <div key={x.id} className={s.problem} data-lead={x.kind}>
              {x.quest ? <button type="button" className={s.say} onClick={() => onPick(x.quest as string)}>{x.say}</button> : <p className={s.say}>{x.say}</p>}
            </div>
          ))}
          {leads.elsewhere > 0 && <p className={s.muted}>{count(leads.elsewhere, 'more lead is', 'more leads are')} about parts of the story that are no quest of the game.</p>}
        </>
      )}
      {old && <p className={s.muted} role="status">The last play was of an older version of the story, so its leads are gone.</p>}
      {busy && (
        <div role="status" data-role="story-playing">
          {phase.kind === 'running'
            ? <p>{phase.state === 'queued' ? 'Waiting for another play-through to end.' : `Playing: ${phase.progress.done.toLocaleString('en-US')} of ${phase.progress.total.toLocaleString('en-US')} plays`}</p>
            : <p>{play.reading ? 'Reading what the plays found\u2026' : 'Starting\u2026'}</p>}
          {phase.kind === 'running' && (
            <>
              <progress max={Math.max(1, phase.progress.total)} value={phase.progress.done} aria-label="How far the play-through is" />
              <button type="button" className={s.button} onClick={() => void play.stop()}>Stop</button>
              {play.stopError && <p role="alert">It could not be stopped: {play.stopError}</p>}
            </>
          )}
        </div>
      )}
      {phase.kind === 'stopped' && <p role="status">Stopped. Nothing was kept.</p>}
      {phase.kind === 'failed' && <p role="alert">The play-through failed: {said(phase.message)}</p>}
      {play.error && (
        <>
          <p role="alert">What the plays found could not be read: {play.error}</p>
          <button type="button" className={s.back} onClick={play.reread}>Read it again</button>
        </>
      )}
      {!busy && (
        <>
          <button type="button" className={s.back} onClick={play.start}>{again ? 'Play through it again' : 'Play through the story'}</button>
          {!again && <p className={s.muted}>Poof plays the imported story many times to find parts nobody can reach.</p>}
        </>
      )}
    </section>
  );
}
