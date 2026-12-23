/**
 * The road to launch as it stands on the day of reading: each stored step as done, overdue, next or later, and the days
 * left to the launch. Pure. A date is a calendar day as written; nothing that is not stored is filled in.
 */
import type { FloorL1 } from '@/lib/floor/types';
import { dayWords } from '../../l2/asset/words';

export type StepWord = 'done' | 'overdue' | 'next' | 'later';

export interface LaunchStep { label: string; date: string; when: string; state: StepWord; said: string }

export interface Launch { headline?: string; steps: LaunchStep[] }

const DAY = 86_400_000;
const dayNumber = (day: string): number => Date.parse(`${day}T00:00:00Z`) / DAY;
/** The reader's own calendar day. */
const today = (now: Date): number => Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / DAY;
const days = (n: number): string => `${n} ${n === 1 ? 'day' : 'days'}`;

function headline(t: NonNullable<FloorL1['timeline']>, now: number): string | undefined {
  const name = t.launchLabel ?? 'Launch';
  if (!t.launchAt) return t.launchLabel ? `${name}: no date is set.` : undefined;
  const day = t.launchAt.slice(0, 10), left = dayNumber(day) - now;
  if (Number.isNaN(left)) return undefined;
  const how = left === 0 ? 'today' : left > 0 ? `${days(left)} left` : `${days(-left)} ago`;
  return `${name} on ${dayWords(day)}: ${how}.`;
}

export function launchOf(t: NonNullable<FloorL1['timeline']>, at: Date): Launch {
  const now = today(at);
  let hasNext = false;
  const steps = [...(t.milestones ?? [])].sort((a, b) => a.date.localeCompare(b.date)).map((m): LaunchStep => {
    const left = dayNumber(m.date) - now;
    const state: StepWord = m.done ? 'done' : left < 0 ? 'overdue' : hasNext ? 'later' : 'next';
    if (state === 'next') hasNext = true;
    const said = state === 'done' ? 'Done' : state === 'overdue' ? `Overdue by ${days(-left)}` : `${state === 'next' ? 'Next, ' : ''}${left === 0 ? 'due today' : `in ${days(left)}`}`;
    return { label: m.label, date: m.date, when: dayWords(m.date) ?? m.date, state, said };
  });
  return { headline: headline(t, now), steps };
}
