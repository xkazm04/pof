/** Words the decision page prints. Pure. */
import type { DimensionItem } from '@/lib/floor/model/l2/dimension';
import { DECISION_STATE } from '@/lib/floor/states';
import { hallDate } from '../../hall/format';
import type { HeadStatus } from '../recordStatus';

export const BASIS_TITLE: Readonly<Record<DimensionItem['basis'], string>> = {
  answer: 'The ruling', draft: 'The agent\u2019s draft', none: 'No answer yet',
};

/** What the ruling's standing means for whoever builds on it. */
export function standing(item: DimensionItem): string {
  if (item.state === 'na') return 'Marked as not applying to this game.';
  if (item.settled) return 'Settled. Work can build on it.';
  if (item.basis === 'draft') return 'A draft, not an answer. It counts once you confirm it.';
  if (item.basis === 'answer') return 'Answered, but open again.';
  return 'Nobody has answered this and nothing is drafted.';
}

/**
 * The heading's state: settled is done, a draft or a question under way is partial, nothing written is missing. The
 * sentence beside it carries the decision's own word, the one its row in the room shows.
 */
export function headStatus(item: DimensionItem): HeadStatus {
  const state = item.state === 'na' ? 'n/a' : item.settled ? 'done' : item.basis === 'none' && item.state !== 'asked' ? 'missing' : 'partial';
  const open = item.problems.filter((p) => p.open).length;
  const word = DECISION_STATE[item.state].word;
  const said = state === 'n/a' || state === 'missing' ? standing(item) : `${word}. ${standing(item).replace(/^Settled\. /, '')}`;
  return { state, why: `${said}${open ? ` ${open === 1 ? 'One problem is' : `${open} problems are`} still open.` : ''}` };
}

const PEOPLE: Readonly<Record<string, string>> = { owner: 'You', you: 'You', ui: 'You', agent: 'The agent', cc: 'The agent', claude: 'The agent', codex: 'The agent' };
export const person = (who: string | undefined): string | undefined => (who ? PEOPLE[who.toLowerCase()] ?? who : undefined);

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

export const longDate = (t: string | undefined): string => {
  const d = hallDate(t);
  return d ? `${d} ${(t ?? '').slice(0, 4)}` : '';
};

/** Large type fits a pitch; a paragraph of rulings reads at a smaller size. */
export const rulingSize = (text: string): 'display' | 'large' | 'text' => (text.length <= 130 ? 'display' : text.length <= 340 ? 'large' : 'text');
