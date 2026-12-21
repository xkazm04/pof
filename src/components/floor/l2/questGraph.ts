/**
 * The quest map's graph, layout and edge geometry (prototype `atlas.js` `graph`, `short`, `relation`; `surface.js`
 * `plan`, `drawLines`). Pure.
 *
 * Edges are only the sourced ones the record carries (no edge or order is inferred from a node's position in a list);
 * a node of another map that an edge names is pulled in as an external stop. Layout: the prototype placed the RTAI
 * acts by hand (Q0 S10); here every map gets the same rule, so a new act needs no code: the linked nodes in edge
 * order (a topological order, ties kept in the record's order) wrap into rows of up to seven, each row reading back
 * from where the last one ended, so a chain stays a short walk; a map without edges is a plain grid.
 */
import type { FloorL2Item, JsonValue } from '@/lib/floor/types';

export type QuestMapItem = Extract<FloorL2Item, { kind: 'questmap' }>;
export type QNode = QuestMapItem['nodes'][number];
export type QEdge = QuestMapItem['edges'][number];

export interface QGraph {
  nodes: QNode[];
  edges: QEdge[];
  at: (id: string) => QNode | undefined;
  incoming: (id: string) => QEdge[];
  outgoing: (id: string) => QEdge[];
  /** External stops: node id -> the map (key, title) it belongs to. */
  external: Map<string, { key: string; title: string }>;
  unlinked: string[];
}

export function questGraph(d: QuestMapItem, siblings: readonly { key: string; item: QuestMapItem }[]): QGraph {
  const nodes = d.nodes.slice();
  const external = new Map<string, { key: string; title: string }>();
  for (const a of d.edges) {
    for (const id of [a.from, a.to]) {
      if (nodes.some((x) => x.id === id)) continue;
      const q = siblings.find((x) => x.key === a.external?.questmap) ?? siblings.find((x) => x.item.nodes.some((n) => n.id === id));
      const n = q?.item.nodes.find((x) => x.id === id);
      if (q && n) { nodes.push(n); external.set(id, { key: q.key, title: q.item.title }); }
    }
  }
  return {
    nodes, edges: d.edges, external, unlinked: d.unlinked ?? [],
    at: (id) => nodes.find((x) => x.id === id),
    incoming: (id) => d.edges.filter((x) => x.to === id),
    outgoing: (id) => d.edges.filter((x) => x.from === id),
  };
}

/** A node's short name for a stop (the prototype's `short`). */
export function shortTitle(n: QNode | undefined): string {
  if (!n) return '';
  if (n.kind === 'unlock') return human(n.title.split(':').pop() ?? n.title);
  return n.title.replace(/^Stage \d+ - /, '').replace(/ - .*/, '').replace(/^Quest 1: /, '');
}

export function relation(a: QEdge): string {
  return a.proposed ? 'Proposed' : ({ requires: 'Requires', branch: 'Branch', unlocks: 'Unlocks', parallel: 'Parallel' } as const)[a.type];
}

const human = (k: string) => { const w = k.replace(/[_-]+/g, ' ').trim(); return w.charAt(0).toUpperCase() + w.slice(1); };

export interface Layout { cols: number; rows: number; pos: Map<string, [number, number]> }

/** Topological order of the linked nodes; ties and cycles fall back to the record's order. */
function edgeOrder(g: QGraph, ids: string[]): string[] {
  const rank = new Map(ids.map((id, i) => [id, i]));
  const indeg = new Map(ids.map((id) => [id, 0]));
  for (const e of g.edges) if (indeg.has(e.to) && indeg.has(e.from)) indeg.set(e.to, (indeg.get(e.to) ?? 0) + 1);
  const out: string[] = [];
  const ready = ids.filter((id) => !indeg.get(id));
  const done = new Set<string>();
  while (out.length < ids.length) {
    if (!ready.length) { const next = ids.find((id) => !done.has(id)); if (!next) break; ready.push(next); }
    ready.sort((a, b) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0));
    const id = ready.shift() as string;
    if (done.has(id)) continue;
    done.add(id);
    out.push(id);
    for (const e of g.edges) {
      if (e.from !== id || !indeg.has(e.to) || done.has(e.to)) continue;
      indeg.set(e.to, (indeg.get(e.to) ?? 1) - 1);
      if (!indeg.get(e.to) && !ready.includes(e.to)) ready.push(e.to);
    }
  }
  return out;
}

export function layout(g: QGraph): Layout {
  const pos = new Map<string, [number, number]>();
  if (!g.edges.length) {
    const cols = Math.max(1, Math.min(3, g.nodes.length));
    g.nodes.forEach((n, i) => pos.set(n.id, [i % cols, Math.floor(i / cols)]));
    return { cols, rows: Math.max(1, Math.ceil(g.nodes.length / cols)), pos };
  }
  const linked = g.nodes.map((n) => n.id).filter((id) => !g.unlinked.includes(id));
  const order = edgeOrder(g, linked);
  const cols = Math.max(1, Math.min(7, order.length));
  const rows = Math.max(1, Math.ceil(order.length / cols));
  order.forEach((id, i) => {
    const y = Math.floor(i / cols);
    const x = i % cols;
    pos.set(id, [y % 2 ? cols - 1 - x : x, y]);
  });
  return { cols, rows, pos };
}

export interface Box { x: number; y: number; w: number; h: number }
export type NodeMode = 'full' | 'tight' | 'index';

/** How much a stop shows at this board size (the prototype's `tight-nodes` and `index-only`). */
export function nodeMode(w: number, h: number, l: Layout): NodeMode {
  if (w / l.cols < 119 || h / l.rows < 64) return 'index';
  if (w / l.cols < 162 || h / l.rows < 85) return 'tight';
  return 'full';
}

/** A stop's centre and half size in board pixels, matching the CSS box of `.station`. */
export function stopBox(id: string, w: number, h: number, l: Layout, mode: NodeMode): Box | null {
  const p = l.pos.get(id);
  if (!p) return null;
  const bw = mode === 'index' ? 34 : Math.min(222, w / l.cols - 30);
  const bh = mode === 'index' ? 30 : Math.min(100, h / l.rows - 29);
  return { x: ((p[0] + 0.5) / l.cols) * w, y: ((p[1] + 0.5) / l.rows) * h, w: bw / 2, h: bh / 2 };
}

/** The road between two stops: a vertical curve when they stack, else a horizontal one. */
export function roadPath(p: Box, q: Box, w: number, h: number, l: Layout): string {
  const v = q.y - p.y, u = q.x - p.x, dx = Math.sign(u) || 1, dy = Math.sign(v) || 1;
  if (Math.abs(v) > (h / l.rows) * 0.6 && Math.abs(u) < (w / l.cols) * 0.62) {
    return `M${p.x},${p.y + dy * p.h} C${p.x},${p.y + v * 0.45} ${q.x},${q.y - v * 0.45} ${q.x},${q.y - dy * (q.h + 1)}`;
  }
  const x1 = p.x + dx * p.w, x2 = q.x - dx * (q.w + 1), mid = (x1 + x2) / 2;
  return `M${x1},${p.y} C${mid},${p.y} ${mid},${q.y} ${x2},${q.y}`;
}

/** Everything upstream and downstream of a node (Trace path). */
export function reach(g: QGraph, id: string): Set<string> {
  const near = new Set([id]);
  for (const down of [true, false]) {
    const queue = [id];
    const seen = new Set([id]);
    while (queue.length) {
      const a = queue.shift() as string;
      for (const e of down ? g.outgoing(a) : g.incoming(a)) {
        const b = down ? e.to : e.from;
        if (!seen.has(b)) { seen.add(b); near.add(b); queue.push(b); }
      }
    }
  }
  return near;
}

export const nodeStr = (n: QNode, k: string): string | undefined => {
  const v: JsonValue | undefined = (n as Record<string, JsonValue>)[k];
  return typeof v === 'string' ? v : typeof v === 'number' ? String(v) : undefined;
};
