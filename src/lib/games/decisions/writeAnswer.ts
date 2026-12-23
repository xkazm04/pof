/**
 * Server-only (fs): records the owner's answer in `<root>/answers.json`, safely for several reader lanes.
 *
 *  - Atomic (`atomicJson.ts`): a reader sees the old file or the new one, never half of one.
 *  - Additive: every earlier answer and every unknown key stays. One entry per ask id, so a lane that takes the
 *    first match and one that takes the last read the same thing; a changed mind replaces that id's entry, and the
 *    entry it replaced is appended to `answers.history.jsonl` (nothing is lost).
 *  - Never repairs: an unreadable `answers.json` is refused, not overwritten. Ask files are never opened for write.
 *  - Serialised in this process (`atomicJson.ts`), so two quick clicks cannot both read the same base.
 */
import path from 'node:path';
import { appendHistory, serialised, writeTextAtomic } from '@/lib/games/atomicJson';
import { ANSWER_NOTE_MAX } from './decisionTypes';
import { readAnswers, readAsks, type RawAnswer } from './readDecisions';

export type WriteResult =
  | { ok: true; answer: RawAnswer; replaced: boolean }
  | { ok: false; status: 400 | 404 | 409 | 500; reason: string };


async function write(root: string, input: { id: string; choice: string; note: string }, now: Date): Promise<WriteResult> {
  const ask = readAsks(root).asks.find((a) => a.id === input.id);
  if (!ask) return { ok: false, status: 404, reason: `no ask ${input.id}` };
  if (!ask.options.some((o) => o.key === input.choice)) {
    return { ok: false, status: 400, reason: `choice must be one of: ${ask.options.map((o) => o.key).join(', ')}` };
  }
  const cur = readAnswers(root);
  if (!cur.ok) return { ok: false, status: 409, reason: `${cur.reason}; not overwriting it` };
  const answer: RawAnswer = { id: input.id, choice: input.choice, note: input.note, at: now.toISOString() };

  // Re-read the raw entries from the document so unknown per-entry fields of other answers survive untouched.
  const rawEntries = cur.doc.answers as unknown[];
  const isThis = (e: unknown) => (e as { id?: unknown } | null)?.id === input.id;
  const previous = rawEntries.filter(isThis);
  const first = rawEntries.findIndex(isThis);
  // One entry per ask: the answer takes the first one's place, and any further one leaves with it (both are logged).
  const next = first < 0 ? [...rawEntries, answer] : rawEntries.flatMap((e, i) => (i === first ? [answer] : isThis(e) ? [] : [e]));
  try {
    appendHistory(path.join(root, 'answers.history.jsonl'), previous.map((was) => ({ replacedAt: answer.at, was })));
    await writeTextAtomic(path.join(root, 'answers.json'), `${JSON.stringify({ ...cur.doc, answers: next }, null, 2)}\n`);
  } catch (e) {
    return { ok: false, status: 500, reason: `could not write answers.json: ${e instanceof Error ? e.message : 'write failed'}` };
  }
  return { ok: true, answer, replaced: previous.length > 0 };
}

export function writeAnswer(root: string, input: { id: string; choice: string; note?: string }, now = new Date()): Promise<WriteResult> {
  const note = (input.note ?? '').trim();
  // Refused, not cut: the owner must never read "saved" for a note whose end is gone (nights and art do the same).
  if (note.length > ANSWER_NOTE_MAX) return Promise.resolve({ ok: false, status: 400, reason: `the note is longer than ${ANSWER_NOTE_MAX} characters; nothing was saved` });
  return serialised(() => write(root, { id: input.id, choice: input.choice, note }, now));
}
