/** Words the decision page prints. Pure. */
import type { DimensionItem } from '@/lib/floor/model/l2/dimension';
import { hallDate } from '../../hall/format';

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

const PEOPLE: Readonly<Record<string, string>> = { owner: 'You', you: 'You', ui: 'You', agent: 'The agent', cc: 'The agent', claude: 'The agent', codex: 'The agent' };
export const person = (who: string | undefined): string | undefined => (who ? PEOPLE[who.toLowerCase()] ?? who : undefined);

export const longDate = (t: string | undefined): string => {
  const d = hallDate(t);
  return d ? `${d} ${(t ?? '').slice(0, 4)}` : '';
};

/** Large type fits a pitch; a paragraph of rulings reads at a smaller size. */
export const rulingSize = (text: string): 'display' | 'large' | 'text' => (text.length <= 130 ? 'display' : text.length <= 340 ? 'large' : 'text');
