/** How a production step's reason reads beside its state on a page (pure). The reason itself: `lib/floor/read/stepReason.ts`. */
import type { RuleStep } from '@/lib/floor/model/l2/rules';

/** An unstarted step under a "missing" flag: what it decides, without "Not started" said twice. */
export const decides = (x: RuleStep): string => x.reason.replace(/^Not started\. This step decides /, 'Decides ');

/** The step's own reason, joined with a review that sent it back: "but" only where the reason was good news. */
export function stepLine(x: RuleStep): string {
  if (!x.verdict || x.verdict.passed) return x.reason;
  return /^(?:Passed|Its test passed|A picture was generated and chosen)/.test(x.reason) ? x.reason.replace(/\.$/, ', but the review sent it back.') : `${x.reason} The review sent it back.`;
}
