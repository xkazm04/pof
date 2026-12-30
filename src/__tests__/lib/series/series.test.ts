import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setRecords } from '@/lib/game-status/records';
import { floorGame } from '@/lib/floor/read/game';
import { buildOperations } from '@/lib/floor/read/hall/operations';
import { CanonEntrySchema, type CanonEntry } from '@/lib/series/canonShape';
import { carryOf, type Stand } from '@/lib/series/carry';
import { getSeries, listCanon, listProposals, listStands, seriesForGame } from '@/lib/series/seriesDb';
import { readCanon } from '@/lib/series/seriesRead';
import { setSeriesRules } from '@/lib/series/seriesRules';
import type { Series } from '@/lib/series/seriesShape';
import { acceptCanon, carry, declineCanon, proposeCanon, removeCanon, setCanon, setSeries } from '@/lib/series/seriesWrites';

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
  it('reports a broken rule even when an earlier part left the entry out', () => {
    const parts = carryOf(series, [entry], [
      stand({ game: 'second', entry: entry.id, state: 'left out', why: 'The lamp stays home.', gives: true }),
    ], { nodeThere: () => true, broken: (game) => game === 'third' ? 'The lamp rule is broken.' : undefined });
    expect(parts[2].entries).toMatchObject([{ entry: entry.id, state: 'against', what: 'The lamp rule is broken.' }]);
  });

  it('uses the last stand, applies inclusive bounds, keeps change wording in order and reports missing proof', () => {
    const canon = [entry, { ...entry, id: 'short', until: 'second' }, { ...entry, id: 'missing' },
      { ...entry, id: 'later', since: 'third' }, { ...entry, id: 'broken' }];
    const parts = carryOf(series, canon, [
      stand({ game: 'second', entry: 'lamp', state: 'kept', node: 'missing' }),
      stand({ game: 'second', entry: 'lamp', state: 'changed', says: 'The lamp burns gold.', why: 'New fuel.', gives: true }),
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

  it('lets side stories give changed words or an omission only by opting in and excludes sources from other tellings', () => {
    const canon = [entry, ...['spoken', 'omitted', 'only-here'].map((id) => ({ ...entry, id })),
      { ...entry, id: 'alternate', from: { ...entry.from, game: 'other' } }];
    const changed = { state: 'changed' as const, game: 'second', says: 'The lamp burns gold.', why: 'New fuel.' };
    const leftOut = { state: 'left out' as const, game: 'second', why: 'The lamp stays home.' };
    const parts = carryOf(series, canon, [
      stand({ ...changed, entry: 'lamp' }), stand({ ...changed, entry: 'spoken', gives: true }),
      stand({ ...leftOut, entry: 'omitted', gives: true }), stand({ ...leftOut, entry: 'only-here' }),
    ], { nodeThere: () => true, broken: () => undefined });
    expect(parts[1].entries).toContainEqual(expect.objectContaining({ entry: 'lamp', state: 'changed', says: changed.says }));
    expect(parts[2].entries).toMatchObject([
      { entry: 'lamp', state: 'not said', says: entry.says },
      { entry: 'spoken', state: 'not said', says: changed.says },
      { entry: 'only-here', state: 'not said' },
      { entry: 'omitted', state: 'not expected', what: 'Left out by "second".' },
    ]);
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

it('preserves legacy changes to fixed canon and leaves legacy open changes unconfirmed', () => {
  const db = new Database(':memory:');
  try {
    db.exec(`CREATE TABLE gs_carry (
      series_id TEXT NOT NULL, entry TEXT NOT NULL, game_id TEXT NOT NULL, body_json TEXT NOT NULL,
      by TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (series_id, entry, game_id)
    );
    CREATE TABLE gs_canon (
      series_id TEXT NOT NULL, id TEXT NOT NULL, seq INTEGER NOT NULL, body_json TEXT NOT NULL,
      by TEXT NOT NULL, updated_at TEXT NOT NULL, removed_at TEXT, removed_why TEXT,
      PRIMARY KEY (series_id, id)
    );`);
    const fixed = { ...entry, weight: 'fixed' as const };
    const open = { ...entry, id: 'open-lamp' };
    const body = JSON.stringify({ state: 'changed', says: 'The lamp burns gold.', why: 'New fuel.' });
    for (const [seq, canon] of [fixed, open].entries()) {
      db.prepare("INSERT INTO gs_canon VALUES (?, ?, ?, ?, 'Writer', '2026-12-30', NULL, NULL)")
        .run(series.id, canon.id, seq, JSON.stringify(canon));
      db.prepare("INSERT INTO gs_carry VALUES (?, ?, 'second', ?, 'Writer', '2026-12-30')")
        .run(series.id, canon.id, body);
    }
    const stands = listStands(db, series.id);
    expect(stands.find((stand) => stand.entry === open.id)?.confirmed).toBeUndefined();
    const parts = carryOf(series, [fixed, open], stands, { nodeThere: () => true, broken: () => undefined });
    expect(parts[1].entries).toMatchObject([
      { entry: fixed.id, state: 'changed' }, { entry: open.id, state: 'changed' },
    ]);
  } finally { db.close(); }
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
    const keep = { stands: [{ entry: entry.id, game: 'pof', state: 'kept', node: 'lamps/lamp' }] };
    expect(carry(series.id, keep, { db })).toMatchObject({ ok: false, status: 400, error: expect.stringContaining('lamps/lamp') });
    expect(setRecords('pof', { collection: 'lamps', label: 'Lamps', records: [{ id: 'lamp', name: 'Lamp' }] }, { db }).ok).toBe(true);
    expect(carry(series.id, keep, { db }).ok).toBe(true);
    expect(readCanon(db, revised, { entry: entry.id }).entries).toMatchObject([{ carry: { pof: { state: 'kept' } } }]);
    db.prepare("UPDATE gs_records SET body_json = '{' WHERE game_id = 'pof' AND id = 'lamp'").run();
    expect(readCanon(db, revised, { entry: entry.id }).entries).toMatchObject([
      { carry: { pof: { state: 'against', what: expect.stringContaining('unreadable') } } },
    ]);
    db.prepare("UPDATE gs_records SET removed_at = '2026-12-30' WHERE game_id = 'pof' AND id = 'lamp'").run();
    expect(readCanon(db, revised, { entry: entry.id }).entries).toMatchObject([
      { carry: { pof: { state: 'against', what: expect.stringContaining('gone') } } },
    ]);
  });

  it('stops unknown games from carrying changes or omissions even without an evidence node', () => {
    const revised = { ...series, parts: [series.parts[0], series.parts[1], { ...series.parts[2], game: 'pof' }] };
    expect(setSeries(series.id, { series: revised }, { db }).ok).toBe(true);
    expect(setCanon(series.id, { entries: [entry, { ...entry, id: 'omit' }] }, { db }).ok).toBe(true);
    expect(carry(series.id, { stands: [
      { entry: entry.id, game: 'second', state: 'changed', says: 'New words.', why: 'New fuel.', gives: true },
      { entry: 'omit', game: 'second', state: 'left out', why: 'Unavailable.', gives: true },
    ] }, { db }).ok).toBe(true);
    for (const row of readCanon(db, revised).entries) {
      expect(row.carry.second).toMatchObject({ state: 'against', what: expect.stringContaining('no longer known') });
      expect(row.carry.pof).toMatchObject({ state: 'not said', says: entry.says });
    }
  });

  it('lets an agent append and relabel parts but asks once before changing protected membership', () => {
    const fixed = { ...entry, weight: 'fixed' as const };
    expect(setCanon(series.id, { entries: [fixed] }, { db }).ok).toBe(true);
    const extended: Series = { ...series, parts: [
      { ...series.parts[0], label: 'Renamed' }, ...series.parts.slice(1), { game: 'later', label: 'Later', place: 'main' },
    ] };
    expect(setSeries(series.id, { series: extended }, { db }).ok).toBe(true);
    const revised: Series = { ...extended, parts: extended.parts.map((part) => part.game === 'second' ? { ...part, place: 'main' } : part) };
    expect(setSeries(series.id, { series: revised }, { db })).toMatchObject({ ok: false, status: 409 });
    expect(setSeries(series.id, { series: revised }, { db })).toMatchObject({ ok: false, status: 409 });
    expect(getSeries(db, series.id)).toEqual(extended);
    const [proposal] = listProposals(db, series.id);
    expect(listProposals(db, series.id)).toEqual([expect.objectContaining({ kind: 'setSeries', current: extended, proposed: revised })]);
    expect(acceptCanon(series.id, { proposalId: proposal.id }, { db, owner: true }).ok).toBe(true);
    expect(getSeries(db, series.id)).toEqual(revised);
  });

  it('asks nobody about a membership that could not be saved: the canon would lose its source', () => {
    expect(setCanon(series.id, { entries: [{ ...entry, weight: 'fixed' }] }, { db }).ok).toBe(true);
    const without: Series = { ...series, parts: series.parts.slice(1) };
    expect(setSeries(series.id, { series: without }, { db })).toMatchObject({ ok: false, status: 409, error: expect.stringContaining('needs a source') });
    expect(listProposals(db, series.id)).toEqual([]);
    expect(setSeries(series.id, { series: without }, { db, owner: true }).ok).toBe(false);
  });

  it('protects the effect of owner stands on open canon when an agent reorders parts', () => {
    expect(setCanon(series.id, { entries: [entry] }, { db }).ok).toBe(true);
    expect(carry(series.id, { stands: [{ entry: entry.id, game: 'second', state: 'left out', why: 'Owner choice.', gives: true }] },
      { db, owner: true }).ok).toBe(true);
    const [first, second, third, alternate] = series.parts;
    expect(setSeries(series.id, { series: { ...series, parts: [first, third, second, alternate] } }, { db }))
      .toMatchObject({ ok: false, status: 409 });
    expect(listProposals(db, series.id)).toHaveLength(1);
  });

  it('requires owner confirmation when canon becomes fixed and never restores retired stands', () => {
    const revised = { ...series, parts: [series.parts[0], { ...series.parts[1], game: 'pof' }] };
    const fixed = { ...entry, weight: 'fixed' as const };
    const change = { entry: entry.id, game: 'pof', state: 'changed', why: 'New fuel.', says: 'The lamp burns gold.' };
    expect(setSeries(series.id, { series: revised }, { db }).ok).toBe(true);
    expect(setCanon(series.id, { entries: [entry] }, { db }).ok).toBe(true);
    expect(carry(series.id, { stands: [change], by: 'you' }, { db }).ok).toBe(true);
    expect(setCanon(series.id, { entries: [fixed] }, { db, owner: true }).ok).toBe(true);
    expect(readCanon(db, revised).entries[0].carry.pof).toMatchObject({
      state: 'against', says: entry.says, what: expect.stringContaining('confirm'),
    });
    const [proposal] = listProposals(db, series.id);
    const replacement = { entry: entry.id, game: 'pof', state: 'left out', why: 'Keep it at home.' };
    expect(carry(series.id, { stands: [replacement] }, { db })).toMatchObject({ ok: false, status: 409 });
    expect(setRecords('pof', { collection: 'lamps', label: 'Lamps', records: [{ id: 'lamp', name: 'Lamp' }] }, { db }).ok).toBe(true);
    const kept = { entry: entry.id, game: 'pof', state: 'kept', node: 'lamps/lamp' };
    expect(carry(series.id, { stands: [kept] }, { db })).toMatchObject({ ok: false, status: 409 });
    expect(readCanon(db, revised).entries[0].carry.pof).toMatchObject({ state: 'against', stand: change });
    expect(acceptCanon(series.id, { proposalId: proposal.id }, { db, owner: true }).ok).toBe(true);
    expect(readCanon(db, revised).entries[0].carry.pof).toMatchObject({ state: 'changed', says: change.says });
    expect(removeCanon(series.id, { ids: [entry.id], reason: 'Obsolete.' }, { db, owner: true }).ok).toBe(true);
    // Simulate a stand left in an older database after retirement.
    db.prepare("INSERT INTO gs_carry (series_id, entry, game_id, body_json, by, at) VALUES (?, ?, 'pof', ?, 'agent', '2026-12-30')")
      .run(series.id, entry.id, JSON.stringify({ state: change.state, says: change.says, why: change.why }));
    expect(setCanon(series.id, { entries: [entry] }, { db }).ok).toBe(true);
    expect(readCanon(db, revised).entries[0].carry.pof.state).toBe('not said');
  });

  it('keeps proposals for each game in a fixed-stand batch and closes only the one decided', () => {
    const revised = { ...series, parts: [{ ...series.parts[0], game: 'pof' }, ...series.parts.slice(1)] };
    const fixed = { ...entry, since: 'pof', from: { ...entry.from, game: 'pof' }, weight: 'fixed' as const,
      kind: 'event' as const, stands: 'all', outcomes: [{ id: 'win', says: 'Win.' }, { id: 'lose', says: 'Lose.' }] };
    expect(setSeries(series.id, { series: revised }, { db }).ok).toBe(true);
    expect(setCanon(series.id, { entries: [fixed] }, { db }).ok).toBe(true);
    const outcomes = { lose: 'Try again.', win: 'Keep the lamp.' };
    const stands = ['second', 'third'].map((game) => ({ entry: entry.id, game, state: 'changed', says: 'New fuel.', why: 'New lamp.', outcomes }));
    expect(carry(series.id, { stands }, { db })).toMatchObject({ ok: false, status: 409 });
    expect(carry(series.id, { stands: stands.map((stand) => ({ ...stand, outcomes: { win: outcomes.win, lose: outcomes.lose } })) }, { db }))
      .toMatchObject({ ok: false, status: 409 });
    const proposals = listProposals(db, series.id);
    expect(proposals.map(({ proposed }) => proposed)).toEqual(stands);
    expect(new Set(proposals.map(({ id }) => id)).size).toBe(2);
    const game = floorGame('pof', { db, root: null });
    if (!game.ok) throw new Error(game.error.error);
    const questions = buildOperations(game.data).operations.filter(({ subKind, open }) => subKind === 'canon' && open);
    expect(questions).toHaveLength(2);
    for (const [i, proposal] of proposals.entries()) {
      expect(questions.find(({ id }) => id === `pof:problem:${proposal.id}`)).toMatchObject({
        kind: 'ask', action: { what: expect.stringContaining(stands[i].game) },
        detail: expect.stringContaining('/series/lantern'),
      });
    }
    expect(acceptCanon(series.id, { proposalId: proposals[0].id }, { db, owner: true }).ok).toBe(true);
    expect(declineCanon(series.id, { proposalId: proposals[1].id }, { db, owner: true }).ok).toBe(true);
    expect(db.prepare('SELECT status FROM gs_problems').pluck().all()).toEqual(['fixed', 'fixed']);
    expect(db.prepare('SELECT decision FROM gs_canon_proposals ORDER BY rowid').pluck().all()).toEqual(['accepted', 'declined']);
    expect(listStands(db, series.id)).toMatchObject([stands[0]]);
  });

  it('rejects a stale proposal even when canon was restored to identical fields', () => {
    expect(setCanon(series.id, { entries: [entry] }, { db }).ok).toBe(true);
    const proposed = { ...entry, about: ['New subject'], since: 'second', quote: 'New source wording.' };
    const request = proposeCanon(series.id, { entries: [proposed] }, { db });
    expect(request.ok).toBe(true);
    const [proposal] = listProposals(db, series.id);
    expect(setCanon(series.id, { entries: [{ ...entry, says: 'Intervening edit.' }] }, { db }).ok).toBe(true);
    expect(setCanon(series.id, { entries: [entry] }, { db }).ok).toBe(true);
    expect(acceptCanon(series.id, { proposalId: proposal.id }, { db, owner: true })).toMatchObject({ ok: false, status: 409 });
    expect(listCanon(db, series.id)).toEqual([entry]);
    expect(db.prepare('SELECT status FROM gs_problems WHERE id = ?').pluck().get(proposal.id)).toBe('open');
  });

  it('applies exactly the proposed fields of a fixed entry when its sentence stays the same', () => {
    const fixed = { ...entry, weight: 'fixed' as const };
    const revised = { ...fixed, since: 'second', about: ['Fuel'], quote: 'Blue flame.' };
    expect(setCanon(series.id, { entries: [fixed] }, { db, owner: true }).ok).toBe(true);
    expect(setCanon(series.id, { entries: [revised] }, { db })).toMatchObject({ ok: false, status: 409 });
    const [proposal] = listProposals(db, series.id);
    expect(proposal).toMatchObject({ current: fixed, proposed: revised });
    expect(acceptCanon(series.id, { proposalId: proposal.id, by: 'you' }, { db }).ok).toBe(false);
    expect(acceptCanon(series.id, { proposalId: proposal.id }, { db, owner: true }).ok).toBe(true);
    expect(listCanon(db, series.id)).toEqual([revised]);
    expect(db.prepare('SELECT status FROM gs_problems WHERE id = ?').pluck().get(proposal.id)).toBe('fixed');
  });
});
