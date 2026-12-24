/** What a choice of the imported story changes, said in the board's words, and its endings. */
import { describe, expect, it } from 'vitest';
import { storyChecks } from '@/lib/floor/read/story/checks';
import { addChoices } from '@/lib/floor/read/story/choices';
import type { Draft } from '@/lib/floor/read/story/draft';
import { resolveContainment } from '@/lib/story/structure';
import type { StoryEdge, StoryEnding, StoryNode, StoryVariable } from '@/lib/story/types';
import { link, node, story, variable } from '../../story/_known';

const quest = (id: string, title: string) => node(id, 'container', { title, class: 'quest' });
const line = (id: string, parent: string, rest: Partial<StoryNode> = {}) => node(id, 'event', { parent, ...rest });
const option = (from: string, to: string, say: string, rest: Partial<StoryEdge> = {}) => link(from, to, { kind: 'option', optionId: say, label: say, ...rest });
const flag = (name: string, rest: Partial<StoryVariable> = {}) => variable({ name, type: 'bool', ...rest });
const set = (name: string) => [{ var: name, op: 'set' as const, value: true }];
const is = (name: string) => ({ var: name, op: '==' as const, value: true });

/** Quest drafts for the containers, found through containment, as the reader's `ownerOf` does. */
function read(nodes: StoryNode[], edges: StoryEdge[], extra: { variables?: StoryVariable[]; endings?: (string | StoryEnding)[] } = {}) {
  const graph = story({ nodes: [node('START', 'entry'), ...nodes], edges, endings: extra.endings ?? [], variables: extra.variables });
  const { parentOf } = resolveContainment(graph, new Set(graph.nodes.map((n) => n.id)));
  const drafts = new Map(graph.nodes.filter((n) => n.class === 'quest').map((n) => [n.id, { id: `story:${n.id}`, title: n.title } as Draft]));
  const ownerOf = (id: string) => { for (let at: string | undefined = id; at !== undefined; at = parentOf.get(at)) { const d = drafts.get(at); if (d) return d; } return undefined; };
  const endings = addChoices(graph, ownerOf);
  return { endings, choices: (id: string) => drafts.get(id)!.choices! };
}

const ask = (parent: string) => node('ask', 'choice', { parent, text: 'Take the money?' });
const base = [quest('dock', 'The dock'), line('after', 'dock'), quest('bank', 'The bank'), line('vault', 'bank'), node('end', 'ending', { title: 'Going home' })];

describe('what a choice changes', () => {
  it('names the later quest that depends on what one answer does', () => {
    const got = read([...base, ask('dock')], [
      link('START', 'ask'), option('ask', 'after', 'Take it', { writes: set('paid') }), option('ask', 'after', 'Leave it'),
      link('after', 'vault'), link('vault', 'end', { when: is('paid') }),
    ], { variables: [flag('paid')] }).choices('dock');
    expect(got).toEqual([{ ask: 'Take the money?', verdict: 'later', on: ['story:bank'], answers: [{ say: 'Take it', to: ['story:bank'] }, { say: 'Leave it', to: ['story:bank'] }] }]);
  });

  it('says it decides an ending, and which answer opens it', () => {
    const got = read([...base, ask('dock'), node('other', 'ending')], [
      link('START', 'ask'), option('ask', 'after', 'Take it', { writes: set('paid') }), option('ask', 'after', 'Leave it'),
      link('after', 'end'), link('after', 'other'),
    ], { variables: [flag('paid')], endings: [{ node: 'end', label: 'Rich', when: is('paid') }, 'other'] }).choices('dock');
    expect(got[0].verdict).toBe('ending');
    expect(got[0].answers[0].opens).toEqual(['Rich']);
    expect(got[0].answers[1].opens).toBeUndefined();
  });

  it('says it changes nothing later when the answers meet again and nothing reads what they did', () => {
    const got = read([...base, ask('dock'), node('aside', 'event', { title: 'A shrug' })], [
      link('START', 'ask'), option('ask', 'aside', 'Shrug', { writes: set('shrugged') }), option('ask', 'after', 'Nod'), link('aside', 'after'), link('after', 'vault'),
    ], { variables: [flag('shrugged')] }).choices('dock');
    expect(got[0]).toMatchObject({ verdict: 'nothing', answers: [{ parts: ['A shrug'] }, { to: ['story:bank'] }] });
    expect(got[0].on).toBeUndefined();
  });

  it('names the quests only one answer leads to', () => {
    const got = read([...base, ask('dock'), quest('pier', 'The pier'), line('boat', 'pier')], [
      link('START', 'ask'), option('ask', 'vault', 'To the bank'), option('ask', 'boat', 'To the pier'),
    ]).choices('dock');
    expect(got[0]).toMatchObject({ verdict: 'later', on: ['story:bank', 'story:pier'] });
  });

  it('gives no verdict in code words: what only code can name is said to be there, and no name leaks', () => {
    const got = read([...base, ask('dock')], [
      link('START', 'ask'), option('ask', 'after', 'Take it', { writes: set('karma_x9') }), option('ask', 'after', 'Leave it'),
    ], { variables: [flag('karma_x9', { external: true })] }).choices('dock');
    expect(got[0]).toMatchObject({ unsaid: true });
    expect(got[0].verdict).toBeUndefined();
    expect(JSON.stringify(got)).not.toMatch(/karma|after/);
  });

  it('says a later part of the same quest depends on it', () => {
    const got = read([...base, ask('dock'), line('reply', 'dock')], [
      link('START', 'ask'), option('ask', 'after', 'Take it', { writes: set('paid') }), option('ask', 'after', 'Leave it'), link('after', 'reply', { when: is('paid') }),
    ], { variables: [flag('paid')] }).choices('dock');
    expect(got[0]).toMatchObject({ verdict: 'later', here: true });
  });
});

describe('a choice with two answers alike among three', () => {
  it('is said as that, so the problem and the verdict can both be true', () => {
    const nodes = [...base, ask('dock'), node('other', 'ending')];
    const edges = [
      link('START', 'ask'), option('ask', 'after', 'Take it', { writes: set('paid') }), option('ask', 'after', 'Leave it'), option('ask', 'after', 'Walk off'),
      link('after', 'end'), link('after', 'other'),
    ];
    const extra = { variables: [flag('paid')], endings: [{ node: 'end', label: 'Rich', when: is('paid') }, 'other'] };
    expect(read(nodes, edges, extra).choices('dock')[0].verdict).toBe('ending');
    const graph = story({ nodes: [node('START', 'entry'), ...nodes], edges, ...extra });
    const found = storyChecks(graph, () => ({ id: 'story:dock', title: 'The dock' })).problems.map((p) => p.say);
    expect(found).toContain('\u201CThe dock\u201D has a choice where two answers do the same.');
    expect(found.join(' ')).not.toContain('changes nothing');
  });
});

describe('the endings of the imported story', () => {
  it('names each with the quests that lead straight to it, and says which no way leads to', () => {
    const { endings } = read([...base, node('mid', 'event'), node('lost', 'ending'), node('deaf', 'event')], [
      link('START', 'after'), link('after', 'mid'), link('mid', 'end'), link('vault', 'end'), link('deaf', 'lost'),
    ], { endings: ['end', 'lost'] });
    expect(endings).toEqual([
      { id: 'ending-1', name: 'Going home', from: ['story:bank', 'story:dock'] },
      { id: 'ending-2', name: 'Ending 2', from: [], unreached: true },
    ]);
  });
});
