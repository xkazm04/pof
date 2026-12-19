/**
 * The agent's writes to what a game is made of and the work on it (`productionWrites.ts`): `setProduction` replaces
 * each part given and keeps the rest, refuses what the contract refuses (unknown act, duplicate id, unknown asset) and
 * is idempotent; `logWork` starts, moves and ends runs; `buildSnapshot` carries both (a finished run only for a week).
 * Every test runs on its own in-memory store (`opts.db`) at a fixed instant.
 */
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseStatusSnapshot, type ProductionCharacter } from '@pof-std/contracts';
import { logWork, setProduction } from '@/lib/game-status/productionWrites';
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
    expect(stored()).toEqual({ acts, characters: [ines], inventory });
    const lines = history('production-set');
    expect(lines).toHaveLength(2);
    expect(lines[1].what).toBe('Production set: inventory (2 acts, 1 characters, 1 groups)');
  });

  it('writing the same production again changes nothing and adds no history', () => {
    onboard();
    must(setProduction(G, { acts, characters: [ines], inventory }, { db, now: at(1) }));
    const again = must(setProduction(G, { acts, characters: [ines], inventory }, { db, now: at(2) }));
    expect(again).toEqual({ changed: [] });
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
    expect(r.ok ? '' : r.error).toMatch(/give acts, characters, inventory/);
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
    expect(state.ok ? '' : state.error).toMatch(/^state must be one of: running, paused, done, failed/);
    expect(history('work-logged')).toHaveLength(0);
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

  it('omits both when nothing is written', () => {
    onboard();
    const s = buildSnapshot(G, T0, { db })!;
    expect(s.production).toBeUndefined();
    expect(s.work).toBeUndefined();
  });
});
