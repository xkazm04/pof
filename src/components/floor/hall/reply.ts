/**
 * The reply bar's logic (prototype `hall.js` `changes` / `readonly` / `submitLabel`), pure: from the matter and the
 * owner's draft it decides the action, whether Confirm is enabled, and the ONE write it will send through which door,
 * with a sentence saying what that write does (shown before Enter). Where nothing can be sent the plan says why and no
 * Confirm is offered: nothing is pretended.
 */
import type { HallWrite, StatusActionBody, StudioSubmitBody } from '@/lib/floor/hallWrites';
import type { HallDecision } from '@/lib/floor/types';
import type { VariantVerdict } from '@/lib/decision-studio/types';
import type { Entry, Variant } from './docket';
import { finishLabel, finishSays, keptOf, finishable } from './finish';
import { atArr } from './json';
import { isThought, thoughtView } from './thoughtModel';
import { thoughtModes, thoughtPlan } from './thoughtReply';
import { voicePlan, type VoiceMark } from './voiceReply';

export type ReplyMode = 'pick' | 'own' | 'ask' | 'park' | 'kept';

export interface Draft {
  round: number; pick: string; note: string; mode: ReplyMode;
  /** Keep / drop on a Studio variant, or the verdict on a voice. */
  marks: Record<string, VariantVerdict | VoiceMark>; notes: Record<string, string>;
  /** The take or variant held across rounds. */
  hold: string; blind: boolean; link: boolean; speed: number;
  /** The owner is answering again what was already recorded. */
  again?: boolean;
  /** The first of two presses was made (a cancel). Held by the page only, never stored. */
  armed?: boolean;
}

export const newDraftAt = (round: number): Draft => ({
  round, pick: '', note: '', mode: 'pick', marks: {}, notes: {}, hold: '', blind: false, link: false, speed: 1,
});
/** An ask the owner answers in their own words: it offers no choices. */
export const isOpenAsk = (e: Entry) => e.kind === 'op' && !e.choices.length && e.op?.kind === 'ask' && e.op.open && e.op.needs === 'answer';
/** The agent asks again what the owner answered before, and put up no draft: only new words answer it. */
const askedAgain = (e: Entry) => e.kind === 'decision' && !e.exploration && e.decision?.state === 'asked' && !!e.decision.answer && !e.decision.proposal;
export const newDraft = (e: Entry): Draft => ({
  // A thought's draft is written for one part: `round` keeps which.
  ...newDraftAt(isThought(e) ? thoughtView(e).partIndex : e.rounds.at(-1)?.n ?? e.voiceRounds.at(-1)?.n ?? 0),
  ...(isOpenAsk(e) || askedAgain(e) ? { mode: 'own' as const } : {}),
});

/**
 * What a recorded write did not carry: the typed words to keep, or nothing when all of them went with it. So no write
 * ever takes the owner's words away unsent.
 */
export function unsentOf(q: Draft, w: HallWrite): Draft | undefined {
  const sent = w.door === 'studio/handoff' ? [] : w.door === 'voice/casting' ? [w.body.note] : w.door === 'thoughts' ? [w.move === 'review' ? w.body.note : undefined] : w.door === 'status/actions'
    ? [w.body.note, w.body.kind === 'answer' ? w.body.value : undefined]
    : [w.body.note, w.body.override, w.body.more?.direction];
  // A council's direction starts as the note and may have been added to before it was sent.
  const grown = w.door === 'studio/submit' && !!w.body.more?.direction.includes(q.note.trim());
  const note = grown || sent.includes(q.note.trim()) ? '' : q.note;
  // Only the Studio door takes the notes on single options.
  const carried = new Set(w.door === 'studio/submit' ? w.body.verdicts.map((v) => v.variantId)
    : w.door === 'voice/casting' ? w.body.verdicts.map((v) => v.voiceId) : []);
  const notes = Object.fromEntries(Object.entries(q.notes).filter(([id, n]) => n.trim() && !carried.has(id)));
  return note.trim() || Object.keys(notes).length ? { ...newDraftAt(q.round), note, notes } : undefined;
}

/** The drafts once `w` is recorded: `sent` (the draft it was made from) goes, unless it was changed on the way. */
export function draftsAfter(drafts: Readonly<Record<string, Draft>>, entryId: string, sent: Draft | undefined, w: HallWrite): Record<string, Draft> {
  const out = { ...drafts };
  if (!sent || out[entryId] !== sent) return out;
  const left = unsentOf(sent, w);
  if (left) out[entryId] = left; else delete out[entryId];
  return out;
}

export interface ReplyPlan {
  /** The button's words. */
  label: string;
  valid: boolean;
  write: HallWrite | null;
  /** What Enter will do, or why it cannot. */
  says: string;
  /** Enter writes nothing yet: it changes the draft, and the next Enter goes on from there. */
  arm?: Partial<Draft>;
  /** No answer here carries words. */
  noWords?: boolean;
  placeholder?: string;
  /** Nothing can ever be sent from this matter as it is: no Confirm is offered. */
  closed?: boolean;
}

/** The agent's draft that waits for the owner. A decision answered before keeps that answer beside its new draft. */
export const draftOf = (d: HallDecision | undefined) => (d && !d.settled ? d.proposal : undefined);

/** The page holds at most this much of a draft (`read/hall/decisions.ts`); a longer one is not compared. */
const DRAFT_HELD = 4000;

/** A decision with nothing recorded and no Studio rounds: the owner writes the answer. */
export const isPlainAnswer = (e: Entry) =>
  e.kind === 'decision' && !e.exploration && !e.decision?.answer && !e.decision?.proposal && !(e.decision?.settled && e.decision.reason);

/**
 * The answers that take no words, chosen by number like an option: leave it to the agent, or (a decision nobody has
 * drafted) say that this game does not need it.
 */
export type Wordless = 'agent' | 'na';
export const WORDLESS: Readonly<Record<Wordless, string>> = { agent: 'Let the agent decide', na: 'Not needed in this game' };
export const wordlessOf = (e: Entry): Wordless[] =>
  isPlainAnswer(e) && !e.decision?.settled ? ['agent', 'na'] : e.kind === 'op' && e.op?.kind === 'ask' && e.op.open ? ['agent'] : [];
export const wordlessPick = (e: Entry, q: Draft): Wordless | undefined => (q.mode === 'pick' ? wordlessOf(e).find((k) => k === q.pick) : undefined);

/** Nothing to reply: a closed or agent-side operation, a settled decision being read, or one left to the agent. */
export const isReadOnly = (e: Entry, q: Draft) =>
  (e.kind === 'decision' && !!e.answered && !q.again) ||
  // A live thought can always be cancelled, also while the agent works on it.
  (e.kind === 'op' && !e.waiting && !(e.answered && q.again) && !(isThought(e) && e.op?.open)) || (e.kind === 'decision' && !e.exploration && !!e.decision?.settled && q.mode === 'pick');

/** The matter's Studio question while it still takes a pick, an own answer or a new round (the door refuses all three after). */
const openStudio = (e: Entry) => (e.exploration?.state === 'exploring' ? e.exploration : undefined);

/** The modes the reply bar offers for a matter (only those some door can record, plus the note). */
export function modesOf(e: Entry, q?: Draft): [ReplyMode, string][] {
  if (isThought(e)) return thoughtModes(e);
  const kept: [ReplyMode, string][] = q && finishable(e, q) ? [['kept', finishLabel(keptOf(e, q).length)]] : [];
  // With no options up yet, an agent's draft is still there to confirm.
  if (e.kind === 'decision' && openStudio(e)) return [['pick', !e.variants.length && draftOf(e.decision) ? 'Confirm draft' : 'Note'], ...kept, ['own', 'My answer'], ['ask', 'New round'], ['park', 'Set aside']];
  if (e.kind === 'decision' && e.exploration?.state === 'parked') return [['pick', 'Note'], ['own', 'My answer'], ['park', 'Take up again']];
  if (isOpenAsk(e)) return [q && wordlessPick(e, q) ? ['pick', 'Note'] : ['own', 'My answer']];
  if (e.kind === 'decision') return [['pick', draftOf(e.decision) ? 'Confirm draft' : 'Note'], ...kept, ['own', 'My answer']];
  return [['pick', 'Note']];
}

const WITH_NOTE = ' Your note goes with it.';
/** The tail of an operation's Hall id: a problem's own id, or the name of a failed check. */
const problemIdOf = (e: Entry) => (e.op ? e.op.id.slice(e.op.id.lastIndexOf(':') + 1) : '');

function submitBody(e: Entry, q: Draft, extra: Partial<StudioSubmitBody>): StudioSubmitBody {
  const ids = new Set([...Object.keys(q.marks), ...Object.keys(q.notes).filter((k) => q.notes[k]?.trim())]);
  const verdicts = [...ids].map((id) => {
    const v = e.variants.find((b) => b.id === id);
    const note = q.notes[id]?.trim();
    return { variantId: id, verdict: (q.marks[id] as VariantVerdict | undefined) ?? v?.verdict ?? 'none', ...(note ? { note } : {}) };
  });
  const note = q.note.trim();
  return { explorationId: e.exploration?.id ?? '', verdicts, ...extra, ...(note && !extra.override && !extra.more ? { note } : {}) };
}

export function planOf(e: Entry, q: Draft): ReplyPlan {
  const note = q.note.trim();
  /** Beside an answer that is not itself the words: they travel as `note`. */
  const extra = note ? { note } : {};
  const withNote = note ? WITH_NOTE : '';
  const label = e.decision?.label ?? e.name;
  const dimension = e.decision?.dimension ?? '';
  const marked = Object.keys(q.marks).length > 0 || Object.values(q.notes).some((n) => n.trim());
  const none = (lbl: string, why: string): ReplyPlan => ({ label: lbl, valid: false, write: null, says: why });

  if (e.kind === 'voice') return voicePlan(e, q);
  if (isThought(e)) return thoughtPlan(e, q);
  if (e.kind === 'op') {
    if (e.op?.kind === 'inbox' && e.op.needs === 'acknowledge') {
      return { label: 'Dismiss', valid: true, write: { door: 'status/actions', body: { kind: 'dismiss', inboxId: problemIdOf(e) }, says: '' },
        says: 'Enter takes this off your list. The reason the agent gave stays on record, and nothing is sent to the agent.' };
    }
    if (wordlessPick(e, q)) {
      return { label: WORDLESS.agent, valid: true, write: { door: 'status/actions', body: { kind: 'decide-for-me', problemId: problemIdOf(e), ...extra }, says: '' },
        says: `Enter leaves this to the agent: it decides and carries it out.${withNote}` };
    }
    const choice = e.choices.find((c) => c.id === q.pick);
    if (e.choices.length) {
      if (!choice) return none('Confirm choice', `Choose 1 to ${e.choices.length + wordlessOf(e).length} first.`);
      return { label: `Confirm ${choice.label}`, valid: true,
        write: { door: 'status/actions', body: { kind: 'answer', problemId: problemIdOf(e), choice: choice.title, ...extra }, says: '' },
        says: `Enter records "${choice.title}" for this conflict. The agent applies it.${withNote}` };
    }
    if (e.gate || e.stale) {
      const kind = q.pick === 'review' ? 'reviewed' : q.pick === 'recheck' ? 'recheck' : undefined;
      if (!kind) return none('Confirm review', 'Choose 1 or 2 first.');
      const seen = e.op?.id.includes(':gate:judge-') ? e.op.at : undefined;
      return { label: kind === 'recheck' ? 'Request recheck' : 'Mark reviewed', valid: true,
        write: { door: 'status/actions', body: { kind, gate: problemIdOf(e), ...(seen ? { seen } : {}), ...extra }, says: '' },
        says: (kind === 'recheck' ? 'Enter asks the agent for a fresh result. This one stays on record.'
          : 'Enter marks this result reviewed. It stays on record, and only a newer failure comes back to you.') + withNote };
    }
    if (isOpenAsk(e)) {
      if (!note) return none('Send answer', 'Write your answer first, or press 1 to let the agent decide.');
      return { label: 'Send answer', valid: true, write: { door: 'status/actions', body: { kind: 'answer', problemId: problemIdOf(e), value: note }, says: '' },
        says: 'Enter records your answer. The agent reads it next.' };
    }
    return none('Confirm', 'This cannot be answered from the Hall yet.');
  }

  const dec = e.decision;
  const ex = e.exploration;
  const open = openStudio(e);
  const wordless = wordlessPick(e, q);
  if (wordless) {
    const body: StatusActionBody = wordless === 'agent' ? { kind: 'decide-for-me', dimension, ...extra } : { kind: 'move', dimension, value: 'na', ...extra };
    return { label: wordless === 'agent' ? WORDLESS.agent : 'Mark not needed', valid: true, write: { door: 'status/actions', body, says: '' },
      says: (wordless === 'agent' ? `Enter leaves ${label} to the agent. Its answer is recorded as the agent's, and you can change it.`
        : `Enter records that this game does not need ${label}. You can still answer it later.`) + withNote };
  }
  if (q.mode === 'own' || isPlainAnswer(e)) {
    if (!note && askedAgain(e)) return none('Save answer', `The agent asks about ${label} again. Write your answer; the one above stays until then.`);
    if (!note) return none('Save answer', wordlessOf(e).length && q.mode !== 'own' ? 'Write your answer first, or choose 1 or 2.' : 'Write your answer first.');
    if (open) return { label: 'Save my answer', valid: true, write: { door: 'studio/submit', body: submitBody(e, q, { override: note }), says: '' },
      says: `Enter writes your own answer to ${label} and picks it.` };
    return { label: 'Save answer', valid: true, write: { door: 'status/actions', body: { kind: 'answer', dimension, value: note }, says: '' },
      says: `Enter records your answer to ${label}. The agent reads it next.` };
  }
  if (q.mode === 'park' && ex) {
    if (ex.state === 'picked') return none('Set aside', 'This question is answered, so it cannot be set aside.');
    const aside = ex.state === 'exploring';
    return { label: aside ? 'Set aside' : 'Take up again', valid: true, write: { door: 'studio/submit', body: submitBody(e, q, { park: aside }), says: '' },
      says: (aside ? `Enter takes ${label} off your list. Its rounds are kept, and you can take it up again.` : `Enter opens the rounds of ${label} again.`) + (note ? ' Your note is kept with it.' : '') };
  }
  if (q.mode === 'ask') {
    if (!open) return none('New round', 'These rounds are closed, so no new one can be added. Write your own answer instead.');
    if (!note) return none('New round', 'Say what the next round should change.');
    return { label: 'Request new round', valid: true, write: { door: 'studio/submit', body: submitBody(e, q, { more: { direction: note } }), says: '' },
      says: `Enter asks the agent for a new round of ${label} with your direction.` };
  }
  // Ending the question with everything marked keep. Fewer than two kept by now: it is a note again.
  if (q.mode === 'kept' && ex && finishable(e, q)) {
    const kept: Variant[] = keptOf(e, q);
    return { label: finishLabel(kept.length), valid: true, write: { door: 'studio/submit', body: submitBody(e, q, { finish: 'kept' }), says: '' },
      says: finishSays(e, label, kept, !!note) };
  }
  const v = e.variants.find((b) => b.id === q.pick);
  const set = ex?.pickedVariantIds;
  if (v && ex && ex.state === 'picked') {
    // What a picked question still takes: the pick moved, or made the answer again, or a kept set made one pick.
    if (set) return { label: `Pick only ${v.ref}`, valid: true, write: { door: 'studio/submit', body: submitBody(e, q, { pickVariantId: v.id }), says: '' },
      says: `Enter replaces the ${set.length} you kept with ${v.ref} alone as the answer of ${label}, and the agent is told${note ? ', with your note' : ''}.` };
    if (v.id === ex.pickedVariantId && !ex.superseded) return none(`Pick ${v.ref}`, `${v.ref} is already your pick.`);
    const again = v.id === ex.pickedVariantId;
    return { label: again ? `Make ${v.ref} the answer` : `Move pick to ${v.ref}`, valid: true, write: { door: 'studio/submit', body: submitBody(e, q, { pickVariantId: v.id }), says: '' },
      says: `Enter ${again ? `picks ${v.ref} again` : `moves your pick to ${v.ref}`}. It replaces the recorded answer of ${label}, and the agent is told${note ? ', with your note' : ''}.` };
  }
  if (v && ex && !open) {
    return none(`Pick ${v.ref}`, 'This question is set aside. Take it up again to pick, or choose "My answer" and write it.');
  }
  if (v && ex) {
    return { label: `${dec?.settled ? 'Save' : 'Confirm'} ${v.ref}`, valid: true, write: { door: 'studio/submit', body: submitBody(e, q, { pickVariantId: v.id }), says: '' },
      says: `Enter picks ${v.ref} for ${label}. It becomes the recorded answer${note ? ', with your note' : ''}.` };
  }
  const draft = draftOf(dec);
  if ((!ex || (open && !e.variants.length)) && draft) {
    const body: StatusActionBody = { kind: 'move', dimension, value: 'confirmed', ...(draft.length < DRAFT_HELD ? { draft } : {}), ...extra };
    return { label: 'Confirm draft', valid: true, write: { door: 'status/actions', body, says: '' },
      says: `Enter confirms the agent's draft as your answer to ${label}.${withNote}` };
  }
  if (askedAgain(e)) return none('Confirm', `The agent asks about ${label} again. Choose "My answer" to write one.`);
  if (!ex && dec?.answer && !dec.settled) {
    return none('Confirm', `${label} is answered, and an open problem stops it. There is nothing to confirm here; "My answer" replaces the answer.`);
  }
  const finish = finishable(e, q) ? ` ${finishLabel(keptOf(e, q).length)} (F) ends it with them.` : '';
  if (ex && (marked || note)) {
    return { label: 'Save feedback', valid: true, write: { door: 'studio/submit', body: submitBody(e, q, {}), says: '' },
      says: `Enter saves your verdicts and notes on ${label}. Nothing is picked${open && !note ? ', and the question stays on your list' : ''}.${finish}` };
  }
  return none('Confirm pick', ex ? `Choose an option (1-9), mark one, or write a note.${finish}` : 'Nothing to confirm here.');
}

/** Returns the plan with `write.says` filled (the door client logs it). */
export function finalPlan(e: Entry, q: Draft): ReplyPlan {
  const p = planOf(e, q);
  return p.write ? { ...p, write: { ...p.write, says: p.says } } : p;
}

/** Variants a round shows, or the first one with failing steps: helpers the matters share. */
export const failingOf = (e: Entry) => atArr(e.op, 'failing');
