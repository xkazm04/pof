import { describe, expect, it } from 'vitest';
import type { GraphDoc, GraphEdge, GraphNode } from '@/lib/floor/model/l2/graph';
import { deadEnds, graphChecks, trapped, unreachable } from '@/lib/floor/read/l2/graph/checks';
import { splitFindings } from '@/lib/floor/read/l2/graph/steps';
import { keyName } from '@/lib/floor/read/l2/graph/controls';
import { seedFlow } from '@/lib/floor/read/l2/graph/screens';
import { sharedState, stateMachine } from '@/lib/floor/read/l2/graph/states';
import { branches } from '@/lib/floor/read/l2/graph/dialogue';
import { sequenceGraph } from '@/lib/floor/read/l2/graph/lesson';
import { listWords } from '@/lib/floor/read/l2/graph/words';

const node = (id: string, role: GraphNode['role'] = 'step'): GraphNode => ({ id, title: id.toUpperCase(), role });
const edge = (from: string, to: string, kind: GraphEdge['kind'] = 'go', label?: string): GraphEdge => ({ id: `${from}>${to}`, from, to, kind, ...(label ? { label } : {}) });
const doc = (nodes: GraphNode[], edges: GraphEdge[], entry?: string): GraphDoc => ({ nodes, edges, ...(entry ? { entry } : {}), relation: 'own', words: { node: 'state', nodes: 'states', edge: 'change', edges: 'changes' } });

describe('graph checks', () => {
  const g = doc([node('a', 'entry'), node('b'), node('c'), node('lost'), node('end', 'end')], [edge('a', 'b'), edge('a', 'c'), edge('b', 'end'), edge('lost', 'end'), edge('a', 'lost', 'influence')], 'a');

  it('finds what cannot be reached, what stops without an end, and never counts odds as a path', () => {
    expect(unreachable(g)).toEqual(['lost']);
    expect(deadEnds(g)).toEqual(['c']);
    expect(trapped(g)).toEqual(['c']);
  });

  it('says it in words with the nodes to show', () => {
    const by = new Map(graphChecks(g).map((c) => [c.key, c]));
    expect(by.get('reach')?.tone).toBe('warn');
    expect(by.get('reach')?.text).toBe('Nothing leads to LOST, starting from A.');
    expect(by.get('dead')?.nodes).toEqual(['c']);
    expect(by.get('rules')?.nodes).toEqual(['a']);
  });

  it('reports a graph without a start instead of guessing one', () => {
    const c = graphChecks(doc([node('a')], []));
    expect(c.find((x) => x.key === 'entry')?.tone).toBe('warn');
    expect(c.some((x) => x.key === 'reach')).toBe(false);
  });

  it('wants a way back only for screens', () => {
    const s = doc([node('a', 'entry'), node('b')], [edge('a', 'b')], 'a');
    expect(graphChecks(s, { loops: true, wayBack: true }).find((x) => x.key === 'back')?.tone).toBe('warn');
    expect(graphChecks(s, { loops: true }).some((x) => x.key === 'back')).toBe(false);
  });
});

describe('graph readers', () => {
  it('draws nothing for a record nobody has written', () => {
    const none = () => undefined;
    expect(stateMachine(none)).toBeUndefined();
    expect(branches(none)).toBeUndefined();
    expect(sequenceGraph(undefined)).toBeUndefined();
    expect(sharedState('no such clip')).toBeUndefined();
  });

  it('links only nodes it has', () => {
    for (const g of [seedFlow('Inventory'), sharedState('AM_Jump')?.graph]) {
      if (!g) continue;
      const ids = new Set(g.nodes.map((n) => n.id));
      expect(g.nodes.length).toBeGreaterThan(1);
      expect(g.edges.every((e) => ids.has(e.from) && ids.has(e.to))).toBe(true);
    }
  });

  it('splits a judge\u2019s finding from its fix and marks one the store cut', () => {
    expect(splitFindings('[rubric v4] [median-of-3: 1,2,3] It is thin. FIX: Write more.')).toEqual({ problem: 'It is thin.', fix: 'Write more.' });
    expect(splitFindings('')).toEqual({});
    expect(splitFindings('a'.repeat(1500)).problem?.endsWith('\u2026')).toBe(true);
  });

  it('names keys and lists in words', () => {
    expect(keyName('KeyW')).toBe('W');
    expect(keyName('Digit4')).toBe('4');
    expect(listWords(['A', 'B'])).toBe('A and B');
  });
});
