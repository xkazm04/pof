import { NextRequest } from 'next/server';
import { expect, it, vi } from 'vitest';
import { GET } from '@/app/api/games/[gameId]/study/[study]/route';
import { looseEnds } from '@/lib/studies/loose-ends/ends';
import { study } from '@/lib/studies/loose-ends/study';
import { StudyAsk, type StudyNode, type StudyRecord, type StudyWorld } from '@/lib/studies/world';
import { studyWorld } from '@/lib/studies/read';

vi.mock('@/lib/studies/read', () => ({ studyWorld: vi.fn() }));

const now = '2026-12-29T08:00:00Z';
const world = (changes: Partial<StudyWorld> = {}): StudyWorld => ({
  game: 'g', title: 'Game', now, nodes: [], edges: [], lost: [], collections: [], records: [], history: [], ...changes,
});
const node = (id: string, name = id, kind: StudyNode['kind'] = 'record', extra: Partial<StudyNode> = {}): StudyNode =>
  ({ id, name, kind, text: '', ...extra });
const record = (n: StudyNode, extra: Partial<StudyRecord> = {}): StudyRecord =>
  ({ id: n.id, node: n.id, name: n.name, collection: 'records', tags: [], data: {}, parts: {}, createdAt: now, updatedAt: now, by: 'owner', ...extra });
const edge = (from: string, to: string, how: StudyWorld['edges'][number]['how'] = 'links') => ({ from, to, how, why: 'test' });
const lost = (from: string, to: string) => ({ from, to, why: 'test' });
const ask = (w: StudyWorld, query = '') => study(w, new URLSearchParams(query));

it('answers empty and single worlds from plain data without changing them or using history', () => {
  const empty = { counts: { missing: 0, waiting: 0, twice: 0, empty: 0, alone: 0 }, ends: [], more: 0 };
  expect(ask(world())).toEqual(empty);
  const n = Object.freeze(node('one'));
  const r = Object.freeze(record(n));
  const w = world({ nodes: [n], records: [r] });
  Object.freeze(w.nodes);
  Object.freeze(w.records);
  Object.freeze(w);
  expect(ask(w)).toEqual(empty);
  expect(ask(structuredClone(w))).toEqual(ask(w));
  expect(ask({ ...w, now: 'tomorrow', history: [{ at: now, who: 'owner', kind: 'change', what: 'History' }] })).toEqual(empty);
});

it('groups missing references once, sorts by kind, weight, name and id, and adds doors', () => {
  const nodes = ['d', 'c', 'b', 'a'].map((id) => node(id, id, 'record', { href: '?room=weapons' }));
  const w = world({ nodes: [...nodes, node('unreadable', 'Unreadable', 'record', { unreadable: true })], lost: [
    ...['a', 'b', 'c', 'd', 'a'].map((id) => lost(id, 'record:items/key')),
    lost('c', 'record:spare/key'), lost('b', 'record:axe'), lost('a', 'record:other/key'),
    lost('a', 'a'), lost('a', 'unreadable'), lost('unreadable', 'gone'), lost('unknown', 'gone'),
  ] });
  const result = looseEnds(w);
  expect(result.counts.missing).toBe(4);
  expect(result.ends.map((end) => end.node)).toEqual(['record:items/key', 'record:axe', 'record:other/key', 'record:spare/key']);
  expect(result.ends[0]).toMatchObject({ kind: 'missing', node: 'record:items/key', name: 'key', others: ['d', 'c', 'b', 'a'], weight: 4 });
  expect(result.ends[0].says).toMatch(/“key”.*“d”.*“c”.*2 more\.$/);
  expect(ask(w, 'limit=1')).toEqual({ counts: result.counts, more: 3, ends: [{
    ...result.ends[0], others: nodes.map(({ id, name, href }) => ({ node: id, name, href })),
  }] });
});

it('counts only readable, counting edges for waiting, empty and alone, including self links', () => {
  const roster = ['abc', 'def', 'ghi', 'jkl', 'mno'].map((id) => node(id));
  const states = ['open', 'asked', 'proposed', 'blocked', 'decided', 'unreferenced'];
  const decisions = states.map((state) => node(state, state, 'decision', { state: state === 'unreferenced' ? 'open' : state }));
  const small = ['uvw', 'xyz', 'rst'].map((id) => node(id));
  const sparse = ['pqv', 'dqr', 'vtu', 'jpr'].map((id) => node(id));
  const bad = node('unreadable');
  const w = world({
    nodes: [...roster, ...decisions, ...small, ...sparse, bad],
    records: [
      record(roster[0], { summary: ' ' }), record(roster[1], { data: { zero: 0 } }),
      record(roster[2], { parts: { draft: { state: 'todo' } } }), record(roster[3]),
      record(roster[4], { summary: 'Written' }),
      ...small.map((n) => record(n, { collection: 'small' })),
      ...sparse.map((n) => record(n, { collection: 'sparse', summary: 'Written' })),
      record(bad, { unreadable: true }),
    ],
    edges: [
      edge('abc', 'abc'), edge('abc', 'def'), edge('abc', 'ghi'), edge('abc', 'mno'),
      edge('abc', 'jkl', 'speaks-of'), edge('def', 'jkl', 'governed-by'), edge('unreadable', 'jkl'),
      edge('jkl', 'nonexistent'), edge('uvw', 'xyz'), edge('pqv', 'pqv'),
      ...decisions.slice(0, -1).map(({ id }) => edge('abc', id)),
      edge('abc', 'open', 'decided-by'), edge('def', 'open'), edge('abc', 'unreferenced', 'speaks-of'),
    ],
  });
  const result = looseEnds(w);
  expect(result.counts).toEqual({ missing: 0, waiting: 4, twice: 0, empty: 2, alone: 1 });
  expect(result.ends[0]).toMatchObject({ kind: 'waiting', node: 'open', others: ['abc', 'def'], weight: 2 });
  expect(result.ends.filter((end) => end.kind === 'empty').map(({ node, others }) => [node, others])).toEqual([
    ['abc', ['abc']], ['xyz', ['uvw']],
  ]);
  expect(result.ends.at(-1)).toMatchObject({ kind: 'alone', node: 'jkl', weight: 1, others: [] });
});

it('joins normalized names transitively across the five kinds and excludes short edits, changed digits and known pairs', () => {
  const nodes = [
    node('z', 'The Šmi-thy', 'lore'), node('y', 'an smithy', 'character'), node('x', 'A SMITHYS', 'quest'),
    node('w', 'smithxs', 'act'), node('v', 'smitxxs'), node('skip', 'smithy', 'problem'),
    node('digit1', 'Tower 1'), node('digit2', 'Tower 2'), node('digit3', 'Tower 10'),
    node('short1', 'Sword'), node('short2', 'Swords'), node('linked1', 'Alchemist'), node('linked2', 'Alchemist'),
    node('hint1', 'Cat'), node('hint2', 'A cat'), node('hint3', 'The cat'),
    node('bad', 'Smithy', 'record', { unreadable: true }),
  ];
  const result = looseEnds(world({ nodes, edges: [
    edge('linked2', 'linked1'), edge('z', 'x'), edge('hint1', 'hint2', 'speaks-of'), edge('hint2', 'hint3', 'governed-by'),
  ] }));
  expect(result.counts.twice).toBe(2);
  expect(result.ends).toMatchObject([
    { kind: 'twice', node: 'z', name: 'The Šmi-thy', others: ['y', 'x', 'w', 'v'], weight: 5 },
    { kind: 'twice', node: 'hint1', others: ['hint2', 'hint3'], weight: 3 },
  ]);
});

it('filters and slices the answer without changing the counts, and keeps addresses for the primary node', () => {
  const a = node('a', 'Same', 'lore', { href: '?room=lore' });
  const b = node('b', 'Same');
  const w = world({ nodes: [a, b], lost: Array.from({ length: 102 }, (_, i) => lost('a', 'lost:' + i)) });
  expect(ask(w)).toMatchObject({ ends: expect.arrayContaining([expect.objectContaining({ kind: 'missing' })]), more: 3 });
  expect((ask(w) as { ends: unknown[] }).ends).toHaveLength(100);
  expect(ask(w, 'kind=twice')).toMatchObject({ counts: { missing: 102, twice: 1 }, ends: [
    { node: 'a', href: '?room=lore', others: [{ node: 'b', name: 'Same' }] },
  ], more: 0 });
  expect(ask(w, 'kind=missing&offset=100&limit=1')).toMatchObject({ ends: [{ kind: 'missing' }], more: 1 });
  expect(ask(w, 'limit=500&offset=999')).toMatchObject({ ends: [], more: 0 });
});

it.each(['kind=', 'kind=typo', 'limit=', 'limit=0', 'limit=501', 'limit=1.5', 'limit=+1', 'offset=-1',
  'offset=1e2', 'offset=9007199254740992', 'limit=2&limit=3', 'kind=alone&kind=alone', 'extra=1'])('refuses %s with StudyAsk', (query) => {
  expect(() => ask(world(), query)).toThrow(StudyAsk);
});

it('serves the real study at the shared endpoint and translates StudyAsk to HTTP 400', async () => {
  vi.mocked(studyWorld).mockReturnValue({ ok: true, data: world({ nodes: [node('one')], lost: [lost('one', 'missing:key')] }) });
  const get = (query: string) => GET(new NextRequest('http://localhost/api/games/g/study/loose-ends?' + query),
    { params: Promise.resolve({ gameId: 'g', study: 'loose-ends' }) });
  const ok = await get('kind=missing');
  expect(ok.status).toBe(200);
  expect(await ok.json()).toMatchObject({ success: true, data: { counts: { missing: 1 }, ends: [{ node: 'missing:key' }], more: 0 } });
  const bad = await get('limit=0');
  expect(bad.status).toBe(400);
  expect(await bad.json()).toMatchObject({ error: expect.stringContaining('limit') });
});

it.each(['distinct', 'equal'])('studies 10,000 %s names of the same length in under a second', (kind) => {
  const nodes = Array.from({ length: 10_000 }, (_, i) =>
    node(String(i), kind === 'equal' ? 'Same name' : `Watch ${String(i).padStart(4, '0')}`));
  const w = world({ nodes });
  const start = performance.now();
  const result = looseEnds(w);
  expect(performance.now() - start).toBeLessThan(1000);
  expect(result.counts.twice).toBe(kind === 'equal' ? 1 : 0);
  if (kind === 'equal') expect(result.ends[0].weight).toBe(10_000);
});

it.each([
  ['long near-matches', (i: number) => `watch${String.fromCharCode(
    97 + Math.floor(i / 676), 97 + Math.floor(i / 26) % 26, 97 + i % 26,
  )}${'tower'.repeat(20)}`],
  ['one substitution bucket', (i: number) => `watch${String.fromCodePoint(0x20000 + i)}tower`],
] as const)('joins 10,000 %s in under a second', (_, name) => {
  const nodes = Array.from({ length: 10_000 }, (_, i) => node(String(i), name(i)));
  const input = world({ nodes });
  const start = performance.now();
  const result = looseEnds(input);
  expect(performance.now() - start).toBeLessThan(1000);
  expect(result.ends).toMatchObject([{ kind: 'twice', node: '0', weight: 10_000 }]);
});

it('keeps deletion fingerprint collisions from joining different names', () => {
  const nodes = [node('one', 'watchaяtower'), node('two', 'watchbаtower'), node('three', 'watchbаtowe')];
  expect(looseEnds(world({ nodes })).ends).toMatchObject([
    { kind: 'twice', node: 'two', others: ['three'] },
  ]);
});
