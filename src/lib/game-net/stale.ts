import { order, type GameNet } from '@/lib/game-net/net';

export interface Stale { node: string; since: string; because: { node: string; at: string; why: string }[] }

export function stale(net: GameNet, looked: Readonly<Record<string, string>>) {
  const times = new Map(net.nodes.map((node) => [node.id, node.at]));
  const unknown = new Set<string>();
  const findings = new Map<string, Stale>();
  for (const edge of net.edges) {
    if (['speaks-of', 'governed-by', 'uses-file'].includes(edge.how)) continue;
    const from = times.get(edge.from), at = times.get(edge.to);
    if (!from || !at || !Number.isFinite(Date.parse(from)) || !Number.isFinite(Date.parse(at))) {
      unknown.add(edge.from);
      continue;
    }
    if (Date.parse(at) <= Math.max(Date.parse(from), Date.parse(looked[edge.from] ?? '') || -Infinity)) continue;
    const entry = findings.get(edge.from) ?? { node: edge.from, since: at, because: [] };
    if (Date.parse(at) < Date.parse(entry.since)) entry.since = at;
    entry.because.push({ node: edge.to, at, why: edge.why });
    findings.set(edge.from, entry);
  }
  return { stale: [...findings.values()].sort((a, b) => Date.parse(a.since) - Date.parse(b.since) || order(a.node, b.node)), notKnown: unknown.size };
}
