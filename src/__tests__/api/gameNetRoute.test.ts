import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as GET_AFFECTS } from '@/app/api/games/[gameId]/net/affects/route';
import { GET as GET_NODE } from '@/app/api/games/[gameId]/net/node/route';
import { GET as GET_STALE } from '@/app/api/games/[gameId]/net/stale/route';
import { GET as GET_BRIEF } from '@/app/api/games/[gameId]/brief/route';
import { POST } from '@/app/api/games/[gameId]/status/write/route';
import { registerGame } from '@/lib/games/registered/registeredGames';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { gameNet } from '@/lib/game-net/read';
import { mintGateToken } from '@/lib/voice/gate';

const gameId = 'game-net-fixture';
const root = path.join(path.dirname(process.env.POF_DB_PATH!), gameId);
const ctx = { params: Promise.resolve({ gameId }) };
const url = 'http://localhost:3000/api/games/' + gameId;
const headers = { host: 'localhost:3000', 'content-type': 'application/json' };

beforeAll(() => {
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, 'pof.game.json'), JSON.stringify({
    format: 'pof.game/1', id: gameId, title: 'Net fixture', engine: { kind: 'other', name: 'Bevy' },
  }));
  expect(registerGame(root).ok).toBe(true);
});
afterAll(() => getStatusDb().close());

const envelope = async (res: Response) => ({ status: res.status, data: (await res.json()).data });
const write = (body: object, extra = {}) => POST(new NextRequest(url + '/status/write', {
  method: 'POST', headers: { ...headers, ...extra }, body: JSON.stringify(body),
}), ctx).then(envelope);
const read = (get: typeof GET_NODE, query: string) => get(new NextRequest(url + query), ctx).then(envelope);

it('reads links, decisions, rules, impact, stale reviews and a bounded task brief through the same status', async () => {
  expect(await write({ op: 'setMeta', pitch: 'Find the shore.', phase: 'Design' })).toMatchObject({ status: 200 });
  expect(await write({ op: 'setRecords', collection: 'fixtures', label: 'Fixtures', parts: ['Design'], records: [
    { id: 'shore', name: 'Northern Shore' },
    { id: 'light', name: 'Coastal Lantern', links: [{ collection: 'fixtures', id: 'shore', why: 'Lights the shore' }] },
  ] })).toMatchObject({ status: 200 });
  expect(await write({ op: 'setRules', rules: [{ id: 'description', title: 'Describe the lantern', from: 'story.cast',
    collection: 'fixtures', where: [{ path: 'name', is: ['Coastal Lantern'] }], must: { kind: 'has', path: 'summary' } }] })).toMatchObject({ status: 200 });
  expect(await read(GET_AFFECTS, '/net/affects')).toMatchObject({ status: 400 });
  expect(await read(GET_AFFECTS, '/net/affects?of=fixtures/shore&depth=7')).toMatchObject({ status: 400 });
  expect(await read(GET_NODE, '/net/node?id=fixtures/missing')).toMatchObject({ status: 404 });
  expect((await GET_AFFECTS(new NextRequest(url + '/net/affects?of=fixtures/shore'), { params: Promise.resolve({ gameId: 'missing-net-game' }) })).status).toBe(404);

  expect(await read(GET_AFFECTS, '/net/affects?of=fixtures/shore&of=record:fixtures/missing')).toMatchObject({
    status: 200, data: { affected: [{ node: 'record:fixtures/light', sure: true }], unknown: ['record:fixtures/missing'] },
  });
  const door = await read(GET_NODE, '/net/node?id=fixtures/light');
  expect(door.data.standsOn).toEqual(expect.arrayContaining([
    expect.objectContaining({ how: 'links', why: 'Lights the shore', node: expect.objectContaining({ id: 'record:fixtures/shore' }), href: expect.stringContaining('fixtures.shore') }),
    expect.objectContaining({ how: 'governed-by', to: 'rule:description' }),
  ]));
  const decision = await write({ op: 'writeDecision', dimension: 'story.cast', action: 'confirm', value: 'The keeper stays.' });
  expect(decision).toMatchObject({ status: 200, data: { affects: { count: 2, sure: 2 } } });

  const db = getStatusDb();
  db.prepare("UPDATE gs_records SET updated_at = ? WHERE game_id = ? AND id = 'light'").run('2025-01-01T00:00:00.000Z', gameId);
  const updated = await write({ op: 'setRecords', collection: 'fixtures', records: [{ id: 'shore', summary: 'A new coast.' }, { id: 'light' }] });
  expect(updated.data.affects).toEqual({ count: 1, sure: 1, first: [{ id: 'record:fixtures/light', name: 'Coastal Lantern' }] });
  const noChange = await write({ op: 'setRecords', collection: 'fixtures', records: [{ id: 'shore', summary: 'A new coast.' }] });
  expect(noChange.data.affects).toBeUndefined();
  expect(await read(GET_STALE, '/net/stale?kind=record&limit=1')).toMatchObject({ data: { stale: [{ node: 'record:fixtures/light' }] } });
  expect(await write({ op: 'looked', nodes: ['fixtures/light', 'fixtures/missing'] })).toMatchObject({ status: 404 });
  expect(db.prepare('SELECT * FROM gs_looked WHERE game_id = ?').all(gameId)).toEqual([]);
  expect(await write({ op: 'looked', nodes: ['fixtures/light'], by: 'owner' })).toMatchObject({ status: 403 });
  expect(await write({ op: 'looked', nodes: ['fixtures/light'], by: 'owner' }, { 'x-poof-gate': mintGateToken().token, 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors' })).toMatchObject({ status: 200 });
  expect(await read(GET_STALE, '/net/stale?kind=record')).toMatchObject({ data: { stale: [] } });
  const brief = await read(GET_BRIEF, '/brief?task=Change+the+Coastal+Lantern&tokens=500');
  expect(brief).toMatchObject({ status: 200, data: { matched: 'named' } });
  expect(brief.data.text).toContain('Describe the lantern');
  expect(brief.data.text).toContain('The keeper stays.');
  expect(brief.data.tokens).toBeLessThanOrEqual(500);
  expect(await read(GET_BRIEF, '/brief?task=x&tokens=499')).toMatchObject({ status: 400 });
  expect(await read(GET_BRIEF, '/brief?task=qxz')).toMatchObject({ data: { matched: 'none', text: expect.stringContaining('Find the shore.') } });

  const report = await write({ op: 'report', title: 'Rework the lantern', made: [{ node: 'fixtures/light', says: 'Updated model' }] });
  expect(report).toMatchObject({ status: 200, data: { state: 'done', rulesBroken: [{ rule: 'description' }], notProven: [expect.stringContaining('Design')] } });
  expect(db.prepare('SELECT text FROM gs_task_reports WHERE game_id = ? AND work_id = ?').get(gameId, report.data.id)).toMatchObject({ text: expect.stringContaining('Reported:') });
  const removal = await write({ op: 'removeRecords', collection: 'fixtures', ids: ['shore'], reason: 'Moved' });
  expect(removal.data.affects.count).toBe(1);
  expect((await read(GET_NODE, '/net/node?id=fixtures/light')).data.lost).toEqual([{ from: 'record:fixtures/light', to: 'record:fixtures/shore', why: 'Lights the shore' }]);
});

it('keeps the graph across unrelated table writes and builds a new one when a record changes', async () => {
  const before = gameNet(gameId);
  const db = getStatusDb();
  db.prepare("UPDATE gs_work SET note = 'Changed note' WHERE game_id = ?").run(gameId);
  expect(gameNet(gameId)).toBe(before);
  await write({ op: 'setRecords', collection: 'fixtures', records: [{ id: 'light', summary: 'Updated prose.' }] });
  expect(gameNet(gameId)).not.toBe(before);
});

it('assembles story and lore references, file use, and entry-level change dates', async () => {
  const { LORE_EXAMPLE } = await import(path.resolve('tools/pof-mcp/src/tools/loreGuide.ts')) as {
    LORE_EXAMPLE: { timeline: { id: string; note?: string }[] };
  };
  expect(await write({ op: 'setLore', ...LORE_EXAMPLE })).toMatchObject({ status: 200 });
  expect(await write({ op: 'setProduction',
    acts: [{ id: 'prologue', label: 'Prologue' }],
    characters: [{ id: 'mara', name: 'Mara', acts: ['prologue'], facets: {} }],
    achievements: { source: 'Game', basis: { icon: 'Game', conditions: 'Game', implemented: 'Game' },
      items: [{ id: 'shore-keeper', name: 'Shore Keeper', trigger: 'walk',
        stages: { icon: 'todo', conditions: 'todo', implemented: 'todo' } }] },
  })).toMatchObject({ status: 200 });
  expect(await write({ op: 'importAssets', assets: [{ id: 'lantern.txt', name: 'Lantern notes', path: 'lantern.txt' }] })).toMatchObject({ status: 200 });
  expect(await write({ op: 'setRecords', collection: 'quests', label: 'Quests', records: [
    { id: 'walk', name: 'Walk the Shore', data: { act: 'prologue', needs: [] }, files: [{ path: 'lantern.txt' }] },
  ] })).toMatchObject({ status: 200 });
  const quest = await read(GET_NODE, '/net/node?id=quest:walk');
  expect(quest.data.standsOn).toEqual(expect.arrayContaining([
    expect.objectContaining({ to: 'act:prologue', how: 'belongs-to' }),
    expect.objectContaining({ to: 'asset:lantern.txt', how: 'uses-file' }),
  ]));
  expect(quest.data.standsOnIt).toEqual(expect.arrayContaining([
    expect.objectContaining({ from: 'achievement:shore-keeper', how: 'belongs-to' }),
  ]));
  const person = await read(GET_NODE, '/net/node?id=character:mara');
  expect(person.data.standsOn).toEqual(expect.arrayContaining([
    expect.objectContaining({ to: 'lore:characters/mara', how: 'told-in' }),
    expect.objectContaining({ to: 'act:prologue', how: 'belongs-to' }),
  ]));
  const before = await read(GET_NODE, '/net/node?id=lore:characters/mara');
  const change = await write({ op: 'changeLore', lore: { asOf: '2026-12-29T00:00:00.000Z', timeline: [
    { ...LORE_EXAMPLE.timeline[0], note: 'Revised scene.' },
  ] } });
  expect(change).toMatchObject({ status: 200, data: { affects: { first: expect.arrayContaining([
    expect.objectContaining({ id: 'lore:characters/mara' }),
  ]) } } });
  const after = await read(GET_NODE, '/net/node?id=lore:characters/mara');
  expect(after.data.node.at).toBe(before.data.node.at);
});
