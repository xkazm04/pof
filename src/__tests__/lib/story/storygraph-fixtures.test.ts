/**
 * WP1 acceptance 4: `generateStoryGraph` emits exactly N nodes for any N, deterministically, with a 10k emit under 5 s
 * (measured and printed).
 */
import { describe, it, expect } from 'vitest';
import { importStoryGraph } from '@/lib/story/importer';
import { canonicalStoryGraph } from '@/lib/story/canonical';
import { generateStoryGraph } from '@/lib/story/fixtures';
import type { StoryGraph } from '@/lib/story/types';

const NON_TRAVERSAL = new Set(['contains', 'influences']);

/* ------------------------------------------------------------------ generator */

/** A small independent structural audit: proves the generated graph is a clean baseline. */
function auditClean(g: StoryGraph): string[] {
  const problems: string[] = [];
  const ids = new Set(g.nodes.map((n) => n.id));
  if (ids.size !== g.nodes.length) problems.push('duplicate node id');
  if (new Set(g.edges.map((e) => e.id)).size !== g.edges.length) problems.push('duplicate edge id');
  const out = new Map<string, string[]>();
  const inn = new Map<string, string[]>();
  for (const e of g.edges) {
    if (!ids.has(e.from) || !ids.has(e.to)) problems.push(`dangling ${e.id}`);
    if (NON_TRAVERSAL.has(e.kind)) continue;
    out.set(e.from, [...(out.get(e.from) ?? []), e.to]);
    inn.set(e.to, [...(inn.get(e.to) ?? []), e.from]);
  }
  const walk = (roots: string[], adj: Map<string, string[]>) => {
    const seen = new Set(roots);
    const stack = [...roots];
    while (stack.length) for (const n of adj.get(stack.pop()!) ?? []) if (!seen.has(n)) { seen.add(n); stack.push(n); }
    return seen;
  };
  const endingIds = g.endings.map((e) => e.node);
  const fwd = walk([...g.entries], out);
  const back = walk(endingIds, inn);
  for (const n of g.nodes) {
    if (!fwd.has(n.id)) problems.push(`orphan ${n.id}`);
    if (!back.has(n.id)) problems.push(`no ending reachable from ${n.id}`);
    if (!endingIds.includes(n.id) && !(out.get(n.id)?.length)) problems.push(`undeclared terminal ${n.id}`);
    const budget = g.budgets.perClass[n.class ?? ''];
    if (n.text && budget !== undefined && n.text.split(/\s+/).length > budget) problems.push(`over budget ${n.id}`);
    if (n.parent && !g.edges.some((e) => e.kind === 'contains' && e.from === n.parent && e.to === n.id)) problems.push(`parent without contains ${n.id}`);
    if (n.kind === 'choice') {
      const opts = g.edges.filter((e) => e.from === n.id && e.kind === 'option');
      if ((n.options?.length ?? 0) < 2 || opts.length < 2) problems.push(`thin choice ${n.id}`);
      const sigs = opts.map((e) => JSON.stringify([e.to, e.writes ?? []]));
      if (new Set(sigs).size !== sigs.length) problems.push(`false choice ${n.id}`);
    }
  }
  const vars = new Map(g.variables.map((v) => [v.name, v]));
  for (const e of g.edges) {
    if (e.kind === 'gate' && !e.when) problems.push(`unguarded gate ${e.id}`);
    for (const w of e.writes ?? []) {
      const v = vars.get(w.var);
      if (!v) { problems.push(`undeclared ${w.var}`); continue; }
      if (!v.writers.includes(e.from)) problems.push(`writer not owner ${e.from} -> ${w.var}`);
      if (typeof w.value === 'number' && (w.value < (v.domain.min ?? -Infinity) || w.value > (v.domain.max ?? Infinity))) problems.push(`domain ${e.id}`);
      if (v.domain.values && !v.domain.values.includes(w.value)) problems.push(`domain ${e.id}`);
    }
  }
  return problems;
}

describe('generateStoryGraph', () => {
  const sizes = [1, 2, 3, 4, 5, 6, 7, 10, 33, 100, 997, 2500];

  for (const n of sizes) {
    it(`emits exactly ${n} node(s), parses, and is structurally clean`, () => {
      const g = generateStoryGraph({ nodes: n, seed: 7 });
      expect(g.nodes).toHaveLength(n);
      const r = importStoryGraph(g);
      expect(r.ok, r.ok ? '' : r.error).toBe(true);
      expect(auditClean(g)).toEqual([]);
    });
  }

  it('emits exactly N nodes for every N from 1 to 300', () => {
    for (let n = 1; n <= 300; n += 1) expect(generateStoryGraph({ nodes: n, seed: n }).nodes.length).toBe(n);
  });

  it('is deterministic: the same (nodes, seed) is byte-identical, a different seed differs', () => {
    const a = canonicalStoryGraph(generateStoryGraph({ nodes: 800, seed: 42 }));
    const b = canonicalStoryGraph(generateStoryGraph({ nodes: 800, seed: 42 }));
    const c = canonicalStoryGraph(generateStoryGraph({ nodes: 800, seed: 43 }));
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it('refuses a size that is not a positive integer', () => {
    expect(() => generateStoryGraph({ nodes: 0 })).toThrow(RangeError);
    expect(() => generateStoryGraph({ nodes: 2.5 })).toThrow(RangeError);
  });

  it('emits 10,000 nodes in under 5 s (measured)', () => {
    const t0 = performance.now();
    const g = generateStoryGraph({ nodes: 10_000, seed: 1 });
    const ms = performance.now() - t0;
    console.error(`[storygraph] generateStoryGraph(10,000 nodes, ${g.edges.length} edges) took ${ms.toFixed(1)} ms`);
    expect(g.nodes).toHaveLength(10_000);
    expect(ms).toBeLessThan(5000);
    const r = importStoryGraph(g);
    expect(r.ok, r.ok ? '' : r.error).toBe(true);
    expect(auditClean(g)).toEqual([]);
  });
});
