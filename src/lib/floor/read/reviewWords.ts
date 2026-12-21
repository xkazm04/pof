/** What a review said about a step, in the one sentence every page uses (pure; server and client). */
import type { RuleVerdict } from '@/lib/floor/model/l2/rules';

const BY: Readonly<Record<RuleVerdict['by'], string>> = { design: 'the design review', picture: 'the picture review', owner: 'the owner' };

/** "the design review sent it back, 78 of 100" (no capital, no full stop: it also ends another sentence). */
export const reviewSaid = (v: RuleVerdict): string =>
  `${BY[v.by]} ${v.passed ? 'passed it' : 'sent it back'}${v.score === undefined ? '' : `, ${v.score}\u00a0of\u00a0100`}`;

/** ... as a sentence of its own. */
export const reviewSentence = (v: RuleVerdict): string => { const t = reviewSaid(v); return `${t.charAt(0).toUpperCase()}${t.slice(1)}.`; };
