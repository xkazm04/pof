/** The links of a story, both ways: what a quest needs, what it opens, and all that depends on it. Pure, client-safe. */
import type { StoryQuest } from '../model/story';

export interface StoryLinks {
  by: ReadonlyMap<string, StoryQuest>;
  /** The quests that name this one in `needs` or `after`, in board order. */
  opens: (id: string) => readonly string[];
  /** Every later quest that depends on it, directly or further on; never itself, also inside a loop. */
  later: (id: string) => ReadonlySet<string>;
}

export function storyLinks(quests: readonly StoryQuest[]): StoryLinks {
  const by = new Map(quests.map((q) => [q.id, q]));
  const out = new Map<string, string[]>();
  for (const q of quests) for (const n of new Set([...q.needs, ...q.after])) if (n !== q.id && by.has(n)) out.set(n, [...(out.get(n) ?? []), q.id]);
  const opens = (id: string) => out.get(id) ?? [];
  const later = (id: string) => {
    const seen = new Set<string>(), todo = [...opens(id)];
    for (let x = todo.pop(); x !== undefined; x = todo.pop()) if (!seen.has(x)) { seen.add(x); todo.push(...opens(x)); }
    seen.delete(id);
    return seen;
  };
  return { by, opens, later };
}
