import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as GET_RULES } from '@/app/api/games/[gameId]/rules/route';
import { GET as GET_STATUS } from '@/app/api/games/[gameId]/status/route';
import { summarize } from '@/components/floor/plan/summary';
import { GET as GET_PLAN } from '@/app/api/games/[gameId]/floor/route';
import { POST } from '@/app/api/games/[gameId]/status/write/route';

import { registerGame } from '@/lib/games/registered/registeredGames';

import { getStatusDb } from '@/lib/game-status/statusDb';

const TMP = vi.hoisted(() => {
  const parent = process.env.TEMP || process.env.TMPDIR || '/tmp';
  const dir = `${parent}/pof-test-rules-route-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/db/pof.db`;
  delete process.env.POF_OPERATOR_TOKEN;
  return dir;
});
afterAll(() => getStatusDb().close());

const gameId = 'rules-fixture';
beforeAll(() => {
  const root = path.join(TMP, gameId);
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, 'pof.game.json'), JSON.stringify({
    format: 'pof.game/1', id: gameId, title: 'Rules fixture', engine: { kind: 'other', name: 'Bevy' },
  }));
  expect(registerGame(root).ok).toBe(true);
});
const ctx = { params: Promise.resolve({ gameId }) };
const url = `http://localhost:3000/api/games/${gameId}`;
const rule = { id: 'named', title: 'Check the summary', collection: 'lanterns', must: { kind: 'has', path: 'summary' } };
const envelope = async (response: Response) => ({ status: response.status, body: await response.json() });
const read = (query = '') => GET_RULES(new NextRequest(`${url}/rules${query}`), ctx).then(envelope);
const write = (body: object, away = false) => POST(new NextRequest(`${url}/status/write`, {
  method: 'POST', body: JSON.stringify(body),
  headers: { 'content-type': 'application/json', host: 'localhost:3000', ...(away ? { 'x-poof-peer': 'away' } : {}) },
}), ctx).then(envelope);

describe('design rules through the game routes', () => {
  it('writes through the operator and reads bounded, full and record-specific findings before and after a change', async () => {
    expect(await write({ op: 'setRules', rules: [rule] }, true)).toMatchObject({ status: 403 });
    expect(await read()).toMatchObject({ status: 200, body: { data: { gameId, rules: [], results: [] } } });
    expect(await write({
      op: 'setRecords', collection: 'lanterns', label: 'Lanterns',
      records: Array.from({ length: 25 }, (_, i) => ({ id: `l${i}`, name: `Lantern ${i}` })),
    })).toMatchObject({ status: 200 });
    expect(await write({ op: 'setRules', rules: [rule, { ...rule, id: 'soft', weight: 'should' }] })).toMatchObject({
      status: 200, body: { data: { came: { holds: 0, broken: 2, unknown: 0 } } },
    });
    const bounded = (await read('?state=broken')).body.data;
    expect(bounded.rules).toHaveLength(2);
    expect(bounded.results[0].broken).toHaveLength(20);
    expect(bounded.results[0].more).toEqual({ broken: 5, unknown: 0 });
    expect((await read('?rule=named')).body.data.results[0].broken).toHaveLength(25);
    expect((await read('?collection=lanterns&record=l24')).body.data.results[0].broken).toMatchObject([{ id: 'l24' }]);
    expect(await read('?state=nope')).toMatchObject({ status: 400 });
    expect(await read('?collection=lanterns')).toMatchObject({ status: 400 });
    expect(await read('?rule=nope&state=broken')).toMatchObject({ status: 404 });
    expect(await envelope(await GET_STATUS(new NextRequest(`${url}/status`), ctx))).toMatchObject({
      body: { data: { brokenMustRules: 1 } },
    });
    const plan = await envelope(await GET_PLAN(new NextRequest(`${url}/floor`), ctx));
    expect(plan.body.data.areas).toEqual(expect.arrayContaining([expect.objectContaining({
      id: 'design-rules', group: 'core', label: 'Design rules', note: '0 hold, 2 broken, 0 not known',
    })]));
    const tile = summarize(plan.body.data.areas.find((a: { id: string }) => a.id === 'design-rules'), undefined);
    expect(tile.sub).toMatch(/0 hold.*2 broken.*0 not known/);
    await write({ op: 'setRecords', collection: 'lanterns', records: [{ id: 'l24', summary: 'A light' }] });
    expect((await read('?collection=lanterns&record=l24')).body.data.results).toEqual([]);
    expect(await write({ op: 'removeRules', ids: ['named', 'soft'], reason: 'Retired' })).toMatchObject({ status: 200 });
    expect((await read()).body.data.rules).toEqual([]);
    const after = await envelope(await GET_PLAN(new NextRequest(`${url}/floor`), ctx));
    expect(after.body.data.areas.map((a: { id: string }) => a.id)).not.toContain('design-rules');
  });
});
