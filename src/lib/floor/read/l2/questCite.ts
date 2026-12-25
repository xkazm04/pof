/**
 * Server-only: which act beat is which quest beat. The act beat's own note names the quest beat's id; a citation counts
 * only when it can be of one quest: one quest of that act has the id, or the note names the quest too.
 */
import type { QuestBeat, QuestPackage } from '@/lib/games/gtai-quest/types';
import { rowId } from '../derive';
import { perRead, type FloorGame } from '../game';
import type { Prod } from './questDocs';

export type ActBeat = { act: Prod['acts'][number]; index: number; id: string; beat: NonNullable<Prod['acts'][number]['beats']>[number] };

export function actBeats(game: FloorGame): ActBeat[] {
  return (game.snapshot?.production?.acts ?? []).flatMap((act) => (act.beats ?? []).map((beat, index) => ({ act, index, id: rowId.beat(act.id, index), beat })));
}

/** The ids a note names, as whole words. */
const wordsOf = (note: string): ReadonlySet<string> => new Set(note.toLowerCase().match(/[a-z0-9-]+/g) ?? []);

/** The quest beat an act beat's note names by its id (`b4-dock`), or nothing. */
export function citedBeat(docs: readonly QuestPackage[], a: ActBeat): { quest: QuestPackage; beat: QuestBeat } | undefined {
  const said = wordsOf(a.beat.note ?? '');
  if (!said.size) return undefined;
  const act = a.act.id.replace(/-/g, '');
  const fits = docs.flatMap((quest) => {
    if (quest.act.replace(/-/g, '') !== act) return [];
    const beat = quest.beats.find((b) => said.has(b.id.toLowerCase()));
    return beat ? [{ quest, beat }] : [];
  });
  const named = fits.length > 1 ? fits.filter((f) => said.has(f.quest.id.toLowerCase())) : fits;
  return named.length === 1 ? named[0] : undefined;
}

export const beatKey = (questId: string, beatId: string): string => `${questId}\u0000${beatId}`;

/** The act beats of each quest beat, worked out once a read. */
export function citations(game: FloorGame, docs: readonly QuestPackage[], acts: readonly ActBeat[]): ReadonlyMap<string, ActBeat[]> {
  return perRead(game, 'quest-citations', () => {
    const out = new Map<string, ActBeat[]>();
    for (const a of acts) {
      const c = citedBeat(docs, a);
      if (!c) continue;
      const key = beatKey(c.quest.id, c.beat.id);
      out.set(key, [...(out.get(key) ?? []), a]);
    }
    return out;
  });
}
