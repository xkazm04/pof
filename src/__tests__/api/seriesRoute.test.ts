import { afterEach, expect, it, vi } from 'vitest';
import { GET as list } from '@/app/api/series/route';
import { GET as detail } from '@/app/api/series/[id]/route';
import { GET as canon } from '@/app/api/series/[id]/canon/route';
import { POST as write } from '@/app/api/series/[id]/write/route';
import { STATUS_GATE_HEADER } from '@/lib/game-status/gateHeader';
import { mintGateToken } from '@/lib/voice/gate';

afterEach(() => vi.unstubAllEnvs());

const url = 'http://localhost:3000/api/series/route-series';
const ctx = { params: Promise.resolve({ id: 'route-series' }) };
const headers = { host: 'localhost:3000' };
const post = (body: unknown, extra: Record<string, string> = {}) => write(new Request(url + '/write', {
  method: 'POST', headers: { ...headers, ...extra }, body: JSON.stringify(body),
}), ctx);
const read = (suffix = '') => canon(new Request(url + '/canon' + suffix), ctx);

it('reads the path series, enforces both write gates and reports a fixed-canon conflict', async () => {
  vi.stubEnv('POF_OPERATOR_TOKEN', undefined);
  const series = { id: 'ignored', title: 'Through the door', parts: [
    { game: 'original-unknown', label: 'Original', place: 'main' },
    { game: 'sequel-unknown', label: 'Sequel', place: 'main' },
  ] };
  const entry = {
    id: 'door', kind: 'fact', weight: 'fixed', since: 'original-unknown', about: [],
    says: 'The door is blue.', from: { game: 'original-unknown', node: 'lore:door' }, quote: 'Blue door.',
  };
  expect((await post({ op: 'setSeries', series }, { 'x-poof-peer': 'away' })).status).toBe(403);
  expect((await post([])).status).toBe(400);
  expect((await post({ op: 'setSeries', series })).status).toBe(200);
  expect(await list().json()).toMatchObject({ success: true, data: { series: [{ id: 'route-series' }] } });
  expect((await post({ op: 'setCanon', entries: [entry] })).status).toBe(200);
  expect((await detail(new Request(url), ctx)).status).toBe(200);
  expect(await (await detail(new Request(url), ctx)).json()).toMatchObject({
    data: { parts: [{ known: false }, { known: false, counts: { 'not said': 1 } }] },
  });

  expect((await read('?state=keptish')).status).toBe(400);
  expect((await read('?part=unknown')).status).toBe(404);
  const change = { op: 'setCanon', entries: [{ ...entry, says: 'The door is gold.' }], by: 'you' };
  expect((await post(change)).status).toBe(409);
  expect((await post({ ...change, owner: true })).status).toBe(403);
  expect((await post({ ...change, owner: true }, {
    'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', [STATUS_GATE_HEADER]: mintGateToken().token,
  })).status).toBe(200);
  expect(await (await read('?part=sequel-unknown&state=not%20said&kind=fact')).json()).toMatchObject({
    data: { entries: [{ id: 'door', says: 'The door is gold.' }], nextOffset: null },
  });
});
