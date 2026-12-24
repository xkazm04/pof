/**
 * The parts of a record's page the owner can point an agent at (`docs/architecture/dispatch.md`, "One part of a
 * record"): a box, a rule or a failed check of a diagram, a row of a table, a block, row or card of a production
 * sheet, with the name the owner sees. Client-safe and pure: the page
 * and the server read the same list from the same item, so a name is never taken from the page that asks.
 */
import type { ThoughtPartType } from '@pof-std/contracts';
import { stepSlug } from '@/lib/floor/url';
import type { GraphCheck, GraphDoc, GraphEdge, GraphNode } from '@/lib/floor/model/l2/graph';
import type { Block } from '@/lib/floor/model/l2/pipelineBlocks';
import type { Sheet } from '@/lib/floor/model/l2/tableSheets';
import { keyed } from './partKeys';
import { blockAreas, rowsOf } from './partsBlocks';
import { sheetRows } from './partsSheets';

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

const said = (type: 'row' | 'card' | 'block', key: string, of?: string) => cut(`${type} \u201C${key.replace(/\s+/g, ' ')}\u201D${of ? ` of ${of}` : ''}`, 200);
/** A row's stored fields in words, for the agent that has to find it. */
const fields = (v: unknown): string => (typeof v === 'string' ? v : Object.entries(v as Record<string, unknown>)
  .flatMap(([k, x]) => (x === undefined || x === null || typeof x === 'object' ? [] : [`${k}: ${String(x)}`])).join('; '));

function tableParts(sheet: Sheet): PagePart[] {
  return sheetRows(sheet).flatMap(({ area, title, type, rows }) => {
    const keys = keyed(area, rows.map((r) => r.key));
    return rows.map((r, i): PagePart => ({ type, ...keys[i], name: said(type, r.key, title), detail: cut(`In \u201C${title}\u201D. ${fields(r.detail)}`, 600) }));
  });
}

function sheetParts(blocks: readonly Block[], scope: string, where: string): PagePart[] {
  const areas = blockAreas(blocks, scope);
  return blocks.flatMap((b, at): PagePart[] => {
    const { type, rows } = rowsOf(b);
    const keys = keyed(areas[at].id, rows.map((r) => r.key));
    const inside = b.title ? `, block \u201C${b.title}\u201D` : '';
    return [
      ...(b.title ? [{ type: 'block' as const, ...areas[at], name: said('block', b.title), detail: `${where}. It is drawn as ${b.t}.` }] : []),
      ...rows.map((r, i): PagePart => ({ type, ...keys[i], name: said(type, r.key, b.title), detail: cut(`${where}${inside}. ${r.detail}`, 600) })),
    ];
  });
}

interface Item { kind?: unknown; graph?: GraphDoc; checks?: GraphCheck[]; sheet?: Sheet; overview?: Block[]; steps?: { name: string; blocks?: Block[] }[] }

/** Every part of a page's item that can be pointed at; none for a kind of page that has no parts yet. */
export function partsOfPage(item: unknown): PagePart[] {
  const it = item as Item | null | undefined;
  if (it?.kind === 'table') return it.sheet ? tableParts(it.sheet) : [];
  if (it?.kind === 'pipeline') {
    return [
      ...sheetParts(it.overview ?? [], 'overview', 'In the record itself'),
      ...(it.steps ?? []).flatMap((x) => sheetParts(x.blocks ?? [], stepSlug(x.name), `In the step \u201C${x.name}\u201D`)),
    ];
  }
  if (it?.kind !== 'graph') return [];
  return [...(it.graph ? graphParts(it.graph) : []), ...checkParts(it.checks ?? [], it.graph)];
}

/** How the address spells a part, `<type>:<id>`. */
export const partValue = (p: Pick<PagePart, 'type' | 'id'>): string => `${p.type}:${p.id}`;

/** The part an address value names, when the page has it. */
export const partIn = (parts: readonly PagePart[], value: string): PagePart | undefined =>
  value ? parts.find((p) => partValue(p) === value) : undefined;
