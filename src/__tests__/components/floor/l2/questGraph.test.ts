import { describe, expect, it } from 'vitest';
import { checks } from '@/components/floor/l2/checklist';
import { layout, questGraph, reach, relation, type QuestMapItem } from '@/components/floor/l2/questGraph';

const node = (id: string, extra: Record<string, unknown> = {}) => ({ id, title: id, kind: 'beat' as const, state: 'done', ...extra });
const map = (nodes: ReturnType<typeof node>[], edges: QuestMapItem['edges'], unlinked: string[] = []): QuestMapItem => ({
  kind: 'questmap', l1: { node: 'acts', id: 'act:x' }, title: 'X', nodes, edges, unlinked,
});

describe('quest graph', () => {
  it('draws only sourced edges and pulls in a stop of another map that an edge names', () => {
    const other = map([node('b9')], []);
    const d = map([node('a'), node('b')], [{ from: 'a', to: 'b', type: 'requires', source: 's' }, { from: 'b', to: 'b9', type: 'unlocks', source: 's', external: { act: 'y', questmap: 'act:y' } }]);
    const g = questGraph(d, [{ key: 'act:x', item: d }, { key: 'act:y', item: other }]);
    expect(g.edges.length).toBe(2);
    expect(g.at('b9')?.id).toBe('b9');
    expect(g.external.get('b9')?.key).toBe('act:y');
  });

  it('lays a chain out in edge order, wrapping rows of seven that read back, and leaves unlinked nodes off the map', () => {
    const ids = 'abcdefghi'.split('');
    const d = map([...ids.map((i) => node(i)), node('z')], ids.slice(1).map((t, i) => ({ from: ids[i], to: t, type: 'requires' as const, source: 's' })), ['z']);
    const l = layout(questGraph(d, []));
    expect(l.cols).toBe(7);
    expect(l.rows).toBe(2);
    expect(l.pos.get('a')).toEqual([0, 0]);
    expect(l.pos.get('g')).toEqual([6, 0]);
    expect(l.pos.get('h')).toEqual([6, 1]);
    expect(l.pos.get('i')).toEqual([5, 1]);
    expect(l.pos.has('z')).toBe(false);
  });

  it('reads a link that leads back as a return, never as what unlocks the first step', () => {
    const d = map([node('start', { state: 'unknown' }), node('dropped', { state: 'unknown' })], [{ from: 'start', to: 'dropped', type: 'branch', source: 's' }, { from: 'dropped', to: 'start', type: 'unlocks', source: 's' }]);
    const g = questGraph(d, []);
    expect(d.edges.map((e) => g.back.has(e))).toEqual([false, true]);
    expect(relation(d.edges[1], false, true)).toBe('Offered again after');
    expect(relation(d.edges[0], true)).toBe('Can end in');
    expect(g.design).toBe(true);
    const trigger = checks({ d, n: d.nodes[0], g, maps: new Map(), lines: null, lineTable: false }).find((c) => c.key === 'trigger');
    expect(trigger?.value).toEqual(['The first step', '. ', 'Offered again after ', { pick: 'dropped', label: 'dropped' }]);
  });

  it('traces everything up- and downstream', () => {
    const d = map([node('a'), node('b'), node('c'), node('d')], [{ from: 'a', to: 'b', type: 'requires', source: 's' }, { from: 'b', to: 'c', type: 'requires', source: 's' }]);
    expect([...reach(questGraph(d, []), 'b')].sort()).toEqual(['a', 'b', 'c']);
  });
});
