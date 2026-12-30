export const NODE_KINDS = ['record', 'decision', 'rule', 'lore', 'quest', 'act', 'character', 'achievement', 'asset', 'problem'] as const;
export type NodeKind = typeof NODE_KINDS[number];
export interface NetNode {
  id: string;
  kind: NodeKind;
  name: string;
  at?: string;
  state?: string;
  text: string;
  unreadable?: true;
}
export type EdgeHow = 'links' | 'uses-file' | 'governed-by' | 'decided-by' | 'told-in' | 'belongs-to' | 'speaks-of';
export interface NetEdge { from: string; to: string; how: EdgeHow; why: string }
export interface GameNet { nodes: NetNode[]; edges: NetEdge[]; lost: { from: string; to: string; why: string }[] }

export const order = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
export const nodeId = (id: string) => NODE_KINDS.some((kind) => id.startsWith(kind + ':')) || !id.includes('/') ? id : 'record:' + id;
export const resolveNodeId = (id: string, aliases?: ReadonlyMap<string, string>) => aliases?.get(id) ?? nodeId(id);
const wordCharacter = /[\p{L}\p{M}\p{N}_]/u;
const wordRuns = new RegExp(wordCharacter.source + '+', 'gu');
export const words = (value: string) => value.toLowerCase().match(wordRuns) ?? [];
const sentenceBreaks = new Intl.Segmenter('en', { granularity: 'sentence' });
export const sentences = (value: string) => [...sentenceBreaks.segment(value.trim())].map(({ segment }) => segment.trim());

const nameKey = (name: string) => name.trim().normalize('NFC').toLowerCase();

export function mentions(nodes: readonly NetNode[], includeShort = false) {
  const names = new Map<string, NetNode[]>();
  const byWords = new Map<string, { name: string; lead: number }[]>();
  const prefixes = new Set<string>();
  for (const node of nodes) {
    const name = nameKey(node.name);
    const tokens = words(name);
    if ((!includeShort && name.length < 5) || !tokens.length) continue;
    const named = names.get(name);
    if (named) {
      named.push(node);
      continue;
    }
    names.set(name, [node]);
    const key = tokens.join(' ');
    if (!byWords.has(key)) byWords.set(key, []);
    byWords.get(key)!.push({ name, lead: name.indexOf(tokens[0]!) });
    for (let length = 1; length < tokens.length; length++) prefixes.add(tokens.slice(0, length).join(' '));
  }
  const wordStart = new RegExp('(?<!' + wordCharacter.source + ')', 'uy');
  const wordEnd = new RegExp('(?!' + wordCharacter.source + ')', 'uy');
  return (value: string) => {
    const lower = value.normalize('NFC').toLowerCase();
    const tokens = [...lower.matchAll(wordRuns)];
    const found = new Set<NetNode>();
    for (let i = 0; i < tokens.length; i++) {
      let key = '';
      for (let j = i; j < tokens.length; j++) {
        key += (j === i ? '' : ' ') + tokens[j][0];
        for (const { name, lead } of byWords.get(key) ?? []) {
          const start = tokens[i].index - lead;
          if (start < 0 || !lower.startsWith(name, start)) continue;
          wordStart.lastIndex = start;
          wordEnd.lastIndex = start + name.length;
          if (!wordStart.test(lower) || !wordEnd.test(lower)) continue;
          for (const node of names.get(name)!) found.add(node);
        }
        if (!prefixes.has(key)) break;
      }
    }
    return [...found];
  };
}

export function buildNet(nodes: NetNode[], candidates: NetEdge[], prose?: ReadonlyMap<string, Iterable<string>>): GameNet {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const edges: NetEdge[] = [], lost: GameNet['lost'] = [];
  const pairs = new Map<string, Set<string>>();
  const unique = new Set<string>();
  const add = (edge: NetEdge) => {
    const { from, to, why } = edge;
    const key = JSON.stringify(edge);
    if (!byId.has(from) || byId.get(from)?.unreadable || unique.has(key)) return;
    unique.add(key);
    if (!byId.has(to)) {
      lost.push({ from, to, why });
      return;
    }
    edges.push(edge);
    if (!pairs.has(from)) pairs.set(from, new Set());
    pairs.get(from)!.add(to);
  };
  for (const edge of candidates) add(edge);
  const named = mentions(nodes, true);
  const nameCounts = new Map<string, number>();
  for (const node of nodes) {
    const key = nameKey(node.name);
    nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
  }
  for (const node of nodes) {
    if (!['record', 'quest', 'lore'].includes(node.kind) || node.unreadable) continue;
    const mentioned = new Set(named(node.text));
    for (const text of prose?.get(node.id) ?? []) for (const target of named(text)) mentioned.add(target);
    for (const target of mentioned) {
      const shared = (nameCounts.get(nameKey(target.name)) ?? 0) > 1;
      if (target.id === node.id || (!shared && (nameKey(target.name).length < 5 || pairs.get(node.id)?.has(target.id)))) continue;
      add({ from: node.id, to: target.id, how: 'speaks-of', why: 'Names ' + target.name + ' in its text' + (shared ? ' (shared name)' : '') });
    }
  }
  return {
    nodes: [...byId.values()].sort((a, b) => order(a.id, b.id)),
    edges: edges.sort((a, b) => order(a.from, b.from) || order(a.to, b.to) || order(a.how, b.how) || order(a.why, b.why)),
    lost: lost.sort((a, b) => order(a.from, b.from) || order(a.to, b.to) || order(a.why, b.why)),
  };
}

export interface NetNeighbor extends NetEdge { node: NetNode; href?: string }
export interface NodeAnswer {
  standsOn: NetNeighbor[];
  standsOnIt: NetNeighbor[];
  lost: GameNet['lost'];
}
