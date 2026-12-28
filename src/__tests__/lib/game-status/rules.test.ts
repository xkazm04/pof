import { afterEach, describe, expect, it } from 'vitest';
import Database from 'better-sqlite3';
import { setRecords } from '@/lib/game-status/records';
import { checkGameRules, listRules, removeRules, rulesRead, setRules } from '@/lib/game-status/rules';
import { ensureStatusTables } from '@/lib/game-status/statusDb';

const db = new Database(':memory:');
afterEach(() => {
  db.exec('DELETE FROM gs_rules; DELETE FROM gs_records; DELETE FROM gs_collections; DELETE FROM gs_meta');
});
ensureStatusTables(db);
const game = 'rtai';
const opts = { db, now: new Date('2026-12-27T12:00:00Z') };
const rule = { id: 'named', title: 'Items have summaries', collection: 'pickups', must: { kind: 'has', path: 'summary' } };
const history = () => db.prepare("SELECT kind FROM gs_history WHERE kind LIKE 'rules-%' ORDER BY id").pluck().all();

describe('keeping rules', () => {
  it('keeps new collections as unknown, avoids history for a retry, and rechecks on record changes', () => {
    const before = history().length;
    expect(setRules(game, { rules: [rule], by: 'Writer' }, opts)).toMatchObject({
      ok: true, data: { added: 1, total: 1, unknownCollections: ['pickups'] },
    });
    expect(setRules(game, { rules: [rule], by: 'Other' }, { ...opts, now: new Date() })).toMatchObject({ ok: true, data: { unchanged: 1 } });
    expect(history().slice(before)).toEqual(['rules-set']);
    expect(listRules(db, game)).toMatchObject([{ by: 'Writer', createdAt: opts.now.toISOString(), updatedAt: opts.now.toISOString() }]);
    setRecords(game, { collection: 'pickups', label: 'Pickups', records: [{ id: 'coin', name: 'Coin' }] }, opts);
    expect(checkGameRules(db, game).results[0]).toMatchObject({ state: 'broken', broken: [{ id: 'coin' }] });
    setRecords(game, { collection: 'pickups', records: [{ id: 'coin', summary: 'A coin' }] }, opts);
    expect(checkGameRules(db, game).results[0].state).toBe('holds');
  });

  it('preserves first-write order, rolls back a failed removal, and reads damaged rows as unknown', () => {
    expect(setRules(game, { rules: [rule, rule] }, opts)).toMatchObject({ ok: false, status: 400 });
    expect(setRules(game, { rules: [rule, { ...rule, id: 'second' }] }, opts).ok).toBe(true);
    expect(setRules(game, { rules: [{ ...rule, title: 'New wording' }] }, opts)).toMatchObject({ ok: true, data: { updated: 1 } });
    expect(removeRules(game, { ids: ['named', 'missing'], reason: 'Retired' }, opts)).toMatchObject({ ok: false, status: 404 });
    expect(listRules(db, game).map((r) => r.id)).toEqual(['named', 'second']);
    db.prepare('UPDATE gs_rules SET body_json = ? WHERE id = ?').run('{"broken":', 'second');
    expect(checkGameRules(db, game)).toMatchObject({
      rules: [{ id: 'named' }, { id: 'second', unreadable: true }], results: [{ rule: 'named' }, { state: 'unknown', checked: 0 }],
    });
    expect(removeRules(game, { ids: ['named'], reason: 'Retired' }, opts)).toMatchObject({ ok: true, data: { removed: 1, total: 1 } });
    expect(db.prepare('SELECT removed_why FROM gs_rules WHERE id = ?').pluck().get('named')).toBe('Retired');
    setRules(game, { rules: [rule] }, opts);
    expect(listRules(db, game).map((r) => r.id)).toEqual(['named', 'second']);
    expect(history()).toContain('rules-removed');
  });

  it('includes a group finding for each record that belongs to the group', () => {
    setRecords(game, { collection: 'pickups', label: 'Pickups', records: [
      { id: 'a', name: 'A', tags: ['rare', 'fire'] }, { id: 'b', name: 'B', tags: ['rare'] }, { id: 'c', name: 'C', tags: ['gold'] },
    ] }, opts);
    setRules(game, { rules: [{ ...rule, must: { kind: 'count', max: 1, by: 'tags' } }] }, opts);
    expect(rulesRead(db, game, { collection: 'pickups', record: 'a' })?.results[0].broken).toMatchObject([{ group: 'rare' }]);
    expect(rulesRead(db, game, { collection: 'pickups', record: 'c' })?.results).toEqual([]);
  });

  it('caps active rules across batches and keeps games independent', () => {
    const batch = (start: number, size: number) => Array.from({ length: size }, (_, i) => ({ ...rule, id: String(start + i) }));
    expect(setRules(game, { rules: batch(0, 201) }, opts).ok).toBe(false);
    for (const [start, size] of [[0, 200], [200, 200], [400, 100]]) expect(setRules(game, { rules: batch(start, size) }, opts).ok).toBe(true);
    expect(setRules(game, { rules: [{ ...rule, id: '500' }, { ...rule, id: '1' }] }, opts)).toMatchObject({ ok: false, status: 400 });
    expect(listRules(db, game)).toHaveLength(500);
    expect(listRules(db, 'separate')).toEqual([]);
  });
});
