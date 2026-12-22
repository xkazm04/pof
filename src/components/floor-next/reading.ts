/**
 * What the night plan says, derived from the read model by stated rules; nothing is written by hand and nothing is
 * scored. Three questions light the same building, and the headline is the answer to the one that is asked.
 */
import type { Docket, Entry } from '@/components/floor/hall/docket';
import { queueOf } from '@/components/floor/hall/docket';
import type { PlanModel } from '@/components/floor/plan/model';
import type { RoomSummary } from '@/components/floor/plan/summary';

export type Question = 'stand' | 'you' | 'wrong';
export const QUESTIONS: readonly { id: Question; label: string }[] = [
  { id: 'stand', label: 'How far is it?' },
  { id: 'you', label: 'What waits for me?' },
  { id: 'wrong', label: 'What is wrong?' },
];

/** A headline: words, and the one name in it that a thread ties to its room. */
export interface Answer { before: string; name: string; after: string; room?: string }
export interface Batch { bucket: string; label: string; entries: Entry[]; rooms: string[] }

/** Short room names for the plan: the part before a bracket. */
export const nameOf = (s: Pick<RoomSummary, 'label'>) => s.label.replace(/\s*\(.*?\)/g, '').trim();
export const partsOf = (s: RoomSummary) => (s.progress ? s.progress.done + s.progress.partial + s.progress.todo + (s.progress.unknown ?? 0) : 0);
export const shareOf = (s: RoomSummary) => (partsOf(s) ? (s.progress?.done ?? 0) / partsOf(s) : 0);
/** Half credit for work that exists but is not finished: only for how bright a room is, never said as a number. */
export const glowOf = (s: RoomSummary) => (partsOf(s) ? ((s.progress?.done ?? 0) + 0.35 * (s.progress?.partial ?? 0)) / partsOf(s) : 0);
export const wrongOf = (s: RoomSummary) => s.tech?.missed ?? s.blocked;

const list = (n: string[]) => (n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`);

const BATCH: Readonly<Record<string, [string, string]>> = {
  'Conflicting answers': ['conflicting answer', 'conflicting answers'], 'Stale judge reviews': ['old review to renew', 'old reviews to renew'],
  'Checks to review': ['failed check', 'failed checks'], 'New rounds': ['new round to judge', 'new rounds to judge'],
  'Choose an option': ['option to choose', 'options to choose'], Uncast: ['voice to cast', 'voices to cast'], 'TEMP voices': ['voice to cast', 'voices to cast'],
  'Open question': ['open question', 'open questions'], 'Drafts to confirm': ['draft to confirm', 'drafts to confirm'],
  'Depends on a decision': ['waits on another decision', 'wait on another decision'],
};

export function roomsOf(d: Docket, e: Entry): string[] {
  return e.rooms.length ? e.rooms : e.linkedId ? d.byId.get(e.linkedId)?.rooms ?? [] : [];
}

/** The owner's queue by the kind of answer it needs, in the Hall's own order. */
export function batches(d: Docket): Batch[] {
  const by = new Map<string, Entry[]>();
  for (const e of queueOf(d, new Set())) by.set(e.bucket, [...(by.get(e.bucket) ?? []), e]);
  return [...by].map(([bucket, entries]) => ({
    bucket, entries, label: BATCH[bucket]?.[entries.length === 1 ? 0 : 1] ?? bucket.toLowerCase(),
    rooms: [...new Set(entries.flatMap((e) => roomsOf(d, e)))],
  }));
}

export function waitingByRoom(d: Docket): Map<string, Entry[]> {
  const m = new Map<string, Entry[]>();
  for (const e of queueOf(d, new Set())) for (const r of roomsOf(d, e)) m.set(r, [...(m.get(r) ?? []), e]);
  return m;
}

export function answer(q: Question, m: PlanModel, d: Docket | null): Answer {
  const rooms = m.sums.filter((s) => s.progress && partsOf(s) > 0 && !s.shared);
  if (q === 'you') {
    if (!d) return { before: 'Reading what waits for you', name: '', after: '' };
    const queue = queueOf(d, new Set()), first = queue[0];
    if (!first) return { before: 'Nothing waits for you', name: '', after: '' };
    const n = queue.length;
    return { before: `${n} ${n === 1 ? 'thing waits' : 'things wait'} for you, first `, name: first.name, after: '', room: roomsOf(d, first)[0] };
  }
  if (q === 'wrong') {
    const missed = m.sums.filter((s) => s.tech?.missed).sort((a, b) => (b.tech?.missed ?? 0) - (a.tech?.missed ?? 0))[0];
    if (missed?.tech) return { before: '', name: nameOf(missed), after: ` misses ${missed.tech.missed} of its ${missed.tech.met + missed.tech.missed} targets`, room: missed.id };
    const bad = m.sums.filter((s) => s.blocked > 0 && s.steps?.length).sort((a, b) => b.blocked / b.steps!.length - a.blocked / a.steps!.length || b.size - a.size);
    if (bad[0]) return { before: `${bad.length} rooms have steps that did not pass, worst `, name: nameOf(bad[0]), after: '', room: bad[0].id };
    return { before: 'No check has failed', name: '', after: '' };
  }
  const common = m.sums.filter((s) => s.shared).length;
  if (common > m.sums.length / 2) return { before: `${common} of ${m.sums.length} rooms show the common catalogs, not this game\u2019s own work`, name: '', after: '' };
  const finished = rooms.filter((s) => shareOf(s) === 1);
  // The largest room that is less than half finished, among those whose every part has been looked at.
  const behind = rooms.filter((s) => shareOf(s) < 0.5 && !s.progress?.unknown).sort((a, b) => (b.value ?? 0) - (a.value ?? 0))[0];
  const lead = finished.length === 0 ? 'No room is finished yet. ' : finished.length <= 3 ? `${list(finished.map(nameOf))} ${finished.length === 1 ? 'is' : 'are'} finished. ` : `${finished.length} rooms are finished. `;
  if (!finished.length) {
    const best = [...rooms].sort((a, b) => shareOf(b) - shareOf(a) || b.size - a.size)[0];
    if (best && shareOf(best) > 0) return { before: lead, name: nameOf(best), after: ` is furthest, ${best.progress!.done} of ${partsOf(best)}${best.steps ? ' steps' : ''}`, room: best.id };
  }
  return behind ? { before: lead, name: nameOf(behind), after: ` is at ${behind.progress!.done} of ${partsOf(behind)}`, room: behind.id } : { before: lead, name: '', after: '' };
}
