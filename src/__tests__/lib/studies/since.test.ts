import { NextRequest } from 'next/server';
import { describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/games/[gameId]/study/[study]/route';
import { STUDY } from '@/lib/studies/all';
import { studyWorld } from '@/lib/studies/read';
import { changesSince, dayOf } from '@/lib/studies/since/changes';
import { study } from '@/lib/studies/since/study';
import { StudyAsk, type StudyRecord, type StudyWorld } from '@/lib/studies/world';

vi.mock('@/lib/studies/read', () => ({ studyWorld: vi.fn() }));

const now = '2026-12-29T12:00:00.000Z';
const from = '2026-12-24T00:00:00.000Z';
const old = '2026-12-23 23:59:59';
const recent = '2026-12-25 01:00:00';
const world = (part: Partial<StudyWorld> = {}): StudyWorld => ({
  game: 'g', title: 'Game', now, nodes: [], edges: [], lost: [], collections: [], records: [], history: [], ...part,
});
const record = (id: string, part: Partial<StudyRecord> = {}): StudyRecord => ({
  id, node: 'record:items/' + id, collection: 'items', name: id, tags: [], data: {}, parts: {}, by: 'Ada',
  createdAt: old, updatedAt: recent, ...part,
});
const empty = { added: 0, changed: 0, decided: 0, removed: 0, other: 0 };

describe('dayOf', () => {
  it.each([
    [null, '2026-12-22T12:00:00.000Z'], ['1d', '2026-12-28T12:00:00.000Z'],
    ['3650d', new Date(Date.parse(now) - 3650 * 86_400_000).toISOString()],
    ['2026-12-24', from], ['2026-12-24T01:00:00+01:00', from], ['2026-12-23T19:00-0500', from],
    ['2024-02-29', '2024-02-29T00:00:00.000Z'], [now, now],
  ])('normalizes %s', (value, iso) => expect(dayOf(value, now)).toBe(iso));

  it.each(['', 'tomorrow', '0d', '3651d', '-1d', '1.5d', '2026-02-29', '2026-04-31T12:00Z',
    '2026-12-24T12:00', '2026-12-24T24:00Z', '2026-12-24T12:60Z', '2026-12-30', '2026-12-29T12:00:00.001Z',
  ])('rejects %s with examples', (value) => {
    expect(() => dayOf(value, now)).toThrow(StudyAsk);
    expect(() => dayOf(value, now)).toThrow(/2026-12-24.*T12:00:00Z.*7d/);
  });
});

it('answers an empty world repeatedly as plain data and uses the provided now', () => {
  const input = Object.freeze(world());
  const query = new URLSearchParams();
  const expected = { from: '2026-12-22T12:00:00.000Z', to: now, counts: empty, groups: [], who: [], touched: [] };
  expect(study(input, query)).toEqual(expected);
  expect(study(JSON.parse(JSON.stringify(input)), query)).toEqual(expected);
  expect(query.toString()).toBe('');
});

it('uses inclusive cutoffs, adds a new record once, and groups and orders records', () => {
  const input = world({
    collections: [{ id: 'items', label: 'Items' }, { id: 'maps', label: 'Maps' }, { id: 'empty', label: 'Empty' }],
    records: [
      record('Added', { createdAt: from, href: '/?room=items' }), record('Zinc', { updatedAt: from }),
      record('Amber', { updatedAt: from, by: 'Bo' }), record('Before', { updatedAt: old }),
      record('Broken', { updatedAt: '2026-04-31T12:00Z' }), record('Future', { updatedAt: '2026-12-30' }),
      record('Map', { collection: 'maps', createdAt: 'unreadable', updatedAt: now, by: 'Bo' }),
    ],
  });
  const result = changesSince(input, from);
  expect(result).toMatchObject({
    from, to: now, counts: { ...empty, added: 1, changed: 3 },
    groups: [{ id: 'items', title: 'Items', changes: [
      { how: 'added', name: 'Added', at: from, who: 'Ada', node: 'record:items/Added', href: '/?room=items', says: 'Added was added.' },
      { how: 'changed', name: 'Amber', at: from }, { how: 'changed', name: 'Zinc', at: from },
    ] }, { id: 'maps', title: 'Maps', changes: [{ name: 'Map', at: now }] }],
    who: [{ who: 'Ada', count: 2 }, { who: 'Bo', count: 2 }], touched: [],
  });
});

it('folds decisions and repeated history, keeping the right attribution and group order', () => {
  const input = world({
    records: [record('Item')],
    nodes: [{ id: 'decision:light', kind: 'decision', name: 'Lighting', text: '', href: '/?room=light' }],
    history: [
      { about: 'decision:light', at: recent, kind: 'pick', from: 'Red', to: 'Gold', who: 'Bo', what: 'Pick gold' },
      { about: 'decision:light', at: from, kind: 'pick', from: 'Blue', to: 'Red', who: 'Ada', what: 'Pick red' },
      { about: 'decision:light', at: old, kind: 'pick', from: 'Black', to: 'Blue', who: 'Ada', what: 'Pick blue' },
      { about: 'decision:weather', at: from, kind: 'pick', to: 'Rain', who: 'Ada', what: 'Weather' },
      { about: 'decision:undo', at: recent, kind: 'pick', from: 'B', to: 'A', who: 'Ada', what: 'Undo' },
      { about: 'decision:undo', at: from, kind: 'pick', from: 'A', to: 'B', who: 'Ada', what: 'Try' },
      { at: from, kind: 'record-removed', who: 'Ada', what: 'Old map removed.' },
      { at: from, kind: 'records-set', who: 'Ada', what: 'Saved records' },
      { at: from, kind: 'note', who: 'Ada', what: 'Read the map.' },
      { at: recent, kind: 'note', who: 'Ada', what: 'Read the map.' },
      { at: from, kind: 'note', who: 'Bo', what: 'Read the map.' },
      { at: 'bad', kind: 'note', who: 'Bo', what: 'Bad date.' },
    ],
  });
  const before = structuredClone(input);
  const result = changesSince(input, from);
  expect(result.counts).toEqual({ added: 0, changed: 1, decided: 2, removed: 1, other: 2 });
  expect(result.groups.map(({ id, title }) => [id, title])).toEqual([
    ['decisions', 'Decisions'], ['items', 'items'], ['removed', 'Taken out'], ['other', 'Also'],
  ]);
  expect(result.groups[0].changes).toEqual([
    { how: 'decided', name: 'Lighting', node: 'decision:light', from: 'Blue', to: 'Gold', at: recent,
      who: 'Bo', href: '/?room=light', says: 'Lighting went from Blue to Gold.' },
    { how: 'decided', name: 'weather', node: 'decision:weather', to: 'Rain', at: from,
      who: 'Ada', says: 'weather went from unset to Rain.' },
  ]);
  expect(result.groups[2].changes[0]).toMatchObject({ name: 'Old map removed.', says: 'Old map removed.' });
  expect(result.groups[3].changes.map(({ at, who }) => [at, who])).toEqual([[recent, 'Ada'], [from, 'Bo']]);
  expect(result.who).toEqual([{ who: 'Ada', count: 4 }, { who: 'Bo', count: 2 }]);
  expect(input).toEqual(before);
});

it('finds older dependants through qualifying edges and recomputes reasons after filtering', () => {
  const item = record('Changed'), added = record('New', { createdAt: from });
  const decision = 'decision:weather';
  const input = world({
    records: [item, added],
    history: [{ about: decision, at: from, kind: 'pick', to: 'Rain', who: 'Bo', what: 'Weather' }],
    nodes: [
      { id: item.node, kind: 'record', name: item.name, text: '', at: old },
      ...['Two', 'Alpha', 'Beta', 'Recent', 'Undated', 'Invalid', 'Excluded', 'Added only'].map((name) => ({
        id: name, name, kind: 'record' as const, text: '',
        at: name === 'Recent' ? from : name === 'Undated' ? undefined : name === 'Invalid' ? 'bad' : old,
        href: name === 'Two' ? '/?room=items' : undefined,
      })),
    ],
    edges: [
      ...['Two', 'Alpha', 'Beta', 'Recent', 'Undated', 'Invalid', 'Missing', item.node].map((source) => ({
        from: source, to: item.node, how: 'links' as const, why: 'Uses item',
      })),
      { from: 'Two', to: item.node, how: 'belongs-to', why: 'Duplicate reason' },
      { from: 'Two', to: decision, how: 'decided-by', why: 'Depends on weather' },
      { from: 'Two', to: 'Missing', how: 'links', why: 'Missing target' },
      { from: 'Added only', to: added.node, how: 'links', why: 'Added target' },
      ...(['uses-file', 'speaks-of', 'governed-by'] as const).map((how) => ({ from: 'Excluded', to: item.node, how, why: how })),
    ],
  });
  const full = changesSince(input, from);
  expect(full.touched.map(({ name }) => name)).toEqual(['Two', 'Alpha', 'Beta', 'Invalid']);
  expect(full.touched[0]).toEqual({ node: 'Two', name: 'Two', href: '/?room=items', because: [
    { node: item.node, name: item.name, why: 'Uses item' },
    { node: decision, name: 'weather', why: 'Depends on weather' },
  ] });
  expect(study(input, new URLSearchParams({ since: from, who: 'Bo' }))).toMatchObject({
    counts: { ...empty, decided: 1 }, groups: [{ id: 'decisions' }], who: full.who,
    touched: [{ node: 'Two', because: [{ node: decision }] }],
  });
  expect(study(input, new URLSearchParams({ since: from, who: 'Nobody' }))).toEqual({
    from, to: now, counts: empty, groups: [], who: full.who, touched: [],
  });
});

it('handles 10,000 nodes, 5,000 lines and 2,000 records in under a second', () => {
  const records = Array.from({ length: 2000 }, (_, i) => record(String(i)));
  const nodes = Array.from({ length: 10_000 }, (_, i) => ({ id: 'dependent:' + i, kind: 'record' as const, name: String(i), text: '', at: old }));
  const edges = nodes.map(({ id }, i) => ({ from: id, to: records[i % records.length].node, how: 'links' as const, why: 'Uses it' }));
  const history = Array.from({ length: 5000 }, () => ({ at: recent, who: 'Ada', kind: 'note', what: 'Checked.' }));
  const start = performance.now();
  const result = changesSince(world({ records, nodes, edges, history }), from);
  expect(performance.now() - start).toBeLessThan(1000);
  expect(result.counts).toEqual({ ...empty, changed: 2000, other: 1 });
  expect(result.touched).toHaveLength(10_000);
});

it('uses the registered study through the existing GET endpoint and maps StudyAsk to 400', async () => {
  expect(STUDY.since).toBe(study);
  const input = world({ records: [record('Only')] });
  vi.mocked(studyWorld).mockReturnValue({ ok: true, data: input });
  const params = Promise.resolve({ gameId: 'g', study: 'since' });
  const get = (query: string) => GET(new NextRequest('http://localhost/api/games/g/study/since?' + query), { params });
  const result = await get('since=2026-12-24');
  expect(await result.json()).toEqual({ success: true, data: changesSince(input, from) });
  expect(studyWorld).toHaveBeenCalledWith('g');
  const error = await get('since=garbage');
  expect(error.status).toBe(400);
  expect(await error.json()).toMatchObject({ success: false, error: expect.stringContaining('7d') });
});
