import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { changeRecords, getGameRecord, recordHistory, removeRecords, setRecords } from '@/lib/game-status/records';
import { driftOf, settleDrift, takeOver } from '@/lib/series/takeOver';

const source = 'first-part', destination = 'next-part', collection = 'cast';
const input = { from: { game: source, collection, ids: ['keeper', 'guard'] }, collection: 'old-cast' };
let db: Database.Database;
const opts = (day: number) => ({
  db, now: new Date(Date.UTC(2026, 11, day)), places: { gameRoot: null, pofDir: process.cwd() },
});
const copied = () => getGameRecord(db, destination, input.collection, 'keeper');

beforeEach(() => {
  db = new Database(':memory:');
  expect(setRecords(source, {
    collection, label: 'Cast', parts: ['Model'],
    records: [
      {
        id: 'keeper', name: 'Keeper', summary: 'Keeps the gate', tags: ['old'],
        files: ['keeper.png'], data: { village: 'North' },
        parts: { model: { state: 'done', proof: 'See proofs/gate.png and proofs/model.json', data: { polygons: 42 } } },
        links: [{ collection, id: 'guard', why: 'Their ally' }, { collection, id: 'captain' }],
      },
      { id: 'guard', name: 'Guard' },
      { id: 'captain', name: 'Captain' },
    ],
  }, opts(20)).ok).toBe(true);
});

afterEach(() => db.close());

describe('takeOver', () => {
  it('copies facts, remaps links, names uncopied references and marks work todo', () => {
    expect(takeOver(destination, { ...input, as: 'older', why: 'For a flashback' }, opts(21))).toEqual({
      ok: true, data: {
        collection: 'old-cast', added: 2, unchanged: 0,
        destinations: [{ collection: 'old-cast', id: 'keeper' }, { collection: 'old-cast', id: 'guard' }],
        omittedLinks: [{ id: 'keeper', link: { collection, id: 'captain' } }],
      },
    });
    const keeper = copied();
    expect(keeper).toMatchObject({
      name: 'Keeper', summary: 'Keeps the gate', tags: ['old'], data: { village: 'North' },
      parts: { model: { state: 'todo', note: expect.stringContaining(firstPartAddress()) } },
      links: [{ collection: 'old-cast', id: 'guard', why: 'Their ally' }],
      origin: {
        game: source, collection, id: 'keeper', at: opts(21).now.toISOString(), as: 'older',
        why: 'For a flashback', files: [{ game: source, path: 'keeper.png' }], links: [{ collection, id: 'captain' }],
      },
    });
    expect(keeper?.parts?.model.proof).toBeUndefined();
    expect(keeper?.parts?.model.note).toContain('Proof in first-part: See proofs/gate.png and proofs/model.json');
    expect(keeper?.parts?.model.data).toBeUndefined();
    expect(keeper?.files).toBeUndefined();
    expect(setRecords(destination, {
      collection: input.collection, records: [{ id: 'keeper', name: 'Keeper' }],
    }, opts(22))).toMatchObject({ ok: true, data: { updated: 0, unchanged: 1 } });
    expect(takeOver(destination, input, opts(22))).toMatchObject({ ok: true, data: { added: 0, unchanged: 2 } });
    expect(recordHistory(db, destination, input.collection, 'keeper')).toHaveLength(1);
    expect(driftOf([destination], db)).toEqual({ drift: [] });
  });

  it('reports the actual addresses when a repeated request also adds a new copy', () => {
    expect(takeOver(destination, { ...input, from: { ...input.from, ids: ['guard'] } }, opts(21)).ok).toBe(true);
    expect(takeOver(destination, { ...input, collection: 'new-cast' }, opts(22))).toMatchObject({
      ok: true, data: { collection: 'new-cast', added: 1, unchanged: 1,
        destinations: [{ collection: 'new-cast', id: 'keeper' }, { collection: 'old-cast', id: 'guard' }] },
    });
    expect(takeOver(destination, { ...input, collection: 'unused-cast' }, opts(23))).toMatchObject({
      ok: true, data: { collection: 'unused-cast', added: 0, unchanged: 2,
        destinations: [{ collection: 'new-cast', id: 'keeper' }, { collection: 'old-cast', id: 'guard' }] },
    });
  });

  it('backfills previously omitted links across collections without replacing local links', () => {
    expect(takeOver(destination, input, opts(21)).ok).toBe(true);
    expect(setRecords(destination, {
      collection: input.collection, records: [{ id: 'keeper', links: [{ collection: input.collection, id: 'guard', why: 'Local reason' }] }],
    }, opts(22)).ok).toBe(true);
    const later = { from: { game: source, collection, ids: ['captain'] }, collection: 'later-cast' };
    expect(takeOver(destination, later, opts(23)).ok).toBe(true);
    expect(copied()?.links).toEqual([
      { collection: input.collection, id: 'guard', why: 'Local reason' },
      { collection: 'later-cast', id: 'captain' },
    ]);
    expect(copied()?.origin?.links).toBeUndefined();
    expect(driftOf([destination], db)).toEqual({ drift: [] });
    expect(takeOver(destination, later, opts(24)).ok).toBe(true);
    expect(recordHistory(db, destination, input.collection, 'keeper')).toHaveLength(3);
  });

  it('repairs a legacy omission on repeat even when the target copy already exists', () => {
    const later = { from: { game: source, collection, ids: ['captain'] }, collection: 'later-cast' };
    expect(takeOver(destination, later, opts(21)).ok).toBe(true);
    expect(takeOver(destination, input, opts(22)).ok).toBe(true);
    // Restore the body left by the old takeover implementation when captain arrived second.
    db.prepare(`UPDATE gs_records SET body_json = json_set(body_json, '$.links', json(?), '$.origin.links', json(?))
      WHERE game_id = ? AND collection = ? AND id = 'keeper'`).run(
      JSON.stringify([{ collection: input.collection, id: 'guard', why: 'Their ally' }]),
      JSON.stringify([{ collection, id: 'captain' }]), destination, input.collection,
    );
    expect(takeOver(destination, later, opts(23))).toMatchObject({ ok: true, data: { added: 0, unchanged: 1 } });
    expect(copied()?.links).toContainEqual({ collection: 'later-cast', id: 'captain' });
    expect(copied()?.origin?.links).toBeUndefined();
  });

  it('leaves the batch untouched when a destination id exists', () => {
    expect(setRecords(destination, {
      collection: input.collection, label: 'Cast', parts: ['Model'], records: [{ id: 'guard', name: 'Own guard' }],
    }, opts(20)).ok).toBe(true);
    expect(takeOver(destination, input, opts(21))).toMatchObject({ ok: false, status: 409 });
    expect(copied()).toBeUndefined();
    expect(getGameRecord(db, destination, input.collection, 'guard')?.name).toBe('Own guard');
  });

  it('retains the original game of a file reference through another takeover', () => {
    expect(takeOver(destination, input, opts(21)).ok).toBe(true);
    const from = { game: destination, collection: input.collection, ids: ['keeper'] };
    expect(takeOver('third-part', { from }, opts(22)).ok).toBe(true);
    expect(getGameRecord(db, 'third-part', input.collection, 'keeper')?.origin).toMatchObject({
      game: destination, files: [{ game: source, path: 'keeper.png' }],
    });
  });
});

describe('record drift', () => {
  it('shows both sides, settles one field at a time and notices a later change', () => {
    expect(takeOver(destination, input, opts(21)).ok).toBe(true);
    expect(setRecords(destination, {
      collection: input.collection, records: [{ id: 'keeper', summary: 'Our keeper' }],
    }, opts(22)).ok).toBe(true);
    expect(changeRecords(source, {
      changes: [{ collection, id: 'keeper', set: { summary: null, 'data.village': 'South' } }],
    }, opts(23)).ok).toBe(true);

    const row = driftOf([destination], db).drift[0];
    expect(row.changes).toEqual([
      { field: 'summary', before: 'Keeps the gate', source: null, local: 'Our keeper' },
      { field: 'data', before: { village: 'North' }, source: { village: 'South' }, local: { village: 'North' } },
    ]);
    const target = { collection: input.collection, id: 'keeper', sourceAt: row.sourceAt };
    expect(settleDrift(destination, { ...target, field: 'summary', action: 'keep' }, opts(24))).toMatchObject({ ok: false, status: 400 });
    expect(settleDrift(destination, {
      ...target, field: 'summary', action: 'keep', why: 'Local quest still uses it',
    }, opts(24))).toMatchObject({ ok: true, data: { drift: { changes: [{ field: 'data' }] } } });
    expect(settleDrift(destination, { ...target, field: 'data', action: 'take' }, opts(24))).toMatchObject({
      ok: true, data: { drift: { changes: [] } },
    });
    expect(copied()).toMatchObject({ summary: 'Our keeper', data: { village: 'South' }, origin: { game: source } });
    expect(setRecords(source, { collection, records: [{ id: 'keeper', summary: 'New story' }] }, opts(23)).ok).toBe(true);
    expect(settleDrift(destination, { ...target, field: 'summary', action: 'take' }, opts(25))).toMatchObject({ ok: false, status: 409 });
    expect(driftOf([destination], db).drift[0].changes).toEqual([
      { field: 'summary', before: null, local: 'Our keeper', source: 'New story' },
    ]);
    expect(removeRecords(source, { collection, ids: ['keeper'], reason: 'Story cut' }, opts(26)).ok).toBe(true);
    expect(driftOf([destination], db).drift[0]).toMatchObject({ missing: true, changes: [] });
  });
});

function firstPartAddress() {
  return `${source}/${collection}/keeper`;
}
