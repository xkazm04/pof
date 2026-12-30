import type { GameRecord } from '@/lib/game-status/records';
import type { Filter, Rule, RULE_STATES, RuleDeparture } from '@/lib/game-status/ruleShape';

export type RuleRecord = Pick<GameRecord, 'id' | 'name' | 'category' | 'tags' | 'summary' | 'state' | 'links' | 'data' | 'parts' | 'unreadable'>;
export interface RuleWorld { collections: { id: string; records: RuleRecord[] }[] }
type FindingRecord = Pick<RuleRecord, 'id' | 'name'>;
export interface RuleFinding { id?: string; name?: string; group?: string; records?: FindingRecord[]; what: string }
export interface RuleResult {
  rule: string;
  state: (typeof RULE_STATES)[number];
  departure?: RuleDeparture;
  checked: number;
  broken: RuleFinding[];
  unknown: RuleFinding[];
}

type Bounds = { min?: number; max?: number };
const there = (v: unknown) => v != null && v !== '' && (!Array.isArray(v) || v.length > 0);
const numeric = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const EMPTY_LINKS: readonly string[] = [];
const asList = (v: unknown): unknown[] => Array.isArray(v) ? v : [v];
const field = (path: string) => path.slice(path.lastIndexOf('.') + 1);
const key = (v: unknown): string => JSON.stringify(typeof v === 'string' ? v.trim().toLowerCase() : v);
const show = (v: unknown): string => typeof v === 'string' ? v : JSON.stringify(v);
const outside = (n: number, { min, max }: Bounds) => (min !== undefined && n < min) || (max !== undefined && n > max);
const asked = ({ min, max }: Bounds) => min === undefined ? `at most ${max}` : max === undefined ? `at least ${min}` : `between ${min} and ${max}`;

function reader(path: string) {
  const keys = path.split('.');
  return (record: RuleRecord): unknown => {
    let v: unknown = record;
    for (const k of keys) {
      if (!v || typeof v !== 'object' || Array.isArray(v) || !Object.hasOwn(v, k)) return undefined;
      v = (v as Record<string, unknown>)[k];
    }
    return v;
  };
}

export function ruleSelector(filters?: Filter[]) {
  const tests = filters?.map(({ path, is, not, has }) => {
    const read = reader(path);
    const values = new Set(is ?? not);
    return (r: RuleRecord) => {
      const v = read(r);
      if (has !== undefined) return there(v) === has;
      const match = asList(v).some((item) => values.has(item as string | number | boolean));
      return is ? match : there(v) && !match;
    };
  });
  return (r: RuleRecord) => tests?.every((test) => test(r)) ?? true;
}

function forbidden(r: RuleRecord, pattern: RegExp): string | undefined {
  const pending: unknown[] = [r.name, r.summary, r.category, r.tags, r.data, ...Object.values(r.parts ?? {}).map((p) => p.note)];
  while (pending.length) {
    const value = pending.pop();
    if (typeof value === 'string') {
      const match = pattern.exec(value);
      if (match) return match[0];
    } else if (value && typeof value === 'object') {
      for (const item of Object.values(value)) pending.push(item);
    }
  }
}

function collectionIndex(records: RuleRecord[]) {
  const ids = new Map(records.map((r) => [r.id, r]));
  const outgoing = new Map<string, Map<string, Set<string>>>();
  for (const r of records) {
    const groups = new Map<string, Set<string>>();
    for (const link of r.links ?? []) {
      if (!groups.has(link.collection)) groups.set(link.collection, new Set());
      groups.get(link.collection)!.add(link.id);
    }
    if (groups.size) outgoing.set(r.id, groups);
  }
  return { records, ids, outgoing, unreadable: records.filter((r) => r.unreadable).length };
}

type Collection = ReturnType<typeof collectionIndex>;

function aggregate(
  records: RuleRecord[], must: Extract<Rule['must'], { kind: 'total' | 'count' }>,
  result: RuleResult, finding: (state: 'unknown' | 'broken', r: RuleRecord, what: string) => void,
) {
  const groups = new Map<string, { label?: string; records: FindingRecord[]; sum: number; missing: boolean; negative: boolean }>();
  const by = must.by && reader(must.by);
  const read = must.kind === 'total' ? reader(must.path) : () => 1;
  let unplaced = result.unknown.length > 0;
  if (!by) groups.set('', { records: [], sum: 0, missing: false, negative: false });
  for (const r of records) {
    const group = by ? by(r) : '';
    if (by && !there(group)) {
      finding('unknown', r, `The rule could not place this record in a ${field(must.by!)} group`);
      unplaced = true;
      continue;
    }
    const value = read(r);
    const known = numeric(value);
    if (known) result.checked++;
    const labels = new Map(asList(group).map((v) => [JSON.stringify(v), show(v)]));
    for (const [id, label] of by ? labels : [['', undefined] as const]) {
      const g = groups.get(id) ?? { label, records: [], sum: 0, missing: false, negative: false };
      g.records.push({ id: r.id, name: r.name });
      if (known) {
        g.sum += value;
        g.negative ||= value < 0;
      } else g.missing = true;
      groups.set(id, g);
    }
  }
  const noun = must.kind === 'total' ? `The total for ${field(must.path)}` : 'The record count';
  for (const g of groups.values()) {
    const incomplete = g.missing || unplaced;
    const over = must.max !== undefined && g.sum > must.max && !g.negative;
    const entry = { records: g.records, ...(g.label === undefined ? {} : { group: g.label }) };
    if (incomplete && !over) {
      result.unknown.push({ ...entry, what: `${noun} is incomplete with a known contribution of ${g.sum} and the rule asks for ${asked(must)}` });
    } else if (outside(g.sum, must)) {
      result.broken.push({ ...entry, what: `${noun} is ${g.sum} and the rule allows ${asked(must)}` });
    }
  }
}


/** Strongly connected components of the remaining graph, using iterative Kosaraju passes. */
function components(edges: number[][], reverse: number[][], vertices: number[]): number[][] {
  const available = new Set(vertices);
  const seen = new Set<number>();
  const finish: number[] = [];
  for (const root of vertices) {
    if (seen.has(root)) continue;
    const stack = [{ at: root, next: 0 }];
    seen.add(root);
    while (stack.length) {
      const frame = stack[stack.length - 1];
      const next = edges[frame.at][frame.next++];
      if (next === undefined) {
        finish.push(frame.at);
        stack.pop();
      } else if (available.has(next) && !seen.has(next)) {
        seen.add(next);
        stack.push({ at: next, next: 0 });
      }
    }
  }
  seen.clear();
  const out: number[][] = [];
  for (const root of finish.reverse()) {
    if (seen.has(root)) continue;
    const block: number[] = [];
    const stack = [root];
    seen.add(root);
    while (stack.length) {
      const at = stack.pop()!;
      block.push(at);
      for (const next of reverse[at]) {
        if (!available.has(next) || seen.has(next)) continue;
        seen.add(next);
        stack.push(next);
      }
    }
    if (block.length > 1 || edges[root].includes(root)) out.push(block);
  }
  return out;
}

/** One circle for each group, since records that all name each other hold more circles than any machine can list. */
function circles(records: RuleRecord[], collection: Collection, id: string): RuleFinding[] {
  const order = new Map(records.map((r, i) => [r.id, i]));
  const edges = records.map((r) => Array.from(collection.outgoing.get(r.id)?.get(id) ?? [])
    .flatMap((target) => order.has(target) ? [order.get(target)!] : []));
  const reverse: number[][] = records.map(() => []);
  for (const [at, targets] of edges.entries()) for (const target of targets) reverse[target].push(at);
  const found: { start: number; way: number[]; block: number[] }[] = [];
  for (const [at, targets] of edges.entries()) if (targets.includes(at)) found.push({ start: at, way: [at], block: [at] });
  for (const block of components(edges, reverse, records.map((_, i) => i))) {
    if (block.length < 2) continue;
    const start = block.reduce((first, at) => Math.min(first, at));
    const inside = new Set(block);
    const from = new Map<number, number>();
    const queue = [start];
    for (const at of queue) {
      if (edges[at].includes(start) && at !== start) {
        const way = [at];
        while (way[0] !== start) way.unshift(from.get(way[0])!);
        found.push({ start, way, block: [...block].sort((a, b) => a - b) });
        break;
      }
      for (const next of edges[at]) {
        if (!inside.has(next) || next === start || from.has(next)) continue;
        from.set(next, at);
        queue.push(next);
      }
    }
  }
  return found.sort((a, b) => a.start - b.start).map(({ start, way, block }) => ({
    id: records[start].id, name: records[start].name, records: block.map((at) => ({ id: records[at].id, name: records[at].name })),
    what: `The links make a circle through ${[...way, start].map((at) => records[at].name).join(' \u2192 ')}`,
  }));
}

const compare = {
  '<': (a: number, b: number) => a < b, '<=': (a: number, b: number) => a <= b,
  '=': (a: number, b: number) => a === b, '>=': (a: number, b: number) => a >= b,
  '>': (a: number, b: number) => a > b,
};

function check(rule: Rule, world: Map<string, Collection>, incoming: (from: string, to: string) => Map<string, RuleRecord[]>, cycleCheck: (rule: Rule, records: RuleRecord[], collection: Collection) => ReturnType<typeof circles>): RuleResult {
  const result: RuleResult = { rule: rule.id, state: 'holds', checked: 0, broken: [], unknown: [] };
  const { must } = rule;
  const collection = world.get(rule.collection);
  const related = 'to' in must ? must.to : 'from' in must ? must.from : undefined;
  const target = related ? world.get(related) : undefined;
  const finding = (state: 'unknown' | 'broken', r: RuleRecord, what: string) => result[state].push({ id: r.id, name: r.name, what });
  const selected = ruleSelector(rule.where);
  const records = collection?.records.filter((r) => {
    if (!r.unreadable) return selected(r);
    finding('unknown', r, 'The rule could not read this record');
    return false;
  }) ?? [];
  if (!collection || (!records.length && (must.kind !== 'count' || must.by))) {
    result.unknown.push({ what: collection ? 'No records matched the rule' : `The rule could not find the ${rule.collection} collection` });
  } else if (must.kind === 'total' || must.kind === 'count') {
    aggregate(records, must, result, finding);
  } else if (must.kind === 'no-circle') {
    result.checked = records.length;
    result.broken = cycleCheck(rule, records, collection);
  } else {
    const read = 'path' in must ? reader(must.path) : () => undefined;
    const description = 'path' in must ? field(must.path) : '';
    const duplicates = new Map<string, RuleRecord[]>();
    if (must.kind === 'unique') {
      for (const r of records) {
        const value = read(r);
        if (!there(value)) continue;
        const normalized = key(value);
        if (!duplicates.has(normalized)) duplicates.set(normalized, []);
        duplicates.get(normalized)!.push(r);
      }
    }
    const allowed = new Set(must.kind === 'one-of' ? must.values : []);
    const pattern = must.kind === 'never-says' ? new RegExp(
      `(?<![\\p{L}\\p{N}_])(?:${must.words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}\\p{N}_])`, 'iu',
    ) : undefined;
    const bounds: Bounds = must.kind === 'linked-from' || must.kind === 'links-to'
      ? must.min === undefined && must.max === undefined ? { min: 1 } : must : {};
    const min = bounds.min ?? -Infinity;
    const max = bounds.max ?? Infinity;
    const linked = ruleSelector('where' in must ? must.where : undefined);
    const reverse = must.kind === 'linked-from' ? incoming(must.from, rule.collection) : undefined;
    const other = must.kind === 'beside' ? reader(must.other) : undefined;

    for (const r of records) {
      const v = read(r);
      let broken: string | undefined;
      let unknown: string | undefined;
      switch (must.kind) {
        case 'has':
          if (!there(v)) broken = `The record needs a value for ${description}`;
          break;
        case 'number':
          if (!numeric(v)) unknown = `${description} needs a number to check whether it is ${asked(must)}`;
          else if (outside(v, must)) broken = `${description} is ${v}, the rule allows ${asked(must)}`;
          break;
        case 'one-of':
          if (!there(v)) unknown = `The rule needs ${description} to compare with ${must.values.map(show).join(', ')}`;
          else if (!asList(v).every((item) => allowed.has(item as string | number | boolean))) {
            broken = `${description} is ${show(v)}, the rule allows ${must.values.map(show).join(', ')}`;
          }
          break;
        case 'unique':
          if (there(v)) {
            const matches = duplicates.get(key(v));
            const first = matches && matches.length > 1 ? matches[matches[0] === r ? 1 : 0] : undefined;
            if (first) broken = `${description} is ${show(v)} and must be unique, but ${first.name} has the same value`;
          }
          break;
        case 'never-says': {
          const word = forbidden(r, pattern!);
          if (word) broken = `The record says “${word}”, which the rule forbids`;
          break;
        }
        case 'beside':
        case 'links-to':
        case 'linked-from': {
          if (must.kind === 'beside' && !numeric(v)) {
            unknown = `${description} needs a number to compare with ${field(must.other)}`;
            break;
          }
          const ids = 'to' in must ? collection.outgoing.get(r.id)?.get(must.to) : undefined;
          if (must.kind === 'links-to' && min <= 0 && (ids?.size ?? 0) <= max) break;
          const neighbors = must.kind === 'linked-from' ? reverse?.get(r.id) ?? [] : ids ?? EMPTY_LINKS;
          let count = 0;
          let missing = must.kind === 'linked-from' ? target?.unreadable ?? Infinity : 0;
          let missingNumber = false;
          for (const entry of neighbors) {
            const neighbor = typeof entry === 'string' ? target?.ids.get(entry) : entry;
            if (!neighbor || neighbor.unreadable) {
              if (must.kind !== 'linked-from') missing++;
              continue;
            }
            if (must.kind === 'beside') {
              const value = other!(neighbor);
              if (!numeric(value)) missingNumber = true;
              else if (!broken && !compare[must.is](v as number, value)) {
                broken = `${description} is ${v}, but the rule requires it to be ${must.is} ${value} (${neighbor.name}’s ${field(must.other)})`;
              }
            } else if (linked(neighbor)) count++;
          }
          if (must.kind === 'beside') {
            if (missingNumber || (missing && !broken)) unknown = `The rule could not compare ${description} with ${field(must.other)} on a linked record`;
          } else {
            const noun = must.kind === 'links-to' ? 'outgoing' : 'incoming';
            if (count + missing < min || count > max) {
              broken = `The record has ${count} known ${noun} links and the rule asks for ${asked(bounds)}`;
            } else if (count < min || count + missing > max) {
              unknown = `The rule found ${count} known ${noun} links and needs to check whether there are ${asked(bounds)}`;
            }
          }
          break;
        }
      }
      if (broken) finding('broken', r, broken);
      if (unknown) finding('unknown', r, unknown);
      if (broken || !unknown) result.checked++;
    }
  }
  if (collection && result.unknown.length > 1) {
    const position = new Map(collection.records.map((r, i) => [r.id, i]));
    result.unknown.sort((a, b) => (position.get(a.id ?? '') ?? Infinity) - (position.get(b.id ?? '') ?? Infinity));
  }
  result.state = result.broken.length ? 'broken' : result.unknown.length ? 'unknown' : 'holds';
  return result;
}

export function checkRules(rules: readonly Rule[], world: RuleWorld): RuleResult[] {
  const collections = new Map(world.collections.map((c) => [c.id, collectionIndex(c.records)]));
  const indices = new Map<string, Map<string, RuleRecord[]>>();
  const cycleCache = new Map<string, ReturnType<typeof circles>>();
  return rules.map((rule) => check(rule, collections, (from, to) => {
    const key = `${from}/${to}`;
    const existing = indices.get(key);
    if (existing) return existing;
    const index = new Map<string, RuleRecord[]>();
    const source = collections.get(from);
    for (const r of source?.records ?? []) {
      for (const id of source?.outgoing.get(r.id)?.get(to) ?? []) {
        if (!index.has(id)) index.set(id, []);
        index.get(id)!.push(r);
      }
    }
    indices.set(key, index);
    return index;
  }, (rule, records, collection) => {
    const key = JSON.stringify([rule.collection, rule.where]);
    let result = cycleCache.get(key);
    if (!result) {
      result = circles(records, collection, rule.collection);
      cycleCache.set(key, result);
    }
    return result;
  }));
}
