/**
 * REUSE THIS for the production steps of any record (ROUND2: one title, one vocabulary). Every step with its state
 * (glyph and word), why it stands there, the reviewer's point, and the reviewer's own text folded under a name of its
 * own. Counted as the room counts: work from before today's steps is shown, not counted. Fits a side column and a
 * wide page. A record nobody has started lists what each step decides instead of a column of equal flags.
 */
import type { ReactNode } from 'react';
import { Section, StateFlag, plain, stateLook } from './parts';
import { countWords, stepWhy, stepsStatus, type ProductionStep } from './recordStatus';
import s from './Production.module.css';

/** What the reviewer said of one step: the point, then the full text folded. Also for a page that shows one step alone. */
export function Said({ x }: { x: ProductionStep }) {
  const v = x.verdict;
  if (!v || !(v.theme || v.quote || v.full || v.older)) return null;
  const quoted = v.quote && v.quote !== v.full ? v.quote : undefined;
  return (
    <div className={s.said} data-pass={v.passed || undefined}>
      {v.theme ? <span>{v.theme}</span> : quoted ? <q>{quoted}</q> : null}
      {v.older ? <p>The step has changed since this review.</p> : null}
      {v.full ? (
        <details>
          <summary aria-label={`What the reviewer wrote about ${x.name}`}>What the reviewer wrote</summary>
          {v.theme && quoted ? <p><q>{quoted}</q></p> : null}
          <p>{v.full}</p>
        </details>
      ) : null}
    </div>
  );
}

/** `slot` draws something of the page's own inside a step (the generated icon beside "Icon 2D Art"). */
export default function Production({ steps, slot }: { steps: readonly ProductionStep[]; slot?: (step: ProductionStep) => ReactNode }) {
  if (!steps.length) return null;
  const n = stepsStatus(steps);
  const own = steps.filter((x) => !x.extra);
  const untouched = own.every((x) => stateLook(x.state).key === 'missing');
  return (
    <Section title="Production" count={countWords(n)} dataRole="l2-production">
      <div className={s.bar} aria-hidden="true">{own.map((x) => <i key={x.name} data-s={stateLook(x.state).key} />)}</div>
      {untouched ? <p className={s.lead}>None of these steps has been started. What each one settles:</p> : null}
      <ol className={s.steps}>
        {steps.map((x) => {
          const why = stepWhy(x);
          const inside = slot?.(x);
          return (
            <li key={x.name} data-s={stateLook(x.state).key}>
              <b>{x.name}</b>
              {untouched && !x.extra ? null : <StateFlag state={x.state} />}
              {why || x.extra ? <p>{plain(why ?? '')}{x.extra ? ' Older work, not one of today\u2019s steps.' : ''}</p> : null}
              {inside ? <div className={s.slot}>{inside}</div> : null}
              <Said x={x} />
            </li>
          );
        })}
      </ol>
    </Section>
  );
}
