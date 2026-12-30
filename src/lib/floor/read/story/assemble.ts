/**
 * Pure: the drafts of all sources as the board shows them: acts in play order, places and storylines, needs resolved,
 * and the one list of problems with who is stuck by it.
 */
import type { FloorStory, StoryLine, StoryPlace, StoryProblem, StoryQuest } from '@/lib/floor/model/story';
import type { Board, Draft, Ref } from './draft';
import type { ActName } from './mainStory';
import { orderActs, type ActOrder } from './actOrder';
import { judge, type Node } from './problems';
import { actTitle, nameKey } from './words';

export type Assembled = Pick<FloorStory, 'acts' | 'places' | 'lines' | 'quests' | 'problems' | 'notRecorded'>;

function actsOf(recorded: readonly ActName[], drafts: readonly Draft[]): ActOrder & { of: (name: string | undefined) => string | null } {
  const plan = recorded.map((a) => ({ ...a })), named: ActName[] = [], byName = new Map<string, string>();
  for (const a of plan) for (const n of [a.title, a.id]) byName.set(nameKey(n), a.id);
  for (const d of drafts) {
    if (!d.act || byName.has(nameKey(d.act))) continue;
    const title = actTitle(d.act);
    // "act-1" and "Act 1" are one act also when no act plan names it.
    const id = byName.get(nameKey(title)) ?? nameKey(d.act);
    if (![...plan, ...named].some((a) => a.id === id)) named.push({ id, title });
    byName.set(nameKey(d.act), id);
    byName.set(nameKey(title), id);
  }
  return { ...orderActs(plan, named), of: (name) => (name ? byName.get(nameKey(name)) ?? null : null) };
}

function rowsOf(drafts: readonly Draft[]): { places: StoryPlace[]; lines: StoryLine[]; at: (d: Draft) => { place: string | null; line: string | null } } {
  const places = new Map<string, StoryPlace>(), lines = new Map<string, StoryLine>();
  const at = (d: Draft) => {
    if (d.kind === 'main') return { place: null, line: null };
    let place: string | null = null;
    if (d.place) {
      place = nameKey(d.place) || d.place;
      if (!places.has(place)) places.set(place, { id: place, name: d.place });
    }
    if (!d.line) return { place, line: null };
    // A storyline is a row inside a place: the same one in another place is another row.
    const line = `${place ?? ''}/${nameKey(d.line) || d.line}`;
    if (!lines.has(line)) lines.set(line, { id: line, name: d.line, place });
    return { place, line };
  };
  for (const d of drafts) at(d);
  return { places: [...places.values()], lines: [...lines.values()], at };
}

/** What a draft states that the board shows as it is. */
function stated(d: Draft) {
  const out: Partial<Draft> = { ...d };
  for (const k of ['rows', 'from', 'needs', 'after', 'act', 'place', 'line'] as const) delete out[k];
  return out as Omit<Draft, 'rows' | 'from' | 'needs' | 'after' | 'act' | 'place' | 'line'>;
}

export function assemble(board: Board, recorded: readonly ActName[], checks: readonly StoryProblem[]): Assembled {
  const drafts = [...board.drafts].sort((a, b) => Number(b.kind === 'main') - Number(a.kind === 'main'));
  const { acts, later, unknown, of } = actsOf(recorded, drafts);
  const { places, lines, at } = rowsOf(drafts);
  const order = new Map(acts.map((a, i) => [a.id, i]));
  const resolve = (refs: readonly Ref[] | undefined) => {
    const found = new Set<string>(), lost: { ref: string; name: string | null }[] = [];
    for (const r of refs ?? []) {
      const d = board.find(r.key);
      if (d) found.add(d.id);
      else if (!r.notQuest) lost.push({ ref: r.key.replace(/^\u0000/, ''), name: r.name });
    }
    return { found: [...found], lost };
  };
  const linked = drafts.map((d) => {
    const needs = resolve(d.needs), after = resolve(d.after);
    return { d, needs: needs.found, after: after.found.filter((x) => !needs.found.includes(x)), lost: [...needs.lost, ...after.lost] };
  });
  const nodes: Node[] = linked.map(({ d, needs, after, lost }) => ({ id: d.id, title: d.title, act: order.get(of(d.act) ?? '') ?? null, needs, after, lost }));
  const { problems, stuck } = judge(nodes, (a, b) => later(acts[a].id, acts[b].id));
  const quests = linked.map(({ d, needs, after }): StoryQuest => {
    const s = stuck.get(d.id);
    return { ...stated(d), act: of(d.act), ...at(d), needs, after, ...(s ? { stuck: s } : {}) };
  });
  const lacks = (f: (q: StoryQuest, i: number) => boolean) => quests.filter(f).length;
  return {
    acts, places, lines, quests, problems: [...problems, ...checks],
    notRecorded: {
      act: lacks((q) => q.act === null), place: lacks((q) => q.kind === 'quest' && q.place === null),
      line: lacks((q) => q.kind === 'quest' && q.line === null), needs: lacks((q, i) => q.kind === 'quest' && linked[i].d.needs === undefined && linked[i].d.after === undefined),
      order: unknown,
    },
  };
}
