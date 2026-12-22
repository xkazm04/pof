/**
 * The quest map's graph, layout and edge geometry (prototype `atlas.js` `graph`, `short`, `relation`; `surface.js`
 * `plan`, `drawLines`). Pure.
 *
 * Edges are only the sourced ones the record carries (no edge or order is inferred from a node's position in a list);
 * a node of another map that an edge names is pulled in as an external stop. Layout: the prototype placed the RTAI
 * acts by hand (Q0 S10); here every map gets the same rule, so a new act needs no code: the linked nodes in edge
 * order stand in columns, one step after what leads to them; a longer chain wraps into rows of seven, each reading back
 * from where the last one ended. A map without edges is not a graph: `QuestMapBoard` lists it in recorded order.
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
  /** Links that lead back to a node before them (a dropped contract is offered again): read as a return, not a cause. */
  back: ReadonlySet<QEdge>;
  /** The record is a drawn plan that says nothing about what is built: no node carries a state. */
  design: boolean;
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
    back: backLinks(d.edges, nodes.map((n) => n.id)), design: d.edges.length > 0 && d.nodes.every((n) => n.state === 'unknown'),
    at: (id) => nodes.find((x) => x.id === id),
    incoming: (id) => d.edges.filter((x) => x.to === id),
    outgoing: (id) => d.edges.filter((x) => x.from === id),
  };
}

/** A node's title in three parts: the stage it is ("Stage 2"), its name, and what the title adds after a dash. */
export function titleParts(n: QNode | undefined): { stage?: string; name: string; rest?: string } {
  if (!n) return { name: '' };
  if (n.kind === 'unlock') return { name: human(n.title.split(':').pop() ?? n.title) };
  const full = n.title.replace(/^Quest \d+: /, '');
  const stage = /^(Stage \d+) - /.exec(full)?.[1];
  const [name, ...rest] = full.replace(/^Stage \d+ - /, '').split(' - ');
  const loud = name === name.toUpperCase() && /[A-Z]{3}/.test(name);
  return { ...(stage ? { stage } : {}), name: loud ? name.charAt(0) + name.slice(1).toLowerCase() : name, ...(rest.length ? { rest: rest.join(' - ') } : {}) };
}

/** A node's short name for a stop (the prototype's `short`). */
export const shortTitle = (n: QNode | undefined): string => titleParts(n).name;

/** What a link says, read from one end: `out` from the node it leaves, else from the node it reaches. */
export function relation(a: QEdge, out: boolean, back = false): string {
  if (back) return out ? 'Leads back to' : 'Offered again after';
  if (a.proposed) return out ? 'Planned to lead to' : 'Planned to follow';
  return ({ requires: ['Leads to', 'Comes after'], branch: ['Can end in', 'Can follow from'], unlocks: ['Unlocks', 'Unlocked by'], parallel: ['Beside', 'Beside'] } as const)[a.type][out ? 0 : 1];
}

const human = (k: string) => { const w = k.replace(/[_-]+/g, ' ').trim(); return w.charAt(0).toUpperCase() + w.slice(1); };

export interface Layout { cols: number; rows: number; pos: Map<string, [number, number]>; /** A long chain folded into rows. */ wrapped?: boolean }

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

/** The links that close a circle, walking the graph from its first node. */
function backLinks(edges: readonly QEdge[], ids: readonly string[]): Set<QEdge> {
  const open = new Set<string>(), seen = new Set<string>();
  const back = new Set<QEdge>();
  const visit = (id: string) => {
    open.add(id);
    for (const e of edges) {
      if (e.from !== id || !ids.includes(e.to)) continue;
      if (open.has(e.to)) back.add(e); else if (!seen.has(e.to)) visit(e.to);
    }
    open.delete(id); seen.add(id);
  };
  for (const id of ids) if (!seen.has(id)) visit(id);
  return back;
}

/** Longest-path layers: how many steps lead to each node; a link back to an earlier step does not count. */
function depths(g: QGraph, ids: string[]): Map<string, number> {
  const depth = new Map<string, number>();
  const back = backLinks(g.edges, ids);
  const at = (id: string): number => {
    const known = depth.get(id);
    if (known !== undefined) return known;
    const d = Math.max(-1, ...g.edges.filter((e) => e.to === id && !back.has(e) && ids.includes(e.from)).map((e) => at(e.from))) + 1;
    depth.set(id, d);
    return d;
  };
  ids.forEach(at);
  return depth;
}

/**
 * A branching map as columns: a node stands one column after the last thing that leads to it, so a branch fans out
 * and never reads as a chain. Null for a plain chain that is too long for one row, and for a map too tall to read.
 */
function layers(g: QGraph, ids: string[]): Layout | null {
  const depth = depths(g, ids);
  const cols = Math.max(0, ...depth.values()) + 1;
  if (!ids.length || cols > 7) return null;
  const col = (x: number) => ids.filter((id) => depth.get(id) === x);
  const rows = Math.max(...Array.from({ length: cols }, (_, x) => col(x).length));
  if (rows > 6) return null;
  const pos = new Map<string, [number, number]>();
  for (let x = cols - 1; x >= 0; x--) {
    const here = col(x);
    if (here.length === rows) { here.forEach((id, y) => pos.set(id, [x, y])); continue; }
    // A shorter column stands beside the next steps only it leads to, else in the middle.
    let from = 0;
    here.forEach((id, i) => {
      const own = g.outgoing(id).filter((e) => (depth.get(e.to) ?? 0) === x + 1 && g.incoming(e.to).every((y) => y.from === id)).map((e) => pos.get(e.to)?.[1] ?? 0);
      const want = own.length ? own.reduce((a, b) => a + b, 0) / own.length : x + 1 < cols && here.length === 1 ? (pos.get(g.outgoing(id)[0]?.to ?? '')?.[1] ?? (rows - 1) / 2) : (rows - here.length) / 2 + i;
      const y = Math.min(Math.max(want, from), rows - (here.length - i));
      pos.set(id, [x, y]);
      from = y + 1;
    });
  }
  return { cols, rows, pos };
}

export function layout(g: QGraph): Layout {
  const pos = new Map<string, [number, number]>();
  if (!g.edges.length) {
    const cols = Math.max(1, Math.min(3, g.nodes.length));
    g.nodes.forEach((n, i) => pos.set(n.id, [i % cols, Math.floor(i / cols)]));
    return { cols, rows: Math.max(1, Math.ceil(g.nodes.length / cols)), pos };
  }
  const linked = g.nodes.map((n) => n.id).filter((id) => !g.unlinked.includes(id));
  const layered = layers(g, linked);
  if (layered) return layered;
  const order = edgeOrder(g, linked);
  const cols = Math.max(1, Math.min(7, order.length));
  const rows = Math.max(1, Math.ceil(order.length / cols));
  order.forEach((id, i) => {
    const y = Math.floor(i / cols);
    const x = i % cols;
    pos.set(id, [y % 2 ? cols - 1 - x : x, y]);
  });
  return { cols, rows, pos, ...(rows > 1 ? { wrapped: true } : {}) };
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
  const bw = mode === 'index' ? 34 : Math.min(260, w / l.cols - 34);
  const bh = mode === 'index' ? 30 : Math.min(112, h / l.rows - 26);
  return { x: ((p[0] + 0.5) / l.cols) * w, y: ((p[1] + 0.5) / l.rows) * h, w: bw / 2, h: bh / 2 };
}

/** Straight runs with rounded corners through the given points. */
function corners(pts: readonly [number, number][], r = 12): string {
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]];
    const near = (p: readonly [number, number]) => { const l = Math.hypot(p[0] - b[0], p[1] - b[1]) || 1; const k = Math.min(r, l / 2) / l; return `${b[0] + (p[0] - b[0]) * k},${b[1] + (p[1] - b[1]) * k}`; };
    d += ` L${near(a)} Q${b[0]},${b[1]} ${near(c)}`;
  }
  return `${d} L${pts[pts.length - 1].join(',')}`;
}

/**
 * The road between two stops, never behind a third one: the next column by a curve; a later column by leaving the
 * stop downwards (or upwards) and running along the target's own row; an earlier column by the lane under the map.
 */
export function roadPath(p: Box, q: Box, w: number, h: number, l: Layout): string {
  const v = q.y - p.y, u = q.x - p.x, dx = Math.sign(u) || 1, dy = Math.sign(v) || 1, step = w / l.cols;
  if (Math.abs(v) > (h / l.rows) * 0.6 && Math.abs(u) < step * 0.62) {
    return `M${p.x},${p.y + dy * p.h} C${p.x},${p.y + v * 0.45} ${q.x},${q.y - v * 0.45} ${q.x},${q.y - dy * (q.h + 1)}`;
  }
  const layered = !serpentine(l);
  if (layered && u > step * 1.4) {
    const x = p.x + p.w * 0.5;
    if (Math.abs(v) > p.h + 6) return corners([[x, p.y + dy * p.h], [x, q.y], [q.x - q.w - 1, q.y]]);
    const lane = p.y + p.h + 12;
    return corners([[x, p.y + p.h], [x, lane], [q.x - q.w * 0.5, lane], [q.x - q.w * 0.5, q.y + q.h + 1]]);
  }
  if (layered && u < 0) {
    const side = p.x + p.w + 9, lane = h - 7, x = q.x - q.w * 0.6;
    return corners([[p.x + p.w, p.y], [side, p.y], [side, lane], [x, lane], [x, q.y + q.h + 1]]);
  }
  const x1 = p.x + dx * p.w, x2 = q.x - dx * (q.w + 1), mid = (x1 + x2) / 2;
  return `M${x1},${p.y} C${mid},${p.y} ${mid},${q.y} ${x2},${q.y}`;
}

/** Rows that read back and forth (a long chain): its second row starts at the right. */
const serpentine = (l: Layout): boolean => !!l.wrapped;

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
