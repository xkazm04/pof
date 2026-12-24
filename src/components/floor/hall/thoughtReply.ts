/**
 * The reply bar on a thought (pure, like `reply.ts`): approve, pick a variant, send back, resume, cancel. Each plan
 * says what Enter will do before it is pressed; a cancel takes a second press, since it ends the thought.
 */
import type { ReviewThoughtBody } from '@pof-std/contracts';
import type { Entry } from './docket';
import type { Draft, ReplyMode, ReplyPlan } from './reply';
import { choiceId, thoughtView, type ThoughtView } from './thoughtModel';

const PARK: [ReplyMode, string] = ['park', 'Cancel thought'];
const stopped = (t: ThoughtView) => t.state === 'stuck' || t.state === 'interrupted';

export function thoughtModes(e: Entry): [ReplyMode, string][] {
  const t = thoughtView(e);
  if (t.state === 'review') return [['pick', 'Approve'], ['own', 'Send back'], PARK];
  if (t.canSendBack) return [['pick', 'Resume'], ['own', 'Send back'], PARK];
  if (t.tellAgain) return [['pick', 'Wait'], ['ask', 'Tell my session again'], PARK];
  return [['pick', stopped(t) ? 'Resume' : 'Wait'], PARK];
}

export function thoughtPlan(e: Entry, q: Draft): ReplyPlan {
  const t = thoughtView(e);
  const modes = thoughtModes(e);
  const mode = modes.some(([m]) => m === q.mode) ? q.mode : modes[0][0];
  const noWords = !modes.some(([m]) => m === 'own');
  const base = { noWords, placeholder: mode === 'own' ? 'What should change?' : 'To send it back, choose Send back and write what should change…' };
  const none = (label: string, says: string): ReplyPlan => ({ ...base, label, valid: false, write: null, says });
  /** The fingerprint of the commands this page shows: the door refuses the click when they are others by now. */
  const seen = (move: 'approve' | 'resume') => (t.runs?.move === move && t.runs.mark ? { commandsSeen: t.runs.mark } : {});
  const part = t.current;
  const name = part?.title ?? 'this part';
  const mine = t.worker === 'session';
  const who = mine ? 'Your session' : "Poof's agent";
  const note = q.note.trim();
  const review = (body: ReviewThoughtBody & { commandsSeen?: string }, label: string, says: string): ReplyPlan =>
    ({ ...base, label, valid: true, write: { door: 'thoughts', id: t.id, move: 'review', body, says: '' }, says });

  if (mode === 'park') {
    const ends = mine ? 'Cancelling ends the thought for good: your session is told to stop.'
      : 'Cancelling ends the thought for good: the agent stops, nothing is merged and its branch is kept.'
        + (t.state === 'applying' ? ' A merge that has already begun cannot be stopped.' : '');
    return q.armed
      ? { ...base, label: 'Cancel it for good', valid: true, write: { door: 'thoughts', id: t.id, move: 'cancel', says: '' }, says: `Press again to cancel. ${ends}` }
      : { ...base, label: 'Cancel thought', valid: true, write: null, arm: { armed: true }, says: `${ends} You are asked to press twice.` };
  }
  if (mode === 'ask') {
    return { ...base, label: 'Tell my session again', valid: true, write: { door: 'thoughts', id: t.id, move: 'resume', again: true, ...seen('resume'), says: '' },
      says: 'Enter only sends the message to your session again. Nothing else changes.' };
  }
  if (mode === 'own') {
    if (!note) return none('Send back', 'Write what should change. A send-back needs a note.');
    // Written for one part and the thought has moved to another: it is read again before it is sent there.
    if (q.round !== t.partIndex) {
      return { ...base, label: 'Use it for this part', valid: true, write: null, arm: { round: t.partIndex },
        says: `You wrote this note for part ${q.round + 1}; the thought is now at part ${t.partIndex + 1}. Read it again, then press to use it here.` };
    }
    if (note.length > t.noteMax) return none('Send back', `Keep the note under ${t.noteMax} characters.`);
    return review({ action: 'send-back', partIndex: t.partIndex, note }, 'Send back', t.canSendBack
      ? `Enter sends "${name}" back with your note and why applying failed. It comes back for your review, then the checks run again.`
      : `Enter sends "${name}" back with your note. ${who} redoes it and it comes back to you.`);
  }
  if (stopped(t)) {
    return { ...base, label: 'Resume', valid: true, write: { door: 'thoughts', id: t.id, move: 'resume', ...seen('resume'), says: '' },
      says: mine ? 'Enter tells your session to go on. It reads it on its next turn.'
        : part?.state === 'approved' ? 'Enter runs the checks and the merge again.' : `Enter starts "${name}" again. ${who} goes on from where it stopped.` };
  }
  if (t.state !== 'review' || !part) {
    const busy = t.state !== 'applying' ? `${who} is working on it.` : mine ? 'Your session is finishing it: the checks and the commit.' : 'Poof is running the checks and the merge.';
    const again = t.tellAgain ? ' If your session stopped, choose Tell my session again.' : '';
    return none('Nothing to confirm', `${t.unread ? 'Your session has not read it yet.' : busy} Nothing waits for you.${again}`);
  }
  for (const item of part.items) {
    const c = item.choices.find((v) => choiceId(item.id, v.id) === q.pick);
    if (c && c.id !== item.picked) {
      return review({ action: 'pick', partIndex: t.partIndex, itemId: item.id, variantId: c.id }, `Pick ${c.label}`,
        `Enter picks "${c.label}" for ${item.label}. The part still waits for your approval.`);
    }
  }
  const open = part.items.filter((i) => i.needsPick && !i.picked);
  if (open.length) {
    const unread = open.some((i) => !i.choices.length);
    return none('Approve', `Pick a variant first for: ${open.map((i) => i.label).join(', ')}.${unread ? ' Its variants are in the Decision Studio and cannot be read here.' : ''}`);
  }
  if (note) return none('Approve', 'Approving sends no words. Choose Send back to send your note, or clear it.');
  const fit = t.parts.length === 1 && part.title === 'Fit the recipe';
  const next = t.parts.find((p) => p.index === t.partIndex + 1);
  return review({ action: 'approve', partIndex: t.partIndex, ...seen('approve') }, 'Approve', fit
    ? 'Enter approves the recipe. It is saved in the game folder and the first part starts.'
    : next ? `Enter approves "${name}". ${who} starts "${next.title}" next.`
      : `Enter approves "${name}", the last part. ${mine ? "Your session runs the game's checks and commits the work." : "Poof runs the game's checks and merges the work."}`);
}
