import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAGE_CHARS, partMark, productionPart } from './tools/productionParts.js';

const characters = Array.from({ length: 30 }, (_, i) => ({
  id: `c${i}`, name: `Character ${i}`, acts: [], facets: { visual: { items: Array.from({ length: 16 }, (_, j) => ({ label: `item ${j}`, state: 'done', note: 'n'.repeat(100) })) } },
}));
const snap = { production: { acts: [], characters, inventory: [], metrics: [], achievements: { source: 's', basis: {}, items: [{ id: 'A1' }] }, by: 'x' } };

test('the mark is the same value the app computes, whatever the key order', () => {
  assert.equal(partMark([{ id: 'a', label: 'A' }]), 'cc76444b5fea');
  assert.equal(partMark([{ label: 'A', id: 'a' }]), 'cc76444b5fea');
});

test('a large part is paged and every entry is reachable, with what is left said', () => {
  const seen: unknown[] = [];
  let from: number | undefined = 0;
  while (from !== undefined) {
    const out: Record<string, any> = productionPart(snap, 'demo', 'characters', { from });
    assert.ok(JSON.stringify(out.characters).length <= PAGE_CHARS * 1.2);
    assert.equal(out.total, 30);
    assert.equal(out.mark, partMark(characters));
    if (out.next) assert.match(out.note, new RegExp(`${30 - out.next} more with from: ${out.next}`));
    seen.push(...out.characters);
    from = out.next;
  }
  assert.deepEqual(seen, characters);
});

test('one entry by id, achievements in the shape setProduction takes, an empty part, and a lost part', () => {
  const one: Record<string, any> = productionPart(snap, 'demo', 'characters', { id: 'c3' });
  assert.deepEqual(one.characters, [characters[3]]);
  assert.match(one.note, /1 of 30/);
  assert.throws(() => productionPart(snap, 'demo', 'characters', { id: 'zz' }), /no entry "zz".*c0, c1/);
  assert.deepEqual(productionPart(snap, 'demo', 'achievements', {}).achievements, snap.production.achievements);
  assert.equal(productionPart(snap, 'demo', 'economy', {}).total, 0);
  const lost = productionPart({ ...snap, unreadable: [{ what: 'production', id: 'characters', words: 'gone', repair: 'setProduction characters' }] }, 'demo', 'characters', {});
  assert.equal(lost.characters, undefined);
  assert.match(String(lost.repair), /op: "setProduction", characters \}/);
});
