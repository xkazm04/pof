/**
 * Casting from the Hall (pure, like `reply.ts`): the owner marks every voice of the open round cast, iterate or
 * decline and sends the round once, through the Voice room's own door under the ROUND's game.
 */
import type { CastVerdict } from '@/lib/voice/castingDb';
import type { Entry, Take, VoiceRound } from './docket';
import type { Draft, ReplyPlan } from './reply';

export type VoiceMark = Exclude<CastVerdict, 'pending'>;
export const VOICE_MARKS: readonly [VoiceMark, string][] = [['cast', 'Cast'], ['iterate', 'Iterate'], ['decline', 'Decline']];
const isMark = (v: string | undefined): v is VoiceMark => VOICE_MARKS.some(([m]) => m === v);

export const openRound = (e: Entry): VoiceRound | undefined => e.voiceRounds.find((r) => r.status === 'open');
/** The owner's verdict on a voice: the one marked here, else the one the round already holds. */
export function markOf(q: Draft, t: Take): VoiceMark | undefined {
  const v = q.marks[t.id] ?? t.verdict;
  return isMark(v) ? v : undefined;
}
export const voiceNoteOf = (q: Draft, t: Take) => q.notes[t.id] ?? t.note ?? '';

/** The marks after one press: the same mark again takes it back, and only one voice of a round is cast. */
export function toggleVoiceMark(e: Entry, q: Draft, id: string, mark: VoiceMark): Draft['marks'] {
  const takes = openRound(e)?.takes ?? [];
  const at = takes.find((t) => t.id === id);
  if (!at) return q.marks;
  const marks: Draft['marks'] = { ...q.marks };
  const next = markOf(q, at) === mark ? 'none' : mark;
  marks[id] = next;
  if (next === 'cast') for (const t of takes) if (t.id !== id && markOf(q, t) === 'cast') marks[t.id] = 'none';
  return marks;
}

const voices = (n: number) => `${n} ${n === 1 ? 'voice' : 'voices'}`;

export function voicePlan(e: Entry, q: Draft): ReplyPlan {
  const round = openRound(e);
  /** Nothing can be sent for this character: the bar says why and offers no Confirm. */
  const closed = (says: string): ReplyPlan => ({ label: 'Cast voice', valid: false, write: null, closed: true, says });
  const last = e.voiceRounds.at(-1);
  if (!round && e.voiceAsk) return closed('Voices are asked for, so there is nothing to send until an agent brings them.');
  if (!last) return closed('There is no casting round yet, so there is nothing to send.');
  if (!round) return closed(`Round ${last.n} is closed, so there is nothing to send.`);
  if (!round.writable || !round.id || !round.gameId) return closed('Poof cannot write the voices of this game yet, so nothing can be sent.');
  if (!round.takes.length) return closed(`Round ${round.n} has no voices yet.`);

  const note = q.note.trim();
  const cast = round.takes.find((t) => markOf(q, t) === 'cast');
  const unmarked = round.takes.filter((t) => !markOf(q, t)).length;
  const placeholder = cast ? 'Add a casting note…' : 'A note for the next round…';
  if (!cast && unmarked) {
    return { label: 'Send verdicts', valid: false, write: null, placeholder,
      says: `${voices(unmarked)} still open in round ${round.n}: mark each cast, iterate or decline.` };
  }
  const verdicts = round.takes.map((t) => {
    const own = voiceNoteOf(q, t).trim();
    return { voiceId: t.id, verdict: markOf(q, t) ?? 'decline' as const, ...(own ? { note: own } : {}) };
  });
  // Blind listening hides the name here too, as on its row.
  const castName = cast ? (q.blind ? `Take ${cast.ref}` : cast.label) : '';
  const again = verdicts.filter((v) => v.verdict === 'iterate').length;
  const says = cast
    ? `Enter casts "${castName}" for ${e.name} and closes round ${round.n}.`
      + (unmarked ? ` The ${voices(unmarked)} you did not mark ${unmarked === 1 ? 'is' : 'are'} sent as declined.` : '')
      + ' Casting also saves the voice at the voice provider.'
    : `Enter closes round ${round.n} with nobody cast: ${again} to iterate, ${verdicts.length - again} declined.`
      + (note ? '' : ' A note for the next round helps.');
  return { label: cast ? `Cast ${castName}` : 'Send verdicts', valid: true, placeholder, says,
    write: { door: 'voice/casting', gameId: round.gameId, body: { roundId: round.id, verdicts, ...(note ? { note } : {}) }, says: '' } };
}
