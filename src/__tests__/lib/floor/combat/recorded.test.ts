/** A second game, of any engine: it hands over a `pof.combat/1` file through the status write route and gets its grid. */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const TMP = vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-combat-rec-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/db/pof.db`;
  return dir;
});

import { GET } from '@/app/api/games/[gameId]/floor/combat/route';
import { POST } from '@/app/api/games/[gameId]/status/write/route';
import { FloorCombatSchema, type FloorCombat } from '@/lib/floor/model/combat';
import { setRecords } from '@/lib/game-status/records';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { registerGame } from '@/lib/games/registered/registeredGames';
import { combatFile, put } from './shapes';

const G = 'tin-fort', ROOT = path.join(TMP, 'games', G);
const ctx = { params: Promise.resolve({ gameId: G }) };
const get = async (): Promise<FloorCombat | null> => {
  const r = await GET(new NextRequest(`http://localhost/api/games/${G}/floor/combat`), ctx);
  const b = (await r.json()) as { success: boolean; data: unknown; error?: string };
  if (!b.success) throw new Error(b.error);
  return b.data === null ? null : FloorCombatSchema.parse(b.data);
};
const write = async (body: object) => {
  const r = await POST(new NextRequest(`http://localhost/api/games/${G}/status/write`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', host: 'localhost' } }), ctx);
  return { status: r.status, ...((await r.json()) as { success: boolean; data?: Record<string, unknown>; error?: string }) };
};
const FILE = {
  format: 'pof.combat/1',
  weapons: [{ id: 'bow' }, { id: 'sling', name: 'Sling' }, { id: 'stick', record: 'weapons/cudgel' }],
  enemies: [{ id: 'rat' }, { id: 'ghost' }],
  cells: [{ weapon: 'bow', enemy: 'rat', seconds: 2 }, { weapon: 'sling', enemy: 'rat', seconds: null }],
};

beforeAll(() => {
  put(ROOT, 'pof.game.json', { format: 'pof.game/1', id: G, title: 'Tin Fort', engine: { kind: 'unity' } });
  expect(registerGame(ROOT)).toMatchObject({ ok: true });
  expect(setRecords(G, { collection: 'weapons', label: 'Weapons', records: [{ id: 'bow', name: 'Long bow' }, { id: 'cudgel', name: 'Cudgel' }, { id: 'net', name: 'Net' }] })).toMatchObject({ ok: true });
  expect(setRecords(G, { collection: 'foes', label: 'Foes', records: [{ id: 'rat', name: 'Rat' }, { id: 'ghost-a', name: 'Ghost' }, { id: 'ghost-b', name: 'Ghost' }] })).toMatchObject({ ok: true });
  // A quest of the same name is no weapon.
  expect(setRecords(G, { collection: 'quests', label: 'Quests', records: [{ id: 'sling', name: 'Sling' }] })).toMatchObject({ ok: true });
});
afterAll(() => { getStatusDb().close(); fs.rmSync(TMP, { recursive: true, force: true }); });

describe('recordCombat', () => {
  it('a game with no test has no Combat lab', async () => {
    expect(await get()).toBeNull();
  });

  it('refuses a missing file, an unknown format and a weapon named twice, and records nothing', async () => {
    const call = { op: 'recordCombat', id: 'm', title: 'Matrix', file: 'reports/matrix.json' };
    expect(await write(call)).toMatchObject({ status: 400, error: expect.stringContaining('is not in the game\'s folder') });
    put(ROOT, 'reports/matrix.json', { rows: [] });
    expect((await write(call)).error).toContain('no format Poof knows');
    put(ROOT, 'reports/matrix.json', { ...FILE, weapons: [{ id: 'bow' }, { id: 'bow' }] });
    expect((await write(call)).error).toContain('names "bow" twice');
    expect((await write({ ...call, seconds: 3 })).error).toContain('Numbers go in a result file');
    expect(await get()).toBeNull();
  });

  it('gives the grid, with pages for what exactly one record fits', async () => {
    put(ROOT, 'reports/matrix.json', FILE);
    const r = await write({ op: 'recordCombat', id: 'm', title: 'Matrix', file: 'reports/matrix.json', by: 'Claude Code' });
    expect(r.data).toEqual({ id: 'm', weapons: 3, enemies: 2, views: ['Every fight'], measured: 1, stillAlive: 1, notMeasured: 4 });
    const c = (await get())!.results[0];
    expect(c.views[0].rows).toEqual([[2, null], ['alive', null], [null, null]]);
    expect(c.weapons).toEqual([
      { id: 'bow', name: 'Long bow', page: { room: 'weapons', kind: 'pipeline', key: 'weapons.bow' }, tell: { room: 'weapons', id: 'bow', name: 'Long bow' } },
      { id: 'sling', name: 'Sling' },
      { id: 'stick', name: 'Cudgel', page: { room: 'weapons', kind: 'pipeline', key: 'weapons.cudgel' }, tell: { room: 'weapons', id: 'cudgel', name: 'Cudgel' } },
    ]);
    // Two records are called Ghost: neither is taken.
    expect(c.enemies.map((e) => [e.name, e.page?.key])).toEqual([['Rat', 'foes.rat'], ['Ghost', undefined]]);
    // A name the test holds is never called missing, even when two records share it.
    expect(c.unmeasured).toEqual({ weapons: ['Net'], enemies: [] });
    expect(c).toMatchObject({ title: 'Matrix', by: 'Claude Code', ranAt: null, older: [] });
  });

  it('a record changed after the test makes it older; the file is read live', async () => {
    put(ROOT, 'reports/matrix.json', { ...FILE, ranAt: new Date().toISOString(), cells: [{ weapon: 'bow', enemy: 'rat', seconds: 7 }] });
    await new Promise((r) => setTimeout(r, 20));
    expect((await get())!.results[0].views[0].rows[0][0]).toBe(7);
    setRecords(G, { collection: 'weapons', records: [{ id: 'bow', data: { damage: 9 } }] });
    const c = (await get())!.results[0];
    expect(c.ranAt?.from).toBe('file');
    expect(c.older).toHaveLength(1);
    expect(c.older[0]).toMatch(/^The record of a tested weapon changed on /);
  });

  it('says when the file is gone, and is taken away with a reason', async () => {
    fs.rmSync(path.join(ROOT, 'reports/matrix.json'));
    const gone = (await get())!;
    expect(gone.results).toEqual([]);
    expect(gone.notes[0]).toContain('Matrix');
    expect((await write({ op: 'removeCombat', id: 'm' })).status).toBe(400);
    expect((await write({ op: 'removeCombat', id: 'm', reason: 'old run' })).data).toEqual({ id: 'm' });
    expect(await get()).toBeNull();
    const lines = getStatusDb().prepare('SELECT what FROM gs_history WHERE game_id = ? AND what LIKE \'Combat lab:%\' ORDER BY id').all(G) as { what: string }[];
    expect(lines.map((l) => l.what)).toEqual(['Combat lab: recorded the test "Matrix" (reports/matrix.json)', 'Combat lab: took away the test "Matrix": old run']);
  });

  it('no collection can take the room of the Combat lab', () => {
    expect(setRecords(G, { collection: 'combat-lab', label: 'x', records: [{ id: 'a', name: 'a' }] })).toMatchObject({ ok: false, error: expect.stringContaining('recordCombat') });
  });
});

describe('at 100 x 100', () => {
  it('is read well under a second', async () => {
    put(ROOT, 'reports/big.json', combatFile(100, 100));
    expect((await write({ op: 'recordCombat', id: 'big', title: 'Big', file: 'reports/big.json' })).success).toBe(true);
    const t0 = performance.now();
    const r = await GET(new NextRequest(`http://localhost/api/games/${G}/floor/combat`), ctx);
    const text = await r.text(), first = performance.now() - t0;
    const t1 = performance.now();
    await (await GET(new NextRequest(`http://localhost/api/games/${G}/floor/combat`), ctx)).text();
    const again = performance.now() - t1;
    process.stdout.write(`[combat 100x100] built ${first.toFixed(0)} ms, kept ${again.toFixed(0)} ms, ${(text.length / 1024).toFixed(0)} KB, file ${(fs.statSync(path.join(ROOT, 'reports/big.json')).size / 1024).toFixed(0)} KB\n`);
    expect(first).toBeLessThan(1000);
    expect(FloorCombatSchema.parse(JSON.parse(text).data).results[0].views[1].rows).toHaveLength(100);
  });
});
