import test from 'node:test';
import assert from 'node:assert/strict';
import { STATUS_TOOLS } from './tools/status.js';
import { STORY_IDS_SHOWN, STORY_PROBLEMS_SHOWN } from './tools/storyRead.js';
import type { PofClient } from './pofClient.js';

/** `poof_status_get { part: "story" }` and the guide's topic: bounded at 800 quests, never the whole list. */

const tool = (name: string) => STATUS_TOOLS.find((t) => t.name === name)!;

function story(n: number) {
  const quests = Array.from({ length: n }, (_, i) => ({
    id: `q-${i}`, title: `Quest ${i}`, kind: 'quest', act: i % 2 ? 'a1' : null, place: null, line: null,
    needs: i ? [`q-${i - 1}`] : [], after: [], state: 'unknown', summary: 'words '.repeat(60),
  }));
  const problems = Array.from({ length: 100 }, (_, i) => ({ id: `p${i}`, kind: 'lost-need', say: `Problem ${i}`, quests: [`q-${i}`] }));
  return { acts: [{ id: 'a1' }], places: [], lines: [], quests, problems, notRecorded: { act: n / 2, place: n, line: n, needs: 0 }, sources: ['records'], notes: [] };
}

const client = (data: unknown, asked: string[] = []) => ({ get: async (p: string) => { asked.push(p); return data; } }) as unknown as PofClient;
const read = async (data: unknown, args: Record<string, unknown> = {}) => await tool('poof_status_get').handler({ gameId: 'demo', part: 'story', ...args }, client(data)) as any;

test('the overview counts, names the first gaps and pages the problems', async () => {
  const asked: string[] = [];
  await tool('poof_status_get').handler({ gameId: 'demo', part: 'story' }, client(story(800), asked));
  assert.deepEqual(asked, ['/api/games/demo/floor/story']);
  const out = await read(story(800));
  assert.equal(out.counts.quests, 800);
  assert.equal(out.notRecorded.place.count, 800);
  assert.equal(out.notRecorded.place.ids.length, STORY_IDS_SHOWN);
  assert.equal(out.problems.total, 100);
  assert.equal(out.problems.items.length, STORY_PROBLEMS_SHOWN);
  assert.equal((await read(story(800), { from: out.problems.next })).problems.items[0].say, `Problem ${STORY_PROBLEMS_SHOWN}`);
  assert.equal(out.quests, undefined);
  assert.ok(JSON.stringify(out).length < 12_000);
});

test('with an id: that quest, what it needs and what it opens', async () => {
  const out = await read(story(800), { id: 'q-5' });
  assert.deepEqual(out.needs.map((q: any) => q.id), ['q-4']);
  assert.deepEqual(out.opens.map((q: any) => q.id), ['q-6']);
  assert.equal(out.problems[0].say, 'Problem 5');
  await assert.rejects(read(story(800), { id: 'q-9999' }), /no quest "q-9999"/);
});

test('counts the endings, and with an id gives the quest its choices, bounded', async () => {
  const data = story(10) as any;
  data.endings = [{ id: 'ending-1', name: 'Home', from: ['q-1'] }];
  data.quests[5].choices = Array.from({ length: 25 }, (_, i) => ({ ask: `Question ${i}`, verdict: 'nothing', answers: [{ say: 'Yes' }] }));
  assert.equal((await read(data)).counts.endings, 1);
  const out = await read(data, { id: 'q-5' });
  assert.equal(out.quest.choices[0].ask, 'Question 0');
  assert.deepEqual([out.quest.choices.length, out.quest.moreChoices], [20, 5]);
});

test('a game with no quest says how to record one; the guide answers the topic', async () => {
  assert.match(String((await read(null)).note), /topic: "story"/);
  assert.match(String(await tool('poof_status_guide').handler({ topic: 'story' }, client(null))), /## A record's `data`/);
  assert.doesNotMatch(String(await tool('poof_status_guide').handler({}, client(null))), /## A record's `data`/);
});
