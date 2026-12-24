import { describe, expect, it } from 'vitest';
import type { GraphDoc, GraphEdge, GraphNode } from '@/lib/floor/model/l2/graph';
import { deadEnds, graphChecks, trapped, unreachable } from '@/lib/floor/read/l2/graph/checks';
import { plainText, sayPlainly } from '@/lib/floor/read/l2/graph/plain';
import { keyName } from '@/lib/floor/read/l2/graph/controls';
import { buildScreens, navigation } from '@/lib/floor/read/l2/graph/screens';
import { buildStates, stateMachine, testedCheck } from '@/lib/floor/read/l2/graph/states';
import { branches } from '@/lib/floor/read/l2/graph/dialogue';
import { endings, sequenceGraph } from '@/lib/floor/read/l2/graph/lesson';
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
    expect(navigation(none)).toBeUndefined();
    expect(buildScreens(none)).toEqual({ form: 'screens', checks: [expect.objectContaining({ title: 'No flow written' })] });
    expect(buildStates({ id: 'anim-x', catalogId: 'state-graph', name: 'AM_X' }, none)).toEqual({ form: 'clip', checks: [expect.objectContaining({ title: 'Not placed yet' })] });
  });

  it('links only nodes it has', () => {
    const graph = { nodes: [{ id: 'hud' }, { id: 'bag' }, { id: 'map' }], edges: [{ from: 'hud', to: 'bag' }, { from: 'bag', to: 'hud' }, { from: 'hud', to: 'nowhere' }, { from: 'gone', to: 'map' }] };
    for (const g of [navigation(() => ({ graph })), stateMachine(() => ({ graph }))]) {
      const ids = new Set(g?.nodes.map((n) => n.id));
      expect(g?.nodes.length).toBeGreaterThan(1);
      expect(g?.edges).toHaveLength(2);
      expect(g?.edges.every((e) => ids.has(e.from) && ids.has(e.to))).toBe(true);
    }
  });

  it('names keys and lists in words', () => {
    expect(keyName('KeyW')).toBe('W');
    expect(keyName('Digit4')).toBe('4');
    expect(listWords(['A', 'B'])).toBe('A and B');
  });
});

describe('what the test plan covers', () => {
  const edges = [edge('a', 'b'), edge('b', 'c'), edge('c', 'a')];
  const cover = { edgesTotal: 3, edgesWalked: 1, walked: ['a->b'], predicateOnly: ['b->c (same guard as A->B, never walked from B)'], uncovered: ['c->a'] };

  it('names each change it does not walk, with what is missing', () => {
    const c = testedCheck(cover, edges);
    expect(c?.text).toBe('The test plan walks 1 of the 3 changes between states; it checks only the rule of 1 more, and 1 is not tested at all.');
    expect(c?.marks).toEqual([{ edge: 'b>c', say: 'Only its rule is checked', grave: false }, { edge: 'c>a', say: 'Not tested', grave: true }]);
  });

  it('marks nothing when the lists do not add up to the drawn changes', () => {
    const c = testedCheck({ ...cover, uncovered: [] }, edges);
    expect(c?.marks).toBeUndefined();
    expect(c?.text).toContain('does not say exactly which');
    expect(testedCheck({ edgesTotal: 3, edgesWalked: 3 }, edges)?.tone).toBe('note'); // a plan, not a run
    expect(testedCheck(undefined, edges)).toBeUndefined();
  });
});

describe('the endings of a lesson', () => {
  const steps = doc([node('ask', 'entry'), node('won', 'end'), node('lost', 'end')], [edge('ask', 'won'), edge('ask', 'lost')], 'ask');
  const names = [{ key: 'success', name: 'Learned' }, { key: 'skip', name: 'Skipped' }, { key: 'fail', name: 'Not learned yet' }];

  it('says which step is which ending and that skipping is no step, without drawing one', () => {
    const { graph, checks } = endings(steps, { terminals: { success: 'won', fail: 'lost', skip: 'no node: evaluated on arm, before ask runs' } }, names);
    expect(graph.nodes.map((n) => n.body)).toEqual([undefined, 'Ends as \u201CLearned\u201D', 'Ends as \u201CNot learned yet\u201D']);
    expect(graph.nodes.length).toBe(3);
    expect(checks.map((c) => c.key)).toEqual(['end-skip']);
    expect(checks[0].text).toContain('before the first step');
  });

  it('claims nothing about a source that does not map its endings', () => {
    expect(endings(steps, {}, names).checks).toEqual([]);
  });
});

describe('plain wording', () => {
  it('rewords variables and tags, and leaves out what names a class', () => {
    expect(plainText('Holds post; idle loop plays while IdleDwellTimer accrues')).toBe('Holds post; idle loop plays while idle dwell timer accrues');
    expect(plainText('Applies State.Dialog.VaelThreatened')).toBe('Applies \u201CVael threatened\u201D');
    expect(plainText('re-arm after failCooldownSeconds=3')).toBe('Re-arm after 3 s');
    expect(plainText('UARPGStateTreeAIComponent::AdvanceTimers')).toBeUndefined();
    expect(plainText('He holds the gate; nothing else.')).toBe('He holds the gate; nothing else.');
  });

  it('drops an explanation together with what it explains, and keeps a list of cases whole', () => {
    expect(plainText('UGA_Death stops the clip \u2014 which is why it ends. The body stays.')).toBe('The body stays.');
    expect(plainText('FARPGDialogCondition{stat:"Wit"} reads witGate and picks one: Wit \u2265 14 \u2192 skill_pass; Wit < 14 \u2192 skill_fail.')).toBe('Wit \u2265 14 \u2192 skill pass; Wit < 14 \u2192 skill fail.');
  });

  it('keeps the original of every text it changed, with the place it belongs to', () => {
    const g = doc([{ ...node('a', 'entry'), body: 'Waits for IA_Dodge', facts: [{ label: 'Engine check', items: ['FSTCondition(x)'] }] }, node('b')], [{ ...edge('a', 'b'), label: 'Low health', condition: 'HealthPct < 0.25' }], 'a');
    const out = sayPlainly({ form: 'states', checks: [], graph: g });
    expect(out.graph?.nodes[0].body).toBe('Waits for dodge');
    expect(out.graph?.nodes[0].facts).toBeUndefined();
    expect(out.graph?.edges[0].condition).toBe('Health < 25%');
    expect(out.asWritten?.map((x) => [x.at, x.text])).toEqual([['a', 'Waits for IA_Dodge'], ['a', 'FSTCondition(x)'], ['a>b', 'HealthPct < 0.25']]);
  });
});
