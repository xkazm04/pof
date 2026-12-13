/**
 * Server-only: the decisions-answer hook (spark game-cockpit Phase B, decision "a human-gated answer auto-continues
 * the thread"). After the decisions POST recorded an answer, an ask whose lane is `studio-<slug>` starts the
 * thread's next turn with a text naming the question, the chosen option and the owner's note. A refused or failed
 * start is REPORTED (`continued: { ok: false, reason }`), never swallowed; an ask from any other lane is untouched.
 */
import { readAsks } from '@/lib/games/decisions/readDecisions';
import { startTurn } from '@/lib/studio/threadRunner';
import { STUDIO_SLUG } from '@/lib/studio/studioTypes';

export type Continued = { ok: true; turn: number } | { ok: false; reason: string };

const LANE_PREFIX = 'studio-';

/** The text the thread's next turn opens with. */
export function answerText(question: string, label: string, note: string): string {
  return `The owner answered your question "${question}": ${label}.${note ? ` Their note: ${note}` : ''}`;
}

/** `undefined` = the ask is not a Studio ask (nothing to continue). */
export function continueStudioThread(gameId: string, root: string, answer: { id: string; choice: string; note: string }): Continued | undefined {
  const ask = readAsks(root).asks.find((a) => a.id === answer.id);
  if (!ask || !ask.lane.startsWith(LANE_PREFIX)) return undefined;
  const slug = ask.lane.slice(LANE_PREFIX.length);
  if (!STUDIO_SLUG.test(slug)) return { ok: false, reason: `lane ${ask.lane} names no valid thread` };
  const label = ask.options.find((o) => o.key === answer.choice)?.label ?? answer.choice;
  try {
    const r = startTurn(gameId, slug, answerText(ask.question, label, answer.note), { kind: 'answer', askId: ask.id, choice: answer.choice, note: answer.note });
    return r.ok ? { ok: true, turn: r.data.turn } : { ok: false, reason: r.error };
  } catch (e) {
    return { ok: false, reason: `the thread could not continue: ${e instanceof Error ? e.message : 'startTurn failed'}` };
  }
}
