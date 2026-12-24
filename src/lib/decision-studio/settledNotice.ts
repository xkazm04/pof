/** Server-only: what the agent is told when it asks about a decision the owner has already settled. */
import { decisionNow } from './decisionNow';
import { getStudioDb } from './studioDb';

export function settledNotice(gameId: string, dimension: string): { settled?: string } {
  const now = decisionNow(getStudioDb(), gameId, dimension);
  if (!now.settled) return {};
  return { settled: `The owner has already settled ${dimension}${now.answer ? `: "${now.answer.slice(0, 300)}"` : ' (not needed)'}. They will see this as you asking to reopen it, and may keep their answer.` };
}
