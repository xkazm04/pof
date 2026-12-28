/** A play-through of a game's imported story, said as leads about the quests of the board. */
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const TMP = vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-story-play-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/db/pof.db`;
  return dir;
});

import { GET as playGet } from '@/app/api/games/[gameId]/floor/story/play/[jobId]/route';
import { GET as fileGet } from '@/app/api/games/[gameId]/floor/story/file/route';
import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import { buildStory } from '@/lib/floor/read/story';
import { StoryFileSchema, StoryPlaySchema } from '@/lib/floor/model/storyPlay';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { setMeta } from '@/lib/game-status/writes';
import { registerGame } from '@/lib/games/registered/registeredGames';
import { findStoryGraphs, saveStoryGraph } from '@/lib/story/story-db-conn';
import { getWalkJob, startWalkJob } from '@/lib/story/walk-jobs';
import type { StoryGraph } from '@/lib/story/types';

const G = 'glass-ferry';
const good = <T extends { ok: boolean }>(r: T): T => { if (!r.ok) throw new Error(JSON.stringify(r)); return r; };
const link = (from: string, to: string, more: object = {}) => ({ id: `${from}>${to}`, from, to, kind: 'then', ...more });
const never = { var: 'key', op: '==', value: true };

/** Two quests: the second is behind a condition nothing ever makes true, and so is one of the two endings. */
const graph = (project: string, revision = 1): StoryGraph => ({
  format: 'pof.storygraph/1', project, graphId: 'main', revision, profile: {}, entries: ['go'],
  variables: [{ name: 'key', type: 'bool', domain: { values: [true, false] }, initial: false, writers: [], scope: 'playthrough', external: false }],
  budgets: { unit: 'words', basis: 'test', perClass: {} },
  nodes: [
    { id: 'go', kind: 'entry' }, { id: 'quay', kind: 'container', title: 'The quay', class: 'quest' }, { id: 'talk', kind: 'event' },
    { id: 'vault', kind: 'container', title: 'The vault', class: 'quest' }, { id: 'gold', kind: 'event' },
    { id: 'home', kind: 'ending' }, { id: 'rich', kind: 'ending' }, { id: 'stray', kind: 'event' },
  ],
  edges: [
    link('quay', 'talk', { kind: 'contains' }), link('vault', 'gold', { kind: 'contains' }),
    link('go', 'talk'), link('talk', 'home'), link('talk', 'gold', { when: never }), link('gold', 'rich'), link('talk', 'stray', { when: never }),
  ],
  endings: [{ node: 'home', label: 'Home' }, { node: 'rich', label: 'Rich' }],
}) as unknown as StoryGraph;

const read = (): FloorGame => { const g = floorGame(G); if (!g.ok) throw new Error(g.error.error); return g.data; };

async function walk(): Promise<string> {
  const [row] = findStoryGraphs('main', G);
  const job = startWalkJob(row.graph!, { seed: 1, samples: 40, graphHash: row.hash });
  await vi.waitFor(() => expect(getWalkJob(job.id)?.state).toBe('done'), { timeout: 10000 });
  return job.id;
}
const play = async (gameId: string, jobId: string) => playGet(new NextRequest('http://localhost/x'), { params: Promise.resolve({ gameId, jobId }) });
const file = async (project: string) =>
  StoryFileSchema.parse((await (await fileGet(new NextRequest(`http://localhost/x?project=${project}`), { params: Promise.resolve({ gameId: G }) })).json()).data);

beforeAll(() => {
  for (const [id, title] of [[G, 'Glass Ferry'], ['other-game', 'Other Game']]) {
    const root = path.join(TMP, 'games', id);
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(path.join(root, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id, title, engine: { kind: 'unity' } }));
    good(registerGame(root));
    good(setMeta(id, { pitch: 'A story.' }));
  }
  good(saveStoryGraph(graph(G), 'h1', []));
});
afterAll(() => { getStatusDb().close(); fs.rmSync(TMP, { recursive: true, force: true }); });

describe('the leads of a play-through', () => {
  it('names the quest and the ending nobody reached, and counts the parts that are no quest', async () => {
    const story = buildStory(read());
    const id = (title: string) => story?.quests.find((q) => q.title === title)?.id;
    const body = await (await play(G, await walk())).json();
    const got = StoryPlaySchema.parse(body.data);
    expect(got).toMatchObject({ hash: 'h1', outdated: false, plays: 40, elsewhere: 1 });
    expect(got.items.map((x) => [x.kind, x.quest])).toEqual([['unreached', id('The vault')], ['ending', null]]);
    expect(got.items[0].say).toBe('In 40 plays nobody reached \u201CThe vault\u201D.');
    expect(got.items[1].say).toContain('\u201CRich\u201D');
    // A lead is no problem of the story.
    expect(story?.problems.some((p) => got.items.some((x) => x.say === p.say))).toBe(false);
  });

  it('gives no leads once a newer version of the story was added', async () => {
    const job = await walk();
    good(saveStoryGraph(graph(G, 2), 'h2', []));
    const got = StoryPlaySchema.parse((await (await play(G, job)).json()).data);
    expect(got).toMatchObject({ hash: 'h1', outdated: true, items: [], elsewhere: 0 });
  });

  it('answers another game, and a job that is gone, with words', async () => {
    const job = await walk();
    expect((await play('other-game', job)).status).toBe(404);
    expect((await (await play(G, 'nope')).json()).error).toContain('gone');
  });
});

describe('which game a story file is for', () => {
  it('is this one, another by its title, or one Poof does not have', async () => {
    expect(await file(G)).toEqual({ here: true, title: null });
    expect(await file('other-game')).toEqual({ here: false, title: 'Other Game' });
    expect(await file('nobody')).toEqual({ here: false, title: null });
  });
});
