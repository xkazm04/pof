/**
 * Pure: the order of a story's acts, only as far as somebody stated it: the recorded act plan, else a number in the
 * names ("Act 2", "Chapter IV"). The order in which quests happen to name their acts says nothing.
 */
import { numbered } from './words';

interface Act { id: string; title: string }

export interface ActOrder {
  /** The acts as the board shows them. */
  acts: Act[];
  /** `a` is played after `b`, and somebody said so. */
  later: (a: string, b: string) => boolean;
  /** How many acts have no known place among the others. */
  unknown: number;
}

const byWord = <T extends { word: string }>(xs: readonly T[]): Map<string, T[]> => {
  const m = new Map<string, T[]>();
  for (const x of xs) m.set(x.word, [...(m.get(x.word) ?? []), x]);
  return m;
};

/** `named`: the acts quests name that the plan does not have, in the order they were met. */
export function orderActs(plan: readonly Act[], named: readonly Act[]): ActOrder {
  const all = [...plan, ...named], place = new Map(plan.map((a, i) => [a.id, i]));
  const numbers = new Map(all.flatMap((a) => { const n = numbered(a.title) ?? numbered(a.id); return n ? [[a.id, n] as const] : []; }));
  // A plan that is not in the order of its own numbers outranks them.
  for (const [word, acts] of byWord(plan.flatMap((a) => numbers.get(a.id) ?? []))) {
    if (acts.some((a, i) => i > 0 && a.n <= acts[i - 1].n)) for (const [id, n] of numbers) if (n.word === word) numbers.delete(id);
  }

  const acts = [...plan];
  for (const a of named) {
    const n = numbers.get(a.id);
    const same = (test: (x: number) => boolean) => (x: Act) => { const m = numbers.get(x.id); return !!n && m?.word === n.word && test(m.n); };
    const next = acts.findIndex(same((x) => x > n!.n)), last = acts.findLastIndex(same((x) => x <= n!.n));
    acts.splice(next >= 0 ? next : last >= 0 ? last + 1 : acts.length, 0, a);
  }

  const later = (a: string, b: string) => {
    const i = place.get(a), j = place.get(b), n = numbers.get(a), m = numbers.get(b);
    if (i !== undefined && j !== undefined) return i > j;
    return !!n && !!m && n.word === m.word && n.n > m.n;
  };
  // The scale the others are measured on: the plan with the numbers it uses, else the numbered name used most.
  const planned = new Set(plan.flatMap((a) => numbers.get(a.id)?.word ?? []));
  const most = [...byWord([...numbers.values()]).values()].sort((x, y) => y.length - x.length)[0]?.[0].word;
  const known = (a: Act) => { const n = numbers.get(a.id); return place.has(a.id) || (!!n && (plan.length ? planned.has(n.word) : n.word === most)); };
  return { acts, later, unknown: acts.length > 1 ? acts.filter((a) => !known(a)).length : 0 };
}
