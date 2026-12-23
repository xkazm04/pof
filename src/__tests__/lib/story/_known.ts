import type { StoryEdge, StoryEnding, StoryGraph, StoryNode, StoryVariable } from '@/lib/story/types';

/** A small whole document around hand-made nodes and edges, so each test shows only what it is about. */
export function story(parts: {
  nodes: StoryNode[];
  edges: StoryEdge[];
  endings: (string | StoryEnding)[];
  variables?: StoryVariable[];
  entries?: string[];
  extra?: Partial<StoryGraph>;
}): StoryGraph {
  return {
    format: 'pof.storygraph/1',
    project: 'known-answers',
    graphId: 'g',
    revision: 1,
    profile: {},
    variables: parts.variables ?? [],
    entries: parts.entries ?? ['START'],
    nodes: parts.nodes,
    edges: parts.edges,
    endings: parts.endings.map((e) => (typeof e === 'string' ? { node: e } : e)),
    budgets: { unit: 'words', basis: 'per node', perClass: {} },
    ...parts.extra,
  };
}

export const variable = (v: Partial<StoryVariable> & Pick<StoryVariable, 'name' | 'type'>): StoryVariable => ({
  domain: v.type === 'bool' ? { values: [true, false] } : { min: 0, max: 10 },
  initial: v.type === 'bool' ? false : 0,
  writers: [],
  scope: 'playthrough',
  external: false,
  ...v,
});

export const node = (id: string, kind: StoryNode['kind'] = 'event', rest: Partial<StoryNode> = {}): StoryNode => ({ id, kind, ...rest });
/** A `then` edge. Not named `then`: a module that exports `then` is a thenable, and importing it never settles. */
export const link = (from: string, to: string, rest: Partial<StoryEdge> = {}): StoryEdge => ({ id: `${from}>${to}`, from, to, kind: 'then', ...rest });
