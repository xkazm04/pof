import { describe, expect, it } from 'vitest';
import { buildOrreryModel } from '@/lib/story/orrery/model';
import { buildLineDetail } from '@/lib/story/orrery/detail';
import { validateStoryGraph } from '@/lib/story/validate';
import type { StoryFindingCode, StoryGraph } from '@/lib/story/types';
import { node, story, link, variable } from '../_known';

const groupOf = (g: StoryGraph, id: string) => {
  const m = buildOrreryModel(g, 'k');
  return (m.audit.find((x) => x.id === id)?.items ?? []).map((it) => (it.i >= 0 ? m.R[it.i].id : it.text));
};
const nodesOf = (g: StoryGraph, code: StoryFindingCode) => validateStoryGraph(g).filter((f) => f.code === code).flatMap((f) => f.nodes);

/** START -> TALK { A -> B } -> E: the last line has no edge of its own; the conversation goes on. */
const talk = (rest: Partial<StoryGraph> = {}) => story({
  nodes: [node('START', 'entry'), node('TALK', 'container'), node('A', 'event', { parent: 'TALK' }), node('B', 'event', { parent: 'TALK' }), node('E', 'ending')],
  edges: [link('START', 'TALK'), link('A', 'B'), link('TALK', 'E')],
  endings: ['E'],
  extra: rest,
});

describe('the wheel audit and the structural check give one answer', () => {
  it('the last line of a conversation that goes on is not a terminal', () => {
    expect(nodesOf(talk(), 'UNDECLARED_TERMINAL')).toEqual([]);
    expect(groupOf(talk(), 'term')).toEqual([]);
  });

  it('a declared ending is not called undeclared because its kind is event', () => {
    const g = story({ nodes: [node('START', 'entry'), node('Z')], edges: [link('START', 'Z')], endings: ['Z'] });
    expect(groupOf(g, 'term')).toEqual([]);
  });

  it('an ending node missing from endings[] is reported by both', () => {
    const g = story({ nodes: [node('START', 'entry'), node('Z', 'ending'), node('E', 'ending')], edges: [link('START', 'Z'), link('START', 'E')], endings: ['E'] });
    expect(nodesOf(g, 'UNDECLARED_TERMINAL')).toEqual(['Z']);
    expect(groupOf(g, 'term')).toEqual(['Z']);
  });

  it('the inside of a template is not unreachable story', () => {
    const g = story({
      nodes: [node('START', 'entry'), node('E', 'ending'), node('TPL', 'template'), node('T1', 'event', { parent: 'TPL' }), node('T2', 'event', { parent: 'TPL' })],
      edges: [link('START', 'E'), link('T1', 'T2')],
      endings: ['E'],
    });
    expect(groupOf(g, 'unreach')).toEqual([]);
    expect(groupOf(g, 'term')).toEqual([]);
  });

  it('an entry that is a container starts at its first line', () => {
    const g = story({
      nodes: [node('ACT', 'container'), node('A', 'event', { parent: 'ACT' }), node('E', 'ending')],
      edges: [link('A', 'E')],
      endings: ['E'],
      entries: ['ACT'],
    });
    expect(nodesOf(g, 'ORPHAN_NODE')).toEqual([]);
    expect(groupOf(g, 'unreach')).toEqual([]);
    expect(groupOf(g, 'ending')).toEqual([]);
  });

  it('containment written as contains edges nests the wheel the same way', () => {
    const g = story({
      nodes: [node('START', 'entry'), node('TALK', 'container'), node('A'), node('E', 'ending')],
      edges: [{ id: 'c', from: 'TALK', to: 'A', kind: 'contains' }, link('START', 'TALK'), link('TALK', 'E')],
      endings: ['E'],
    });
    const m = buildOrreryModel(g, 'k');
    expect(m.R[m.R[m.idx.get('A')!].par]?.id).toBe('TALK');
    expect(groupOf(g, 'unreach')).toEqual([]);
  });

  it('an edge of an unknown kind carries nobody', () => {
    const g = story({
      nodes: [node('START', 'entry'), node('A'), node('E', 'ending')],
      edges: [link('START', 'E'), { id: 'u', from: 'START', to: 'A', kind: 'teleport' as never }, link('A', 'E')],
      endings: ['E'],
    });
    expect(nodesOf(g, 'ORPHAN_NODE')).toEqual(['A']);
    expect(groupOf(g, 'unreach')).toEqual(['A']);
  });

  it('an ending nobody declared and nobody reaches is listed as unreachable by both', () => {
    const g = story({ nodes: [node('START', 'entry'), node('Z', 'ending'), node('E', 'ending')], edges: [link('START', 'E')], endings: ['E'] });
    expect(nodesOf(g, 'ORPHAN_NODE')).toEqual(['Z']);
    expect(groupOf(g, 'unreach')).toEqual(['Z']);
  });
});

describe('who reads what a line writes', () => {
  const g = story({
    nodes: [
      node('START', 'entry'), node('TALK', 'container'), node('A', 'event', { parent: 'TALK' }), node('B', 'event', { parent: 'TALK' }), node('AFTER'), node('E', 'ending'),
      node('TPL', 'template'), node('T1', 'event', { parent: 'TPL' }), node('T2', 'event', { parent: 'TPL' }), node('T3', 'event', { parent: 'TPL' }),
    ],
    edges: [
      link('START', 'TALK'), link('A', 'B', { writes: [{ var: 'v', op: 'add', value: 1 }] }), link('B', 'A'), link('TALK', 'AFTER'),
      link('AFTER', 'E', { when: { var: 'v', op: '>=', value: 1 } }),
      link('T1', 'T2', { writes: [{ var: 'v', op: 'add', value: 1 }] }), link('T2', 'T3', { when: { var: 'v', op: '>=', value: 1 } }),
    ],
    endings: ['E'],
    variables: [variable({ name: 'v', type: 'int', writers: ['A', 'T1'] })],
  });
  const readers = (id: string) => {
    const m = buildOrreryModel(g, 'k');
    return buildLineDetail(m, m.idx.get(id)!)!.impact.flatMap((x) => x.readBy.map((i) => m.R[i].id));
  };

  it('finds the reader past the end of the conversation', () => {
    expect(readers('A')).toEqual(['AFTER']);
  });

  it('finds the reader inside a template', () => {
    expect(readers('T1')).toEqual(['T2']);
  });
});
