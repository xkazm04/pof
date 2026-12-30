import type { RuleResult } from '@/lib/game-status/ruleCheck';
import s from '@/components/floor/shared/Page.module.css';

export const labels = { broken: 'Broken', unknown: 'Not known', holds: 'Holds', departed: 'Departed' } as const;
const glyphs = { broken: '!', unknown: '?', holds: '\u2713', departed: '\u2192' } as const;

/** How a rule stands: a sign and a word, never colour alone. */
export function RuleState({ state }: { state: RuleResult['state'] }) {
  return <span className={s.state} data-s={state}><i aria-hidden="true">{glyphs[state]}</i>{labels[state]}</span>;
}
