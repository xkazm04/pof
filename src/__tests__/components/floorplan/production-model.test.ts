/**
 * The pure reading of `snap.production` and `snap.work` (`productionModel.ts`): tallies leave `na` out, a character is
 * complete only when every facet is planned and done, the cast groups by the act each character first appears in,
 * the inventory sorts into the room's kinds, the story spine opens on the first act not done, an indicator is met /
 * near / missed against its target, the Tech room groups by kind and device, a running run goes quiet after two silent
 * hours, and the daily run buckets the runs (planned apart) and counts a week of history.
 */
import { describe, expect, it } from 'vitest';
import { ProductionSchema, parseStatusSnapshot, type Production, type ProductionCharacter, type TechMetric, type WorkRun } from '@pof-std/contracts';
import {
  castByAct, castSummary, characterCoverage, currentAct, dailyRunOf, inventoryOf, metricText, metricViewOf, runViewOf, shelvesOf,
  sinceWords, spineOf, stateOfTally, tallyOf, techOf,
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

describe('the shelves by kind', () => {
  it('sorts the room’s groups into its kinds in the kinds’ order, whatever the groups’ order, each item with its group', () => {
    const p: Production = { ...PRODUCTION, inventory: [
      { id: 'hud', room: 'art', kind: 'hud', label: 'HUD', items: [{ name: 'Health bar', state: 'todo' }] },
      { id: 'misc', room: 'art', label: 'Misc', items: [{ name: 'Logo', state: 'done' }] },
      { id: 'docks', room: 'art', kind: 'environments', label: 'Docks', items: [{ name: 'Pier', state: 'done' }] },
      { id: 'town', room: 'art', kind: 'environments', label: 'Town', items: [{ name: 'Square', state: 'partial' }, { name: 'Cut alley', state: 'na' }] },
      { id: 'sfx', room: 'sound', kind: 'sfx', label: 'Steps', items: [{ name: 'Wood', state: 'done' }] },
      { id: 'amb', room: 'sound', label: 'Wind', items: [{ name: 'Gust', state: 'todo' }] },
    ] };
    const art = shelvesOf(p, 'art');
    expect(art.map((s) => [s.kind, s.label])).toEqual([['environments', 'Districts and environments'], ['hud', 'HUD and menus'], ['other', 'Other']]);
    expect(art[0].items.map((x) => [x.it.name, x.group.id])).toEqual([['Pier', 'docks'], ['Square', 'town'], ['Cut alley', 'town']]);
    expect(art[0].tally).toEqual({ done: 1, partial: 1, todo: 0, total: 2 });
    // A group with no kind falls under "other", last.
    expect(art[2].items.map((x) => x.it.name)).toEqual(['Logo']);
    expect(shelvesOf(p, 'sound').map((s) => s.kind)).toEqual(['sfx', 'other']);
    expect(shelvesOf(undefined, 'art')).toEqual([]);
  });

  it('the fixture: environments then props in Art, music in Sound', () => {
    expect(shelvesOf(PRODUCTION, 'art').map((s) => [s.kind, s.items.length])).toEqual([['environments', 3], ['props', 1]]);
    expect(shelvesOf(PRODUCTION, 'sound').map((s) => s.kind)).toEqual(['music']);
  });
});

describe('the story spine', () => {
  it('lists the acts in play order with their beats’ tally; an act without beats is unwritten', () => {
    const spine = spineOf(PRODUCTION);
    expect(spine.map((a) => [a.act.id, a.state, a.beats.length])).toEqual([['prologue', 'done', 2], ['act-1', 'partial', 4], ['act-2', 'unwritten', 0]]);
    expect(spine[1].tally).toEqual({ done: 1, partial: 1, todo: 1, total: 3 });
    expect(spineOf(undefined)).toEqual([]);
  });

  it('opens on the first act not done; with every act done, the last; with none, nothing', () => {
    expect(currentAct(spineOf(PRODUCTION))?.act.id).toBe('act-1');
    // An unwritten act is not done: it is the one to open.
    const p = { ...PRODUCTION, acts: [PRODUCTION.acts[0], PRODUCTION.acts[2]] };
    expect(currentAct(spineOf(p))?.act.id).toBe('act-2');
    const allDone = { ...PRODUCTION, acts: [PRODUCTION.acts[0], { id: 'end', label: 'End', beats: [{ label: 'Credits', state: 'done' as const }, { label: 'Cut', state: 'na' as const }] }] };
    expect(currentAct(spineOf(allDone))?.act.id).toBe('end');
    expect(currentAct([])).toBeUndefined();
  });
});

describe('tech indicators', () => {
  const m = (over: Partial<TechMetric>): TechMetric => ({ id: 'x', label: 'X', kind: 'perf', value: 60, at: AS_OF, ...over });

  it('meets, just misses (within 10 %), misses, or has no verdict without a number, a target or a direction', () => {
    expect(metricViewOf(m({ value: 60, target: 60, better: 'higher' })).verdict).toBe('met');
    expect(metricViewOf(m({ value: 54, target: 60, better: 'higher' })).verdict).toBe('near');
    expect(metricViewOf(m({ value: 53, target: 60, better: 'higher' })).verdict).toBe('missed');
    expect(metricViewOf(m({ value: 400, target: 500, better: 'lower' })).verdict).toBe('met');
    expect(metricViewOf(m({ value: 540, target: 500, better: 'lower' })).verdict).toBe('near');
    expect(metricViewOf(m({ value: 600, target: 500, better: 'lower' })).verdict).toBe('missed');
    expect(metricViewOf(m({ value: 60 })).verdict).toBe('none');
    expect(metricViewOf(m({ value: 60, target: 60 })).verdict).toBe('none');
    expect(metricViewOf(m({ value: '4.7.2', target: 4, better: 'higher' })).verdict).toBe('none');
  });

  it('the series is the history oldest first then the value; the delta is the last change', () => {
    const v = metricViewOf(m({ value: 58, history: [{ at: AS_OF, value: 50 }, { at: AS_OF, value: 55 }] }));
    expect(v.series).toEqual([50, 55, 58]);
    expect(v.delta).toBe(3);
    expect(metricViewOf(m({ value: 58 }))).toMatchObject({ series: [58], delta: undefined });
    // A text value draws no point, so the delta is between the last two numbers recorded.
    expect(metricViewOf(m({ value: 'n/a', history: [{ at: AS_OF, value: 1 }, { at: AS_OF, value: 4 }] }))).toMatchObject({ series: [1, 4], delta: 3 });
  });

  it('groups by kind in METRIC_KINDS order, naming the devices each kind was measured on', () => {
    const shelves = techOf(PRODUCTION);
    expect(shelves.map((s) => [s.kind, s.views.map((v) => v.m.id), s.devices])).toEqual([
      ['stack', ['engine'], []],
      ['perf', ['fps-win', 'fps-deck'], ['Windows', 'Steam Deck']],
      ['size', ['build-size'], []],
      ['quality', ['tests'], []],
    ]);
    expect(shelves[1].views.map((v) => v.verdict)).toEqual(['near', 'missed']);
    expect(techOf({ ...PRODUCTION, metrics: [] })).toEqual([]);
    expect(techOf(undefined)).toEqual([]);
  });

  it('says a value with its unit', () => {
    expect(metricText(m({ value: '4.7.2' }))).toBe('4.7.2');
    expect(metricText(m({ value: 58, unit: 'fps' }))).toBe('58 fps');
    expect(metricText(m({ value: 16.66, unit: 'ms' }))).toBe('16.7 ms');
    expect(metricText(m({ value: 12500 }))).toBe('12,500');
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

  it('buckets the runs into now (running, quiet, paused), planned (oldest first), finished today and earlier', () => {
    const d = dailyRunOf(producedSnapshot());
    expect(d.now.map((r) => [r.w.id, r.look])).toEqual([['w-run', 'running'], ['w-quiet', 'quiet'], ['w-paused', 'paused']]);
    expect(d.planned.map((r) => [r.w.id, r.look])).toEqual([['w-plan1', 'planned'], ['w-plan2', 'planned']]);
    expect(d.today.map((r) => r.w.id)).toEqual(['w-done']);
    expect(d.earlier.map((r) => r.w.id)).toEqual(['w-old']);
    expect(WORK).toHaveLength(7);
  });

  it('a planned run never goes quiet, however long it waits', () => {
    expect(runViewOf(run({ state: 'planned', startedAt: ago(4000), updatedAt: ago(4000) }), AS_OF).look).toBe('planned');
  });

  it('counts the history per day for the last seven days, oldest first, today last', () => {
    const d = dailyRunOf(producedSnapshot());
    expect(d.days.map((x) => x.day)).toEqual(['2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17']);
    // The fixture's history: two on the 11th, one each on the 12th, 15th and 16th; the 9th and 10th fall outside.
    expect(d.days.map((x) => x.n)).toEqual([2, 1, 0, 0, 1, 1, 0]);
    expect(d.lastAt).toBe('2026-12-16T10:00:00.000Z');
    const empty = dailyRunOf(producedSnapshot({ work: undefined, history: [] }));
    expect(empty).toMatchObject({ now: [], planned: [], today: [], earlier: [], lastAt: null });
  });

  it('says ages in words', () => {
    expect(sinceWords(ago(1), AS_OF)).toBe('just now');
    expect(sinceWords(ago(30), AS_OF)).toBe('30 min ago');
    expect(sinceWords(ago(180), AS_OF)).toBe('3 h ago');
    expect(sinceWords(ago(4320), AS_OF)).toBe('3 days ago');
  });
});
