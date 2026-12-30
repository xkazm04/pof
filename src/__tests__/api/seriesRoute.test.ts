import { afterEach, expect, it, vi } from 'vitest';
import { GET as list } from '@/app/api/series/route';
import { readFileSync } from 'node:fs';
import { GET as detail } from '@/app/api/series/[id]/route';
import { GET as canon } from '@/app/api/series/[id]/canon/route';
import { POST as write } from '@/app/api/series/[id]/write/route';
import { STATUS_GATE_HEADER } from '@/lib/game-status/gateHeader';
import { mintGateToken } from '@/lib/voice/gate';

afterEach(() => vi.unstubAllEnvs());

const url = 'http://localhost:3000/api/series/route-series';
const ctx = { params: Promise.resolve({ id: 'route-series' }) };
const headers = { host: 'localhost:3000' };
const post = (body: unknown, extra: Record<string, string> = {}, id = 'route-series') => write(new Request(url.replace('route-series', id) + '/write', {
  method: 'POST', headers: { ...headers, ...extra }, body: JSON.stringify(body),
}), { params: Promise.resolve({ id }) });
const read = (suffix = '') => canon(new Request(url + '/canon' + suffix), ctx);

it('lists the departure write and both inherited-rule tables in the reference docs', () => {
  const writes = readFileSync('docs/architecture/project-status.md', 'utf8');
  const tables = readFileSync('docs/architecture/state-and-persistence.md', 'utf8');
  expect(writes).toMatch(/^\| `departRule` \|[^\n]*`series~<id>`/m);
  expect(tables).toMatch(/^\|[^\n]*`gs_series_rules`[^\n]*`gs_rule_departures`/m);
});

it('pages the ordered timeline and places a canon change in the part that made it', async () => {
  vi.stubEnv('POF_OPERATOR_TOKEN', undefined);
  const timelineUrl = 'http://localhost:3000/api/series/timeline-test';
  const timelineCtx = { params: Promise.resolve({ id: 'timeline-test' }) };
  const put = (body: unknown) => write(new Request(timelineUrl + '/write', {
    method: 'POST', headers, body: JSON.stringify(body),
  }), timelineCtx);
  expect((await put({ op: 'setSeries', series: { title: 'Timeline', parts: [
    { game: 'timeline-first', label: 'First', place: 'main' },
    { game: 'pof', label: 'Second', place: 'main' },
    { game: 'timeline-third', label: 'Third', place: 'main' },
  ] } })).status).toBe(200);
  const entries = Array.from({ length: 101 }, (_, index) => {
    const game = index < 99 ? 'timeline-first' : index === 99 ? 'pof' : 'timeline-third';
    return {
      id: `event-${String(index).padStart(3, '0')}`, kind: 'event', weight: 'open', since: game, about: [],
      says: `Event ${index}.`, from: { game, node: 'lore:event' }, quote: 'An event.',
    };
  });
  const secondEvent = { ...entries[99], id: 'event-second-start' };
  expect((await put({ op: 'setCanon', entries: [secondEvent, ...entries] })).status).toBe(200);
  expect((await put({ op: 'carry', stands: [{ entry: 'event-000', game: 'pof', state: 'changed', says: 'A new event.', why: 'New evidence.' }] })).status).toBe(200);
  async function page(offset: number) {
    const response = await canon(new Request(timelineUrl + `/canon?view=timeline&offset=${offset}`), timelineCtx);
    expect(response.status).toBe(200);
    return (await response.json()).data;
  }
  const first = await page(0);
  expect(first).toMatchObject({ total: 103, nextOffset: 100 });
  expect(first.items).toHaveLength(100);
  expect(first.items[99]).toMatchObject({ game: 'pof', event: { id: 'event-second-start' } });
  expect(await page(100)).toMatchObject({ nextOffset: null, items: [
    { game: 'pof', event: { id: 'event-000' }, change: { before: 'Event 0.', says: 'A new event.' } },
    { game: 'pof', event: { id: 'event-099' } },
    { game: 'timeline-third', event: { id: 'event-100' } },
  ] });
  const detailResponse = await detail(new Request(timelineUrl), timelineCtx);
  expect((await detailResponse.json()).data.parts[2]).toMatchObject({
    counts: { 'not said': 101 },
    summary: { 'not said': [{ entry: 'event-second-start' }, { entry: 'event-000', says: 'A new event.' }] },
  });
});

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
  expect(await list().json()).toMatchObject({ success: true, data: { series: expect.arrayContaining([expect.objectContaining({ id: 'route-series' })]) } });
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

it('round trips a first canon proposal and requires the owner gate to decide it', async () => {
  vi.stubEnv('POF_OPERATOR_TOKEN', undefined);
  const series = { title: 'The orchard', parts: [
    { game: 'orchard-origin', label: 'Original', place: 'main' },
    { game: 'orchard-later', label: 'Later', place: 'main' },
  ] };
  const entry = {
    id: 'orchard', kind: 'place', weight: 'fixed', since: 'orchard-later', about: ['Fruit trees'],
    says: 'The orchard is on the coast.', from: { game: 'orchard-origin', node: 'lore:places/orchard' }, quote: 'By the sea.',
  };
  expect((await post({ op: 'setSeries', series }, {}, 'orchard-series')).status).toBe(200);
  const propose = { op: 'proposeCanon', entries: [entry] };
  const first = await (await post(propose, {}, 'orchard-series')).json();
  expect(first).toMatchObject({ success: true, data: { proposalIds: [expect.any(String)] } });
  const [proposalId] = first.data.proposalIds;
  expect(await (await post(propose, {}, 'orchard-series')).json()).toEqual(first);
  const ownCtx = { params: Promise.resolve({ id: 'orchard-series' }) };
  const get = () => detail(new Request(url.replace('route-series', 'orchard-series')), ownCtx);
  expect(await (await get()).json()).toMatchObject({ data: {
    proposals: [{ id: proposalId, baseRevision: expect.any(String), kind: 'setCanon', current: null, proposed: entry }],
  } });
  const accept = { op: 'acceptCanon', proposalId };
  expect((await post(accept, {}, 'orchard-series')).status).toBe(403);
  expect((await post({ op: 'declineCanon', proposalId, owner: true }, {}, 'orchard-series')).status).toBe(403);
  expect((await post({ ...accept, owner: true }, {
    'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', [STATUS_GATE_HEADER]: mintGateToken().token,
  }, 'orchard-series')).status).toBe(200);
  expect(await (await get()).json()).toMatchObject({ data: { proposals: [] } });
  const readAccepted = await canon(new Request(url.replace('route-series', 'orchard-series') + '/canon'), ownCtx);
  expect(await readAccepted.json()).toMatchObject({ data: { entries: [entry] } });
});
