/**
 * What a graph says about itself, computed and worded plainly: can everything be reached, does anything stop without
 * being an end, is there a way back, which links state no rule. Influence links are odds, not paths, so they never
 * count as a way through. Pure.
 */
import type { GraphCheck, GraphDoc } from '@/lib/floor/model/l2/graph';
import { capital, listWords, plural } from './words';

type Shape = Pick<GraphDoc, 'nodes' | 'edges' | 'entry' | 'words' | 'missing'>;

const walk = (from: readonly string[], next: ReadonlyMap<string, readonly string[]>): Set<string> => {
  const seen = new Set(from);
  const queue = [...from];
  for (let i = 0; i < queue.length; i++) for (const n of next.get(queue[i]) ?? []) if (!seen.has(n)) { seen.add(n); queue.push(n); }
  return seen;
};

const adjacency = (g: Shape, back = false): Map<string, string[]> => {
  const m = new Map<string, string[]>();
  for (const e of g.edges) {
    if (e.kind === 'influence') continue;
    const [a, b] = back ? [e.to, e.from] : [e.from, e.to];
    m.set(a, [...(m.get(a) ?? []), b]);
  }
  return m;
};

/** Every node no walk from the entry reaches. */
export function unreachable(g: Shape): string[] {
  if (!g.entry) return [];
  const seen = walk([g.entry], adjacency(g));
  return g.nodes.filter((n) => !seen.has(n.id)).map((n) => n.id);
}

/** Nodes with no way out that no source calls an end. */
export function deadEnds(g: Shape): string[] {
  const out = adjacency(g);
  return g.nodes.filter((n) => n.role !== 'end' && !out.get(n.id)?.length).map((n) => n.id);
}

/** Nodes from which no end can be reached (empty when the graph has no end at all). */
export function trapped(g: Shape): string[] {
  const ends = g.nodes.filter((n) => n.role === 'end').map((n) => n.id);
  if (!ends.length) return [];
  const ok = walk(ends, adjacency(g, true));
  return g.nodes.filter((n) => !ok.has(n.id)).map((n) => n.id);
}

export interface CheckOptions {
  /** A loop is normal here (screens, a locomotion table): no end is not a fault. */
  loops?: boolean;
  /** Screens: every screen that is not an end must lead back to the entry. */
  wayBack?: boolean;
  /** Dialogue: nodes are named by what is said, so they are quoted and the entry is "the opening line". */
  lines?: boolean;
  /** The record has endings outside the graph: say "every step", never "everything". */
  every?: boolean;
}

export function graphChecks(g: Shape, opt: CheckOptions = {}): GraphCheck[] {
  const { node, nodes, edges } = g.words;
  const name = new Map(g.nodes.map((n) => [n.id, n.title]));
  const role = new Map(g.nodes.map((n) => [n.id, n.role]));
  const named = (ids: readonly string[]) => listWords(ids.map((id) => (opt.lines && role.get(id) !== 'end' ? `\u201C${name.get(id) ?? id}\u201D` : name.get(id) ?? id)));
  const out: GraphCheck[] = [];
  const entry = !g.entry ? undefined : opt.lines ? 'the opening line' : name.get(g.entry) ?? g.entry;

  if (!entry) out.push({ key: 'entry', tone: 'warn', title: 'No start named', text: `The source does not say which ${node} comes first.`, nodes: [] });
  else {
    const lost = unreachable(g);
    out.push(lost.length
      ? { key: 'reach', tone: 'warn', title: 'Never reached', text: `Nothing leads to ${named(lost)}, starting from ${entry}.`, nodes: lost }
      : { key: 'reach', tone: 'good', title: opt.every ? `Every ${node} can be reached` : 'Everything can be reached', text: `All ${g.nodes.length} ${nodes} can be reached from ${entry}.`, nodes: [] });
  }

  const dead = deadEnds(g);
  const ends = g.nodes.filter((n) => n.role === 'end').map((n) => n.id);
  if (dead.length) {
    out.push({ key: 'dead', tone: 'warn', title: 'Dead ends', text: `${named(dead)} ${dead.length === 1 ? 'has' : 'have'} no way out and ${dead.length === 1 ? 'is' : 'are'} not marked as an end.`, nodes: dead });
  } else {
    out.push({ key: 'dead', tone: 'good', title: 'No dead ends', text: ends.length ? `Every ${node} has a way out except the marked ${ends.length === 1 ? 'end' : 'ends'}: ${named(ends)}.` : `Every ${node} has a way out.`, nodes: [] });
  }

  if (ends.length) {
    const stuck = trapped(g).filter((id) => !dead.includes(id));
    if (stuck.length) out.push({ key: 'end', tone: 'warn', title: 'No path to an end', text: `From ${named(stuck)} no end can be reached.`, nodes: stuck });
  } else if (!opt.loops) {
    out.push({ key: 'end', tone: 'warn', title: 'No end', text: `No ${node} is marked as an end, so the source never says how it finishes.`, nodes: [] });
  }

  if (opt.wayBack && g.entry) {
    const back = walk([g.entry], adjacency(g, true));
    const oneWay = g.nodes.filter((n) => n.role !== 'end' && !back.has(n.id)).map((n) => n.id);
    out.push(oneWay.length
      ? { key: 'back', tone: 'warn', title: 'No way back', text: `${named(oneWay)} ${oneWay.length === 1 ? 'has' : 'have'} no written path back to ${entry}.`, nodes: oneWay }
      : { key: 'back', tone: 'good', title: 'Always a way back', text: `Every ${node} the player can stand on leads back to ${entry}.`, nodes: [] });
  }

  if (g.missing?.length) {
    const from = [...new Set(g.missing.map((e) => e.from))];
    const known = from.filter((id) => name.has(id));
    const n = g.missing.length;
    out.push({
      key: 'missing', tone: 'warn', title: `Missing ${nodes}`,
      text: `${plural(n, `${g.words.edge} names`, `${edges} name`)} a ${node} that is not written${known.length ? `: from ${named(known)}` : ''}. ${n === 1 ? 'It is' : 'They are'} no way out.`,
      nodes: known,
    });
  }

  // A fork needs a rule on every branch; a single way on does not.
  const degree = new Map<string, number>();
  for (const e of g.edges) if (e.kind !== 'influence') degree.set(e.from, (degree.get(e.from) ?? 0) + 1);
  const bare = g.edges.filter((e) => e.kind !== 'influence' && !e.label && (degree.get(e.from) ?? 0) > 1);
  if (bare.length) {
    out.push({ key: 'rules', tone: 'warn', title: 'Rules missing', text: `${capital(plural(bare.length, `${g.words.edge} does`, `${edges} do`))} not say when ${bare.length === 1 ? 'it is' : 'they are'} taken, although other ways are open: from ${named([...new Set(bare.map((e) => e.from))])}.`, nodes: [...new Set(bare.map((e) => e.from))] });
  }
  return out;
}
