/** A weapon or enemy table that can not be read keeps its room, which says so; and the plan names what it read from the game. */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const TMP = vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-combat-broken-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/db/pof.db`;
  process.env.POF_GAME_ROOT_GTAI = `${dir}/game`;
  process.env.POF_GAME_RUNNER_ROOTS_GTAI = `${dir}/lanes`;
  process.env.APPDATA = `${dir}/appdata`;
  return dir;
});

import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import { buildL0 } from '@/lib/floor/read/l0';
import { buildL2Page } from '@/lib/floor/read/l2';
import { FloorL0Schema } from '@/lib/floor/types';
import { setProduction } from '@/lib/game-status/productionWrites';
import { setRecords } from '@/lib/game-status/records';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { setMeta } from '@/lib/game-status/writes';
import { labGame, put, TABLES } from './shapes';

const ROOT = path.join(TMP, 'game');
const read = (): FloorGame => { const g = floorGame('gtai'); if (!g.ok) throw new Error(g.error.error); return g.data; };
const areas = () => FloorL0Schema.parse(buildL0(read())).areas;
const area = (id: string) => areas().filter((a) => a.id === id);

beforeAll(() => {
  fs.mkdirSync(path.join(TMP, 'lanes'), { recursive: true });
  labGame(ROOT);
  expect(setMeta('gtai', { pitch: 'p' })).toMatchObject({ ok: true });
  expect(setProduction('gtai', { inventory: [{ id: 'guns', room: 'art', kind: 'weapons', label: 'Weapons', items: [{ name: 'Pea gun', state: 'done' }] }] })).toMatchObject({ ok: true });
  expect(setRecords('gtai', { collection: 'enemies', label: 'Enemies', records: [{ id: 'a', name: 'A' }] })).toMatchObject({ ok: true });
});
afterAll(() => { getStatusDb().close(); fs.rmSync(TMP, { recursive: true, force: true }); });

describe('the plan and the game\'s tables', () => {
  it('names a room read from the game by its source, which is what readFromGame goes by', () => {
    expect(area('enemies').map((a) => a.source?.startsWith('combat lab ('))).toEqual([true]);
  });

  it('keeps the room of a table that can not be read, and says so', () => {
    put(ROOT, `${TABLES}/enemies.json`, '{');
    const enemies = area('enemies');
    expect(enemies).toHaveLength(1);
    expect(enemies[0]).toMatchObject({ state: 'no-source', damage: 'The game\u2019s enemy table could not be read, so nobody can say how many enemies there are' });
    // The recorded collection of that name still stands beside it, not on top of it.
    expect(areas().map((a) => a.id)).toContain('enemies-records');
  });

  it('never counts a table it could not read as zero moves', () => {
    put(ROOT, `${TABLES}/powers.json`, { powers: [{ id: 'shove', damage: 1 }] });
    put(ROOT, `${TABLES}/rivet_melee.json`, '{');
    const [abilities] = area('abilities');
    expect(abilities.metrics.map((m) => m.label)).toEqual(['powers']);
    expect(abilities.damage).toBe('The game\u2019s close-combat table could not be read, so its moves are not counted');
  });

  it('a weapon page says its table can not be read', () => {
    put(ROOT, `${TABLES}/weapons.json`, '{');
    const page = buildL2Page(read(), 'weapon', 'guns-1');
    expect(JSON.stringify(page)).toContain('weapon table could not be read');
  });
});
