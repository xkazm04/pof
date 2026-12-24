import test from 'node:test';
import assert from 'node:assert/strict';
import { IDS_SHOWN, loreRead } from './tools/loreRead.js';
import { TOOLS } from './tools/index.js';
import type { PofClient } from './pofClient.js';

const entry = (i: number, size = 10) => ({ id: `c${i}`, name: 'x'.repeat(size), score: { done: 1 } });
const written = (characters: unknown[]) => ({ by: 'Claude Code', at: '2026-01-31T12:00:00.000Z', lore: { asOf: '2026-01-30T12:00:00.000Z', characters, gaps: [{ id: 'g1', kind: 'conflict', title: 'Two dates', evidence: [] }] } });

test('the overview gives ids, open holes, the date and the writer, and says what it cut', () => {
  const r = loreRead(written(Array.from({ length: IDS_SHOWN + 3 }, (_, i) => entry(i))), 'demo', {}) as { by: string; asOf: string; holes: unknown[]; sections: { characters: { total: number; ids: string[]; more: string } } };
  assert.equal(r.by, 'Claude Code');
  assert.equal(r.asOf, '2026-01-30T12:00:00.000Z');
  assert.deepEqual(r.holes, [{ id: 'g1', kind: 'conflict', title: 'Two dates' }]);
  assert.equal(r.sections.characters.total, IDS_SHOWN + 3);
  assert.equal(r.sections.characters.ids.length, IDS_SHOWN);
  assert.match(r.sections.characters.more, /^3 ids/);
});

test('a section is paged and one entry comes in the shape changeLore takes', () => {
  const doc = written([entry(0, 30_000), entry(1, 30_000)]);
  const first = loreRead(doc, 'demo', { section: 'characters' }) as { next: number; lore: { characters: unknown[] }; note: string };
  assert.equal(first.lore.characters.length, 1);
  assert.equal(first.next, 1);
  assert.match(first.note, /1 more with from: 1/);
  const one = loreRead(doc, 'demo', { section: 'characters', id: 'c1' }) as { lore: unknown };
  assert.deepEqual(one.lore, { characters: [{ id: 'c1', name: 'x'.repeat(30_000) }] });
  assert.throws(() => loreRead(doc, 'demo', { section: 'characters', id: 'nobody' }), /Its ids: c0, c1/);
  assert.throws(() => loreRead(doc, 'demo', { id: 'c1' }), /needs "section"/);
  assert.match(String(loreRead(null, 'demo', {}).note), /No lore is written/);
});

test('poof_status_get reads the lore route, changeLore sends its field, the guide answers the topic', async () => {
  const calls: { path: string; body?: unknown }[] = [];
  const pof = { get: async (path: string) => { calls.push({ path }); return null; }, post: async (path: string, body: unknown) => { calls.push({ path, body }); return {}; } } as unknown as PofClient;
  const tool = (n: string) => TOOLS.find((t) => t.name === n)!;
  await tool('poof_status_get').handler({ gameId: 'demo', part: 'lore' }, pof);
  const lore = { asOf: '2026-01-31T12:00:00.000Z', remove: { gaps: ['g1'] } };
  await tool('poof_status_write').handler({ gameId: 'demo', op: 'changeLore', lore }, pof);
  assert.deepEqual(calls, [{ path: '/api/games/demo/floor/lore?written=1' }, { path: '/api/games/demo/status/write', body: { op: 'changeLore', lore } }]);
  assert.match(String(await tool('poof_status_guide').handler({ topic: 'lore' }, pof)), /## Changing it/);
  assert.doesNotMatch(String(await tool('poof_status_guide').handler({}, pof)), /## Changing it/);
});
