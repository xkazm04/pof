/** A stored row that can no longer be read is counted, named and said; writing it again repairs it. */
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const TMP = vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-damaged-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/db/pof.db`;
  return dir;
});

import { GET as recordsRoute } from '@/app/api/games/[gameId]/records/route';
import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import { buildL0 } from '@/lib/floor/read/l0';
import { buildL1 } from '@/lib/floor/read/l1';
import { buildL2Page } from '@/lib/floor/read/l2';
import { FloorL0Schema, FloorL1Schema, FloorL2Schema } from '@/lib/floor/types';
import { recordMetric, setProduction, logWork } from '@/lib/game-status/productionWrites';
import { listCollections, listGameRecords, removeRecords, setRecords } from '@/lib/game-status/records';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { openProblem, setMeta } from '@/lib/game-status/writes';
import { registerGame } from '@/lib/games/registered/registeredGames';
import { logger } from '@/lib/logger';
import { StatusSnapshotSchema } from '@pof-std/contracts';

const G = 'damaged-bay', ROOT = path.join(TMP, 'games', G);
const ok = (r: { ok: boolean }) => expect(r).toMatchObject({ ok: true });
const db = getStatusDb();
const spoil = (sql: string, ...args: unknown[]) => { expect(db.prepare(sql).run(...args).changes).toBe(1); };
const read = (): FloorGame => { const g = floorGame(G); if (!g.ok) throw new Error(g.error.error); return g.data; };
const areaOf = (id: string) => FloorL0Schema.parse(buildL0(read())).areas.find((a) => a.id === id);
const room = (id: string) => { const l1 = buildL1(read(), id); if (!l1) throw new Error(`no room ${id}`); return FloorL1Schema.parse(l1); };
const snap = () => StatusSnapshotSchema.parse(buildSnapshot(G, new Date()));
const lostOf = (what: string) => (snap().unreadable ?? []).filter((u) => u.what === what);

const records = [{ id: 'skiff', name: 'Skiff', state: 'partial' }, { id: 'ferry', name: 'Ferry', state: 'done' }];
const production = {
  acts: [{ id: 'act1', label: 'Act one' }], characters: [{ id: 'mira', name: 'Mira', acts: ['act1'], facets: {} }],
  inventory: [{ id: 'hud', room: 'art' as const, label: 'HUD', items: [{ name: 'Clock', state: 'done' as const }] }],
  metrics: [{ id: 'fps', label: 'Frames', kind: 'perf' as const, value: 60, at: '2026-12-23T10:00:00Z' }],
};
const BOAT_SQL = "UPDATE gs_records SET body_json = ? WHERE game_id = ? AND collection = 'boats' AND id = ?";

beforeAll(() => {
  fs.mkdirSync(ROOT, { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id: G, title: 'Damaged Bay', engine: { kind: 'unity' } }));
  ok(registerGame(ROOT));
  ok(setMeta(G, { pitch: 'A bay.' }));
  ok(setRecords(G, { collection: 'boats', label: 'Boats', records, by: 'agent' }));
  ok(setProduction(G, production));
});
afterAll(() => { db.close(); fs.rmSync(TMP, { recursive: true, force: true }); });

describe('a damaged record', () => {
  it('is counted and named by the tile, the room and its page, and the healthy rows stay', () => {
    spoil(BOAT_SQL, '{"state":', G, 'ferry');
    const said = '1 record can not be read: Ferry. Ask the agent to write it again.';
    expect(listCollections(db, G)[0].count).toBe(2);
    expect(listGameRecords(db, G, 'boats').map((r) => [r.id, r.unreadable ?? false])).toEqual([['skiff', false], ['ferry', true]]);
    expect(areaOf('boats')).toMatchObject({ metrics: [{ value: 2, breakdown: { partial: 1, unknown: 1 } }], note: said });
    const l1 = room('boats');
    expect(l1.rows.map((r) => r.id)).toEqual(['skiff', 'ferry']);
    expect(l1.note).toContain(said);
    expect(l1.rows[1]).toMatchObject({ subtitle: 'Can not be read', coverage: { state: 'unknown' } });
    const page = FloorL2Schema.parse(buildL2Page(read(), 'pipeline', 'boats.ferry')).item as unknown as { subtitle?: string };
    expect(page.subtitle).toBe('1 record can not be read: Ferry. Ask the agent to write it again.');
    expect(lostOf('record')).toEqual([{ what: 'record', id: 'boats', name: 'ferry', words: `Boats: ${said}`, repair: 'setRecords' }]);
  });

  it('is logged once for its row and content, not on every read', () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    spoil(BOAT_SQL, '[1,', G, 'ferry');
    listGameRecords(db, G, 'boats'); listGameRecords(db, G, 'boats'); buildSnapshot(G);
    expect(warn.mock.calls.filter((c) => String(c[0]).includes('"ferry"'))).toHaveLength(1);
    spoil(BOAT_SQL, '[2,', G, 'ferry');
    listGameRecords(db, G, 'boats');
    expect(warn.mock.calls.filter((c) => String(c[0]).includes('"ferry"'))).toHaveLength(2);
    warn.mockRestore();
  });

  it('is said by the records route an agent reads with', async () => {
    const get = async (q: string) => (await recordsRoute(new NextRequest(`http://x/api?${q}`), { params: Promise.resolve({ gameId: G }) })).json();
    expect((await get('collection=boats')).data).toMatchObject({ records: [{ id: 'skiff' }, { id: 'ferry', unreadable: true }], note: expect.stringContaining('Ferry') });
    expect((await get('collection=boats&id=ferry')).data).toMatchObject({ record: { unreadable: true }, note: expect.stringContaining('setRecords') });
  });

  it('is repaired by writing it again, also when the write says little', () => {
    expect(setRecords(G, { collection: 'boats', records: [{ id: 'ferry' }] })).toMatchObject({ ok: true, data: { added: 0, updated: 1, unchanged: 0 } });
    expect(listGameRecords(db, G, 'boats')[1]).toMatchObject({ name: 'Ferry' });
    expect(listGameRecords(db, G, 'boats')[1].unreadable).toBeUndefined();
    expect(lostOf('record')).toEqual([]);
    expect(room('boats').note).toBeUndefined();
  });

  it('can be removed', () => {
    ok(setRecords(G, { collection: 'docks', label: 'Docks', records: [{ id: 'pier', name: 'Pier' }] }));
    spoil("UPDATE gs_records SET body_json = 'x' WHERE game_id = ? AND id = 'pier'", G);
    expect(removeRecords(G, { collection: 'docks', ids: ['pier'], reason: 'cut' })).toMatchObject({ ok: true, data: { removed: 1 } });
  });

  it('a damaged list of parts is said, and kept until the parts are written again', () => {
    ok(setRecords(G, { collection: 'lamps', label: 'Lamps', parts: ['Model'], records: [{ id: 'l1', name: 'One', parts: { Model: { state: 'done' } } }] }));
    spoil("UPDATE gs_collections SET parts_json = 'no' WHERE game_id = ? AND id = 'lamps'", G);
    expect(room('lamps').note).toContain('The list of steps of this collection can not be read.');
    ok(setRecords(G, { collection: 'lamps', label: 'Lamps again' }));
    expect(lostOf('collection-parts')).toHaveLength(1);
    ok(setRecords(G, { collection: 'lamps', parts: ['Model'] }));
    expect(lostOf('collection-parts')).toEqual([]);
  });
});

describe('a damaged production', () => {
  const body = () => (db.prepare('SELECT body_json FROM gs_production WHERE game_id = ?').get(G) as { body_json: string }).body_json;
  const store = (json: string) => spoil('UPDATE gs_production SET body_json = ? WHERE game_id = ?', json, G);
  const LOST = 'The inventory stored for this game can no longer be read. Ask the agent to write it again.';

  it('keeps its healthy parts and says which part is lost', () => {
    store(JSON.stringify({ ...JSON.parse(body()) as object, inventory: [{ broken: true }] }));
    const s = snap();
    expect(s.production).toMatchObject({ acts: [{ id: 'act1' }], characters: [{ id: 'mira' }], inventory: [] });
    expect(lostOf('production')).toEqual([{ what: 'production', id: 'inventory', words: LOST, repair: 'setProduction inventory' }]);
    expect(areaOf('production-inventory')).toMatchObject({ note: LOST, state: 'partial' });
    expect(room('production-inventory').lists?.[0].items).toEqual([LOST]);
    expect(areaOf('characters')?.note).toBeUndefined();
  });

  it('stays said after a write of another part, and is repaired by writing the lost one', () => {
    ok(recordMetric(G, { id: 'fps', value: 61 }));
    ok(setProduction(G, { acts: [{ id: 'act1', label: 'Act 1' }] }));
    expect(lostOf('production').map((u) => u.id)).toEqual(['inventory']);
    ok(setProduction(G, { inventory: production.inventory }));
    expect(lostOf('production')).toEqual([]);
    expect(areaOf('hud')).toBeDefined();
  });

  it('as a whole says so in the rooms it feeds, and only a whole write repairs it', () => {
    store('{ half');
    const words = 'The production stored for this game can no longer be read. Ask the agent to write it again.';
    expect(snap().production).toBeUndefined();
    for (const id of ['acts', 'characters', 'tech', 'achievements', 'production-inventory']) expect(areaOf(id)?.note).toContain(words);
    expect(room('characters').lists?.[0].items).toEqual([words]);
    expect(setProduction(G, { acts: [] })).toMatchObject({ ok: false, status: 409 });
    expect(recordMetric(G, { id: 'fps', value: 1 })).toMatchObject({ ok: false, status: 409 });
    ok(setProduction(G, production));
    expect(snap().unreadable).toBeUndefined();
  });
});

describe('the other stored rows', () => {
  it('names a work run, the milestones, a problem\u2019s choices and a document', () => {
    ok(logWork(G, { title: 'Night lane', state: 'running' }));
    ok(openProblem(G, { id: 'p1', kind: 'fps', dimension: 'tech.performance', severity: 'blocked', title: 'Slow', action: { who: 'you', what: 'Pick', needsHuman: true, choices: [{ label: 'A', then: 'a' }] } }));
    spoil("UPDATE gs_work SET state = 'spinning' WHERE game_id = ?", G);
    spoil("UPDATE gs_meta SET milestones_json = '[' WHERE game_id = ?", G);
    spoil("UPDATE gs_problems SET action_json = '{' WHERE game_id = ?", G);
    db.prepare("INSERT INTO gs_survey (game_id, body_json, by, updated_at) VALUES (?, '{', 'agent', '2026-12-23T00:00:00Z')").run(G);
    expect(snap().unreadable?.map((u) => u.what).sort()).toEqual(['milestones', 'problem-choices', 'survey', 'work']);
    expect(snap().unreadable?.find((u) => u.what === 'work')).toMatchObject({ name: 'Night lane' });
    expect(areaOf('vision')?.note).toContain('Night lane');
    const l0 = FloorL0Schema.parse(buildL0(read()));
    expect(l0.blockers?.[0].action?.what).toContain('choices of the problem "Slow"');
  });
});
