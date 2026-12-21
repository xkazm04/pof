'use client';

/** The production steps under the stage: one chip each with its state, and the chosen step's verdict in plain words. */
import { useId, useState } from 'react';
import type { GraphStep } from '@/lib/floor/model/l2/graph';
import { StateFlag, stateLook } from '../parts';
import s from './graph.module.css';

/** The first two sentences of a long finding; the rest stays one click away. */
export function openingOf(t: string, max = 300): string {
  const parts = t.split(/(?<=[.!?])\s+(?=[A-Z"'`\u201C])/);
  let out = parts[0];
  if (parts[1] && out.length + parts[1].length < max) out = `${out} ${parts[1]}`;
  return out.length > max * 1.4 ? `${out.slice(0, max).replace(/\s+\S*$/, '')}\u2026` : out;
}

function Finding({ title, text }: { title: string; text: string }) {
  const [all, setAll] = useState(false);
  const start = openingOf(text);
  return (
    <section>
      <h4>{title}</h4>
      <p>{all ? text : start}</p>
      {(all || start === text) && text.endsWith('\u2026') ? <small>The review was stored cut short here.</small> : null}
      {start !== text ? <button type="button" className={s.more} aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show less' : 'Read all of it'}</button> : null}
    </section>
  );
}

function verdictWords(x: GraphStep): string {
  if (x.state === 'missing') return 'Nothing is written for this step yet.';
  if (!x.verdict) return x.state === 'done' ? 'Written and its check passed. No reviewer has judged it.' : 'Written, but not proven. No reviewer has judged it.';
  const score = x.score !== undefined ? ` (${x.score} of 100)` : '';
  const old = x.stale ? ' That was an earlier version: the text has changed since.' : '';
  return `${x.verdict === 'pass' ? `The reviewer accepted it${score}.` : `The reviewer sent it back${score}.`}${old}`;
}

export default function Dock({ steps }: { steps: readonly GraphStep[] }) {
  const [at, setAt] = useState<string | null>(null);
  const id = useId();
  const open = steps.find((x) => x.name === at);
  const done = steps.filter((x) => x.state === 'done').length;
  return (
    <section className={s.dock} aria-label="Production steps" data-role="graph-steps">
      <div className={s.dockBar}>
        <h2 title={`${done} of ${steps.length} steps done`}>Production<span aria-label={`${done} of ${steps.length} done`}>{done} / {steps.length}</span></h2>
        <ul className={s.stepRow}>
          {steps.map((x) => {
            const { look } = stateLook(x.state);
            return (
              <li key={x.name}>
                <button type="button" className={s.step} data-s={x.state} aria-expanded={at === x.name} aria-controls={at === x.name ? id : undefined} title={look.word} onClick={() => setAt(at === x.name ? null : x.name)}>
                  <i aria-hidden="true">{look.glyph}</i>{x.name}<span className={s.quiet}>: {look.word}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      {open ? (
        <div className={s.stepBody} id={id} role="region" aria-label={open.name} tabIndex={0}>
          <section>
            <h3>{open.name}</h3>
            <StateFlag state={open.state} />
            {open.for ? <p>{open.for}</p> : null}
            {open.reason && open.problem ? <p>{open.reason}</p> : null}
            <p>{verdictWords(open)}</p>
          </section>
          {open.problem ? <Finding key={`p${open.name}`} title={open.verdict === 'pass' ? 'Why it was accepted' : 'What the reviewer found'} text={open.problem} />
            : open.reason ? <Finding key={`r${open.name}`} title={open.state === 'done' ? 'How it was proven' : 'Why it is not proven'} text={open.reason} /> : null}
          {open.fix ? <Finding key={`f${open.name}`} title="What to do" text={open.fix} /> : null}
        </div>
      ) : null}
    </section>
  );
}

/** A record nobody has started: its steps as a list of what each will answer. */
export function ToWrite({ steps }: { steps: readonly GraphStep[] }) {
  return (
    <ul className={s.todo} data-role="graph-todo">
      {steps.map((x) => <li key={x.name}><i aria-hidden="true">{stateLook(x.state).look.glyph}</i><b>{x.name}</b>{x.for ? <span>{x.for}</span> : null}</li>)}
    </ul>
  );
}
