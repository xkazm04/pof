/**
 * The Night room's answer draft (pure). The page prefills from `page.verdicts`; the owner toggles choices and
 * notes for the whole night; ONE submit sends only what is new or changed. A recorded answer can be changed but
 * not withdrawn (the verdicts file has no "unanswered"), so toggling a recorded choice off is refused here.
 */
import { NIGHT_NOTE_MAX, type NightCall, type NightChoice, type NightPage, type NightVerdict, type NightVerdictsSubmit } from '@/lib/games/nights/nightTypes';

export interface NightAnswer { choice?: NightChoice; note: string }
export type NightDraft = Record<string, NightAnswer>;

/** The roster's entries: every lane, then the shared calls when there are any. */
export const SHARED_ID = 'shared';

/** The recorded answers by call key. */
export function recordedOf(page: NightPage): Map<string, NightVerdict> {
  return new Map((page.verdicts?.calls ?? []).map((v) => [v.key, v]));
}

/** Every call on the page, lanes first (in lane order), then the shared calls. */
export function allCalls(page: NightPage): NightCall[] {
  return [...page.lanes.flatMap((l) => l.calls), ...page.sharedCalls];
}

export function initialDraft(page: NightPage): NightDraft {
  const out: NightDraft = {};
  for (const v of page.verdicts?.calls ?? []) out[v.key] = { choice: v.choice, note: v.note ?? '' };
  return out;
}

/** Pick `choice` for `key`; picking the current choice again clears it, unless that answer is already recorded. */
export function toggleChoice(draft: NightDraft, key: string, choice: NightChoice, recorded: ReadonlyMap<string, NightVerdict>): NightDraft {
  const cur = draft[key] ?? { note: '' };
  if (cur.choice === choice) {
    if (recorded.has(key)) return draft;
    return { ...draft, [key]: { ...cur, choice: undefined } };
  }
  return { ...draft, [key]: { ...cur, choice } };
}

export function setNote(draft: NightDraft, key: string, note: string): NightDraft {
  return { ...draft, [key]: { ...(draft[key] ?? {}), note: note.slice(0, NIGHT_NOTE_MAX) } };
}

/** The submit body: answered calls whose choice or (trimmed) note differs from the record, in page order. */
export function submitBody(page: NightPage, draft: NightDraft): NightVerdictsSubmit {
  const recorded = recordedOf(page);
  const calls: NightVerdict[] = [];
  for (const c of allCalls(page)) {
    const a = draft[c.key];
    if (!a?.choice) continue;
    const note = a.note.trim();
    const was = recorded.get(c.key);
    if (was && was.choice === a.choice && (was.note ?? '').trim() === note) continue;
    calls.push({ key: c.key, question: c.question, choice: a.choice, ...(note ? { note } : {}) });
  }
  return { calls };
}

/** Notes typed on a call with no answer: they can not be sent (the verdicts file has no note-only row), and the page says so. */
export function noteOnly(page: NightPage, draft: NightDraft): number {
  return allCalls(page).filter((c) => { const a = draft[c.key]; return !!a && !a.choice && a.note.trim() !== ''; }).length;
}

/** The submitted answers that CHANGE an already-recorded choice (a note-only edit does not count). */
export function overwrites(page: NightPage, body: NightVerdictsSubmit): { verdict: NightVerdict; was: NightChoice }[] {
  const recorded = recordedOf(page);
  return body.calls.flatMap((v) => {
    const was = recorded.get(v.key);
    return was && was.choice !== v.choice ? [{ verdict: v, was: was.choice }] : [];
  });
}

/** "answered" for a set of calls, counting the draft (saved or not). */
export function answered(calls: readonly NightCall[], draft: NightDraft): number {
  return calls.filter((c) => !!draft[c.key]?.choice).length;
}
