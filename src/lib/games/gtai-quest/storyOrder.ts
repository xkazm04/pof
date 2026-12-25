/** The order the story guard merges quests in, and the type it gives a quest's own variable. Pure: no I/O. */

import { ACT_IDS } from '@/lib/games/gtai-quest/types';
import type { ActId, QuestDesign } from '@/lib/games/gtai-quest/types';
import type { StoryVarType } from '@/lib/story/types';

export interface MergeItem {
  id: string;
  design: QuestDesign;
}

export const actIndex = (a: ActId): number => ACT_IDS.indexOf(a);

/** The graph node of a quest. */
export const questNodeId = (id: string): string => `quest.${id}`;

/**
 * Merge order: by act, then by id — except that inside one act a quest that reads a `q_` variable
 * another same-act quest writes is placed after it (a stable topological pass). A dependency cycle
 * falls back to id order, and the validator then reports the read with no reaching write.
 */
export function sortItems(items: readonly MergeItem[]): MergeItem[] {
  const byId = [...items].sort((a, b) => actIndex(a.design.act) - actIndex(b.design.act) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const out: MergeItem[] = [];
  for (const act of ACT_IDS) {
    const pending = byId.filter((i) => i.design.act === act);
    const writes = (i: MergeItem, v: string) => i.design.story.writes.some((w) => w.var === v);
    while (pending.length) {
      const ready = pending.findIndex((i) =>
        !i.design.story.reads.some((r) => !writes(i, r) && pending.some((o) => o !== i && writes(o, r))));
      out.push(pending.splice(ready === -1 ? 0 : ready, 1)[0]);
    }
  }
  return out;
}

export function inferType(value: unknown): StoryVarType {
  if (typeof value === 'boolean') return 'bool';
  if (typeof value === 'number') return Number.isInteger(value) ? 'int' : 'float';
  if (typeof value === 'string') return 'enum';
  return 'bool';
}
