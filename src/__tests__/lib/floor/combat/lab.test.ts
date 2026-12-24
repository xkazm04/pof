/** The Combat lab of a game whose files Poof reads itself: an invented game in that shape, with a history of its own. */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const TMP = vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-combat-lab-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/db/pof.db`;
  process.env.POF_GAME_ROOT_GTAI = `${dir}/game`;
  process.env.POF_GAME_RUNNER_ROOTS_GTAI = `${dir}/lanes`;
  process.env.APPDATA = `${dir}/appdata`;
  return dir;
});

import { FloorCombatSchema, type FloorCombat } from '@/lib/floor/model/combat';
import { buildCombat } from '@/lib/floor/read/combat';
import { floorGame } from '@/lib/floor/read/game';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { commit, labGame, put, TABLES } from './shapes';

const ROOT = path.join(TMP, 'game'), FILE = 'evidence/night_seven/ttk.json';
const read = (): FloorCombat | null => {
  const g = floorGame('gtai');
  if (!g.ok) throw new Error(g.error.error);
  const c = buildCombat(g.data);
  return c && FloorCombatSchema.parse(c);
};

beforeAll(() => {
  fs.mkdirSync(path.join(TMP, 'lanes'), { recursive: true });
  labGame(ROOT);
  put(ROOT, 'evidence/arena/arena-range-telemetry.json', {
    schema: 'gtai.arena-telemetry/1', ticks: 1200, shots: 44, hit_rate: 0.409, damage_taken: 0, deaths: 0, dodges: 0, knockdowns: 0, pit_waves: 0, pit_kills: 0,
    input_latency_mean_ticks: 3, input_latency_ticks: [3], top_speed_mps: 4.5, ttk_s: { strafe_10m: [1, 2] },
  });
  put(ROOT, 'evidence/arena/arena-pit-telemetry.json', { schema: 'gtai.arena-telemetry/1', shots: 0, hit_rate: 0, damage_taken: 0, deaths: 0, pit_waves: 2, pit_waves_cleared: 0, pit_kills: 0, dodges: 5, input_latency_mean_ticks: -1, input_latency_ticks: [] });
  for (let i = 0; i < 9; i++) put(ROOT, `evidence/arena/extra-${i}-telemetry.json`, { shots: i + 1, hit_rate: 1 });
  put(ROOT, 'evidence/arena/torn.json', '{');
  put(ROOT, `${TABLES}/arena_stations/range.json`, { stations: [{ id: 'range', name: 'Shooting range', area: 'range', spawns: [1, 2, 3], props: [], tuning: ['a'], measures: ['hits'] }] });
  commit(ROOT, '2026-11-20T10:00:00Z', `${TABLES}/weapons.json`, `${TABLES}/rivet_melee.json`, `${TABLES}/melee_weapons.json`, `${TABLES}/enemy_register.json`);
  commit(ROOT, '2026-12-01T12:00:00Z', FILE, 'evidence/arena/arena-range-telemetry.json');
  commit(ROOT, '2026-12-13T12:00:00Z', `${TABLES}/enemies.json`);
  // The copy's own time says something else: it must never be shown.
  fs.utimesSync(path.join(ROOT, FILE), new Date('2030-01-01'), new Date('2030-01-01'));
});
afterAll(() => { getStatusDb().close(); fs.rmSync(TMP, { recursive: true, force: true }); });

describe('the grid of the test the register names', () => {
  it('dates it from the game\'s history, says what changed since and what was not tested', () => {
    const r = read()!.results[0];
    expect(r).toMatchObject({ id: 'register', file: FILE, ranAt: { iso: '2026-12-01T12:00:00.000Z', from: 'history' }, limit: 30, runs: { least: 3, most: 5 }, middle: 'median' });
    expect(r.older).toEqual(['The enemy table changed on 13 Dec 2026, after this test.']);
    expect(r.unmeasured).toEqual({ weapons: ['New Gun', 'Spoon'], enemies: ['Late One'] });
    expect(r.note).toContain('switched off');
  });

  it('names weapons and enemies as their pages do', () => {
    const r = read()!.results[0];
    expect(r.enemies).toEqual([
      { id: 'clerk', name: 'Clerk', page: { room: 'enemies', kind: 'enemy', key: 'clerk' }, tell: { room: 'enemies', id: 'clerk', name: 'Clerk' } },
      { id: 'swat', name: 'SWAT', page: { room: 'enemies', kind: 'enemy', key: 'swat' }, tell: { room: 'enemies', id: 'swat', name: 'SWAT' } },
    ]);
    expect(r.weapons.map((w) => w.name)).toEqual(['Pea Gun', 'Claw']);
    expect(r.views.map((v) => v.rows)).toEqual([[[0.117, 'alive'], [22.18, null]], [[0.1, null], [null, 0]]]);
  });

  it('claims nothing about a file that differs from its commit', () => {
    const at = path.join(ROOT, FILE), was = fs.readFileSync(at, 'utf8');
    fs.writeFileSync(at, `${was}\n`);
    expect(read()!.results[0]).toMatchObject({ ranAt: null, older: [] });
    fs.writeFileSync(at, was);
  });
});

describe('the other test runs and the arena', () => {
  it('reads every session, and says what can not be read', () => {
    const c = read()!;
    expect(c.sessions).toHaveLength(11);
    expect(c.notes).toContain('The test run evidence/arena/torn.json can not be read.');
    const range = c.sessions.find((s) => s.title === 'Arena test: range')!;
    expect(range.ranAt).toEqual({ iso: '2026-12-01T12:00:00.000Z', from: 'history' });
    expect(Object.fromEntries(range.facts.map((f) => [f.label, f.value]))).toEqual({
      'Length of the run': '20 s', 'Shots fired': '44', 'Shots that hit': '41%', 'Top speed': '4.5 m/s',
      'Delay from a button to the move': '50 ms', 'Time to kill a target moving side to side, 10 m away': '1.5 s (average of 2 kills)',
    });
  });

  it('leaves out a 0 that means nothing of the kind was tried, and keeps a 0 that is a result', () => {
    const pit = read()!.sessions.find((s) => s.title === 'Arena test: pit')!;
    expect(pit.ranAt).toBeNull();
    expect(pit.facts.map((f) => `${f.label}: ${f.value}`)).toEqual([
      'Damage taken: 0', 'Times knocked out: 0', 'Enemy shots that passed close by: 5', 'Waves of enemies: 2', 'Waves cleared: 0', 'Enemies killed: 0',
    ]);
  });

  it('says what the arena has', () => {
    expect(read()!.arena).toEqual([{ name: 'Shooting range', facts: [
      { label: 'Part of the arena', value: 'Range' }, { label: 'Places where something appears', value: '3' },
      { label: 'Settings that can be changed while it runs', value: '1' }, { label: 'Things it measures', value: '1' },
    ] }]);
  });

  it('a register that names a file that is gone gives a note, not a grid', () => {
    put(ROOT, `${TABLES}/enemy_register.json`, { stages: [{ id: 'ttk_band', source: 'evidence/gone.json' }] });
    const c = read()!;
    expect(c.results).toEqual([]);
    expect(c.notes[0]).toContain('evidence/gone.json is not in the game\'s folder');
  });
});
