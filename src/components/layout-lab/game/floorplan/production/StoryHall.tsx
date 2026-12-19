'use client';

/**
 * The Story hall: the story spine as ONE thin panel (every act in play order: its name, planned minutes and how many of
 * its beats are built), and under it the chosen act's summary and its quests or beats as bullet rows with their state
 * and note. Opens on the act being worked on (the first not done). World, canon and bosses are not drawn here: the
 * canon is static, and the bosses are characters.
 */
import { useState } from 'react';
import type { Production } from '@pof-std/contracts';
import { currentAct, spineOf, type ActSpine } from '../productionModel';
import { CoverageBar, ratio, tallyWords } from './CoverageBar';
import { COVERAGE_WORD } from './CoverageList';

const STATE_WORD: Record<ActSpine['state'], string> = { ...COVERAGE_WORD, unwritten: 'No beats yet' };

export function StoryHall({ p }: { p: Production | undefined }) {
  const spine = spineOf(p);
  const [picked, setPicked] = useState<string | null>(null);
  if (!spine.length) {
    return <p className="fp-not-drawn" data-testid="fp-story-empty">No acts are tracked yet: Claude Code writes the story spine with setProduction (acts, each with its beats).</p>;
  }
  const act = spine.find((a) => a.act.id === picked) ?? currentAct(spine)!;
  const beats = act.beats.length;
  return (
    <div className="fp-storyhall" data-testid="fp-story-hall">
      <ol className="fp-spine" aria-label="The story spine, in play order">
        {spine.map((a) => (
          <li key={a.act.id} data-s={a.state} data-on={a.act.id === act.act.id || undefined}>
            <button type="button" className="fp-spine-hit focus-ring" aria-pressed={a.act.id === act.act.id}
              onClick={() => setPicked(a.act.id)} aria-label={`${a.act.label}: ${a.beats.length ? tallyWords(a.tally) : 'no beats yet'}`}>
              <span className="fp-spine-name"><b>{a.act.label}</b>{a.act.minutes ? <span>~{a.act.minutes} min</span> : null}</span>
              {a.beats.length ? <CoverageBar t={a.tally} label={a.act.label} size="sm" /> : <span className="fp-cov" data-size="sm" data-empty />}
              <span className="fp-spine-n fp-mono">{a.beats.length ? ratio(a.tally) : '–'}</span>
            </button>
          </li>
        ))}
      </ol>
      <section className="fp-act" aria-label={act.act.label} data-testid="fp-story-act">
        <h4 className="fp-act-h">
          <b>{act.act.label}</b>
          <span>{STATE_WORD[act.state]}{beats ? ` · ${tallyWords(act.tally)}` : ''}</span>
        </h4>
        {act.act.summary && <p className="fp-act-sum">{act.act.summary}</p>}
        {beats ? (
          <ul className="fp-beats">
            {act.beats.map((b, i) => (
              <li key={`${b.label}-${i}`} data-s={b.state}>
                <i aria-hidden className="fp-covdot" data-s={b.state} />
                <span className="fp-beat-label">{b.label}</span>
                <span className="fp-beat-state">{COVERAGE_WORD[b.state]}</span>
                {b.note && <span className="fp-beat-note">{b.note}</span>}
              </li>
            ))}
          </ul>
        ) : <p className="fp-runsec-empty">No quests or beats are written for this act yet.</p>}
      </section>
    </div>
  );
}
