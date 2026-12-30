/** The agent's way round: write a game's records through the one door, read them back, and be told what is wrong. */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const TMP = vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-records-route-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/db/pof.db`;
  delete process.env.POF_OPERATOR_TOKEN;
  return dir;
});

import { GET } from '@/app/api/games/[gameId]/records/route';
import { GET as WHERE } from '@/app/api/games/[gameId]/where/route';
import { POST } from '@/app/api/games/[gameId]/status/write/route';
import { pofGameDir } from '@/lib/floor/read/places';
import { setRecords } from '@/lib/game-status/records';
import { gameNet } from '@/lib/game-net/read';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { registerGame } from '@/lib/games/registered/registeredGames';
import { driftOf } from '@/lib/series/takeOver';

const G = 'fog-game', ROOT = path.join(TMP, 'games', G), ctx = { params: Promise.resolve({ gameId: G }) };
const read = async (q = '', gameId = G) => { const r = await GET(new NextRequest(`http://localhost:3000/api/games/${gameId}/records${q}`), { params: Promise.resolve({ gameId }) }); return { status: r.status, body: await r.json() }; };
const write = async (body: object) => {
  const r = await POST(new NextRequest(`http://localhost:3000/api/games/${G}/status/write`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', host: 'localhost:3000' } }), ctx);
  return { status: r.status, body: await r.json() };
};

beforeAll(() => {
  fs.mkdirSync(ROOT, { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id: G, title: 'Fog', engine: { kind: 'other', name: 'Bevy' } }));
  expect(registerGame(ROOT, { repoRoot: path.join(TMP, 'poof') })).toMatchObject({ ok: true });
});
afterAll(() => { getStatusDb().close(); fs.rmSync(TMP, { recursive: true, force: true }); });

describe('records over the routes', () => {
  it('starts empty, stores a page more than one read carries, and reads all of it back', async () => {
    expect((await read()).body.data).toEqual({ gameId: G, collections: [], asOf: 0 });
    const records = Array.from({ length: 230 }, (_, i) => ({ id: `w${i}`, name: `Weather ${i}`, parts: { Look: { state: i % 2 ? 'done' : 'todo' } } }));
    expect(await write({ op: 'setRecords', collection: 'weather', label: 'Weather', parts: ['Look'], records })).toMatchObject({ status: 200, body: { data: { added: 230, total: 230 } } });
    expect((await read()).body.data.collections).toMatchObject([{ id: 'weather', count: 230, parts: [{ id: 'look', label: 'Look' }] }]);
    const first = (await read('?collection=weather')).body.data, rest = (await read(`?collection=weather&from=${first.next}`)).body.data;
    expect(first.records).toHaveLength(200);
    expect(first.records[1]).toMatchObject({ id: 'w1', name: 'Weather 1', parts: { look: 'done' } });
    expect([rest.records.length, rest.next]).toEqual([30, undefined]);
    const hits = (await read('?collection=weather&text=Weather')).body.data;
    expect(hits).toMatchObject({ found: 230, next: expect.any(String) });
    expect((await read(`?collection=weather&text=Weather&from=${hits.next}`)).body.data.records).toHaveLength(30);
    expect((await read('?collection=weather&id=w3')).body.data.record).toMatchObject({ id: 'w3', parts: { look: { state: 'done', by: 'Claude Code' } } });
  });

  it('says which parts reported done nothing shows, in the list and in the record', async () => {
    fs.writeFileSync(path.join(ROOT, 'look.txt'), 'seen');
    const part = (proof?: string) => ({ Look: { state: 'done', ...(proof ? { proof } : {}) } });
    await write({ op: 'setRecords', collection: 'proofs', label: 'Proofs', parts: ['Look'], records: [
      { id: 'shown', name: 'Shown', parts: part('look.txt') }, { id: 'gone', name: 'Gone', parts: part('gone.txt') },
      { id: 'said', name: 'Said', parts: part() }, { id: 'todo', name: 'Todo', parts: { Look: { state: 'todo' } } },
    ] });
    const all = (await read('?collection=proofs')).body.data.records;
    expect(Object.fromEntries(all.map((r: { id: string; notProven?: object }) => [r.id, r.notProven]))).toEqual({
      shown: undefined, gone: { look: 'the file is not there: gone.txt' }, said: { look: 'names no file' }, todo: undefined,
    });
    expect((await read('?collection=proofs&id=gone')).body.data.record.notProven).toEqual({ look: 'the file is not there: gone.txt' });
  });

  it('answers a wrong call with what is there', async () => {
    expect(await read('?collection=nope')).toMatchObject({ status: 404, body: { error: 'fog-game has no collection "nope" (it has weather, proofs)' } });
    expect((await read('?collection=weather&id=nope')).status).toBe(404);
    expect((await read('?id=w1')).status).toBe(400);
    expect(await write({ op: 'setRecords', collection: 'weather', records: [{ id: 'x', nam: 'X' }] })).toMatchObject({ status: 400 });
  });

  it('reports the records affected by taking a drifted source value', async () => {
    const source = 'drift-source', collection = 'drift-fixture';
    const sourceRoot = path.join(TMP, 'games', source);
    fs.mkdirSync(sourceRoot, { recursive: true });
    fs.writeFileSync(path.join(sourceRoot, 'pof.game.json'), JSON.stringify({
      format: 'pof.game/1', id: source, title: 'Source', engine: { kind: 'other', name: 'Bevy' },
    }));
    expect(registerGame(sourceRoot, { repoRoot: path.join(TMP, 'poof') }).ok).toBe(true);
    expect(setRecords(source, { collection, label: 'Drift fixture', records: [{ id: 'shore', name: 'Shore' }] }).ok).toBe(true);
    const from = { game: source, collection, all: true };
    expect(await write({ op: 'takeOver', from })).toMatchObject({ status: 200 });
    expect(await write({ op: 'setRecords', collection, records: [
      { id: 'lantern', name: 'Lantern', links: [{ collection, id: 'shore' }] },
    ] })).toMatchObject({ status: 200 });
    expect(setRecords(source, { collection, records: [{ id: 'shore', name: 'New shore' }] }).ok).toBe(true);
    const { sourceAt } = driftOf([G]).drift.find((row) => row.collection === collection)!;
    const settle = { op: 'settleDrift', collection, id: 'shore', sourceAt, field: 'name', action: 'take' };
    expect(await write(settle)).toMatchObject({
      status: 200, body: { data: {
        drift: { changes: [] },
        affects: { count: 1, sure: 1, first: [{ id: 'record:drift-fixture/lantern', name: 'Lantern' }] },
      } },
    });
    expect((await write(settle)).body.data.affects).toBeUndefined();
  });

  it.each(['text=Postcard', 'whole=1', 'ids', ''])('continues by record position with the first mark (%s)', async (mode) => {
    const collection = 'paged-' + (mode.split('=')[0] || 'brief');
    const records = Array.from({ length: mode === 'ids' ? 100 : 205 }, (_, i) => ({
      id: 'item-' + i, name: 'Postcard ' + i,
      summary: (mode === 'whole=1' || mode === 'ids') ? 'A long postcard. '.repeat(200) : undefined,
    }));
    expect(setRecords(G, { collection, label: 'Paged postcards', records }).ok).toBe(true);
    const q = '?collection=' + collection + (mode ? '&' + mode : '') + (mode === 'ids' ? '=' + records.map(({ id }) => id).join(',') : '');
    const first = (await read(q)).body.data;
    const last = first.records.at(-1).id;
    const nextId = records[first.records.length].id;
    expect(await write({ op: 'removeRecords', collection, ids: [records[0].id, last], reason: 'Remove two previous entries' })).toMatchObject({ status: 200 });
    expect(await write({ op: 'setRecords', collection, records: [{ id: records[1].id, summary: 'Edited earlier page' }] })).toMatchObject({ status: 200 });
    const tail = (await read(q + '&from=' + first.next)).body.data;
    expect.soft(tail.records[0].id).toBe(nextId);
    expect.soft(tail.asOf).toBe(first.asOf);
    expect(await write({ op: 'setRecords', collection, records: [{ id: records[1].id, summary: 'Undo by accident' }], basedOn: tail.asOf })).toMatchObject({ status: 409 });
  });

  it.each(['text=Weather', 'ids=w1'])('refuses an unknown collection with %s', async (filter) => {
    expect(await read('?collection=weathers&' + filter)).toMatchObject({
      status: 404, body: { error: expect.stringContaining('it has weather') },
    });
  });

  it('caps search pages and lists omitted matches per record', async () => {
    const collection = 'dense-letters';
    const term = 'a'.repeat(160);
    const data = Object.fromEntries(Array.from({ length: 60 }, (_, i) => ['line' + i, term]));
    const records = Array.from({ length: 200 }, (_, i) => ({ id: 'dense-' + i, name: 'Letter ' + i, data }));
    expect(setRecords(G, { collection, label: 'Dense letters', records }).ok).toBe(true);
    const q = '?collection=' + collection + '&text=' + term;
    const first = await read(q);
    expect(JSON.stringify(first.body).length).toBeLessThanOrEqual(200_000);
    const page = first.body.data;
    expect(page).toMatchObject({ found: 200, next: expect.any(String) });
    expect(page.records[0]).toMatchObject({ moreWhere: 55 });
    expect(page.records[0].where).toHaveLength(5);
    expect((await read(q + '&from=' + page.next)).body.data.records[0].id).toBe(records[page.records.length].id);
  });

  it('finds Unicode text, stored fields and referenced ids, and reports damaged records', async () => {
    const collection = 'letters';
    await write({ op: 'setRecords', collection, label: 'Letters', parts: ['Draft'], records: [
      { id: 'one', name: 'Letter one', summary: 'A cafe\u0301 by \u6771\u4eac\u3078\u884c\u304f.', data: { price: 37, trail: [{ to: 'brother-osk' }], needs: { 'brother-osk': 1 } }, tags: ['Morning'],
        parts: { Draft: { state: 'partial', note: 'Read this at dawn' } }, source: 'letters/one.md',
        links: [{ collection, id: 'brother-osk', why: 'From the brother' }] },
      { id: 'two', name: 'Letter two', summary: 'CAFE\u0301s and tea' },
      { id: 'three', name: 'Lost letter' },
    ] });
    getStatusDb().prepare("UPDATE gs_records SET body_json = '[' WHERE game_id = ? AND collection = ? AND id = 'three'").run(G, collection);
    const search = async (term: string, extra = '') => (await read('?collection=letters&text=' + encodeURIComponent(term) + extra)).body.data;
    const hit = await search('CAF\u00c9', '&whole=1');
    expect(hit).toMatchObject({
      found: 1, asOf: expect.any(Number), unreadable: [{ collection, id: 'three', name: 'Lost letter' }],
      records: [{ collection, id: 'one', data: { price: 37 }, where: [{ field: 'summary', words: expect.stringContaining('caf\u00e9') }] }],
    });
    expect((await search('caf\u00e9')).found).toBe(2);
    expect((await search('caf\u00e9', '&notText=tea')).found).toBe(1);
    expect((await search('\u6771\u4eac', '&whole=1')).found).toBe(1);
    expect((await search('\u6771', '&whole=1')).found).toBe(0);
    for (const [term, fields] of [
      ['brother-osk', ['links.0.id', 'data.trail.0.to', 'data.needs.brother-osk']],
      ['brother', ['links.0.id', 'links.0.why', 'data.trail.0.to']],
      ['37', ['data.price']], ['dawn', ['parts.draft.note']], ['letters/one', ['source']], ['morning', ['tags.0']],
    ] as const) {
      expect((await search(term)).records[0].where.map((match: { field: string }) => match.field)).toEqual(expect.arrayContaining([...fields]));
    }
    expect((await read('?collection=letters&ids=one,missing')).body.data).toMatchObject({ missing: ['missing'], records: [{ id: 'one', data: { price: 37 } }] });
  });

  it.each([
    { raw: 'Cafe\u0301 at dawn', term: 'CAF\u00c9 at dawn', excerpt: 'Caf\u00e9 at dawn' },
    { raw: 'Tea\r\n\t at dawn', term: 'TEA at dawn', excerpt: 'Tea at dawn' },
  ])('round-trips the editable excerpt $excerpt', async ({ raw, term, excerpt }) => {
    const collection = 'edit-excerpts', id = 'one';
    const summary = 'Prefix '.repeat(12) + raw + ' ending'.repeat(12);
    expect(setRecords(G, { collection, label: 'Edit excerpts', records: [{ id, name: 'Excerpt', summary }] }).ok).toBe(true);
    const result = await read('?collection=edit-excerpts&text=' + encodeURIComponent(term));
    expect(result.body.data).toMatchObject({ found: 1 });
    const [hit] = result.body.data.records[0].where;
    expect(hit.words).toContain(excerpt);
    expect(hit.from).toBe(hit.words);
    expect(await write({ op: 'changeRecords', changes: [{ collection, id, text: [{ in: hit.field, from: hit.from, to: hit.from.replace(excerpt, 'Breakfast') }] }] }))
      .toMatchObject({ status: 200, body: { data: { changed: [{ collection, id }] } } });
    expect((await read('?collection=edit-excerpts&id=one')).body.data.record.summary).toBe(summary.replace(raw, 'Breakfast'));
  });

  it('tells search readers how to edit a part note', async () => {
    const collection = 'note-excerpts';
    expect(setRecords(G, { collection, label: 'Note excerpts', parts: ['Draft'], records: [{
      id: 'one', name: 'One', parts: { Draft: { state: 'partial', note: 'Read this at dusk' } },
    }] }).ok).toBe(true);
    const [hit] = (await read('?collection=note-excerpts&text=dusk')).body.data.records[0].where;
    expect(hit).toMatchObject({ field: 'parts.draft.note', edit: expect.stringContaining('setRecords') });
    expect(hit.from).toBeUndefined();
  });

  it('counts damaged search rows and names the ones on later pages', async () => {
    const collection = 'postcards';
    const records = Array.from({ length: 201 }, (_, i) => ({ id: 'p' + i, name: 'Postcard ' + i }));
    expect(setRecords(G, { collection, label: 'Postcards', records }).ok).toBe(true);
    getStatusDb().prepare("UPDATE gs_records SET body_json = '[' WHERE game_id = ? AND collection = ? AND id = 'p200'").run(G, collection);
    const query = '?collection=postcards&text=Postcard';
    const first = (await read(query)).body.data;
    expect(first).toMatchObject({ found: 200, next: expect.any(String), unreadableCount: 1 });
    const tail = (await read(query + '&from=' + first.next)).body.data;
    expect(tail).toMatchObject({ found: 200, records: [], unreadable: [{ collection, id: 'p200', name: 'Postcard 200' }] });
    expect(tail.next).toBeUndefined();
  });

  it('keeps the page budget when one body alone needs a single-record read', async () => {
    const collection = 'long-records', id = 'long';
    const words = 'x'.repeat(199_940);
    expect(setRecords(G, { collection, label: 'Long records', records: [{ id, name: 'Long letter', data: { words } }] }).ok).toBe(true);
    const page = await read('?collection=long-records&whole=1');
    expect(JSON.stringify(page.body).length).toBeLessThanOrEqual(200_000);
    expect(page.body.data).toMatchObject({ found: 1, records: [{ collection, id, wholeUnavailable: true }] });
    expect((await read('?collection=long-records&id=long')).body.data.record.data.words).toBe(words);
  });

  it('keeps both concurrent edits and refuses a stale whole write or removal', async () => {
    const collection = 'storms', id = 'w0';
    expect(setRecords(G, { collection, label: 'Storms', records: [{ id, name: 'Weather 0' }, { id: 'w1', name: 'Weather 1' }] }).ok).toBe(true);
    const { asOf } = (await read('?collection=storms&id=w0')).body.data;
    const ref = { collection, id };
    const [ada, bo] = await Promise.all([
      write({ op: 'changeRecords', changes: [{ ...ref, text: [{ in: 'name', from: 'Weather', to: 'Wind' }] }], by: 'Ada', reason: 'Correct the name' }),
      write({ op: 'changeRecords', changes: [{ ...ref, set: { 'data.speed': 10 } }], by: 'Bo', reason: 'Record its speed' }),
    ]);
    for (const answer of [ada, bo]) expect(answer).toMatchObject({ status: 200, body: { data: { changed: [ref] } } });
    expect((await read('?collection=storms&id=w0')).body.data.record).toMatchObject({ name: 'Wind 0', data: { speed: 10 } });
    expect(await write({ op: 'setRecords', collection, records: [{ id: 'w1', name: 'Must stay' }, { id, name: 'Overwrite' }], basedOn: asOf, by: 'Cy' })).toMatchObject({ status: 409, body: { error: expect.stringContaining('Wind 0 (w0) by') } });
    expect(await write({ op: 'removeRecords', collection, ids: [id], reason: 'Cut', basedOn: asOf, by: 'Cy' })).toMatchObject({ status: 409 });
    expect((await read('?collection=storms&id=w1')).body.data.record.name).toBe('Weather 1');
    expect(await write({ op: 'setRecords', collection, records: [{ id, category: 'Wind' }], by: 'Cy' })).toMatchObject({
      status: 200, body: { data: { changedBefore: [{ id, who: expect.stringMatching(/Ada|Bo/) }] } },
    });
  });

  it('reads 5,000 whole records in under a second and searches them under half a second', async () => {
    const game = 'many-records', root = path.join(TMP, 'games', game);
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(path.join(root, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id: game, title: 'Many records', engine: { kind: 'unity' } }));
    expect(registerGame(root, { repoRoot: path.join(TMP, 'poof') }).ok).toBe(true);
    const collection = 'big-records', ids = Array.from({ length: 5_000 }, (_, i) => `row-${i}`);
    for (let offset = 0; offset < ids.length; offset += 500) {
      expect(setRecords(game, { collection, label: 'Big records', records: ids.slice(offset, offset + 500).map((id, i) => ({
        id, name: `Record ${offset + i}`,
        data: { line: i === 9 ? 'The Aster lantern.' : 'The ordinary lantern.', value: i, nested: [{ dialogue: 'Look for Record ' + ((offset + i + 1) % ids.length) + '.' }] },
        summary: 'A line of text from the game. '.repeat(5),
      })) }).ok).toBe(true);
    }
    const start = performance.now(), seen: string[] = [];
    let next: string | undefined = '0';
    while (next !== undefined) {
      const result = await read(`?collection=${collection}&whole=1&from=${next}`, game);
      expect(JSON.stringify(result.body).length).toBeLessThanOrEqual(200_000);
      const data = result.body.data;
      if (!data) throw new Error(JSON.stringify(result.body));
      seen.push(...data.records.map((record: { id: string }) => record.id));
      next = data.next;
    }
    const elapsed = performance.now() - start;
    expect(seen).toEqual(ids);
    expect(elapsed).toBeLessThan(1_000);
    const searchStart = performance.now();
    const result = await read('?text=Aster', game);
    expect(performance.now() - searchStart).toBeLessThan(500);
    expect(result.body.data).toMatchObject({ found: 10, records: expect.arrayContaining([{ collection, id: 'row-9', name: 'Record 9', where: [{ field: 'data.line', words: 'The Aster lantern.', from: 'The Aster lantern.' }] }]) });
    const netStart = performance.now();
    const resultNet = gameNet(game);
    expect(performance.now() - netStart).toBeLessThan(3_000);
    if (!resultNet.ok) throw new Error('Could not read the game net');
    const mentions = resultNet.data.net.edges.filter((edge) => edge.how === 'speaks-of');
    expect(mentions).toHaveLength(5_000);
    expect(mentions).toContainEqual({ from: 'record:big-records/row-4999', to: 'record:big-records/row-0', how: 'speaks-of', why: 'Names Record 0 in its text' });
  });

  it('tells the agent both folders a file can live in', async () => {
    const r = await WHERE(new NextRequest(`http://localhost:3000/api/games/${G}/where`), ctx);
    expect((await r.json()).data.folders).toEqual({ game: ROOT, poof: pofGameDir(G) });
  });
});
