'use client';

/**
 * The production steps of a catalog record, graded as its room's table grades them: one figure, one bar, and every
 * step with its state, its reason in plain words and what the review said. A record without pictures has this as its
 * production story. The words of the checks themselves are under Sources.
 */
import type { RuleStep } from '@/lib/floor/model/l2/rules';
import type { JsonValue } from '@/lib/floor/types';
import { Section, StateFlag, stateLook } from './parts';
import { decides, stepLine } from './stepLine';
import { Review } from './table/common/Rail';
import s from './ProductionSteps.module.css';

/** A record's `steps` field (records whose pipeline has none, and older records, have no such field). */
export function stepsOf(v: JsonValue | undefined): RuleStep[] {
  return Array.isArray(v) ? v.filter((x) => !!x && typeof x === 'object' && !Array.isArray(x) && typeof x.name === 'string' && typeof x.reason === 'string') as RuleStep[] : [];
}

export default function ProductionSteps({ steps }: { steps: readonly RuleStep[] }) {
  // Counted as the room counts them: work from before the pipeline had its steps of today is shown, not counted.
  const own = steps.filter((x) => !x.extra);
  const done = own.filter((x) => x.state === 'done').length;
  const begun = own.filter((x) => x.state === 'partial').length;
  return (
    <Section title="Production steps" count={`${done} of ${own.length} done${begun ? `, ${begun} started` : ''}`} dataRole="l2-production-steps">
      <div className={s.bar} aria-hidden="true">{own.map((x) => <i key={x.name} data-s={stateLook(x.state).key} />)}</div>
      <ol className={s.steps}>
        {steps.map((x) => (
          <li key={x.name} data-s={stateLook(x.state).key}>
            <b>{x.name}</b>
            <StateFlag state={x.state} />
            <p>{x.state === 'missing' ? decides(x) : stepLine(x)}{x.extra ? ' Older work, not one of today\u2019s steps.' : ''}</p>
            {x.verdict ? <div className={s.review}><Review v={x.verdict} /></div> : null}
          </li>
        ))}
      </ol>
    </Section>
  );
}
