import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/games/[gameId]/study/[study]/route';
import { registerGame } from '@/lib/games/registered/registeredGames';
import { setRecords } from '@/lib/game-status/records';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { expect, it } from 'vitest';
import { breaksOf, numbersOf, worthOf } from '@/lib/studies/balance/numbers';
import { study, type BalanceAnswer } from '@/lib/studies/balance/study';
import { STUDY } from '@/lib/studies/all';
import { StudyAsk, type StudyRecord, type StudyWorld } from '@/lib/studies/world';

function record(name: string, data: StudyRecord['data'], more: Partial<StudyRecord> = {}): StudyRecord {
  return { id: name, node: name, name, collection: 'gear', tags: [], data, parts: {}, createdAt: '', updatedAt: '', by: '', ...more };
}
function world(records: StudyRecord[] = []): StudyWorld {
  return {
    game: 'game', title: 'The game', now: '2026-12-29', records,
    collections: [{ id: 'armor', label: 'Armor' }, { id: 'gear', label: 'Gear' }, { id: 'empty', label: 'Empty' }],
    nodes: [], edges: [], lost: [], history: [],
  };
}

it('reads finite object numbers to depth four and includes all readable rows in name order', () => {
  const values = {
    maxHealth: 12, damage: { max: 8, min: 2, deep: { nested: { fourth: 7, deeper: { fifth: 9 } } } },
    quoted: '10', list: [12], infinite: Infinity, nan: NaN, nil: null, no: false,
  };
  const w = world([
    record('C', {}), record('B', { ...values, once: 9 }, { category: 'light', href: '/b' }),
    record('A', { ...values, maxHealth: 14, damage: { max: 2, min: 1 } }, { category: 'light' }),
    record('D', values, { unreadable: true }), record('Other', values, { collection: 'armor' }),
  ]);
  const result = numbersOf(w, 'gear');
  expect(result.rows).toEqual([
    { node: 'A', name: 'A', category: 'light', values: { maxHealth: 14, 'damage.max': 2, 'damage.min': 1 } },
    { node: 'B', name: 'B', category: 'light', href: '/b', values: { maxHealth: 12, 'damage.max': 8, 'damage.min': 2, 'damage.deep.nested.fourth': 7, once: 9 } },
    { node: 'C', name: 'C', values: {} },
  ]);
  expect(result.fields).toEqual([
    { path: 'damage.max', label: 'Damage max', count: 2, missing: ['C'], min: 2, max: 8, median: 5, standouts: [] },
    { path: 'damage.min', label: 'Damage min', count: 2, missing: ['C'], min: 1, max: 2, median: 1.5, standouts: [] },
    { path: 'maxHealth', label: 'Max health', count: 2, missing: ['C'], min: 12, max: 14, median: 13, standouts: [] },
  ]);
  expect(numbersOf(w, 'gear', 'light').fields.map(({ path, missing }) => ({ path, missing }))).toEqual([
    { path: 'damage.max', missing: [] },
    { path: 'damage.min', missing: [] },
    { path: 'maxHealth', missing: [] },
  ]);
  expect(numbersOf(w, 'gear', 'absent')).toEqual({ collection: 'gear', fields: [], rows: [] });
});

it('keeps literal dots, backslashes, empty keys and nested paths distinct in comparisons', () => {
  const w = world([
    record('A', { 'damage.max': 20, damage: { max: 2 }, 'damage\\.max': 40, '': { max: 5 } }),
    record('B', { damage: { max: 4 }, 'damage.max': 12, 'damage\\.max': 50, '': { max: 6 } }),
  ]);
  const query = new URLSearchParams({ gain: 'damage\\.max', cost: 'damage.max' });
  const answer = study(w, query) as BalanceAnswer;
  expect(answer.numbers?.rows.map(({ values }) => values)).toEqual([
    { 'damage\\.max': 20, 'damage.max': 2, 'damage\\\\\\.max': 40, '\\0.max': 5 },
    { 'damage\\.max': 12, 'damage.max': 4, 'damage\\\\\\.max': 50, '\\0.max': 6 },
  ]);
  expect(answer.worth?.list.map(({ worth }) => worth)).toEqual([10, 3]);
});

it('needs five values and uses a strict 4.5 median absolute deviation threshold', () => {
  const field = (values: number[]) => numbersOf(world(values.map((value, i) => record(String(i), { value }))), 'gear').fields[0];
  expect(field([1, 1, 1, 100]).standouts).toEqual([]);
  expect(field([8, 8, 10, 12, 19]).standouts).toEqual([]);
  expect(field([8, 8, 10, 12, 19.01]).standouts).toEqual([
    { node: '4', name: '4', value: 19.01, says: '19.01 compared with a median of 10 (1.901 times the median).' },
  ]);
  expect(field([-50, 0, 0, 0, 100]).standouts.map(({ value, says }) => [value, says])).toEqual([
    [100, '100 compared with a median of 0.'], [-50, '-50 compared with a median of 0.'],
  ]);
  expect(field([-20, 2, 2, 2, 10]).standouts.map(({ says }) => says)).toEqual([
    '-20 compared with a median of 2.', '10 compared with a median of 2 (5 times the median).',
  ]);
  expect(field([7, 7, 7, 7, 7]).standouts).toEqual([]);
});

it('counts fields before sorting by path and keeps finite medians at numeric extremes', () => {
  const w = world([record('A', { a: 2, z: Number.MAX_VALUE }), record('B', { a: 4, z: Number.MAX_VALUE }), record('C', { z: Number.MAX_VALUE })]);
  expect(numbersOf(w, 'gear').fields.map(({ path, median, count }) => [path, median, count])).toEqual([
    ['z', Number.MAX_VALUE, 3], ['a', 3, 2],
  ]);
});

it('ranks by worth, explains exclusions, and picks the strongest affordable dominator', () => {
  const numbers = numbersOf(world([
    record('Target', { gain: 8, cost: 5 }), record('Twin', { gain: 8, cost: 5 }),
    record('A', { gain: 10, cost: 3 }), record('B', { gain: 10, cost: 3 }),
    record('Costlier', { gain: 10, cost: 4 }), record('Lower', { gain: 9, cost: 2 }),
    record('Higher', { gain: 20, cost: 6 }), record('Zero', { gain: 80, cost: 0 }),
    record('Negative', { gain: 80, cost: -1 }), record('Missing', { cost: 2 }),
    record('Overflow', { gain: Number.MAX_VALUE, cost: Number.MIN_VALUE }),
  ]), 'gear');
  const { list, left } = worthOf(numbers, 'gain', 'cost');
  expect(list.map(({ name, beatenBy }) => [name, beatenBy?.name])).toEqual([
    ['Lower', undefined], ['A', undefined], ['B', undefined], ['Higher', undefined],
    ['Costlier', 'A'], ['Target', 'A'], ['Twin', 'A'],
  ]);
  expect(list[0]).toEqual({ node: 'Lower', name: 'Lower', gain: 9, cost: 2, worth: 4.5 });
  expect(left).toEqual([
    { node: 'Missing', name: 'Missing', why: 'Missing gain.' },
    { node: 'Negative', name: 'Negative', why: 'Cost must be above zero.' },
    { node: 'Overflow', name: 'Overflow', why: 'Gain divided by cost is outside the numeric range.' },
    { node: 'Zero', name: 'Zero', why: 'Cost must be above zero.' },
  ]);
  expect(worthOf(numbers, 'cost', 'cost').list.find(({ name }) => name === 'Lower')?.beatenBy).toBeUndefined();
});

it('uses grouped medians, marks reversals in both directions, and ignores flat or short trends', () => {
  const trend = (points: [number, number][]) => numbersOf(world([
    ...points.map(([x, y], i) => record(String(i), { x, y })), record('Missing', { x: 9 }),
  ]), 'gear');
  expect(breaksOf(trend([[1, 2], [1, 10], [2, 4], [3, 8], [4, 8]]), 'x', 'y')).toEqual([
    { from: '1', to: '2', says: 'y falls from 6 to 4 as x goes from 1 to 2.' },
  ]);
  expect(breaksOf(trend([[1, 10], [2, 12], [3, 4]]), 'x', 'y')).toEqual([
    { from: '1', to: '2', says: 'y rises from 10 to 12 as x goes from 1 to 2.' },
  ]);
  expect(breaksOf(trend([[1, 5], [2, 8], [3, 5]]), 'x', 'y')).toEqual([]);
  expect(breaksOf(trend([[1, 3], [1, 6], [2, 8]]), 'x', 'y')).toEqual([]);
  expect(breaksOf(trend([[1, 3], [2, 1], [3, 5]]), 'x', 'x')).toEqual([]);
});

it('registers the pure study and returns the documented answer for a frozen world with a self-link and a lost reference', () => {
  const w = world([
    record('A', { x: 1, y: 3 }, { category: 'light' }), record('B', { x: 2, y: 2 }, { category: 'light' }),
    record('C', { x: 3, y: 9 }), record('D', { y: 9 }, { collection: 'armor' }), record('E', { y: 1 }, { collection: 'armor' }),
  ]);
  w.lost.push({ from: 'A', to: 'missing', why: 'missing' });
  w.edges.push({ from: 'A', to: 'A', how: 'links', why: 'itself' });
  const freeze = (value: unknown) => {
    if (value && typeof value === 'object') {
      Object.values(value).forEach(freeze);
      Object.freeze(value);
    }
  };
  freeze(w);
  const query = new URLSearchParams('gain=y&cost=x&along=x&path=y');
  expect(STUDY.balance).toBe(study);
  const answer = study(w, query);
  expect(answer).toEqual({
    collections: [{ id: 'gear', label: 'Gear', fields: 2 }, { id: 'armor', label: 'Armor', fields: 1 }],
    categories: ['light'], numbers: numbersOf(w, 'gear'), worth: worthOf(numbersOf(w, 'gear'), 'y', 'x'),
    along: 'x', path: 'y', breaks: [{ from: '1', to: '2', says: 'y falls from 3 to 2 as x goes from 1 to 2.' }],
  });
  expect(study(w, query)).toEqual(answer);
  expect(query.toString()).toBe('gain=y&cost=x&along=x&path=y');
  expect(study(w, new URLSearchParams('collection=armor'))).toMatchObject({ numbers: { collection: 'armor' } });
  expect(study(w, new URLSearchParams('category=light'))).toMatchObject({ numbers: { rows: [{ node: 'A' }, { node: 'B' }] } });
  expect(study(w, new URLSearchParams('category=gone'))).toMatchObject({ numbers: { fields: [], rows: [] } });
  for (const invalid of ['collection=gone', 'collection=empty', 'collection=', 'gain=x', 'cost=x', 'along=x', 'path=x', 'gain=y&cost=gone', 'along=x&path=', 'category=gone&gain=x&cost=y']) {
    expect(() => study(w, new URLSearchParams(invalid)), invalid).toThrow(StudyAsk);
  }
  expect(() => study(w, new URLSearchParams('gain=x'))).toThrow('Choose both gain and cost.');
});

it('answers an empty world or a lone record without inventing fields', () => {
  expect(study(world(), new URLSearchParams())).toEqual({ collections: [] });
  const w = world([record('A', { x: 1 })]);
  expect(study(w, new URLSearchParams())).toEqual({ collections: [] });
  expect(numbersOf(w, 'gear')).toEqual({ collection: 'gear', fields: [], rows: [{ node: 'A', name: 'A', values: { x: 1 } }] });
});

it('analyzes 5,000 records with 20 numbers within the documented budget', () => {
  const w = world(Array.from({ length: 5_000 }, (_, i) => record(String(i), Object.fromEntries(
    Array.from({ length: 20 }, (_, j) => ['value' + j, i + j]),
  ))));
  const start = performance.now();
  const result = study(w, new URLSearchParams('gain=value1&cost=value2&along=value2&path=value1')) as BalanceAnswer;
  expect(performance.now() - start).toBeLessThan(1_000);
  expect(result.numbers?.rows).toHaveLength(5_000);
  expect(result.numbers?.fields).toHaveLength(20);
  expect(result.worth?.list).toHaveLength(5_000);
  expect(result.breaks).toEqual([]);
});

it('serves the balance answer and a StudyAsk through the existing endpoint', async () => {
  const gameId = 'balance-fixture';
  const root = path.join(path.dirname(process.env.POF_DB_PATH!), gameId);
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, 'pof.game.json'), JSON.stringify({
    format: 'pof.game/1', id: gameId, title: 'Balance fixture', engine: { kind: 'other', name: 'Bevy' },
  }));
  expect(registerGame(root).ok).toBe(true);
  expect(setRecords(gameId, { collection: 'weapons', label: 'Weapons', records: [
    { id: 'a', name: 'A', data: { gain: 4, cost: 1 } },
    { id: 'b', name: 'B', data: { gain: 3, cost: 2 } },
  ] }, { db: getStatusDb() }).ok).toBe(true);
  const read = (query: string) => GET(new NextRequest('http://localhost/api/games/' + gameId + '/study/balance?' + query), {
    params: Promise.resolve({ gameId, study: 'balance' }),
  });
  const result = await read('collection=weapons&gain=gain&cost=cost');
  expect(result.status).toBe(200);
  expect(await result.json()).toMatchObject({ success: true, data: {
    collections: [{ id: 'weapons', label: 'Weapons', fields: 2 }],
    numbers: { collection: 'weapons', rows: [{ name: 'A', href: expect.stringContaining('weapons') }, { name: 'B' }] },
    worth: { list: [{ worth: 4 }, { worth: 1.5, beatenBy: { name: 'A' } }], left: [] },
  } });
  const invalid = await read('gain=gain');
  expect(invalid.status).toBe(400);
  expect(await invalid.json()).toMatchObject({ success: false, error: 'Choose both gain and cost.' });
});
