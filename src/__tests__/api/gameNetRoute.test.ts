import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as GET_AFFECTS } from '@/app/api/games/[gameId]/net/affects/route';
import { GET as GET_NODE } from '@/app/api/games/[gameId]/net/node/route';
import { GET as GET_STALE } from '@/app/api/games/[gameId]/net/stale/route';
import { GET as GET_BRIEF } from '@/app/api/games/[gameId]/brief/route';
import { GET as GET_PLAN } from '@/app/api/games/[gameId]/floor/route';
import { POST } from '@/app/api/games/[gameId]/status/write/route';
import { POST as WRITE_SERIES } from '@/app/api/series/[id]/write/route';
import { GET as GET_CANON } from '@/app/api/series/[id]/canon/route';
import { GET as GET_RULES } from '@/app/api/games/[gameId]/rules/route';
import { registerGame } from '@/lib/games/registered/registeredGames';
import { getStatusDb } from '@/lib/game-status/statusDb';
import * as netRead from '@/lib/game-net/read';
import { writeImpact } from '@/lib/game-net/writes';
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
  const before = netRead.gameNet(gameId);
  const db = getStatusDb();
  db.prepare("UPDATE gs_work SET note = 'Changed note' WHERE game_id = ?").run(gameId);
  expect(netRead.gameNet(gameId)).toBe(before);
  await write({ op: 'setRecords', collection: 'fixtures', records: [{ id: 'light', summary: 'Updated prose.' }] });
  expect(netRead.gameNet(gameId)).not.toBe(before);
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
        stages: { icon: 'todo', conditions: 'todo', implemented: 'todo' } },
      { id: 'lost-trigger', name: 'Lost Trigger', trigger: 'missing quest',
        stages: { icon: 'todo', conditions: 'todo', implemented: 'todo' } }] },
  })).toMatchObject({ status: 200 });
  expect(await write({ op: 'importAssets', assets: [{ id: 'lantern.txt', name: 'Lantern notes', path: 'lantern.txt' }] })).toMatchObject({ status: 200 });
  expect(await write({ op: 'setRecords', collection: 'quests', label: 'Quests', records: [
    { id: 'walk', name: 'Walk the Shore', data: { act: 'prologue', needs: [] }, files: [{ path: 'lantern.txt' }] },
  ] })).toMatchObject({ status: 200 });
  const quest = await read(GET_NODE, '/net/node?id=quest:walk');
  expect(quest.data.node.id).toBe('record:quests/walk');
  expect((await read(GET_NODE, '/net/node?id=achievement:lost-trigger')).data.lost)
    .toEqual([{ from: 'achievement:lost-trigger', to: 'trigger:missing quest', why: 'Achievement names this trigger' }]);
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


it('reads the net and brief without expiring an overdue inbox item or appending history', async () => {
  expect(await write({ op: 'setMeta', pitch: 'Read-only fixture.' })).toMatchObject({ status: 200 });
  const db = getStatusDb();
  db.prepare(`INSERT INTO gs_inbox (id, game_id, created_at, kind, payload_json, state, expires_at)
    VALUES ('overdue-net', ?, '2024-01-01', 'decision', '{}', 'pending', '2024-01-02')`).run(gameId);
  const count = () => db.prepare('SELECT count(*) AS n FROM gs_history WHERE game_id = ?').get(gameId);
  const state = () => db.prepare("SELECT state FROM gs_inbox WHERE id = 'overdue-net'").get();
  const pitch = db.prepare('UPDATE gs_meta SET pitch = ? WHERE game_id = ?');
  const before = count();
  pitch.run('Cold net read.', gameId);
  expect(await read(GET_AFFECTS, '/net/affects?of=fixtures/light')).toMatchObject({ status: 200 });
  expect(state()).toEqual({ state: 'pending' });
  pitch.run('Cold brief read.', gameId);
  expect(await read(GET_BRIEF, '/brief?task=review')).toMatchObject({ status: 200 });
  expect(state()).toEqual({ state: 'pending' });
  expect(count()).toEqual(before);
});

it('reviews 200 nodes in one write', async () => {
  const nodes = Array.from({ length: 200 }, (_, i) => 'review-batch/entry-' + i);
  expect(await write({ op: 'setRecords', collection: 'review-batch', label: 'Batch', records: nodes.map((node) => {
    const id = node.split('/')[1];
    return { id, name: id };
  }) })).toMatchObject({ status: 200 });
  expect(await write({ op: 'looked', nodes })).toMatchObject({ status: 200, data: { nodes: nodes.map((node) => 'record:' + node) } });
});

it('answers the brief follow-up for outgoing connections of every subject', async () => {
  expect(await write({ op: 'setRecords', collection: 'brief-scope', label: 'Brief scope', records: [
    { id: 'first', name: 'First subject', links: [{ collection: 'brief-scope', id: 'short' }] },
    { id: 'second', name: 'Second subject', links: [{ collection: 'brief-scope', id: 'long' }] },
    { id: 'short', name: 'Short destination' },
    { id: 'long', name: 'Long destination', summary: 'Long destination ' + 'because '.repeat(400) },
  ] })).toMatchObject({ status: 200 });
  const brief = await read(GET_BRIEF, '/brief?task=review&about=brief-scope/first&about=brief-scope/second&tokens=500');
  const omitted = brief.data.left.find((part: { part: string }) => part.part === 'What they stand on');
  expect(omitted).toBeDefined();
  const answer = await read(GET_NODE, omitted.ask.slice(('/api/games/' + gameId).length));
  expect(answer.data.nodes).toMatchObject([
    { node: { id: 'record:brief-scope/first' }, standsOn: [{ to: 'record:brief-scope/short' }] },
    { node: { id: 'record:brief-scope/second' }, standsOn: [{ to: 'record:brief-scope/long' }] },
  ]);
});

it('reports image asset users and only stale causes related to the report', async () => {
  expect(await write({ op: 'importAssets', assets: [{ id: 'report.png', name: 'Report image', path: 'report.png' }] }))
    .toMatchObject({ status: 200 });
  expect(await write({ op: 'setRecords', collection: 'report-scope', label: 'Report scope', parts: ['Design'], records: [
    { id: 'reported', name: 'Reported' }, { id: 'unrelated', name: 'Unrelated' },
    { id: 'picture', name: 'Picture', image: { asset: 'report.png' } },
    { id: 'old', name: 'Old', links: [{ collection: 'report-scope', id: 'reported' }, { collection: 'report-scope', id: 'unrelated' }] },
  ] })).toMatchObject({ status: 200 });
  const db = getStatusDb();
  const date = db.prepare("UPDATE gs_records SET updated_at = ? WHERE game_id = ? AND collection = 'report-scope' AND id = ?");
  date.run('2024-01-01', gameId, 'old');
  date.run('2024-01-02', gameId, 'reported');
  date.run('2024-01-03', gameId, 'unrelated');
  const report = () => write({ op: 'report', title: 'Update image and record', made: [
    { files: ['report.png'], says: 'Updated file' }, { node: 'report-scope/reported', says: 'Reviewed record' },
  ] });
  const first = await report();
  expect(first).toMatchObject({ status: 200, data: {
    notProven: expect.arrayContaining([expect.stringContaining('record:report-scope/picture')]),
  } });
  expect(first.data.stale).toEqual(expect.arrayContaining([
    expect.objectContaining({ node: 'record:report-scope/old', because: [
      expect.objectContaining({ node: 'record:report-scope/reported' }),
    ] }),
  ]));
  date.run('2024-01-02', gameId, 'old');
  const second = await report();
  expect(second.status).toBe(200);
  expect(second.data.stale).not.toEqual(expect.arrayContaining([expect.objectContaining({ node: 'record:report-scope/old' })]));
});

it('preserves a successful write result when the follow-up impact read throws', () => {
  const real = netRead.gameNet(gameId);
  const net = vi.spyOn(netRead, 'gameNet').mockReturnValueOnce(real).mockImplementationOnce(() => { throw new Error('read failed'); });
  const result = { ok: true as const, data: { collection: 'fixtures', added: 1 } };
  const write = vi.fn(() => result);
  try {
    expect(writeImpact(gameId, 'setRecords', write)).toEqual(result);
    expect(write).toHaveBeenCalledOnce();
    expect(net).toHaveBeenCalledTimes(2);
  } finally { net.mockRestore(); }
});

it('reads inherited rules, records a departure, and puts relevant canon next in a part brief', async () => {
  const seriesId = 'brief-series';
  const seriesWrite = (body: object) => WRITE_SERIES(new NextRequest('http://localhost:3000/api/series/' + seriesId + '/write', {
    method: 'POST', headers, body: JSON.stringify(body),
  }), { params: Promise.resolve({ id: seriesId }) }).then(envelope);
  expect(await seriesWrite({ op: 'setSeries', series: { title: 'Shore games', parts: [
    { game: 'pof', label: 'Part one', place: 'main' }, { game: gameId, label: 'Part two', place: 'main' },
  ] } })).toMatchObject({ status: 200 });
  expect(await write({ op: 'setRecords', collection: 'beacons', label: 'Beacons', records: [{ id: 'shore', name: 'Shore Beacon' }] }))
    .toMatchObject({ status: 200 });
  expect(await seriesWrite({ op: 'setCanon', entries: [
    { id: 'beacon', kind: 'look', about: ['Shore Beacon'], since: 'pof', weight: 'open',
      from: { game: 'pof', node: 'lore:beacon' }, says: 'The beacon is blue. See /private/design/beacon.txt.', quote: 'Blue beacon.' },
  ] })).toMatchObject({ status: 200 });
  expect(await seriesWrite({ op: 'setSeriesRules', rules: [{
    id: 'beacons', since: 'pof', canon: ['beacon'], title: 'Describe beacons', collection: 'beacons', must: { kind: 'has', path: 'summary' },
  }] })).toMatchObject({ status: 200, data: { added: 1 } });
  const rules = () => read(GET_RULES, '/rules?rule=series~beacons');
  const canon = () => GET_CANON(new NextRequest(`http://localhost:3000/api/series/${seriesId}/canon?part=${gameId}`), {
    params: Promise.resolve({ id: seriesId }),
  }).then(envelope);
  expect(await rules()).toMatchObject({
    status: 200, data: { rules: [{ series: seriesId, seriesRule: 'beacons' }], results: [{ state: 'broken' }] },
  });
  expect(await canon()).toMatchObject({ status: 200, data: { entries: [{ carry: { [gameId]: { state: 'against' } } }] } });
  expect(await write({ op: 'setRules', rules: [{
    id: 'beacons', title: 'Local beacon rule', collection: 'beacons', must: { kind: 'has', path: 'summary' },
  }] })).toMatchObject({ status: 200 });
  expect(await write({ op: 'departRule', rule: 'series~beacons', reason: 'The beacon is deliberately unlabelled' })).toMatchObject({ status: 200 });
  expect(await rules()).toMatchObject({
    status: 200, data: { results: [{ state: 'departed', checked: 0, broken: [], departure: { reason: 'The beacon is deliberately unlabelled' } }] },
  });
  expect(await read(GET_RULES, '/rules?rule=beacons')).toMatchObject({ data: { results: [{ state: 'broken' }] } });
  const plan = await read(GET_PLAN, '/floor');
  expect(plan.data.areas.find((area: { id: string }) => area.id === 'design-rules')?.metrics).toEqual(expect.arrayContaining([
    expect.objectContaining({ label: 'broken', value: 1 }), expect.objectContaining({ label: 'departed', value: 1 }),
  ]));
  expect(await canon()).toMatchObject({ status: 200, data: { entries: [{ carry: { [gameId]: { state: 'not said' } } }] } });
  const brief = await read(GET_BRIEF, '/brief?task=Change+the+Shore+Beacon');
  expect(brief).toMatchObject({ status: 200, data: { matched: 'named' } });
  expect(brief.data.text).toMatch(/## Departed rules\n[^\n]*The beacon is deliberately unlabelled/i);
  expect(brief.data.text).toContain('## Series canon\n- [open] The beacon is blue. [Path omitted.]');
  expect(brief.data.text).not.toContain('/private/design');
});
