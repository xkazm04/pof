/**
 * The agent's writes to what a game is made of and the work on it (`productionWrites.ts`): `setProduction` replaces
 * each part given and keeps the rest, refuses what the contract refuses (unknown act, duplicate id, unknown asset) and
 * is idempotent; `recordMetric` records one indicator with its history (capped) and a history line only when it is
 * new or crosses its target; `logWork` plans, starts, moves and ends runs; `buildSnapshot` carries both (a finished run
 * only for a week, a planned or running one always).
 * Every test runs on its own in-memory store (`opts.db`) at a fixed instant.
 */
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { METRIC_HISTORY_MAX, WORK_MAX, parseStatusSnapshot, type ProductionCharacter, type TechMetric } from '@pof-std/contracts';
import { logWork, metricMet, recordMetric, setProduction } from '@/lib/game-status/productionWrites';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { importAssets, setMeta } from '@/lib/game-status/writes';

const G = 'lanternfall';
const T0 = new Date('2026-12-19T10:00:00.000Z');
const at = (min: number) => new Date(T0.getTime() + min * 60_000);
const DAY_MIN = 24 * 60;

let db: Database.Database;
beforeEach(() => { db = new Database(':memory:'); });
afterEach(() => { db.close(); });

function must<T>(r: { ok: true; data: T } | { ok: false; error: string }): T {
  if (!r.ok) throw new Error(r.error);
  return r.data;
}
const history = (kind: string) => db.prepare('SELECT * FROM gs_history WHERE game_id = ? AND kind = ? ORDER BY id').all(G, kind) as Record<string, string | null>[];
const stored = () => JSON.parse((db.prepare('SELECT body_json FROM gs_production WHERE game_id = ?').get(G) as { body_json: string }).body_json);

const acts = [{ id: 'prologue', label: 'Prologue' }, { id: 'act-1', label: 'Act 1' }];
const ines: ProductionCharacter = {
  id: 'ines', name: 'Ines', acts: ['prologue'], facets: { visual: { items: [{ label: 'Portrait', state: 'done' }] } },
};
const inventory = [{ id: 'props', room: 'art' as const, label: 'Props', items: [{ name: 'Lantern', state: 'done' as const, act: 'act-1' }] }];

function onboard() {
  must(setMeta(G, { pitch: 'A lantern-lit mystery', engine: 'Godot' }, { db, now: T0 }));
}

describe('setProduction', () => {
  it('replaces each part given and keeps the parts left out, with one history line per real change', () => {
    onboard();
    expect(must(setProduction(G, { acts, characters: [ines] }, { db, now: at(1) })).changed).toEqual(['acts', 'characters']);
    const r = must(setProduction(G, { inventory }, { db, now: at(2) }));
    expect(r.changed).toEqual(['inventory']);
    expect(r.historyId).toBeGreaterThan(0);
    expect(stored()).toEqual({ acts, characters: [ines], inventory, metrics: [] });
    const lines = history('production-set');
    expect(lines).toHaveLength(2);
    expect(lines[1].what).toBe('Production set: inventory (2 acts, 1 characters, 1 groups, 0 indicators)');
  });

  it('writing the same production again changes nothing and adds no history', () => {
    onboard();
    must(setProduction(G, { acts, characters: [ines], inventory }, { db, now: at(1) }));
    const again = must(setProduction(G, { acts, characters: [ines], inventory }, { db, now: at(2) }));
    expect(again.changed).toEqual([]);
    // Nothing is stored twice, and the answer still says what has no proof.
    expect(again.notProven).toContain('not proven');
    expect(history('production-set')).toHaveLength(1);
  });

  it('refuses a character in an unknown act with the contract’s message, and keeps what was stored', () => {
    onboard();
    must(setProduction(G, { acts, characters: [ines] }, { db, now: at(1) }));
    const r = setProduction(G, { characters: [{ ...ines, acts: ['act-9'] }] }, { db, now: at(2) });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.status).toBe(400);
      expect(r.error).toContain('unknown act "act-9": one of prologue, act-1');
      expect(r.error).toMatch(/characters\.0\.acts\.0/);
    }
    // An item may not name an act that is not written, either.
    const inv = setProduction(G, { inventory: [{ ...inventory[0], items: [{ name: 'Lantern', state: 'done', act: 'act-7' }] }] }, { db, now: at(3) });
    expect(inv.ok ? '' : inv.error).toContain('unknown act "act-7"');
    expect(stored().characters).toEqual([ines]);
    expect(history('production-set')).toHaveLength(1);
  });

  it('refuses duplicate ids', () => {
    onboard();
    const r = setProduction(G, { acts, characters: [ines, { ...ines, name: 'Ines again' }] }, { db, now: at(1) });
    expect(r.ok ? '' : r.error).toContain('duplicate character id "ines"');
    const a = setProduction(G, { acts: [...acts, { id: 'act-1', label: 'Again' }] }, { db, now: at(1) });
    expect(a.ok ? '' : a.error).toContain('duplicate act id "act-1"');
  });

  it('refuses a portrait by an asset id that was never imported, and takes it once imported', () => {
    onboard();
    const withPic = { ...ines, image: { asset: 'ines-portrait' } };
    const r = setProduction(G, { acts, characters: [withPic] }, { db, now: at(1) });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/^unknown asset id "ines-portrait"/);
    must(importAssets(G, [{ id: 'ines-portrait', name: 'Ines' }], { db, now: at(2) }));
    expect(must(setProduction(G, { acts, characters: [withPic] }, { db, now: at(3) })).changed).toEqual(['acts', 'characters']);
  });

  it('refuses a write that gives no part', () => {
    onboard();
    const r = setProduction(G, {}, { db, now: at(1) });
    expect(r.ok ? '' : r.error).toMatch(/give acts, characters, inventory, metrics/);
  });

  it('replaces the metrics part like any other, keeping the rest', () => {
    onboard();
    must(setProduction(G, { acts, characters: [ines], inventory }, { db, now: at(1) }));
    const metrics: TechMetric[] = [{ id: 'engine', label: 'Godot', kind: 'stack', value: '4.7.2', at: at(1).toISOString() }];
    expect(must(setProduction(G, { metrics }, { db, now: at(2) })).changed).toEqual(['metrics']);
    expect(stored()).toEqual({ acts, characters: [ines], inventory, metrics });
    expect(history('production-set').at(-1)?.what).toBe('Production set: metrics (2 acts, 1 characters, 1 groups, 1 indicators)');
    const dup = setProduction(G, { metrics: [...metrics, { ...metrics[0], label: 'Again' }] }, { db, now: at(3) });
    expect(dup.ok ? '' : dup.error).toContain('duplicate metric id "engine"');
  });

  it('takes a group kind of its own room and refuses a kind of the other room', () => {
    onboard();
    must(setProduction(G, { acts, inventory: [{ ...inventory[0], kind: 'props' }] }, { db, now: at(1) }));
    const r = setProduction(G, { inventory: [{ id: 'music', room: 'sound', kind: 'props', label: 'Music', items: [{ name: 'Theme', state: 'done' }] }] }, { db, now: at(2) });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.status).toBe(400);
      expect(r.error).toContain('kind "props" is not one of the sound kinds: music, sfx, ambience, voice, other');
      expect(r.error).toMatch(/inventory\.0\.kind/);
    }
    const art = setProduction(G, { inventory: [{ ...inventory[0], kind: 'music' }] }, { db, now: at(3) });
    expect(art.ok ? '' : art.error).toContain('kind "music" is not one of the art kinds');
    expect(stored().inventory[0].kind).toBe('props');
  });

  it('refuses an inventory picture by an asset id that was never imported, and takes it once imported', () => {
    onboard();
    const withPic = [{ ...inventory[0], items: [{ name: 'Lantern', state: 'done' as const, image: { asset: 'lantern-sprite' } }] }];
    const r = setProduction(G, { acts, inventory: withPic }, { db, now: at(1) });
    expect(r.ok ? '' : r.error).toMatch(/^unknown asset id "lantern-sprite"/);
    expect(db.prepare('SELECT COUNT(*) AS n FROM gs_production').get()).toEqual({ n: 0 });
    // A { path } picture needs no import.
    must(setProduction(G, { acts, inventory: [{ ...inventory[0], items: [{ name: 'Lantern', state: 'done', image: { path: 'art/lantern.png' } }] }] }, { db, now: at(2) }));
    must(importAssets(G, [{ id: 'lantern-sprite', name: 'Lantern' }], { db, now: at(3) }));
    expect(must(setProduction(G, { inventory: withPic }, { db, now: at(4) })).changed).toEqual(['inventory']);
    expect(stored().inventory[0].items[0].image).toEqual({ asset: 'lantern-sprite' });
  });
});

describe('recordMetric', () => {
  const fps = { id: 'fps-low', label: 'Frame rate', kind: 'perf' as const, unit: 'fps', target: 60, better: 'higher' as const };
  const metric = (id: string) => (stored().metrics as TechMetric[]).find((m) => m.id === id)!;
  const lines = () => history('production-set').map((h) => h.what);

  it('needs an id and a value; a new indicator needs label and kind', () => {
    onboard();
    expect((() => { const r = recordMetric(G, { value: 1 } as never, { db, now: at(1) }); return r.ok ? '' : r.error; })()).toMatch(/^id is required/);
    expect((() => { const r = recordMetric(G, { id: 'fps-low' } as never, { db, now: at(1) }); return r.ok ? '' : r.error; })()).toBe('value is required');
    const r = recordMetric(G, { id: 'fps-low', value: 58 }, { db, now: at(1) });
    expect(r.ok ? '' : r.error).toMatch(/^a new indicator needs label and kind/);
    const k = recordMetric(G, { id: 'fps-low', label: 'Frame rate', value: 58 }, { db, now: at(1) });
    expect(k.ok).toBe(false);
    const bad = recordMetric(G, { id: 'fps-low', label: 'Frame rate', kind: 'speed' as never, value: 58 }, { db, now: at(1) });
    expect(bad.ok).toBe(false);
    expect(db.prepare('SELECT COUNT(*) AS n FROM gs_production').get()).toEqual({ n: 0 });
    expect(lines()).toEqual([]);
  });

  it('records a new indicator next to the production it keeps, with a history line', () => {
    onboard();
    must(setProduction(G, { acts, characters: [ines] }, { db, now: at(1) }));
    const r = must(recordMetric(G, { ...fps, value: 58, note: 'night 42 capture' }, { db, now: at(2) }));
    expect(r).toMatchObject({ id: 'fps-low', met: false });
    expect(r.historyId).toBeGreaterThan(0);
    expect(metric('fps-low')).toEqual({ ...fps, value: 58, note: 'night 42 capture', at: at(2).toISOString() });
    expect(stored()).toMatchObject({ acts, characters: [ines] });
    expect(lines().at(-1)).toBe('Indicator recorded: Frame rate 58 fps');
    // `at` is when it was measured, when given.
    must(recordMetric(G, { id: 'size', label: 'Build', kind: 'size', value: 412, at: '2026-12-18T22:00:00.000Z' }, { db, now: at(3) }));
    expect(metric('size').at).toBe('2026-12-18T22:00:00.000Z');
  });

  it('a re-measure keeps what is not given and moves the previous value into history; a line only when it crosses its target', () => {
    onboard();
    must(recordMetric(G, { ...fps, value: 50 }, { db, now: at(1) }));
    const same = must(recordMetric(G, { id: 'fps-low', value: 55 }, { db, now: at(2) }));
    expect(same).toEqual({ id: 'fps-low', met: false });
    expect(metric('fps-low')).toMatchObject({ ...fps, value: 55, at: at(2).toISOString(), history: [{ at: at(1).toISOString(), value: 50 }] });
    expect(lines()).toEqual(['Indicator recorded: Frame rate 50 fps']);
    const up = must(recordMetric(G, { id: 'fps-low', value: 61 }, { db, now: at(3) }));
    expect(up.met).toBe(true);
    expect(up.historyId).toBeGreaterThan(0);
    must(recordMetric(G, { id: 'fps-low', value: 62 }, { db, now: at(4) }));
    must(recordMetric(G, { id: 'fps-low', value: 40, note: 'fog pass' }, { db, now: at(5) }));
    expect(lines()).toEqual([
      'Indicator recorded: Frame rate 50 fps', 'Frame rate meets its target: 61 fps', 'Frame rate misses its target: 40 fps',
    ]);
    expect(metric('fps-low').history?.map((h) => h.value)).toEqual([50, 55, 61, 62]);
    expect(metric('fps-low').note).toBe('fog pass');
  });

  it('keeps at most METRIC_HISTORY_MAX previous values, dropping the oldest', () => {
    onboard();
    must(recordMetric(G, { ...fps, value: 0 }, { db, now: at(0) }));
    for (let i = 1; i <= METRIC_HISTORY_MAX + 5; i++) must(recordMetric(G, { id: 'fps-low', value: i }, { db, now: at(i) }));
    const h = metric('fps-low').history!;
    expect(h).toHaveLength(METRIC_HISTORY_MAX);
    expect(h[0]).toEqual({ at: at(5).toISOString(), value: 5 });
    expect(h.at(-1)).toEqual({ at: at(METRIC_HISTORY_MAX + 4).toISOString(), value: METRIC_HISTORY_MAX + 4 });
    expect(metric('fps-low').value).toBe(METRIC_HISTORY_MAX + 5);
  });

  it('words in place of a number are not said to miss the target', () => {
    onboard();
    must(recordMetric(G, { ...fps, value: 61 }, { db, now: at(1) }));
    expect(must(recordMetric(G, { id: 'fps-low', value: 'not measured' }, { db, now: at(2) })).met).toBeUndefined();
    must(recordMetric(G, { id: 'fps-low', value: 'still not measured' }, { db, now: at(3) }));
    must(recordMetric(G, { id: 'fps-low', value: 40 }, { db, now: at(4) }));
    expect(lines()).toEqual([
      'Indicator recorded: Frame rate 61 fps', 'Frame rate can not be held against its target now: not measured', 'Frame rate misses its target: 40 fps',
    ]);
  });

  it('a text value is never put into the numeric history', () => {
    onboard();
    must(recordMetric(G, { id: 'engine', label: 'Godot', kind: 'stack', value: '4.7.1' }, { db, now: at(1) }));
    must(recordMetric(G, { id: 'engine', value: '4.7.2' }, { db, now: at(2) }));
    expect(metric('engine')).toEqual({ id: 'engine', label: 'Godot', kind: 'stack', value: '4.7.2', at: at(2).toISOString() });
  });

  it('metricMet: higher or lower against the target; undefined without a number, a target or a direction', () => {
    expect(metricMet({ value: 60, target: 60, better: 'higher' })).toBe(true);
    expect(metricMet({ value: 59, target: 60, better: 'higher' })).toBe(false);
    expect(metricMet({ value: 500, target: 500, better: 'lower' })).toBe(true);
    expect(metricMet({ value: 501, target: 500, better: 'lower' })).toBe(false);
    expect(metricMet({ value: 60, target: 60 })).toBeUndefined();
    expect(metricMet({ value: 60, better: 'higher' })).toBeUndefined();
    expect(metricMet({ value: '60', target: 60, better: 'higher' })).toBeUndefined();
  });
});

describe('logWork', () => {
  it('starts a run (title required) with a w- id and a history line', () => {
    onboard();
    const no = logWork(G, { state: 'running' }, { db, now: at(1) });
    expect(no.ok).toBe(false);
    if (!no.ok) expect(no.error).toMatch(/title is required/);
    const r = must(logWork(G, { title: 'Cutting sprites', state: 'running', room: 'art' }, { db, now: at(1) }));
    expect(r.id).toMatch(/^w-[0-9a-f]{8}$/);
    expect(r.state).toBe('running');
    expect(history('work-logged').map((h) => h.what)).toEqual(['Work started: Cutting sprites']);
  });

  it('updates a run by id: a note alone is a heartbeat (no history), a state change is a line', () => {
    onboard();
    const { id } = must(logWork(G, { title: 'Cutting sprites', state: 'running' }, { db, now: at(1) }));
    const beat = must(logWork(G, { id, state: 'running', note: '4 of 9 cut' }, { db, now: at(5) }));
    expect(beat).toEqual({ id, state: 'running' });
    expect(history('work-logged')).toHaveLength(1);
    must(logWork(G, { id, state: 'paused' }, { db, now: at(6) }));
    const row = db.prepare('SELECT * FROM gs_work WHERE id = ?').get(id) as Record<string, string | null>;
    expect(row).toMatchObject({ state: 'paused', note: '4 of 9 cut', title: 'Cutting sprites', updated_at: at(6).toISOString(), ended_at: null });
    expect(history('work-logged').map((h) => h.what)).toEqual(['Work started: Cutting sprites', 'Work paused: Cutting sprites']);
  });

  it('done sets the end time', () => {
    onboard();
    const { id } = must(logWork(G, { title: 'Prologue polish', state: 'running' }, { db, now: at(1) }));
    must(logWork(G, { id, state: 'done', note: 'shipped to the demo' }, { db, now: at(30) }));
    const row = db.prepare('SELECT * FROM gs_work WHERE id = ?').get(id) as Record<string, string | null>;
    expect(row.ended_at).toBe(at(30).toISOString());
    expect(history('work-logged').at(-1)?.what).toBe('Work done: Prologue polish (shipped to the demo)');
  });

  it('a second done keeps the first end time', () => {
    onboard();
    const { id } = must(logWork(G, { title: 'Night 43', state: 'running' }, { db, now: at(1) }));
    must(logWork(G, { id, state: 'done' }, { db, now: at(30) }));
    must(logWork(G, { id, state: 'done', note: 'verdict written' }, { db, now: at(50) }));
    const row = db.prepare('SELECT * FROM gs_work WHERE id = ?').get(id) as Record<string, string | null>;
    expect(row.ended_at).toBe(at(30).toISOString());
  });

  it('an unknown id is a 404; a bad room or state is refused', () => {
    onboard();
    const r = logWork(G, { id: 'w-nope', state: 'done' }, { db, now: at(1) });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.status).toBe(404);
    const room = logWork(G, { title: 'X', state: 'running', room: 'kitchen' }, { db, now: at(1) });
    expect(room.ok ? '' : room.error).toBe('room must be one of: vision, story, characters, run, art, sound, tech');
    const state = logWork(G, { title: 'X', state: 'sleeping' as never }, { db, now: at(1) });
    expect(state.ok ? '' : state.error).toMatch(/^state must be one of: planned, running, paused, done, failed/);
    expect(history('work-logged')).toHaveLength(0);
  });
});

describe('a planned run', () => {
  it('is written with its own history line and starts later like any run', () => {
    onboard();
    const { id } = must(logWork(G, { title: 'Record the night loop', state: 'planned', room: 'sound' }, { db, now: at(1) }));
    must(logWork(G, { id, state: 'running' }, { db, now: at(30) }));
    expect(history('work-logged').map((h) => h.what)).toEqual(['Work planned: Record the night loop', 'Work running: Record the night loop']);
    const row = db.prepare('SELECT * FROM gs_work WHERE id = ?').get(id) as Record<string, string | null>;
    expect(row).toMatchObject({ state: 'running', ended_at: null });
  });

  it('stays in the snapshot however long ago it was planned', () => {
    onboard();
    const { id } = must(logWork(G, { title: 'Light the Act 2 docks', state: 'planned' }, { db, now: at(-20 * DAY_MIN) }));
    const s = buildSnapshot(G, T0, { db })!;
    expect(parseStatusSnapshot(s)).toMatchObject({ ok: true });
    expect(s.work?.map((w) => [w.id, w.state])).toEqual([[id, 'planned']]);
  });
});

describe('buildSnapshot', () => {
  it('carries the production and the work; a run that ended over a week ago drops out, a running one never does', () => {
    onboard();
    must(setProduction(G, { acts, characters: [ines], inventory }, { db, now: at(1) }));
    const old = must(logWork(G, { title: 'Old export', state: 'running' }, { db, now: at(-10 * DAY_MIN) }));
    must(logWork(G, { id: old.id, state: 'done' }, { db, now: at(-8 * DAY_MIN) }));
    const stuck = must(logWork(G, { title: 'Forgotten run', state: 'running' }, { db, now: at(-9 * DAY_MIN) }));
    const recent = must(logWork(G, { title: 'Recent fix', state: 'running' }, { db, now: at(-3 * DAY_MIN) }));
    must(logWork(G, { id: recent.id, state: 'failed' }, { db, now: at(-2 * DAY_MIN) }));
    const s = buildSnapshot(G, T0, { db })!;
    expect(parseStatusSnapshot(s)).toMatchObject({ ok: true });
    expect(s.production).toMatchObject({ acts, characters: [ines], inventory, by: 'Claude Code', updatedAt: at(1).toISOString() });
    expect(s.work?.map((w) => w.id).sort()).toEqual([recent.id, stuck.id].sort());
    expect(s.work?.find((w) => w.id === recent.id)).toMatchObject({ state: 'failed', endedAt: at(-2 * DAY_MIN).toISOString() });
  });

  it('a run that still goes on is carried, however many shorter ones ended after it', () => {
    onboard();
    const planned = must(logWork(G, { title: 'Night wave', state: 'planned' }, { db, now: at(-60) }));
    const running = must(logWork(G, { title: 'Bake the docks', state: 'running' }, { db, now: at(-50) }));
    const last = Array.from({ length: WORK_MAX + 5 }, (_, i) => must(logWork(G, { title: `Fix ${i}`, state: 'done' }, { db, now: at(i - 48) }))).at(-1);
    const work = buildSnapshot(G, T0, { db })!.work ?? [];
    expect(work).toHaveLength(WORK_MAX);
    expect(work.slice(0, 3).map((w) => w.id)).toEqual([running.id, planned.id, last?.id]);
  });

  it('omits both when nothing is written', () => {
    onboard();
    const s = buildSnapshot(G, T0, { db })!;
    expect(s.production).toBeUndefined();
    expect(s.work).toBeUndefined();
  });
});
