/**
 * Is a graph error of the whole ledger still there when one of its quests is left out? Answered from the quests
 * themselves where that is certain, so the story guard does not build and prove a second graph per quest when one
 * quest breaks the campaign graph. `null` = not certain: the guard builds the graph without the quest and looks.
 * `__tests__/games/gtai-quest/storyBlame.test.ts` compares the answers with that graph. Pure: no I/O.
 */

import { BASELINE_VARIABLES } from '@/lib/games/gtai-quest/campaignBaseline';
import { inferType, questNodeId, sortItems, type MergeItem } from '@/lib/games/gtai-quest/storyOrder';
import type { StoryFinding, StoryVarType } from '@/lib/story/types';

const BASELINE_NAMES: ReadonlySet<string> = new Set(BASELINE_VARIABLES.map((v) => v.name));

/** The errors this can judge. Any other error among the ledger's (a quest id used twice) ends the shortcut. */
const JUDGED: ReadonlySet<string> = new Set(['VAR_UNDECLARED', 'VAR_DOMAIN_VIOLATION', 'VAR_NO_REACHING_WRITE']);

export type StillThere = (finding: StoryFinding, subject: string) => boolean | null;

const writes = (i: MergeItem, v: string) => i.design.story.writes.some((w) => w.var === v);

/** For one ledger and the graph errors of all of it merged. The quest ids must be distinct for a `subject` asked about. */
export function blame(items: readonly MergeItem[], errors: readonly StoryFinding[]): StillThere {
  if (!errors.every((f) => JUDGED.has(f.code))) return () => null;
  const order = sortItems(items);
  const byNode = new Map(order.map((i) => [questNodeId(i.id), i]));

  // Leaving a quest out moves the others only if one of its act reads what it writes.
  const reordered = new Map<string, MergeItem[] | null>();
  const without = (subject: string): MergeItem[] => {
    let moved = reordered.get(subject);
    if (moved === undefined) {
      const own = items.find((i) => i.id === subject)!.design;
      const moves = items.some((o) => o.id !== subject && o.design.act === own.act && o.design.story.reads.some((r) => own.story.writes.some((w) => w.var === r)));
      reordered.set(subject, (moved = moves ? sortItems(items.filter((i) => i.id !== subject)) : null));
    }
    return moved ?? order.filter((i) => i.id !== subject);
  };

  const typeOf = (list: readonly MergeItem[], v: string): StoryVarType | undefined => {
    for (const i of list) for (const w of i.design.story.writes) if (w.var === v) return inferType(w.value);
    return undefined;
  };
  const oneType = new Map<string, boolean>();
  const hasOneType = (v: string) => {
    let one = oneType.get(v);
    if (one === undefined) {
      one = new Set(items.flatMap((i) => i.design.story.writes.filter((w) => w.var === v).map((w) => inferType(w.value)))).size === 1;
      oneType.set(v, one);
    }
    return one;
  };
  const writersBefore = (list: readonly MergeItem[], reader: MergeItem, v: string) =>
    list.slice(0, list.findIndex((i) => i.id === reader.id)).filter((i) => writes(i, v)).map((i) => i.id);

  return (f, subject) => {
    // An error that names the quest names a node the graph without it does not have.
    if (f.nodes.includes(questNodeId(subject))) return false;
    // The other quests use an undeclared name just as they did.
    if (f.code === 'VAR_UNDECLARED') return true;
    const v = f.variables?.[0];
    const at = byNode.get(f.nodes[0]);
    if (v === undefined || !at) return null;
    if (f.code === 'VAR_DOMAIN_VIOLATION') {
      // The same write stays outside the same declaration, unless the variable's type came from the quest left out.
      return BASELINE_NAMES.has(v) || hasOneType(v) || typeOf(without(subject), v) === typeOf(order, v) ? true : null;
    }
    // A read with no write before it stays so while no other write moved in front of it.
    const before = new Set(writersBefore(order, at, v));
    return writersBefore(without(subject), at, v).every((id) => before.has(id)) ? true : null;
  };
}
