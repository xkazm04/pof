/** The Story map of one game: its records, its act plan, its imported story and the Hall, and never another game's. */
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const TMP = vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-story-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/db/pof.db`;
  return dir;
});

import { GET } from '@/app/api/games/[gameId]/floor/story/route';
import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import { buildL1 } from '@/lib/floor/read/l1';
import { buildStory } from '@/lib/floor/read/story';
import { FloorStorySchema, type FloorStory } from '@/lib/floor/model/story';
import { setProduction } from '@/lib/game-status/productionWrites';
import { removeRecords, setRecords } from '@/lib/game-status/records';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { setMeta } from '@/lib/game-status/writes';
import { registerGame } from '@/lib/games/registered/registeredGames';
import { saveStoryGraph } from '@/lib/story/story-db-conn';
import type { StoryGraph } from '@/lib/story/types';

const ok = <T extends { ok: boolean }>(r: T): T => { if (!r.ok) throw new Error(JSON.stringify(r)); return r; };
function game(id: string) {
  const root = path.join(TMP, 'games', id);
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id, title: id, engine: { kind: 'unity' } }));
  ok(registerGame(root));
  ok(setMeta(id, { pitch: 'A story.' }));
}
const read = (id: string): FloorGame => { const g = floorGame(id); if (!g.ok) throw new Error(g.error.error); return g.data; };
const story = (id: string): FloorStory => FloorStorySchema.parse(buildStory(read(id)));
const quest = (s: FloorStory, id: string) => { const q = s.quests.find((x) => x.id === id); if (!q) throw new Error(`no quest ${id}`); return q; };

const graph = (project: string, nodes: unknown[], edges: unknown[], extra: object = {}): StoryGraph => ({
  format: 'pof.storygraph/1', project, graphId: 'main', revision: 1, profile: {}, variables: [], entries: ['go'], endings: [],
  budgets: { unit: 'words', basis: 'test', perClass: {} }, nodes: [{ id: 'go', kind: 'entry' }, ...nodes], edges, ...extra,
}) as unknown as StoryGraph;
const link = (from: string, to: string, more: object = {}) => ({ id: `${from}>${to}`, from, to, kind: 'then', ...more });
const G = 'tin-harbour';

beforeAll(() => {
  game(G);
  ok(setProduction(G, { acts: [{ id: 'act-1', label: 'The Docks', beats: [{ label: 'Arrive', state: 'done' }, { label: 'Meet Oda', state: 'todo' }] }, { id: 'act-2', label: 'The Storm', beats: [] }] }));
  ok(setRecords(G, {
    collection: 'quests', label: 'Quests', by: 'agent', parts: ['Written', 'In game'], records: [
      { id: 'lamp', name: 'Light the lamp', summary: 'x'.repeat(900), data: { act: 'the docks', place: 'Pier', storyline: 'Oda', needs: [], steps: Array.from({ length: 20 }, (_, i) => `step ${i}`), choice: true }, parts: { Written: { state: 'done' } } },
      { id: 'rope', name: 'Find the rope', data: { act: 'ACT 1', place: 'pier', storyline: 'oda', needs: ['lamp', 'jobs/nets'] } },
      { id: 'early', name: 'Too early', data: { act: 'act-1', needs: 'flood' } },
      { id: 'flood', name: 'The flood', data: { act: 'The Storm', needs: ['golden-key', 'tools/oar'] } },
      { id: 'coda', name: 'Coda', data: { act: 'Epilogue' } },
      { id: 'bare', name: 'Nothing known' },
    ],
  }));
  ok(setRecords(G, { collection: 'jobs', label: 'Jobs', by: 'agent', records: [{ id: 'nets', name: 'Mend the nets', state: 'done', data: { act: 'The Docks', needs: [] } }] }));
  ok(setRecords(G, { collection: 'tools', label: 'Tools', by: 'agent', records: [{ id: 'oar', name: 'Oar', data: { needs: ['plank'] } }, { id: 'plank', name: 'Plank', data: { act: 'act-1' } }] }));
  const db = getStatusDb();
  db.prepare(`INSERT INTO gs_thoughts (game_id, id, kind, text, title, room, state, part_index, reason, branch, work_run_id, fitting, recipe_json, session_id, worktree, turns, created_at, updated_at, ended_at, records_json)
    VALUES (?, 't-0000abcd', 'mission', 'text', 'A better rope', 'quests', 'stuck', 0, 'Which rope?', NULL, '', 0, NULL, NULL, NULL, 0, '2026-12-20T00:00:00.000Z', '2026-12-20T00:00:00.000Z', NULL, ?)`)
    .run(G, JSON.stringify({ room: 'quests', roomName: 'Quests', report: 'records', collection: 'quests', items: [{ id: 'rope', name: 'Find the rope', open: [] }] }));
  // Another game's story must never be shown for this one.
  ok(saveStoryGraph(graph('other-game', [{ id: 'q1', kind: 'container', title: 'A stranger' }], []), 'h0', []));
});
afterAll(() => { getStatusDb().close(); fs.rmSync(TMP, { recursive: true, force: true }); });

describe('the quests of the records and the act plan', () => {
  it('counts what the acts and quests rooms count, with their states', () => {
    const s = story(G);
    const acts = buildL1(read(G), 'acts')!, quests = buildL1(read(G), 'quests')!;
    const beats = acts.rows.filter((r) => r.kind === 'beat');
    expect(s.quests.filter((q) => q.kind === 'main').map((q) => [q.title, q.state])).toEqual(beats.map((r) => [r.name, r.coverage.beats]));
    expect(s.quests.filter((q) => q.kind === 'quest' && !q.id.startsWith('jobs/')).map((q) => [q.id, q.state])).toEqual(quests.rows.map((r) => [r.id, r.record]));
    expect(s.quests.map((q) => q.id)).toContain('jobs/nets');
    expect(s.quests.some((q) => q.id.startsWith('tools/'))).toBe(false);
  });

  it('orders the recorded acts first and matches names however they are spelled', () => {
    const s = story(G);
    expect(s.acts.map((a) => a.title)).toEqual(['The Docks', 'The Storm', 'Epilogue']);
    expect(quest(s, 'lamp').act).toBe('act-1');
    expect(quest(s, 'rope').act).toBe('act-1');
    expect(s.places).toEqual([{ id: 'pier', name: 'Pier' }]);
    expect(s.lines).toEqual([{ id: 'pier/oda', name: 'Oda', place: 'pier' }]);
  });

  it('keeps the words short and says the page and what a thought hands over', () => {
    const q = quest(story(G), 'lamp');
    expect(q.steps).toHaveLength(12);
    expect(q.summary!.length).toBeLessThanOrEqual(400);
    expect(q).toMatchObject({ choice: true, page: { room: 'quests', kind: 'pipeline', key: 'quests.lamp' }, tell: { room: 'quests', id: 'lamp' } });
    expect(q.why).toContain('In game: Nobody has reported on it.');
  });

  it('works out one list of problems, and marks who is stuck', () => {
    const s = story(G);
    expect(s.problems.map((p) => [p.kind, p.quests.join(' ')])).toEqual([['needs-later', 'early flood'], ['lost-need', 'flood']]);
    expect(quest(s, 'rope').needs).toEqual(['lamp', 'jobs/nets']);
    expect(quest(s, 'flood').needs).toEqual([]);
    expect(quest(s, 'flood').stuck?.kind).toBe('cause');
    expect(s.problems[1].say).toContain('golden key');
    expect(s.notRecorded).toEqual({ act: 1, place: 5, line: 5, needs: 2, order: 1 });
  });

  it('marks the quest a waiting thought was handed', () => {
    const s = story(G);
    expect(quest(s, 'rope').you).toMatchObject({ hall: { kind: 'operation', id: `${G}:thought:t-0000abcd` } });
    expect(quest(s, 'rope').you?.say).toContain('Which rope?');
    expect(quest(s, 'lamp').you).toBeUndefined();
  });

  it('the route answers it, and the next read sees a change', async () => {
    const get = async () => (await (await GET(new NextRequest(`http://localhost/api/games/${G}/floor/story`), { params: Promise.resolve({ gameId: G }) })).json()) as { success: boolean; data: FloorStory };
    const before = await get();
    expect(before.success).toBe(true);
    expect((await get()).data.quests).toHaveLength(before.data.quests.length);
    ok(removeRecords(G, { collection: 'quests', ids: ['bare'], reason: 'test' }));
    expect((await get()).data.quests).toHaveLength(before.data.quests.length - 1);
  });
});

describe('the imported story of the game', () => {
  it('adds links and choices to the quests it names, and says what it could not place', () => {
    ok(saveStoryGraph(graph(G, [
      { id: 'n1', kind: 'container', title: 'Lamp', realises: [{ catalogId: 'quests', entityId: 'lamp' }] },
      { id: 'pick', kind: 'choice', parent: 'n1', options: [{ id: 'a' }, { id: 'b' }] },
      { id: 'coda', kind: 'container', title: 'Coda' },
      { id: 'rope', kind: 'container', title: 'Rope' },
      { id: 'side', kind: 'container', title: 'A side tale' },
    ], [link('go', 'n1'), link('n1', 'coda'), link('rope', 'coda')]), 'h1', []));
    const s = story(G);
    expect(quest(s, 'coda').after).toEqual(['lamp', 'rope']);
    expect(quest(s, 'lamp').choice).toBe(true);
    expect(s.quests.some((q) => q.id.startsWith('story:'))).toBe(false);
    expect(s.notes.join(' ')).toContain('1 part of the imported story is no quest of the game.');
    expect(s.imported).toMatchObject({ project: G, graphId: 'main', hash: 'h1' });
  });

  it('is the whole board when nothing else has a quest, with its checks in plain words', () => {
    const id = 'ash-road';
    game(id);
    expect(buildStory(read(id))).toBeNull();
    ok(saveStoryGraph(graph(id, [
      { id: 'a1', kind: 'container', class: 'x.act', title: 'Act 1' },
      { id: 'q1', kind: 'container', parent: 'a1', title: 'Cross the pass' },
      { id: 'e1', kind: 'event', parent: 'q1', title: 'Climb' },
      { id: 'q2', kind: 'container', parent: 'a1', title: 'Camp' },
      { id: 'e2', kind: 'event', parent: 'q2', title: 'Rest' },
    ], [link('go', 'e1'), link('q1', 'q2', { mode: 'all' })], { profile: { nodeClasses: [{ id: 'x.act', coreKind: 'container', label: 'Act' }] } }), 'h2', []));
    const s = story(id);
    expect(s.quests.map((q) => [q.id, q.title, q.act, q.steps?.[0]])).toEqual([['story:q1', 'Cross the pass', 'act1', 'Climb'], ['story:q2', 'Camp', 'act1', 'Rest']]);
    expect(s.acts).toEqual([{ id: 'act1', title: 'Act 1' }]);
    expect(quest(s, 'story:q2').needs).toEqual(['story:q1']);
    for (const p of s.problems) { expect(p.kind).toBe('story-check'); expect(p.say).not.toMatch(/[A-Z]{3,}_|\be[12]\b/); expect(s.quests.map((q) => q.id)).toContain(p.quests[0]); }
  });

  it('a story that can not be read is a note, never an empty story', () => {
    const id = 'mute-bay';
    game(id);
    ok(saveStoryGraph(graph(id, [], []), 'h3', []));
    getStatusDb().prepare("UPDATE story_graphs SET json = '{}' WHERE project = ?").run(id);
    const s = story(id);
    expect(s.quests).toEqual([]);
    expect(s.notes.join(' ')).toContain('can not be read');
  });
});

describe('at 800 quests', () => {
  it('reads in well under a second', () => {
    const id = 'vast';
    game(id);
    const records = Array.from({ length: 800 }, (_, i) => ({
      id: `q-${i}`, name: `Quest number ${i} of a long road`, summary: 'What happens in it, told in a sentence or two. '.repeat(4),
      data: { act: `Act ${1 + Math.floor(i / 160)}`, place: `Place ${i % 8}`, storyline: `Giver ${i % 40}`, needs: i % 9 ? [`q-${i - 1}`] : [], steps: ['Go there', 'Find it', 'Bring it back'] },
      parts: { Written: { state: 'done' as const }, 'In game': { state: 'partial' as const, note: 'Half of it plays.' } },
    }));
    for (let i = 0; i < 800; i += 400) ok(setRecords(id, { collection: 'quests', label: 'Quests', parts: ['Written', 'In game'], by: 'agent', records: records.slice(i, i + 400) }));
    const g = read(id);
    const at = performance.now();
    const built = buildStory(g);
    const ms = performance.now() - at;
    const s = FloorStorySchema.parse(built);
    const kb = Math.round(Buffer.byteLength(JSON.stringify(s)) / 1024);
    process.stdout.write(`[story] 800 quests read in ${Math.round(ms)} ms, answer ${kb} KB\n`);
    expect(s.quests).toHaveLength(800);
    expect(ms).toBeLessThan(1000);
    expect(kb).toBeLessThan(1500);
  });

  it('stays small and quick with a choice in every quest and twelve endings', () => {
    const id = 'vast-told', nodes: unknown[] = [], edges: unknown[] = [];
    game(id);
    for (let i = 0; i < 800; i++) {
      const q = `q${i}`;
      nodes.push({ id: q, kind: 'container', class: 'quest', title: `Quest number ${i} of a long road` }, { id: `${q}c`, kind: 'choice', parent: q, text: 'Do you take what the harbour master offers you tonight?' });
      for (const way of ['a', 'b']) nodes.push({ id: `${q}${way}`, kind: 'event', parent: q });
      edges.push(
        { ...link(`${q}c`, `${q}a`), kind: 'option', label: 'Take it and keep quiet about it', writes: [{ var: `v${i}`, op: 'set', value: true }] },
        { ...link(`${q}c`, `${q}b`), kind: 'option', label: 'Leave it where it is' },
        link(`${q}a`, `q${i + 1}c`), link(`${q}b`, `q${i + 1}c`, i % 7 ? {} : { when: { var: `v${i}`, op: '==', value: true } }),
      );
    }
    const endings = Array.from({ length: 12 }, (_, k) => ({ node: `e${k}`, label: `Ending number ${k}` }));
    nodes.push({ id: 'q800c', kind: 'event' }, ...endings.map((e) => ({ id: e.node, kind: 'ending' })));
    edges.push(link('go', 'q0c'), ...endings.map((e) => link('q800c', e.node)));
    const variables = Array.from({ length: 800 }, (_, i) => ({ name: `v${i}`, type: 'bool', domain: { values: [true, false] }, initial: false, writers: [], scope: 'playthrough', external: false }));
    ok(saveStoryGraph(graph(id, nodes, edges, { endings, variables }), 'h9', []));
    const g = read(id);
    const at = performance.now();
    const built = buildStory(g);
    const ms = performance.now() - at;
    const s = FloorStorySchema.parse(built);
    const kb = (x: object) => Math.round(Buffer.byteLength(JSON.stringify(x)) / 1024);
    const bare = { ...s, endings: undefined, quests: s.quests.map((q) => ({ ...q, choices: undefined })) };
    process.stdout.write(`[story] 800 imported quests read in ${Math.round(ms)} ms, answer ${kb(bare)} KB without choices and endings, ${kb(s)} KB with\n`);
    expect([s.quests.length, s.quests.filter((q) => q.choices?.length).length, s.endings?.length]).toEqual([800, 800, 12]);
    expect(kb(s)).toBeLessThan(1500);
  });
});
