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
import { getStatusDb } from '@/lib/game-status/statusDb';
import { registerGame } from '@/lib/games/registered/registeredGames';

const G = 'fog-game', ROOT = path.join(TMP, 'games', G), ctx = { params: Promise.resolve({ gameId: G }) };
const read = async (q = '') => { const r = await GET(new NextRequest(`http://localhost:3000/api/games/${G}/records${q}`), ctx); return { status: r.status, body: await r.json() }; };
const write = async (body: object) => {
  const r = await POST(new NextRequest(`http://localhost:3000/api/games/${G}/status/write`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', host: 'localhost:3000' } }), ctx);
  return { status: r.status, body: await r.json() };
};

beforeAll(() => {
  fs.mkdirSync(ROOT, { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id: G, title: 'Fog', engine: { kind: 'other', name: 'Bevy' } }));
  expect(registerGame(ROOT).ok).toBe(true);
});
afterAll(() => { getStatusDb().close(); fs.rmSync(TMP, { recursive: true, force: true }); });

describe('records over the routes', () => {
  it('starts empty, stores a page more than one read carries, and reads all of it back', async () => {
    expect((await read()).body.data).toEqual({ gameId: G, collections: [] });
    const records = Array.from({ length: 230 }, (_, i) => ({ id: `w${i}`, name: `Weather ${i}`, parts: { Look: { state: i % 2 ? 'done' : 'todo' } } }));
    expect(await write({ op: 'setRecords', collection: 'weather', label: 'Weather', parts: ['Look'], records })).toMatchObject({ status: 200, body: { data: { added: 230, total: 230 } } });
    expect((await read()).body.data.collections).toMatchObject([{ id: 'weather', count: 230, parts: [{ id: 'look', label: 'Look' }] }]);
    const first = (await read('?collection=weather')).body.data, rest = (await read(`?collection=weather&from=${first.next}`)).body.data;
    expect(first.records).toHaveLength(200);
    expect(first.records[1]).toMatchObject({ id: 'w1', name: 'Weather 1', parts: { look: 'done' } });
    expect([rest.records.length, rest.next]).toEqual([30, undefined]);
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

  it('tells the agent both folders a file can live in', async () => {
    const r = await WHERE(new NextRequest(`http://localhost:3000/api/games/${G}/where`), ctx);
    expect((await r.json()).data.folders).toEqual({ game: ROOT, poof: pofGameDir(G) });
  });
});
