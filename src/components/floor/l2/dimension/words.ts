/** Words the decision page prints. Pure. */
import type { DimensionItem } from '@/lib/floor/model/l2/dimension';
import { pickerOf } from '@/lib/floor/provenance';
import { hallDate } from '../../hall/format';

export const BASIS_TITLE: Readonly<Record<DimensionItem['basis'], string>> = {
  answer: 'The ruling', draft: 'The agent\u2019s draft', none: 'No answer yet',
};

/**
 * What comes next for this decision, beside its state in the heading (the state is the Hall's own word, drawn by
 * `DecisionMark`; the sentence never repeats it).
 */
export function comesNext(item: DimensionItem): string {
  const open = item.problems.filter((p) => p.open).length;
  if (item.settled) {
    const base = item.state === 'na' ? 'This game does without it.' : 'Work can build on it.';
    return open ? `${base} ${open === 1 ? 'One problem is' : `${open} problems are`} still open.` : base;
  }
  if (item.basis === 'none') return 'Nothing is drafted yet. It waits for an answer in the Hall.';
  return item.basis === 'answer' ? 'It was answered before and waits for your answer in the Hall again.' : 'Waits for your answer in the Hall.';
}

/** Who wrote a line, read as the stamp of the page reads it (`pickerOf`): `You`, the agent's tool, or the name. */
export function person(who: string | undefined): string | undefined {
  const p = pickerOf(who);
  return p.kind === 'you' ? 'You' : p.kind === 'agent' ? p.name ?? 'The agent' : p.name;
}

/** Who settles it, spoken to the owner. */
export const whoWords = (who: string): string => {
  const t = who.replace(/\bthe owner (\w+)s\b/gi, 'you $1').replace(/\bthe owner\b/gi, 'you');
  return t.charAt(0).toUpperCase() + t.slice(1);
};

export interface HistoryLine { at: string; who: string; what: string; to?: string; times: number }
/** Neighbouring lines that say the same thing become one, with how often it happened. */
export function historyLines(item: DimensionItem): HistoryLine[] {
  const out: HistoryLine[] = [];
  for (const h of item.history) {
    const last = out.at(-1);
    if (last && last.what === h.what && last.to === h.to && last.who === h.who) { last.times += 1; continue; }
    out.push({ at: h.at, who: h.who, what: h.what, to: h.to, times: 1 });
  }
  return out;
}

/** `18 Dec 2026`: day and year both of the owner's own clock (the stored stamp is UTC). */
export const longDate = (t: string | undefined): string => hallDate(t, true).split(',')[0];

/** Large type fits a pitch; a paragraph of rulings reads at a smaller size. */
export const rulingSize = (text: string): 'display' | 'large' | 'text' => (text.length <= 130 ? 'display' : text.length <= 340 ? 'large' : 'text');
