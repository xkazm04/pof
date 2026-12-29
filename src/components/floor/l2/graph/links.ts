/**
 * The drawn links of a graph: two states with a way each share one line with both rules on it, and a rule that takes
 * every state to the same place is said once on that place ("From any state") instead of being drawn from each. Pure.
 */
import type { GraphDoc, GraphEdge } from '@/lib/floor/model/l2/graph';

export interface LinkRow { edge: GraphEdge; toward: 'a' | 'b' }
export interface DrawnLink { id: string; a: string; b: string; rows: LinkRow[]; influence: boolean }
export interface Anywhere { labels: string[]; edges: GraphEdge[] }

export function drawnLinks(g: Pick<GraphDoc, 'nodes' | 'edges'>): { links: DrawnLink[]; any: Map<string, Anywhere> } {
  const any = new Map<string, Anywhere>();
  const said = new Set<string>();
  const live = g.nodes.filter((n) => n.role !== 'end').map((n) => n.id);
  for (const n of g.nodes) {
    const by = new Map<string, GraphEdge[]>();
    for (const e of g.edges) if (e.to === n.id && e.kind !== 'influence') by.set(e.label ?? '', [...(by.get(e.label ?? '') ?? []), e]);
    for (const [label, edges] of by) {
      const from = new Set(edges.map((e) => e.from));
      if (from.size < 3 || !label || !live.every((id) => id === n.id || from.has(id))) continue;
      const rules = any.get(n.id) ?? { labels: [], edges: [] };
      rules.labels.push(label);
      rules.edges.push(...edges);
      any.set(n.id, rules);
      for (const e of edges) said.add(e.id);
    }
  }
  const links = new Map<string, DrawnLink>();
  for (const e of g.edges) {
    if (said.has(e.id) || e.from === e.to) continue;
    const influence = e.kind === 'influence';
    const key = `${[e.from, e.to].sort().join(' ')}${influence ? ' i' : ''}`;
    const have = links.get(key);
    if (have) have.rows.push({ edge: e, toward: e.to === have.b ? 'b' : 'a' });
    else links.set(key, { id: key, a: e.from, b: e.to, rows: [{ edge: e, toward: 'b' }], influence });
  }
  return { links: [...links.values()], any };
}

/** True when the graph is one line of steps in bands: drawn as acts side by side. */
export function isBanded(g: Pick<GraphDoc, 'nodes' | 'edges'>): boolean {
  const out = new Map<string, number>(); const into = new Map<string, number>();
  for (const e of g.edges) { out.set(e.from, (out.get(e.from) ?? 0) + 1); into.set(e.to, (into.get(e.to) ?? 0) + 1); }
  return g.nodes.length > 8 && g.nodes.filter((n) => n.group).length >= g.nodes.length - 1 && g.nodes.every((n) => (out.get(n.id) ?? 0) <= 1 && (into.get(n.id) ?? 0) <= 1);
}
