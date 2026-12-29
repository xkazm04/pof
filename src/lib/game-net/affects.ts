import type { GameNet, NetEdge } from '@/lib/game-net/net';

export interface Affected { node: string; steps: number; way: Omit<NetEdge, 'from'>[]; sure: boolean }

export function affects(net: GameNet, start: readonly string[], opts: { depth?: number; most?: number } = {}) {
  const { depth = 3, most = 200 } = opts;
  const ids = new Set(net.nodes.map((node) => node.id));
  const roots = [...new Set(start)].sort();
  const unknown = roots.filter((id) => !ids.has(id));
  const incoming = new Map<string, NetEdge[]>();
  for (const edge of net.edges) {
    if (!incoming.has(edge.to)) incoming.set(edge.to, []);
    incoming.get(edge.to)!.push(edge);
  }
  const seen = new Set(roots);
  let layer: Affected[] = roots.filter((id) => ids.has(id)).map((node) => ({ node, steps: 0, way: [], sure: true }));
  const result = new Map<string, Affected>();
  for (let steps = 1; steps <= depth && layer.length; steps++) {
    const next: Affected[] = [];
    const reached = new Set<string>();
    const reachedSure = new Set<string>();
    for (const parent of layer) {
      for (const { from, to, how, why } of incoming.get(parent.node) ?? []) {
        if (seen.has(from)) continue;
        const path = { node: from, steps, way: [{ to, how, why }, ...parent.way], sure: parent.sure && how !== 'speaks-of' };
        const old = result.get(from);
        if (!old || (old.steps === steps && !old.sure && path.sure)) result.set(from, path);
        if (how === 'governed-by') continue;
        // Preserve the first path as well as the first sure path. A later hint can tie them.
        if (!reached.has(from) || (path.sure && !reachedSure.has(from))) next.push(path);
        if (path.sure) reachedSure.add(from);
        reached.add(from);
      }
    }
    for (const id of reached) seen.add(id);
    layer = next;
  }
  return { affected: [...result.values()].slice(0, most), more: Math.max(0, result.size - most), unknown };
}
