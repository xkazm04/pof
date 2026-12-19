/**
 * The pure reading of `snap.production` and `snap.work` (`productionModel.ts`): tallies leave `na` out, a character is
 * complete only when every facet is planned and done, the cast groups by the act each character first appears in,
 * a running run goes quiet after two silent hours, and the daily run buckets the runs and counts a week of history.
 */
import { describe, expect, it } from 'vitest';
import { ProductionSchema, parseStatusSnapshot, type ProductionCharacter, type WorkRun } from '@pof-std/contracts';
import {
  castByAct, castSummary, characterCoverage, dailyRunOf, inventoryOf, runViewOf, sinceWords, stateOfTally, tallyOf,
} from '@/components/layout-lab/game/floorplan/productionModel';
import { PRODUCTION, WORK, producedSnapshot } from './fixture';

const AS_OF = '2026-12-17T10:00:00.000Z';
const ago = (min: number) => new Date(Date.parse(AS_OF) - min * 60_000).toISOString();
const char = (id: string) => PRODUCTION.characters.find((c) => c.id === id)!;

describe('the fixture', () => {
  it('is a valid production, and a valid snapshot with production and work', () => {
    expect(ProductionSchema.safeParse(PRODUCTION).success).toBe(true);
    const r = parseStatusSnapshot(producedSnapshot());
    expect(r.ok ? 'ok' : JSON.stringify(r.issues)).toBe('ok');
  });
});

describe('tallies', () => {
  it('counts done, partial and to-do, leaving n/a out of the total', () => {
    expect(tallyOf([{ state: 'done' }, { state: 'partial' }, { state: 'todo' }, { state: 'na' }, { state: 'done' }]))
      .toEqual({ done: 2, partial: 1, todo: 1, total: 4 });
    expect(tallyOf([])).toEqual({ done: 0, partial: 0, todo: 0, total: 0 });
  });

  it('says a tally in one word: done, todo, partial, or na when nothing applies', () => {
    expect(stateOfTally(tallyOf([{ state: 'done' }, { state: 'na' }]))).toBe('done');
    expect(stateOfTally(tallyOf([{ state: 'todo' }, { state: 'todo' }]))).toBe('todo');
    expect(stateOfTally(tallyOf([{ state: 'done' }, { state: 'todo' }]))).toBe('partial');
    expect(stateOfTally(tallyOf([{ state: 'partial' }, { state: 'todo' }]))).toBe('partial');
    expect(stateOfTally(tallyOf([{ state: 'na' }]))).toBe('na');
  });
});

describe('character coverage', () => {
  it('is complete when every facet is planned and done or n/a', () => {
    const ines = characterCoverage(char('ines'));
    expect(ines.complete).toBe(true);
    expect(ines.tally).toEqual({ done: 4, partial: 0, todo: 0, total: 4 });
    const naSound: ProductionCharacter = { ...char('ines'), facets: { ...char('ines').facets, sound: { items: [{ label: 'Voice', state: 'na' }] } } };
    expect(characterCoverage(naSound).complete).toBe(true);
  });

  it('an unplanned facet is never complete, however done the rest is', () => {
    const hm = characterCoverage(char('harbour-master'));
    expect(hm.facets.map((f) => f.state)).toEqual(['done', 'done', 'unplanned']);
    expect(hm.facets[2]).toMatchObject({ planned: false, items: [] });
    expect(hm.complete).toBe(false);
  });

  it('a partial or to-do item keeps a character incomplete', () => {
    const keeper = characterCoverage(char('keeper'));
    expect(keeper.facets.map((f) => f.state)).toEqual(['partial', 'todo', 'na']);
    expect(keeper.complete).toBe(false);
    expect(keeper.tally).toEqual({ done: 0, partial: 1, todo: 2, total: 3 });
  });
});

describe('the cast by act', () => {
  it('groups by the first act in play order (not list order), leaves out acts nobody debuts in, and puts the unplaced last', () => {
    const groups = castByAct(PRODUCTION);
    expect(groups.map((g) => g.act?.id ?? null)).toEqual(['prologue', 'act-1', null]);
    expect(groups.map((g) => g.characters.map((c) => c.c.id))).toEqual([['ines'], ['keeper', 'harbour-master'], ['ghost']]);
    expect(groups.map((g) => g.complete)).toEqual([1, 0, 0]);
  });

  it('an act the agent no longer lists does not place a character', () => {
    const p = { ...PRODUCTION, characters: [{ ...char('ines'), acts: ['gone'] }] };
    expect(castByAct(p).map((g) => g.act)).toEqual([null]);
  });

  it('summarises the cast per facet', () => {
    const s = castSummary(PRODUCTION);
    expect(s.characters).toBe(4);
    expect(s.complete).toBe(1);
    expect(s.facets.map((f) => [f.facet, f.tally.done, f.tally.total])).toEqual([['visual', 3, 6], ['animation', 2, 3], ['sound', 1, 1]]);
  });
});

describe('the inventory', () => {
  it('lists a room’s groups with their tally and state', () => {
    expect(inventoryOf(PRODUCTION, 'art').map((g) => [g.g.id, g.state, g.tally.done, g.tally.total])).toEqual([
      ['backgrounds', 'partial', 1, 3], ['props', 'done', 1, 1],
    ]);
    expect(inventoryOf(PRODUCTION, 'sound').map((g) => g.g.id)).toEqual(['music']);
    expect(inventoryOf(undefined, 'art')).toEqual([]);
  });
});

describe('the daily run', () => {
  const run = (over: Partial<WorkRun>): WorkRun => ({ id: 'w-x', title: 'X', by: 'Claude Code', state: 'running', startedAt: ago(300), updatedAt: ago(10), ...over });

  it('a running run goes quiet after two hours without an update; other states stay as they are', () => {
    expect(runViewOf(run({ updatedAt: ago(119) }), AS_OF).look).toBe('running');
    expect(runViewOf(run({ updatedAt: ago(120) }), AS_OF)).toMatchObject({ look: 'quiet', idleMin: 120 });
    expect(runViewOf(run({ state: 'paused', updatedAt: ago(600) }), AS_OF).look).toBe('paused');
    expect(runViewOf(run({ state: 'done', updatedAt: ago(600), endedAt: ago(600) }), AS_OF).look).toBe('done');
  });

  it('buckets the runs into now (running, quiet, paused), finished today and earlier', () => {
    const d = dailyRunOf(producedSnapshot());
    expect(d.now.map((r) => [r.w.id, r.look])).toEqual([['w-run', 'running'], ['w-quiet', 'quiet'], ['w-paused', 'paused']]);
    expect(d.today.map((r) => r.w.id)).toEqual(['w-done']);
    expect(d.earlier.map((r) => r.w.id)).toEqual(['w-old']);
    expect(WORK).toHaveLength(5);
  });

  it('counts the history per day for the last seven days, oldest first, today last', () => {
    const d = dailyRunOf(producedSnapshot());
    expect(d.days.map((x) => x.day)).toEqual(['2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17']);
    // The fixture's history: two on the 11th, one each on the 12th, 15th and 16th; the 9th and 10th fall outside.
    expect(d.days.map((x) => x.n)).toEqual([2, 1, 0, 0, 1, 1, 0]);
    expect(d.lastAt).toBe('2026-12-16T10:00:00.000Z');
    const empty = dailyRunOf(producedSnapshot({ work: undefined, history: [] }));
    expect(empty).toMatchObject({ now: [], today: [], earlier: [], lastAt: null });
  });

  it('says ages in words', () => {
    expect(sinceWords(ago(1), AS_OF)).toBe('just now');
    expect(sinceWords(ago(30), AS_OF)).toBe('30 min ago');
    expect(sinceWords(ago(180), AS_OF)).toBe('3 h ago');
    expect(sinceWords(ago(4320), AS_OF)).toBe('3 days ago');
  });
});
