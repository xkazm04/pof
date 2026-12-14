import { Check, Circle, Minus, Pause, X, type LucideIcon } from 'lucide-react';
import { STATUS_WORD } from '@/components/layout-lab/statusLanguage';

const marks: Record<string, LucideIcon> = {
  pass: Check, fail: X, pending: Circle, deferred: Pause,
  reached: Check, blocked: X, waiting: Pause, unmeasured: Minus,
  current: Check, produced: Check, stale: X, superseded: Minus,
  missing: X, verified: Check, failed: X, implemented: Check, improved: Check,
};
export function words(state: string) {
  return Object.hasOwn(STATUS_WORD, state) ? STATUS_WORD[state as keyof typeof STATUS_WORD] : state;
}
export function Mark({ state }: { state: string }) {
  const Icon = marks[state] ?? Circle;
  return <Icon className="icon" size={16} aria-hidden/>;
}
export function EntryMark({ state }: { state: string }) {
  return <span className={'entry-mark ' + state}><Mark state={state}/><b>{words(state)}</b></span>;
}
