/** A game's own records (`setRecords`, `removeRecords`) and whose an imported file is. */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';

const TMP = vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-records-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/db/pof.db`;
  return dir;
});

import { changeRecords, recordHistory, recordsMark, getGameRecord, listCollections, listGameRecords, removeRecords, setRecords } from '@/lib/game-status/records';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { importAssets, setMeta } from '@/lib/game-status/writes';

const db = getStatusDb();
const places = { gameRoot: path.join(TMP, 'game'), pofDir: path.join(TMP, 'poof') };
const put = (root: string, rel: string) => { const at = path.join(root, rel); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, 'x'); };
put(places.gameRoot, 'Assets/Art/lantern.png');
put(places.gameRoot, 'Assets/Art/both.png');
put(places.pofDir, 'concepts/lantern-sketch.png');
put(places.pofDir, 'Assets/Art/both.png');
afterAll(() => { db.close(); fs.rmSync(TMP, { recursive: true, force: true }); });

let n = 0;
const freshGame = () => { const g = `rec-${++n}`; expect(setMeta(g, { pitch: 'A bay at night.' }).ok).toBe(true); return g; };
const T = (s: number) => ({ now: new Date(Date.UTC(2026, 11, 23, 10, 0, s)), places });
const history = (g: string) => (db.prepare("SELECT kind, what FROM gs_history WHERE game_id = ? AND kind LIKE 'records-%' ORDER BY id").all(g) as { kind: string; what: string }[]).map((h) => `${h.kind}: ${h.what}`);
const lantern = { id: 'lantern', name: 'Lantern', category: 'Light', data: { range_m: 8, fuel: 'oil', broken: null }, parts: { Concept: { state: 'done', proof: 'concepts/lantern-sketch.png' }, Prefab: { state: 'partial', note: 'No collider yet.' } } };
const props = { collection: 'pickups', label: 'Pickups', parts: ['Concept', 'Prefab', { label: 'In game', about: 'whether a player meets it' }], records: [lantern, { id: 'coin', name: 'Coin' }], by: 'agent' };

describe('setRecords', () => {
  it('stores a collection in the words of the game, with who said each part and when', () => {
    const g = freshGame();
    expect(setRecords(g, props, T(1))).toMatchObject({ ok: true, data: { collection: 'pickups', added: 2, updated: 0, unchanged: 0, total: 2 } });
    expect(listCollections(db, g)).toMatchObject([{ id: 'pickups', label: 'Pickups', group: 'assets', count: 2, parts: [{ id: 'concept' }, { id: 'prefab' }, { id: 'in-game', label: 'In game', about: 'whether a player meets it' }] }]);
    expect(getGameRecord(db, g, 'pickups', 'lantern')).toMatchObject({
      name: 'Lantern', data: { range_m: 8, fuel: 'oil' },
      parts: { concept: { state: 'done', proof: 'concepts/lantern-sketch.png', by: 'agent', at: T(1).now.toISOString() }, prefab: { state: 'partial', note: 'No collider yet.' } },
    });
    expect(getGameRecord(db, g, 'pickups', 'lantern')?.data).not.toHaveProperty('broken');
    expect(history(g)).toEqual(['records-set: Pickups: 2 new (2 now)']);
  });

  it('says nothing changed when nothing did', () => {
    const g = freshGame();
    setRecords(g, props, T(1));
    expect(setRecords(g, props, T(2))).toMatchObject({ ok: true, data: { added: 0, updated: 0, unchanged: 2 } });
    expect(history(g)).toHaveLength(1);
    expect(getGameRecord(db, g, 'pickups', 'lantern')?.parts?.concept.at).toBe(T(1).now.toISOString());
  });

  it('keeps what a later write leaves out, clears what it gives as null, and dates only the part that changed', () => {
    const g = freshGame();
    setRecords(g, props, T(1));
    expect(setRecords(g, { collection: 'pickups', records: [{ id: 'lantern', category: null, parts: { prefab: { state: 'done', proof: 'Tests/PickupTests.cs' } } }], by: 'other' }, T(5))).toMatchObject({ ok: true, data: { updated: 1 } });
    const r = getGameRecord(db, g, 'pickups', 'lantern');
    expect(r).toMatchObject({ name: 'Lantern', data: { range_m: 8 }, parts: { concept: { by: 'agent', at: T(1).now.toISOString() }, prefab: { state: 'done', by: 'other', at: T(5).now.toISOString() } } });
    expect(r).not.toHaveProperty('category');
    expect(r?.parts?.prefab).not.toHaveProperty('note');
    expect(listGameRecords(db, g, 'pickups').map((x) => x.id)).toEqual(['lantern', 'coin']);
  });

  it('refuses, with what to do, and writes nothing', () => {
    const g = freshGame();
    const refused = (input: unknown, error: RegExp) => expect(setRecords(g, input, T(1))).toMatchObject({ ok: false, status: 400, error: expect.stringMatching(error) });
    refused({ collection: 'gizmos', records: [{ id: 'a', name: 'A' }] }, /label is required the first time/);
    refused({ collection: 'gizmos', label: 'Gizmos' }, /at least one/);
    refused({ collection: 'gizmos', label: 'Gizmos', records: [{ id: 'a' }] }, /records\.0\.name is required/);
    refused({ collection: 'gizmos', label: 'Gizmos', records: [{ id: 'a', name: 'A' }, { id: 'a', name: 'B' }] }, /appears twice/);
    refused({ collection: 'gizmos', label: 'Gizmos', parts: ['Model'], records: [{ id: 'a', name: 'A', parts: { Rig: { state: 'done' } } }] }, /"Rig", which is not a part of this collection \(Model\)/);
    refused({ collection: 'gizmos', label: 'Gizmos', parts: ['Model'], records: [{ id: 'a', name: 'A', state: 'done' }] }, /comes from them/);
    refused({ collection: 'gizmos', label: 'Gizmos', records: [{ id: 'a', name: 'A', image: { asset: 'nope' } }] }, /no asset "nope"/);
    refused({ collection: 'gizmos', label: 'Gizmos', records: [{ id: 'a', name: 'A', files: ['../secrets.txt'] }] }, /records\.0\.files/);
    refused({ collection: 'acts', label: 'Acts', records: [{ id: 'a', name: 'A' }] }, /setProduction/);
    refused({ collection: 'gizmos', label: 'Gizmos', records: [{ id: 'a', name: 'A', data: { blob: 'x'.repeat(200_001) } }] }, /at most 200000/);
    expect(listCollections(db, g)).toEqual([]);
  });

  it('names the files that are in neither folder, and keeps the record', () => {
    const g = freshGame();
    const files = ['Assets/Art/lantern.png', { path: 'concepts/lantern-sketch.png', what: 'First sketch' }, 'Assets/Art/gone.png'];
    expect(setRecords(g, { collection: 'pickups', label: 'Pickups', records: [{ id: 'lantern', name: 'Lantern', files }] }, T(1))).toMatchObject({ ok: true, data: { added: 1, notFound: ['Assets/Art/gone.png'] } });
  });
});

describe('changeRecords', () => {
  it.each([false, true])('preserves disjoint changes at the same timestamp (reverse order: %s)', (reverse) => {
    const game = freshGame(), collection = 'pickups', id = 'lantern';
    const at = T(1);
    setRecords(game, props, at);
    const basedOn = recordsMark(db, game);
    const calls = [
      { by: 'Ada', changes: [{ collection, id, was: { 'data.fuel': 'oil' }, set: { 'data.fuel': 'wax' } }] },
      { by: 'Bo', changes: [{ collection, id, was: { 'data.range_m': 8 }, set: { 'data.range_m': 12 } }] },
    ];
    for (const call of reverse ? calls.reverse() : calls) {
      expect(changeRecords(game, call, at)).toMatchObject({ ok: true, data: { changed: [{ collection, id }], notMade: [] } });
    }
    expect(getGameRecord(db, game, collection, id)?.data).toEqual({ fuel: 'wax', range_m: 12 });
    expect(setRecords(game, { collection, basedOn, by: 'Ada', records: [{ id, data: { range_m: 8 } }] }, at))
      .toMatchObject({ ok: false, status: 409, error: expect.stringMatching(/Lantern \(lantern\) by (Ada|Bo)/) });
    const latest = recordsMark(db, game);
    expect(removeRecords(game, { collection, ids: [id], basedOn: latest, by: 'Ada', reason: 'Take out the lantern' }, at)).toMatchObject({ ok: true });
    expect(setRecords(game, { collection, basedOn: latest, by: 'Bo', records: [{ id, name: 'Lantern again' }] }, at))
      .toMatchObject({ ok: false, status: 409, error: expect.stringContaining('by Ada') });
  });

  it('detects an intervening write by the same name and returns the mark for the next write', () => {
    const g = freshGame(), collection = 'prices', id = 'coin', by = 'Shared';
    expect(setRecords(g, { collection, label: 'Prices', by, records: [{ id, name: 'Coin', data: { price: 1 } }] }, T(1)).ok).toBe(true);
    const basedOn = recordsMark(db, g);
    const updated = setRecords(g, { collection, by, basedOn, records: [{ id, data: { price: 99 } }] }, T(2));
    expect.soft(updated).toMatchObject({ ok: true, data: { asOf: expect.any(Number) } });
    expect.soft(setRecords(g, { collection, by, basedOn, records: [{ id, data: { price: 1 } }] }, T(2))).toMatchObject({ ok: false, status: 409 });
    expect.soft(removeRecords(g, { collection, by, basedOn, ids: [id], reason: 'Remove it' }, T(2))).toMatchObject({ ok: false, status: 409 });
    expect(getGameRecord(db, g, collection, id)?.data?.price).toBe(99);
    if (!updated.ok) throw new Error(updated.error);
    expect(setRecords(g, { collection, by, basedOn: updated.data.asOf, records: [{ id, summary: 'A coin' }] }, T(2)))
      .toMatchObject({ ok: true, data: { updated: 1 } });
    expect(setRecords(g, { collection, by, records: [{ id, summary: 'A costly coin' }] }, T(2))).toMatchObject({
      ok: true, data: { changedBefore: [{ id, who: by }] },
    });
    const latest = recordsMark(db, g);
    expect(removeRecords(g, { collection, by, basedOn: latest, ids: [id], reason: 'Remove it' }, T(2))).toMatchObject({
      ok: true, data: { asOf: expect.any(Number), removed: 1 },
    });
  });

  it('uses original list positions for removals and edits and refuses stale positions', () => {
    const g = freshGame(), collection = 'inventories', id = 'bag', ref = { collection, id };
    setRecords(g, { collection, label: 'Inventories', records: [{ id, name: 'Bag', data: { list: ['coin', 'coin', 'elixir', 'knife'] } }] }, T(1));
    const basedOn = recordsMark(db, g);
    expect(changeRecords(g, { changes: [{ ...ref, basedOn, set: { 'data.list.0': null, 'data.list.1': null },
      text: [{ in: 'data.list.3', from: 'knife', to: 'sword' }] }] }, T(2))).toMatchObject({ ok: true, data: { changed: [ref] } });
    expect(getGameRecord(db, g, collection, id)?.data?.list).toEqual(['elixir', 'sword']);
    expect(changeRecords(g, { changes: [{ ...ref, basedOn, set: { 'data.list.0': null } }] }, T(2)))
      .toMatchObject({ ok: true, data: { notMade: [{ why: expect.stringContaining('changed since basedOn') }] } });
    expect(getGameRecord(db, g, collection, id)?.data?.list).toEqual(['elixir', 'sword']);
  });

  it('reports ambiguous and differently cased text, clears summary and explains unsupported was paths', () => {
    const g = freshGame(), collection = 'notices', id = 'notice', ref = { collection, id };
    setRecords(g, { collection, label: 'Notices', records: [{ id, name: 'Notice', summary: 'Coin and Coin' }] }, T(1));
    const patch = (change: object) => changeRecords(g, { changes: [{ ...ref, ...change }] }, T(2));
    expect.soft(patch({ text: [{ in: 'summary', from: 'Coin', to: 'Gold' }] })).toMatchObject({
      ok: true, data: { notMade: [{ why: expect.stringContaining('more than once') }] },
    });
    expect.soft(patch({ text: [{ in: 'summary', from: 'coin and coin', to: '' }] })).toMatchObject({
      ok: true, data: { notMade: [{ why: expect.stringContaining('different case') }] },
    });
    for (const field of ['image', 'tags', 'links']) {
      expect.soft(patch({ was: { [field]: null } })).toMatchObject({ ok: true, data: { notMade: [{ why: field + ' is unsupported in was' }] } });
    }
    expect(patch({ text: [{ in: 'summary', from: 'Coin and Coin', to: '' }] })).toMatchObject({ ok: true, data: { changed: [ref] } });
    expect(getGameRecord(db, g, collection, id)?.summary).toBeUndefined();
  });

  it('checks expectations, keeps changes atomic, and edits nested data, tags and links', () => {
    const game = freshGame(), collection = 'pickups';
    setRecords(game, { ...props, records: [{
      ...lantern, summary: 'Oil oil oil', tags: ['old'],
      links: [{ collection, id: 'coin', why: 'Old reference' }], data: { 'a.b': [{ fuel: 'oil', price: 4 }] },
    }, { id: 'coin', name: 'Coin' }] }, T(1));
    expect(changeRecords(game, { by: 'Ada', reason: 'Switch fuel', changes: [
      { collection, id: 'coin', set: { category: 'Money' }, text: [{ in: 'name', from: 'Missing text', to: 'x' }] },
      { collection, id: 'lantern', was: { 'data["a.b"].0.price': 4 }, set: { 'data["a.b"].0.price': null },
        text: [{ in: 'data["a.b"].0.fuel', from: 'oil', to: 'wax' }, { in: 'summary', from: 'oil', to: '$&', all: true }],
        tag: ['new'], untag: ['old'], unlink: [{ collection, id: 'coin' }], link: [{ collection, id: 'coin', why: 'New reference' }] },
      { collection, id: 'missing', tag: ['x'] },
    ] }, T(2))).toMatchObject({ ok: true, data: {
      changed: [{ id: 'lantern', collection }], unchanged: [], notMade: [{ id: 'coin', now: 'Coin' }, { id: 'missing', now: null }],
    } });
    expect(getGameRecord(db, game, collection, 'coin')?.category).toBeUndefined();
    expect(getGameRecord(db, game, collection, 'lantern')).toMatchObject({
      summary: 'Oil $& $&', data: { 'a.b': [{ fuel: 'wax' }] }, tags: ['new'], links: [{ collection, id: 'coin', why: 'New reference' }],
    });
    expect(recordHistory(db, game, collection, 'lantern')).toMatchObject([{ who: 'Ada', reason: 'Switch fuel' }, { who: 'agent', reason: 'Added record' }]);
    expect(changeRecords(game, { changes: [{ collection, id: 'lantern', was: { 'data["a.b"].0.price': 4 }, tag: ['ignored'] }] }, T(2)))
      .toMatchObject({ ok: true, data: { changed: [], notMade: [{ id: 'lantern', now: null }] } });
  });
});

describe('removeRecords', () => {
  it('needs a reason, says what went, and a written id starts new', () => {
    const g = freshGame();
    setRecords(g, props, T(1));
    expect(removeRecords(g, { collection: 'pickups', ids: ['coin'] }, T(2))).toMatchObject({ ok: false, status: 400 });
    expect(removeRecords(g, { collection: 'pickups', ids: ['no'], reason: 'x' }, T(2))).toMatchObject({ ok: false, status: 404 });
    expect(removeRecords(g, { collection: 'pickups', ids: ['lantern'], reason: 'Cut from the design' }, T(2))).toMatchObject({ ok: true, data: { removed: 1, total: 1 } });
    expect(getGameRecord(db, g, 'pickups', 'lantern')).toBeUndefined();
    expect(history(g).at(-1)).toBe('records-removed: Pickups: 1 removed (Lantern): Cut from the design');
    setRecords(g, { collection: 'pickups', records: [{ id: 'lantern', name: 'Lamp' }] }, T(3));
    expect(getGameRecord(db, g, 'pickups', 'lantern')).toMatchObject({ name: 'Lamp', createdAt: T(3).now.toISOString() });
    expect(getGameRecord(db, g, 'pickups', 'lantern')).not.toHaveProperty('data');
    expect(removeRecords(g, { collection: 'pickups', all: true, reason: 'Moved to items' }, T(4))).toMatchObject({ ok: true, data: { removed: 2, total: 0 } });
    expect(listCollections(db, g)).toEqual([]);
  });

  it('counts an id that is named twice once, in the answer and in the history', () => {
    const g = freshGame();
    setRecords(g, props, T(1));
    expect(removeRecords(g, { collection: 'pickups', ids: ['coin', 'coin'], reason: 'Cut' }, T(2))).toMatchObject({ ok: true, data: { removed: 1, total: 1 } });
    expect(history(g).at(-1)).toBe('records-removed: Pickups: 1 removed (Coin): Cut');
  });

  it('never touches another game', () => {
    const a = freshGame(), b = freshGame();
    setRecords(a, props, T(1)); setRecords(b, props, T(1));
    removeRecords(a, { collection: 'pickups', all: true, reason: 'Start over' }, T(2));
    expect(listGameRecords(db, b, 'pickups')).toHaveLength(2);
  });
});

describe('importAssets: whose a file is', () => {
  const homes = (g: string) => Object.fromEntries((db.prepare('SELECT id, home FROM gs_assets WHERE game_id = ?').all(g) as { id: string; home: string | null }[]).map((r) => [r.id, r.home]));

  it('reads it from the folder the file is in, the game first, and names what is nowhere', () => {
    const g = freshGame();
    const all = ['Assets/Art/lantern.png', 'concepts/lantern-sketch.png', 'Assets/Art/both.png', 'Assets/Art/gone.png'].map((id) => ({ id, name: id }));
    expect(importAssets(g, all, T(1))).toMatchObject({ ok: true, data: { added: 4, homes: { game: 2, poof: 1, notFound: 1 }, notFound: ['Assets/Art/gone.png'] } });
    expect(homes(g)).toEqual({ 'Assets/Art/lantern.png': 'game', 'concepts/lantern-sketch.png': 'poof', 'Assets/Art/both.png': 'game', 'Assets/Art/gone.png': null });
  });

  it('refuses a claim the folders contradict, and keeps a claim about a file it cannot see', () => {
    const g = freshGame();
    expect(importAssets(g, [{ id: 'concepts/lantern-sketch.png', name: 'Sketch', home: 'game' }], T(1))).toMatchObject({ ok: false, status: 400, error: expect.stringMatching(/is in Poof's folder, not in the game's/) });
    expect(importAssets(g, [{ id: 'Assets/Art/lantern.png', name: 'Lantern', home: 'poof' }], T(1))).toMatchObject({ ok: false, status: 400, error: expect.stringMatching(/it is the game's own/) });
    expect(importAssets(g, [{ id: 'Assets/Art/later.png', name: 'Later', home: 'game' }], T(1)).ok).toBe(true);
    expect(homes(g)).toEqual({ 'Assets/Art/later.png': 'game' });
  });
});
