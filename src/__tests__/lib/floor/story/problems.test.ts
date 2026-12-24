/** What keeps the player from a quest: each kind of problem, and who is stuck by it. */
import { describe, expect, it } from 'vitest';
import { judge, type Node } from '@/lib/floor/read/story/problems';

const n = (id: string, over: Partial<Node> = {}): Node => ({ id, title: id.toUpperCase(), act: 0, needs: [], after: [], lost: [], ...over });
const marks = (nodes: Node[]) => { const j = judge(nodes); return { kinds: j.problems.map((p) => [p.kind, p.quests.join(' ')]), stuck: Object.fromEntries([...j.stuck].map(([k, v]) => [k, v.kind])), says: j.problems.map((p) => p.say) }; };

describe('judge', () => {
  it('finds nothing wrong in a story that runs forward', () => {
    expect(marks([n('a'), n('b', { act: 1, needs: ['a'] }), n('c', { act: null, needs: ['b'] })])).toMatchObject({ kinds: [], stuck: {} });
  });

  it('marks a need of a later act on the quest, and all that need it', () => {
    const got = marks([n('a', { needs: ['z'] }), n('b', { act: 1, needs: ['a'] }), n('z', { act: 2 })]);
    expect(got.kinds).toEqual([['needs-later', 'a z']]);
    expect(got.stuck).toEqual({ a: 'cause', b: 'after' });
    expect(got.says[0]).toBe('\u201CA\u201D needs \u201CZ\u201D, which comes in a later act.');
  });

  it('reports one problem for one loop, whatever its length, and a quest that needs itself', () => {
    const got = marks([n('a', { needs: ['c'] }), n('b', { needs: ['a'] }), n('c', { needs: ['b'] }), n('d', { needs: ['c'] }), n('e', { needs: ['e'] })]);
    expect(got.kinds).toEqual([['loop', 'a b c'], ['loop', 'e']]);
    expect(got.stuck).toEqual({ a: 'cause', b: 'cause', c: 'cause', d: 'after', e: 'cause' });
  });

  it('a loop with a way in from outside is no loop; without one it is', () => {
    expect(marks([n('s'), n('a', { after: ['b', 's'] }), n('b', { needs: ['a'] })])).toMatchObject({ kinds: [], stuck: {} });
    expect(marks([n('a', { after: ['b'] }), n('b', { after: ['a'] })]).kinds).toEqual([['loop', 'a b']]);
  });

  it('with alternatives a quest is stuck only when no way in is left', () => {
    const lost = [{ ref: 'ghost', name: 'ghost' }];
    const got = marks([n('a'), n('x', { lost }), n('open', { after: ['x', 'a'] }), n('shut', { after: ['x', 'y'] }), n('y', { needs: ['x'] })]);
    expect(got.kinds).toEqual([['lost-need', 'x']]);
    expect(got.stuck).toEqual({ x: 'cause', y: 'after', shut: 'after' });
  });

  it('every stuck cause stands in a problem, and every problem in a quest', () => {
    const nodes = [n('a', { needs: ['b'] }), n('b', { needs: ['a'], lost: [{ ref: 'q_x', name: null }] }), n('c', { needs: ['d'] }), n('d', { act: 3 })];
    const j = judge(nodes);
    for (const [id, s] of j.stuck) if (s.kind === 'cause') expect(j.problems.some((p) => p.quests.includes(id))).toBe(true);
    for (const p of j.problems) expect(j.stuck.has(p.quests[0])).toBe(true);
  });

  it('walks a chain of 5,000 without running out of stack', () => {
    const chain = Array.from({ length: 5000 }, (_, i) => n(`q${i}`, { needs: i ? [`q${i - 1}`] : ['q4999'] }));
    expect(judge(chain).problems).toHaveLength(1);
  });
});
