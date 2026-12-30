import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setRecords } from '@/lib/game-status/records';
import { CanonEntrySchema, type CanonEntry } from '@/lib/series/canonShape';
import { carryOf, type Stand } from '@/lib/series/carry';
import { getSeries, listCanon, listStands, seriesForGame } from '@/lib/series/seriesDb';
import { readCanon } from '@/lib/series/seriesRead';
import { setSeriesRules } from '@/lib/series/seriesRules';
import type { Series } from '@/lib/series/seriesShape';
import { carry, removeCanon, setCanon, setSeries } from '@/lib/series/seriesWrites';

const series: Series = {
  id: 'lantern', title: 'The Lantern', parts: [
    { game: 'first', label: 'Part one', place: 'main' },
    { game: 'second', label: 'Part two', place: 'side' },
    { game: 'third', label: 'Part three', place: 'main' },
    { game: 'other', label: 'Another telling', place: 'other' },
  ],
};
const entry: CanonEntry = {
  id: 'lamp', kind: 'fact', says: 'The lamp burns blue.', about: ['Lamp'], weight: 'open',
  since: 'first', from: { game: 'first', node: 'record:items/lamp' }, quote: 'It burns blue.',
};
const stand = (fields: Omit<Stand, 'by' | 'at'>): Stand => ({ ...fields, by: 'Writer', at: '2026-12-30' });

describe('carryOf', () => {
  it('uses the last stand, applies inclusive bounds, keeps change wording in order and reports missing proof', () => {
    const canon = [entry, { ...entry, id: 'short', until: 'second' }, { ...entry, id: 'missing' },
      { ...entry, id: 'later', since: 'third' }, { ...entry, id: 'broken' }];
    const parts = carryOf(series, canon, [
      stand({ game: 'second', entry: 'lamp', state: 'kept', node: 'missing' }),
      stand({ game: 'second', entry: 'lamp', state: 'changed', says: 'The lamp burns gold.', why: 'New fuel.' }),
      stand({ game: 'second', entry: 'short', state: 'kept', node: 'record:items/lamp' }),
      stand({ game: 'second', entry: 'missing', state: 'kept', node: 'missing' }),
      stand({ game: 'second', entry: 'later', state: 'changed', says: 'Too early.', why: 'Early.' }),
      stand({ game: 'third', entry: 'lamp', state: 'left out', why: 'The lamp stays home.' }),
    ], {
      nodeThere: (_game, node) => node === 'record:items/lamp',
      broken: (game, id) => game === 'second' && id === 'broken' ? 'The lamp rule is broken.' : undefined,
    });
    expect(parts[0].entries).toEqual([]);
    expect(parts[1].entries.map(({ entry, state }) => [entry, state])).toEqual([
      ['missing', 'against'], ['broken', 'against'], ['lamp', 'changed'], ['short', 'kept'],
    ]);
    expect(parts[1].entries[0].what).toContain('gone');
    expect(parts[1].entries[1].what).toBe('The lamp rule is broken.');
    expect(parts[2].entries).toContainEqual(expect.objectContaining({ entry: 'lamp', state: 'left out', says: 'The lamp burns gold.' }));
    expect(parts[2].entries).toContainEqual(expect.objectContaining({ entry: 'later', state: 'not said', says: entry.says }));
    expect(parts[2].entries.some(({ entry }) => entry === 'short')).toBe(false);
    expect(parts[3].counts['not expected']).toBe(4);
  });

  it('requires a valid choice and names each outcome without a stand', () => {
    const event = { ...entry, kind: 'event' as const, stands: 'all', outcomes: [{ id: 'burn', says: 'It burns.' }, { id: 'douse', says: 'It goes out.' }] };
    expect(CanonEntrySchema.safeParse({ ...event, stands: 'another' }).success).toBe(false);
    expect(CanonEntrySchema.safeParse({ ...event, kind: 'fact' }).success).toBe(false);
    expect(CanonEntrySchema.safeParse(event).success).toBe(true);
    const parts = carryOf(series, [event], [
      stand({ game: 'second', entry: 'lamp', state: 'kept', node: 'present', outcomes: { burn: 'It burns later too.' } }),
    ], { nodeThere: () => true, broken: () => undefined });
    expect(parts[1].entries[0]).toMatchObject({ state: 'not said', what: expect.stringContaining('douse') });
    expect(parts[2].entries[0]).toMatchObject({ state: 'not said', what: expect.stringContaining('burn, douse') });
  });

  it('reads 40 parts and 5,000 entries within a second', () => {
    const parts = Array.from({ length: 40 }, (_, i) => ({ game: `part-${i}`, label: String(i), place: 'main' as const }));
    const canon = Array.from({ length: 5000 }, (_, i) => ({ ...entry, id: String(i), since: 'part-0', from: { ...entry.from, game: 'part-0' } }));
    const start = performance.now();
    const result = carryOf({ ...series, parts }, canon, [], { nodeThere: () => false, broken: () => undefined });
    expect(result[39].counts['not said']).toBe(5000);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

describe('series storage', () => {
  let db: Database.Database;
  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    expect(setSeries(series.id, { series: { ...series, id: 'ignored' } }, { db })).toEqual({ ok: true, data: series });
  });
  afterEach(() => db.close());

  it('keeps unknown games, enforces unique membership and rolls back an invalid replacement', () => {
    expect(seriesForGame(db, 'second')).toEqual(series);
    expect(setSeries('another', { series }, { db })).toMatchObject({ ok: false, status: 409 });
    expect(getSeries(db, 'another')).toBeUndefined();
    expect(setCanon(series.id, { entries: [entry] }, { db }).ok).toBe(true);
    expect(setSeries(series.id, { series: { ...series, parts: series.parts.slice(1) } }, { db })).toMatchObject({ ok: false, status: 409 });
    expect(getSeries(db, series.id)).toEqual(series);
  });

  it('refuses fixed changes atomically and asks the source Hall once', () => {
    const fixed = { ...entry, weight: 'fixed' as const };
    const open = { ...entry, id: 'other-lamp' };
    expect(setCanon(series.id, { entries: [fixed, open] }, { db, owner: true }).ok).toBe(true);
    const change = { entries: [{ ...open, says: 'First edit.' }, { ...fixed, says: 'Second edit.' }] };
    expect(setCanon(series.id, change, { db })).toMatchObject({ ok: false, status: 409 });
    expect(setCanon(series.id, change, { db })).toMatchObject({ ok: false, status: 409 });
    expect(listCanon(db, series.id)).toEqual([fixed, open]);
    expect(db.prepare('SELECT game_id, kind FROM gs_problems').all()).toEqual([{ game_id: 'first', kind: 'canon' }]);
    expect(removeCanon(series.id, { ids: [open.id, 'missing'], reason: 'Obsolete.' }, { db })).toMatchObject({ ok: false, status: 404 });
    expect(setCanon(series.id, change, { db, owner: true })).toMatchObject({ ok: true, data: { updated: 2 } });
    expect(setCanon(series.id, change, { db })).toMatchObject({ ok: true, data: { unchanged: 2 } });
    expect(db.prepare("SELECT count(*) FROM gs_history WHERE kind = 'canon-set'").pluck().get()).toBe(4);
  });

  it('retains the last accepted stand and removes it with retired canon', () => {
    expect(setCanon(series.id, { entries: [entry] }, { db }).ok).toBe(true);
    const stands = [{ entry: entry.id, game: 'second', state: 'changed', why: 'New fuel.', says: 'The lamp burns gold.' }];
    expect(carry(series.id, { stands }, { db })).toMatchObject({ ok: true, data: { written: 1 } });
    expect(carry(series.id, { stands }, { db })).toMatchObject({ ok: true, data: { unchanged: 1 } });
    expect(carry(series.id, { stands: [{ ...stands[0], game: 'first' }] }, { db })).toMatchObject({ ok: false, status: 409 });
    expect(listStands(db, series.id)).toMatchObject(stands);
    expect(removeCanon(series.id, { ids: [entry.id], reason: 'Obsolete.' }, { db })).toMatchObject({ ok: true, data: { removed: 1 } });
    expect(listCanon(db, series.id)).toEqual([]);
    expect(listStands(db, series.id)).toEqual([]);
  });

  it('paginates canon in order after applying filters', () => {
    const entries = Array.from({ length: 201 }, (_, i) => ({ ...entry, id: `lamp-${i}` }));
    expect(setCanon(series.id, { entries: entries.slice(0, 200) }, { db }).ok).toBe(true);
    expect(setCanon(series.id, { entries: entries.slice(200) }, { db }).ok).toBe(true);
    const first = readCanon(db, series, { part: 'second', state: 'not said' });
    expect(first).toMatchObject({ total: 201, offset: 0, nextOffset: 200 });
    expect(first.entries).toHaveLength(200);
    expect(readCanon(db, series, { offset: 200 })).toMatchObject({ entries: [{ id: 'lamp-200' }], nextOffset: null });
    expect(readCanon(db, series, { kind: 'sound' }).total).toBe(0);
    expect(readCanon(db, series, { entry: 'lamp-200' })).toMatchObject({ entries: [{ id: 'lamp-200' }], total: 1, nextOffset: null });
  });

  it('lets only the owner change fixed canon through a stand or replace that change', () => {
    expect(setCanon(series.id, { entries: [{ ...entry, weight: 'fixed' }] }, { db, owner: true }).ok).toBe(true);
    const change = { entry: entry.id, game: 'second', state: 'changed', why: 'New fuel.', says: 'The lamp burns gold.' };
    expect(carry(series.id, { stands: [change] }, { db })).toMatchObject({ ok: false, status: 409 });
    expect(carry(series.id, { stands: [change] }, { db, owner: true })).toMatchObject({ ok: true, data: { written: 1 } });
    const omit = { entry: entry.id, game: 'second', state: 'left out', why: 'No lamp.' };
    expect(carry(series.id, { stands: [omit] }, { db })).toMatchObject({ ok: false, status: 409 });
    expect(listStands(db, series.id)).toMatchObject([change]);
  });

  it('reports a live series rule contradiction in a known part', () => {
    const revised = { ...series, parts: [series.parts[0], { ...series.parts[1], game: 'pof' }] };
    expect(setSeries(series.id, { series: revised }, { db }).ok).toBe(true);
    expect(setCanon(series.id, { entries: [entry] }, { db }).ok).toBe(true);
    expect(setSeriesRules(series.id, {
      rules: [{ id: 'named', title: 'State the description', since: 'pof', canon: [entry.id],
        collection: 'lamps', must: { kind: 'has', path: 'summary' } }],
    }, { db }).ok).toBe(true);
    expect(setRecords('pof', { collection: 'lamps', label: 'Lamps', records: [{ id: 'lamp', name: 'Lamp' }] }, { db }).ok).toBe(true);
    expect(readCanon(db, revised, { part: 'pof', state: 'against' }).entries).toMatchObject([
      { id: 'lamp', carry: { pof: { state: 'against', what: expect.stringContaining('State the description') } } },
    ]);
  });

  it('resolves a bare record address as evidence for a kept stand', () => {
    const revised = { ...series, parts: [series.parts[0], { ...series.parts[1], game: 'pof' }] };
    expect(setSeries(series.id, { series: revised }, { db }).ok).toBe(true);
    expect(setCanon(series.id, { entries: [entry] }, { db }).ok).toBe(true);
    expect(setRecords('pof', { collection: 'lamps', label: 'Lamps', records: [{ id: 'lamp', name: 'Lamp' }] }, { db }).ok).toBe(true);
    expect(carry(series.id, { stands: [{ entry: entry.id, game: 'pof', state: 'kept', node: 'lamps/lamp' }] }, { db }).ok).toBe(true);
    expect(readCanon(db, revised, { entry: entry.id }).entries).toMatchObject([{ carry: { pof: { state: 'kept' } } }]);
  });
});
