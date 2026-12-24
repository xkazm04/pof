/**
 * The quests of a game while the sources are read: each source adds drafts, and a quest named by two of them is one.
 * The first source that states a fact keeps it; a state nobody knows gives way to one somebody does.
 */
import type { StoryQuest } from '@/lib/floor/model/story';

/** A quest another one needs, as its source named it. */
export interface Ref {
  /** The board id it names. */
  key: string;
  /** What to call it when nothing has that id; `null` when only code could name it. */
  name: string | null;
  /** It names something that is recorded and is no quest: not a need of the board. */
  notQuest?: boolean;
}

export type Draft = Omit<StoryQuest, 'needs' | 'after' | 'act' | 'place' | 'line' | 'stuck'> & {
  /** Names as written; `assemble` turns them into the board's acts, places and storylines. */
  act?: string; place?: string; line?: string;
  /** `undefined`: no source says anything about what comes before. */
  needs?: Ref[]; after?: Ref[];
  /** The rows (`<room>\0<row id>`) a thought may name it by. */
  rows: string[];
  /** Which source added it: only different sources are merged. */
  from: 'records' | 'files' | 'catalog' | 'acts' | 'arc' | 'import';
};

export const rowKey = (room: string, id: string): string => `${room}\u0000${id}`;

export interface Board {
  drafts: Draft[];
  add: (d: Draft) => Draft;
  /** By id, then by the same id in other capitals. */
  find: (id: string) => Draft | undefined;
  /** The quests are read; `main` scenes are not counted as quests of the game. */
  hasQuests: () => boolean;
}

export function createBoard(): Board {
  const drafts: Draft[] = [], exact = new Map<string, Draft>(), loose = new Map<string, Draft>();
  const find = (id: string) => exact.get(id) ?? loose.get(id.toLowerCase());
  const add = (d: Draft): Draft => {
    const had = find(d.id);
    if (had && had.from !== d.from) return merge(had, d);
    while (exact.has(d.id)) d.id = `${d.id}~`;
    drafts.push(d);
    exact.set(d.id, d);
    if (!loose.has(d.id.toLowerCase())) loose.set(d.id.toLowerCase(), d);
    return d;
  };
  return { drafts, add, find, hasQuests: () => drafts.some((d) => d.kind === 'quest') };
}

function merge(into: Draft, more: Draft): Draft {
  if (into.state === 'unknown' && more.state !== 'unknown') { into.state = more.state; into.why = more.why; }
  for (const k of ['act', 'place', 'line', 'needs', 'after', 'summary', 'steps', 'why', 'choice', 'page', 'tell', 'you'] as const) {
    if (into[k] === undefined && more[k] !== undefined) Object.assign(into, { [k]: more[k] });
  }
  into.rows.push(...more.rows);
  return into;
}
