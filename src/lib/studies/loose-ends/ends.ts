import { order } from '@/lib/game-net/net';
import type { StudyNode, StudyWorld } from '../world';

export const END_KINDS = ['missing', 'waiting', 'twice', 'empty', 'alone'] as const;
export type EndKind = typeof END_KINDS[number];
export interface End { kind: EndKind; node: string; name: string; says: string; others: string[]; weight: number }
export interface LooseEnds { counts: Record<EndKind, number>; ends: End[] }

function addTo<K, V>(map: Map<K, Set<V>>, key: K, value: V) {
  let values = map.get(key);
  if (!values) map.set(key, values = new Set());
  values.add(value);
}

function normalized(name: string) {
  return name.normalize('NFD').toLowerCase().replace(/\p{M}/gu, '')
    .replace(/^[^\p{L}\p{N}]*(?:the|an|a)(?=[^\p{L}\p{N}])/u, '')
    .replace(/[^\p{L}\p{N}]/gu, '');
}

const duplicateKinds = new Set(['record', 'lore', 'character', 'quest', 'act']);
const waitingStates = new Set(['open', 'asked', 'proposed', 'blocked']);
const digit = /\p{Nd}/u;
const hashBase = 31;

function duplicates(nodes: StudyNode[], neighbors: Map<string, Set<string>>) {
  const names = new Map<string, Set<string>>();
  const parent = new Map<string, string>();
  for (const node of nodes) {
    if (!duplicateKinds.has(node.kind)) continue;
    const name = normalized(node.name);
    if (!name) continue;
    parent.set(node.id, node.id);
    addTo(names, name, node.id);
  }

  function root(id: string): string {
    let top = id;
    while (parent.get(top) !== top) top = parent.get(top)!;
    while (id !== top) {
      const next = parent.get(id)!;
      parent.set(id, top);
      id = next;
    }
    return top;
  }

  // Every remaining member is either discovered once or skipped because of a counting edge.
  function connect(remaining: Set<string>) {
    const parts: string[][] = [];
    while (remaining.size) {
      const first = remaining.values().next().value!;
      remaining.delete(first);
      const part = [first];
      for (const id of part) {
        for (const other of remaining) {
          if (neighbors.get(id)?.has(other)) continue;
          remaining.delete(other);
          const top = root(other);
          parent.set(top, root(first));
          part.push(other);
        }
      }
      parts.push(part);
    }
    return parts;
  }

  const groups = new Map<string, string[][]>();
  for (const [name, ids] of names) groups.set(name, connect(new Set(ids)));

  function join(a: string, b: string) {
    for (const left of groups.get(a)!) {
      for (const right of groups.get(b)!) {
        const first = root(left[0]), second = root(right[0]);
        if (first === second) continue;
        if (left.some((id) => !neighbors.has(id) || right.some((other) => !neighbors.get(id)!.has(other)))) {
          parent.set(second, first);
        }
      }
    }
  }

  const byLength = new Map<number, { name: string; letters: string[]; hash: number; prefix: number; offset: number }[]>();
  const fullHashes = new Set<number>();
  const powers = [1];
  for (const name of groups.keys()) {
    const letters = Array.from(name);
    if (letters.length < 6) continue;
    const hash = letters.reduce((value, letter) => (Math.imul(value, hashBase) + letter.codePointAt(0)!) | 0, 0);
    fullHashes.add(hash);
    let entries = byLength.get(letters.length);
    if (!entries) byLength.set(letters.length, entries = []);
    entries.push({ name, letters, hash, prefix: 0, offset: 0 });
    while (powers.length < letters.length) powers.push(Math.imul(powers.at(-1)!, hashBase));
  }

  for (const [length, entries] of byLength) {
    for (let i = 0; i < length; i++) {
      const candidates = new Map<number, typeof entries>();
      const power = powers[length - i - 1];
      for (const entry of entries) {
        const letter = entry.letters[i];
        const code = letter.codePointAt(0)!;
        entry.offset += letter.length;
        // Removing the letter also shifts its prefix one power to the right.
        const deleted = (entry.hash - Math.imul(Math.imul(entry.prefix, hashBase - 1) + code, power)) | 0;
        entry.prefix = (Math.imul(entry.prefix, hashBase) + code) | 0;
        if (digit.test(letter)) continue;
        if (byLength.has(length - 1) && fullHashes.has(deleted) && letter !== entry.letters[i - 1]) {
          const shorter = entry.name.slice(0, entry.offset - letter.length) + entry.name.slice(entry.offset);
          if (groups.has(shorter)) join(entry.name, shorter);
        }
        let bucket = candidates.get(deleted);
        if (!bucket) candidates.set(deleted, bucket = []);
        bucket.push(entry);
      }
      for (const bucket of candidates.values()) {
        if (bucket.length < 2) continue;
        // Fingerprints only nominate matches. Compare exact deletion strings to resolve collisions.
        const exact = new Map<string, string[]>();
        for (const { name, letters, offset } of bucket) {
          const deleted = name.slice(0, offset - letters[i].length) + name.slice(offset);
          let matches = exact.get(deleted);
          if (!matches) exact.set(deleted, matches = []);
          matches.push(name);
        }
        for (const matches of exact.values()) {
          if (matches.length < 2) continue;
          const remaining = new Set<string>();
          for (const name of matches) for (const id of names.get(name)!) remaining.add(id);
          connect(remaining);
        }
      }
    }
  }

  const alike = new Map<string, Set<string>>();
  for (const id of parent.keys()) addTo(alike, root(id), id);
  return [...alike.values()].filter((group) => group.size > 1);
}

export function looseEnds(world: StudyWorld): LooseEnds {
  const allNodes = new Map(world.nodes.map((node) => [node.id, node]));
  const unreadable = new Set(world.records.filter((record) => record.unreadable).map((record) => record.node));
  const nodes = world.nodes.filter((node) => !node.unreadable && !unreadable.has(node.id));
  const position = new Map(nodes.map((node, i) => [node.id, i]));
  const incoming = new Map<string, Set<string>>();
  const neighbors = new Map<string, Set<string>>();
  for (const { from, to, how } of world.edges) {
    if (how === 'speaks-of' || how === 'governed-by' || !position.has(from) || !position.has(to)) continue;
    addTo(incoming, to, from);
    addTo(neighbors, from, to);
    addTo(neighbors, to, from);
  }

  const counts: LooseEnds['counts'] = { missing: 0, waiting: 0, twice: 0, empty: 0, alone: 0 };
  const ends: End[] = [];
  function add(kind: EndKind, node: string, name: string, related: Iterable<string>, weight?: number) {
    const others = [...related].sort((a, b) => position.get(a)! - position.get(b)!);
    const named = [name, ...others.slice(0, 2).map((id) => allNodes.get(id)!.name)];
    const more = others.length - 2;
    const listed = named.map((label) => `“${label}”`).join(', ') + (more > 0 ? ` and ${more} more` : '');
    const says = {
      missing: `Missing target and the entries that name it include ${listed}.`,
      waiting: `Pending decision and its dependents include ${listed}.`,
      twice: `Possible duplicates include ${listed}.`,
      empty: `Blank record and its dependents include ${listed}.`,
      alone: `No counting edge reaches or leaves ${listed}.`,
    }[kind];
    counts[kind]++;
    ends.push({ kind, node, name, says, others, weight: weight ?? others.length });
  }

  const missing = new Map<string, Set<string>>();
  for (const { from, to } of world.lost) {
    if (position.has(from) && !allNodes.has(to)) addTo(missing, to, from);
  }
  for (const [id, sources] of missing) add('missing', id, id.split(/[/:]/).at(-1)!, sources);

  for (const node of nodes) {
    const sources = incoming.get(node.id);
    if (node.kind === 'decision' && waitingStates.has(node.state ?? '') && sources) {
      add('waiting', node.id, node.name, sources);
    }
  }

  for (const group of duplicates(nodes, neighbors)) {
    const [first, ...others] = group;
    add('twice', first, allNodes.get(first)!.name, others, group.size);
  }

  const collections = new Map<string, { size: number; connected: number }>();
  const records = world.records.filter((record) => position.has(record.node));
  for (const record of records) {
    let collection = collections.get(record.collection);
    if (!collection) collections.set(record.collection, collection = { size: 0, connected: 0 });
    collection.size++;
    if (neighbors.has(record.node)) collection.connected++;
  }
  for (const { node, collection, name, summary, data, parts } of records) {
    const sources = incoming.get(node);
    if (sources && !summary?.trim() && !Object.keys(data).length && !Object.keys(parts).length) {
      add('empty', node, name, sources);
    }
    const { size, connected } = collections.get(collection)!;
    if (!neighbors.has(node) && size >= 4 && connected * 2 >= size - 1) add('alone', node, name, [], 1);
  }

  ends.sort((a, b) => END_KINDS.indexOf(a.kind) - END_KINDS.indexOf(b.kind)
    || b.weight - a.weight || order(a.name, b.name) || order(a.node, b.node));
  return { counts, ends };
}
