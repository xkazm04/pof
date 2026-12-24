/**
 * The parts of a record's page the owner can point an agent at (`docs/architecture/dispatch.md`, "One part of a
 * record"): a box, a rule or a failed check of a diagram, with the name the owner sees. Client-safe and pure: the page
 * and the server read the same list from the same item, so a name is never taken from the page that asks.
 */
import type { ThoughtPartType } from '@pof-std/contracts';
import { stepSlug } from '@/lib/floor/url';
import type { GraphCheck, GraphDoc, GraphEdge, GraphNode } from '@/lib/floor/model/l2/graph';

export interface PagePart {
  type: ThoughtPartType;
  /** How the address and a thought name it. It comes from the record's own ids, not from a place in a list. */
  id: string;
  name: string;
  /** What an agent needs to find it in the stored record. */
  detail?: string;
  /** The id can end up on another part after an edit, so a thought also checks the name. */
  positional?: true;
  /** A rule: its id in the drawn diagram. */
  edge?: string;
}

/** What each type is called to a reader of a brief. */
export const PART_WORD: Readonly<Record<ThoughtPartType, string>> = {
  node: 'a box of its diagram', rule: 'a rule (a line between two boxes) of its diagram', check: 'a problem a check of its page found',
  row: 'a row of its table', block: 'a block of its page', card: 'a card of its page',
};

const cut = (t: string, max: number) => (t.length > max ? `${t.slice(0, max - 1)}\u2026` : t);
const quoted = (n: GraphNode | undefined, id: string) => (!n ? id : n.speaker ? `\u201C${n.title}\u201D` : n.title);

/** Each rule's key: the two boxes it joins; its words too when several join the same two; its turn when even those match. */
function ruleKeys(edges: readonly GraphEdge[]): { key: string; positional: boolean }[] {
  const count = (keys: readonly string[]) => keys.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map<string, number>());
  const pairs = edges.map((e) => `${e.from}>${e.to}`);
  const perPair = count(pairs);
  const worded = edges.map((e, i) => ((perPair.get(pairs[i]) ?? 0) > 1 ? `${pairs[i]}>${stepSlug(e.label ?? '')}` : pairs[i]));
  const perWorded = count(worded);
  const seen = new Map<string, number>();
  return worded.map((k) => {
    if ((perWorded.get(k) ?? 0) < 2) return { key: k, positional: false };
    const n = (seen.get(k) ?? 0) + 1;
    seen.set(k, n);
    return { key: `${k}>${n}`, positional: true };
  });
}

function graphParts(doc: GraphDoc): PagePart[] {
  const byId = new Map(doc.nodes.map((n) => [n.id, n]));
  const keys = ruleKeys(doc.edges);
  return [
    ...doc.nodes.map((n): PagePart => ({
      type: 'node', id: n.id, name: cut(`${doc.words.node} ${quoted(n, n.id)}`, 200), detail: cut(`Its id in the diagram is ${n.id}.`, 600),
    })),
    ...doc.edges.map((e, i): PagePart => {
      const written = e.condition ?? e.label;
      return {
        type: 'rule', id: keys[i].key, edge: e.id, ...(keys[i].positional ? { positional: true as const } : {}),
        name: cut(`${doc.words.edge} ${quoted(byId.get(e.from), e.from)} \u2192 ${quoted(byId.get(e.to), e.to)}${e.label ? `: ${e.label}` : ''}`, 200),
        detail: cut(`It goes from ${e.from} to ${e.to}${written ? `; its rule: ${written}` : '; no rule is written'}.`, 600),
      };
    }),
  ];
}

/** A check that found a problem, with every box it is about, so none of them hides behind "and 3 more". */
function checkParts(checks: readonly GraphCheck[], doc: GraphDoc | undefined): PagePart[] {
  return checks.filter((c) => c.tone === 'warn').map((c): PagePart => {
    const boxes = c.nodes.map((id) => { const title = doc?.nodes.find((n) => n.id === id)?.title; return title && title !== id ? `${title} (${id})` : id; });
    return { type: 'check', id: c.key, name: cut(`check \u201C${c.title}\u201D`, 200), detail: cut(`${c.text}${boxes.length ? ` It is about: ${boxes.join(', ')}.` : ''}`, 600) };
  });
}

/** Every part of a page's item that can be pointed at; none for a kind of page that has no parts yet. */
export function partsOfPage(item: unknown): PagePart[] {
  const it = item as { kind?: unknown; graph?: GraphDoc; checks?: GraphCheck[] } | null | undefined;
  if (it?.kind !== 'graph') return [];
  return [...(it.graph ? graphParts(it.graph) : []), ...checkParts(it.checks ?? [], it.graph)];
}

/** How the address spells a part, `<type>:<id>`. */
export const partValue = (p: Pick<PagePart, 'type' | 'id'>): string => `${p.type}:${p.id}`;

/** The part an address value names, when the page has it. */
export const partIn = (parts: readonly PagePart[], value: string): PagePart | undefined =>
  value ? parts.find((p) => partValue(p) === value) : undefined;
