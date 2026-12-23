'use client';

/** The launch date and its milestones in the Vision room. Days are counted from the day the page is read. */
import type { FloorL1 } from '@/lib/floor/types';
import { launchOf, type StepWord } from './launch';
import s from './launch.module.css';

const MARK: Readonly<Record<StepWord, string>> = { done: '\u2713', overdue: '!', next: '\u25B6', later: '\u25CB' };

export function LaunchPlan({ timeline, now = new Date() }: { timeline: NonNullable<FloorL1['timeline']>; now?: Date }) {
  const { headline, steps } = launchOf(timeline, now);
  if (!headline && !steps.length) return null;
  return (
    <section className={s.launch} aria-label="Launch and milestones" data-role="l1-launch">
      {headline && <h2>{headline}</h2>}
      {steps.length > 0 && (
        <ol>
          {steps.map((x) => (
            <li key={`${x.date}${x.label}`} data-state={x.state}>
              <i aria-hidden="true">{MARK[x.state]}</i><b>{x.label}</b><span>{x.when}</span><span>{x.said}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
