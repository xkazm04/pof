/** What the prototypes say, derived from the read model by stated rules; nothing is written by hand and nothing is scored. */
import type { Docket, Entry } from '@/components/floor/hall/docket';
import { queueOf } from '@/components/floor/hall/docket';
import { stepLook, type RoomSummary } from '@/components/floor/plan/summary';
import type { Game } from './useGame';

export interface Batch { bucket: string; label: string; entries: Entry[]; rooms: string[] }

/** A room's short name: the part before a bracket. */
export const nameOf = (s: Pick<RoomSummary, 'label'>) => s.label.replace(/\s*\(.*?\)/g, '').trim();
export const partsOf = (s: RoomSummary) => (s.progress ? s.progress.done + s.progress.partial + s.progress.todo + (s.progress.unknown ?? 0) : 0);
export const shareOf = (s: RoomSummary) => (partsOf(s) ? (s.progress?.done ?? 0) / partsOf(s) : 0);
export const wrongOf = (s: RoomSummary) => s.tech?.missed ?? s.blocked;

export const list = (n: string[]) => (n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`);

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

/** `bad` = work that exists and did not pass; `miss` = a target that is not met. */
export type Lamp = 'done' | 'part' | 'todo' | 'unknown' | 'bad' | 'miss';
export interface Cell { lamp: Lamp; name?: string; image?: string }
const RANK = { done: 0, partial: 1, todo: 2 } as const, LAMP = { done: 'done', partial: 'part', todo: 'todo' } as const;

/** Every counted part of a room, finished first; a pipeline room keeps its steps in their own order. */
export function cellsOf(g: Game, s: RoomSummary): Cell[] {
  if (s.steps?.length) return s.steps.map((x) => { const l = stepLook(x); return { name: x.step, lamp: l === 'proven' ? 'done' : l === 'blocked' ? 'bad' : l === 'todo' ? 'todo' : 'part' }; });
  const items = s.area.items ?? [];
  if (items.length && items.length === partsOf(s)) return [...items].sort((a, b) => RANK[a.state] - RANK[b.state]).map((i) => ({ lamp: LAMP[i.state], name: i.name, image: g.served(i.image) }));
  const p = s.progress;
  if (!p) return [];
  const of = (lamp: Lamp, c: number): Cell[] => Array.from({ length: c }, () => ({ lamp }));
  return [...of('done', p.done), ...of('part', p.partial), ...of(p.missed ? 'miss' : 'todo', p.todo), ...of('unknown', p.unknown ?? 0)];
}

/** Why a room has no number, in the read model's own words. */
export const stateWord = (s: RoomSummary) => (s.state === 'decision-only' ? s.sub.split(',')[0] : s.state === 'no-source' ? 'not measured' : s.state === 'proposed' ? 'proposed' : '');
/** "17 of 53", or the room's own figure when its parts are not counted. */
export function figureOf(s: RoomSummary): string {
  if (partsOf(s) > 0 && s.progress) return `${s.progress.done} of ${partsOf(s)}`;
  return s.valueText ? `${s.valueText} ${s.money ? 'on AI, all games' : s.unit.replace(/ authored$/, '')}` : stateWord(s);
}
