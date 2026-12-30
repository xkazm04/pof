/** The order of the acts: the plan, else the numbers in the names, and never the order in which quests were written down. */
import { describe, expect, it } from 'vitest';
import { orderActs } from '@/lib/floor/read/story/actOrder';
import { assemble } from '@/lib/floor/read/story/assemble';
import { createBoard } from '@/lib/floor/read/story/draft';
import { numbered } from '@/lib/floor/read/story/words';

const acts = (...titles: string[]) => titles.map((title) => ({ id: title.toLowerCase().replace(/\W/g, ''), title }));
const order = (plan: string[], named: string[]) => { const o = orderActs(acts(...plan), acts(...named)); return [o.acts.map((a) => a.title), o.unknown]; };

/** A story as records write it: `[title, act, needs]`, in the order they were written. */
function story(rows: [string, string, string[]][], plan: { id: string; title: string }[] = []) {
  const board = createBoard();
  for (const [title, act, needs] of rows) board.add({ id: title, title, kind: 'quest', from: 'records', rows: [], act, needs: needs.map((key) => ({ key, name: key })), state: 'unknown', source: 'invented for a test' });
  return assemble(board, plan, []);
}

describe('numbered', () => {
  it.each([['Act 3', 'act', 3], ['act-3', 'act', 3], ['act3', 'act', 3], ['Chapter IV: The Storm', 'chapter', 4], ['Part ii', 'part', 2], ['Act 12', 'act', 12]])('reads %s', (name, word, n) => {
    expect(numbered(name)).toEqual({ word, n });
  });
  it.each(['The Docks', 'Epilogue', 'Mix', 'Civil war', 'Act 1b', '1984'])('says no order for %s', (name) => { expect(numbered(name)).toBeNull(); });
});

describe('orderActs', () => {
  it('stands by number, whichever was named first, and keeps the others where they were met', () => {
    expect(order([], ['Act 3', 'Act 1', 'Act 2'])).toEqual([['Act 1', 'Act 2', 'Act 3'], 0]);
    expect(order([], ['Prologue', 'Act 3', 'Act 1'])).toEqual([['Prologue', 'Act 1', 'Act 3'], 1]);
    expect(order([], ['Act 1', 'Epilogue', 'Act 2'])).toEqual([['Act 1', 'Act 2', 'Epilogue'], 1]);
  });
  it('counts names without an order as not recorded, and a single act as nothing to order', () => {
    expect(order([], ['The Docks', 'The Storm'])).toEqual([['The Docks', 'The Storm'], 2]);
    expect(order([], ['The Docks'])).toEqual([['The Docks'], 0]);
  });
  it('the plan comes first; an act it does not have joins it by the plan\u2019s own numbers', () => {
    expect(order(['Act 1', 'Act 3'], ['Act 4', 'Act 2', 'Epilogue'])).toEqual([['Act 1', 'Act 2', 'Act 3', 'Act 4', 'Epilogue'], 1]);
    // The story is told backwards: the plan says so, and the numbers say nothing more.
    const back = orderActs(acts('Act 2', 'Act 1'), acts('Act 3'));
    expect([back.acts.map((a) => a.title), back.later('act1', 'act2'), back.later('act3', 'act1'), back.unknown]).toEqual([['Act 2', 'Act 1', 'Act 3'], true, false, 1]);
  });
});

describe('a story written down finale first', () => {
  const rows: [string, string, string[]][] = [['The siege', 'Act 3', ['The oath']], ['The lamp', 'Act 1', []], ['The oath', 'Act 2', ['The lamp']], ['After it', 'Act 3', ['The siege']]];
  it('has its acts in order and nothing wrong', () => {
    const s = story(rows);
    expect(s.acts.map((a) => a.title)).toEqual(['Act 1', 'Act 2', 'Act 3']);
    expect([s.problems, s.quests.filter((q) => q.stuck)]).toEqual([[], []]);
  });
  it('still reports a need of an act that is known to be later', () => {
    const s = story([...rows, ['Too early', 'Act 1', ['The siege']]]);
    expect(s.problems.map((p) => [p.kind, p.quests])).toEqual([['needs-later', ['Too early', 'The siege']]]);
  });
  it('reports none between acts nobody ordered, and says that the order is missing', () => {
    const named = rows.map(([t, a, n]): [string, string, string[]] => [t, { 'Act 1': 'The Docks', 'Act 2': 'The Storm', 'Act 3': 'Home' }[a]!, n]);
    const s = story(named);
    expect([s.problems, s.notRecorded.order]).toEqual([[], 3]);
    const plan = [{ id: 'a', title: 'Home' }, { id: 'b', title: 'The Storm' }, { id: 'c', title: 'The Docks' }];
    expect(story(named, plan).problems.map((p) => p.kind)).toContain('needs-later');
  });
});
