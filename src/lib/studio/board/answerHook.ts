/**
 * Server-only: the decisions-answer hook (spark game-cockpit Phase B, decision "a human-gated answer auto-continues
 * the thread"). After the decisions POST recorded an answer, an ask whose lane is `studio-<slug>` starts the
 * thread's next turn with a text naming the question, the chosen option and the owner's note. An ask is filed in the
 * middle of a turn, so a quick answer often finds that turn still running: it then WAITS (`continued: { ok: true,
 * queued: true }`) and starts the next turn when the running one has settled; a changed answer replaces the waiting one.
 * When the owner STOPS that turn, the waiting answers are not sent: Stop means nothing runs until they say so.
 * A refused or failed start is REPORTED (`continued: { ok: false, reason }`) and left as a system line in the thread,
 * never swallowed; an ask from any other lane is untouched.
 */
import { readAsks } from '@/lib/games/decisions/readDecisions';
import { startTurn, turnSettled, type TurnEnd, type TurnSource } from '@/lib/studio/threadRunner';
import { appendMessage, getThreadRow } from '@/lib/studio/threadStore';
import { STUDIO_SLUG } from '@/lib/studio/studioTypes';
import { logger } from '@/lib/logger';

export type Continued = { ok: true; turn: number } | { ok: true; queued: true } | { ok: false; reason: string };

interface Waiting { question: string; label: string; text: string; source: TurnSource }
/** Answers waiting for a thread's running turn, by `<game>/<slug>` then by ask. On `globalThis`: a hot reload keeps them. */
const g = globalThis as typeof globalThis & { __pofStudioAnswers?: Map<string, Map<string, Waiting>> };
const waiting = (g.__pofStudioAnswers ??= new Map<string, Map<string, Waiting>>());

const LANE_PREFIX = 'studio-';

/** The text the thread's next turn opens with. */
export function answerText(question: string, label: string, note: string): string {
  return `The owner answered your question "${question}": ${label}.${note ? ` Their note: ${note}` : ''}`;
}

/** A line in the thread, so the outcome is seen where the owner reads it. Never fails the answer, which is already saved. */
function tell(gameId: string, slug: string, text: string): void {
  try {
    const row = getThreadRow(gameId, slug);
    if (row) appendMessage(row, 'system', text);
  } catch (e) { logger.warn('[studio] could not note the answer in the thread', e); }
}

function notSent(gameId: string, slug: string, w: Waiting, reason: string): void {
  tell(gameId, slug, `Your answer to "${w.question}" (${w.label}) is saved but was not sent to the session: ${reason}. Send it as a message when the thread is ready.`);
}

function start(gameId: string, slug: string, w: Waiting): Continued {
  let reason: string;
  try {
    const r = startTurn(gameId, slug, w.text, w.source);
    if (r.ok) return { ok: true, turn: r.data.turn };
    reason = r.error;
  } catch (e) {
    reason = `the thread could not continue: ${e instanceof Error ? e.message : 'startTurn failed'}`;
  }
  notSent(gameId, slug, w, reason);
  return { ok: false, reason };
}

/** Send the waiting answers one turn at a time, each after the turn before it has settled. */
async function sendWaiting(gameId: string, slug: string, key: string, list: Map<string, Waiting>): Promise<void> {
  try {
    while (list.size) {
      let end: TurnEnd = 'ended';
      for (let s = turnSettled(gameId, slug); s; s = turnSettled(gameId, slug)) end = await s;
      if (end === 'stopped') {
        for (const w of list.values()) notSent(gameId, slug, w, 'you stopped the thread');
        list.clear();
        break;
      }
      const [askId, w] = [...list][0];
      list.delete(askId);
      start(gameId, slug, w);
    }
  } catch (e) {
    logger.error('[studio] waiting answers could not be sent', e);
  } finally {
    waiting.delete(key);
  }
}

/** `undefined` = the ask is not a Studio ask (nothing to continue). */
export function continueStudioThread(gameId: string, root: string, answer: { id: string; choice: string; note: string }): Continued | undefined {
  const ask = readAsks(root).asks.find((a) => a.id === answer.id);
  if (!ask || !ask.lane.startsWith(LANE_PREFIX)) return undefined;
  const slug = ask.lane.slice(LANE_PREFIX.length);
  if (!STUDIO_SLUG.test(slug)) return { ok: false, reason: `lane ${ask.lane} names no valid thread` };
  const label = ask.options.find((o) => o.key === answer.choice)?.label ?? answer.choice;
  const w: Waiting = {
    question: ask.question, label, text: answerText(ask.question, label, answer.note),
    source: { kind: 'answer', askId: ask.id, choice: answer.choice, note: answer.note },
  };
  const key = `${gameId}/${slug}`;
  const list = waiting.get(key);
  if (!list && !turnSettled(gameId, slug)) return start(gameId, slug, w);
  tell(gameId, slug, `Your answer to "${ask.question}" (${label}) is saved and is sent when this turn ends.`);
  if (list) list.set(ask.id, w);
  else {
    const fresh = new Map([[ask.id, w]]);
    waiting.set(key, fresh);
    void sendWaiting(gameId, slug, key, fresh);
  }
  return { ok: true, queued: true };
}
