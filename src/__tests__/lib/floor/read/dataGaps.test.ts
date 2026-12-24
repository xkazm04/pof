/**
 * WP-S2, the live-data gaps against the approved prototype, over the real doors on an in-memory DB:
 *  - `setProduction { economy, achievements }` validate (unknown currency refused), store, and change nothing when
 *    written again; the economy room keeps its decision cards and adds the written items as rows and ledger entries;
 *  - the achievements part derives the Achievements area (partial until proven) and room (an ungraded stage is
 *    unknown, never missing), with its L2 pages;
 *  - the dialogue lines answer `/floor/l1/dialogue` from the voice store, while L0 folds a dialogue area into Quests;
 *  - written lore makes the Codex note its written share; a room nobody fills answers null, never 404;
 *  - a picture the production names but the game folder no longer holds is left out and counted (Castra's 404s);
 *  - the RTAI seed's new payloads parse against their contracts.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FloorStructureSchema, ProductionBodySchema, refineProduction } from '@pof-std/contracts';
import { FloorL0Schema, FloorL1Schema, type FloorL0Area } from '@/lib/floor/types';
import { buildL0, foldMergedAreas } from '@/lib/floor/read/l0';
import { buildL1, l1Build } from '@/lib/floor/read/l1';
import { storyL2Pages } from '@/lib/floor/read/l1/storyPages';
import type { FloorGame } from '@/lib/floor/read/game';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { setProduction } from '@/lib/game-status/productionWrites';
import { setMeta, writeDecision } from '@/lib/game-status/writes';
import { setLore } from '@/lib/game-status/floorWrites';
import { wholeLore } from '@/__tests__/helpers/wholeLore';
import { floorFixture } from '@/lib/floor/fixtures';
import { achievementsPayload, buildSeed, economyPayload, structurePayload, DEFAULT_PROTO } from '../../../../../scripts/floor/seed-rtai.mjs';

const G = 'lanternfall';
const T0 = new Date('2026-12-21T10:00:00.000Z');
let db: Database.Database;
beforeEach(() => { db = new Database(':memory:'); });
afterEach(() => { db.close(); });

function must<T>(r: { ok: true; data: T } | { ok: false; error: string }): T {
  if (!r.ok) throw new Error(r.error);
  return r.data;
}
const o = () => ({ db, now: T0 });
const game = (): FloorGame => ({
  id: G, def: { id: G, title: 'Lanternfall', engine: { kind: 'web', root: null } },
  root: null, snapshot: buildSnapshot(G, T0, { db }), db, now: T0, dataIds: [G],
});

const ECONOMY = [
  { id: 'eco-coins', name: 'Coins', kind: 'currency' as const, state: 'partial' as const, mode: 'campaign', decision: 'systems.economy', value: '20 per chest', valueSource: 'data/chests.json coins', quote: 'Coins from chests', source: 'status dimensions["systems.economy"]' },
  { id: 'eco-lantern', name: 'Lantern oil', kind: 'sink' as const, state: 'proposed' as const, from: 'eco-coins', decision: 'systems.economy', quote: 'spent at the lantern-maker', source: 'status dimensions["systems.economy"]' },
];
const ACHIEVEMENTS = {
  source: 'game repo achievements.json',
  basis: { icon: 'derived: a brief -> partial', conditions: 'real: a trigger -> done', implemented: 'derived: wired -> partial' },
  planned: { value: '12', decision: 'tech.online', source: 'status dimensions["tech.online"]' },
  items: [
    { id: 'ACH_FIRST_LIGHT', name: 'First Light', description: 'Light the lantern.', block: 'story', trigger: 'lantern_lit', stages: { icon: 'partial' as const, conditions: 'done' as const, implemented: 'partial' as const } },
    { id: 'ACH_BELLS', name: 'Bell Ringer', stages: { icon: 'todo' as const, conditions: 'done' as const, implemented: 'todo' as const } },
  ],
};

function seed(): void {
  must(setMeta(G, { pitch: 'A lantern-lit mystery', engine: 'web', genre: 'mystery' }, o()));
  must(writeDecision(G, { dimension: 'systems.economy', action: 'propose', proposal: 'Coins from chests, spent at the lantern-maker.' }, o()));
  must(setProduction(G, { acts: [], characters: [], inventory: [], economy: ECONOMY, achievements: ACHIEVEMENTS }, o()));
}

describe('setProduction: economy and achievements parts', () => {
  it('stores both, refuses an unknown currency, and changes nothing when written again', () => {
    seed();
    expect(game().snapshot?.production?.economy).toHaveLength(2);
    expect(game().snapshot?.production?.achievements?.items).toHaveLength(2);
    const again = must(setProduction(G, { economy: ECONOMY }, o()));
    expect(again.changed).toEqual([]);
    const bad = setProduction(G, { economy: [{ ...ECONOMY[1], from: 'eco-gold' }] }, o());
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toMatch(/not a currency/);
  });

  it('keeps the decision cards and adds the items as rows and ledger entries, values only where stated', () => {
    seed();
    const eco = FloorL1Schema.parse(buildL1(game(), 'economy'));
    expect(eco.cards?.length).toBeGreaterThan(0);
    expect(eco.rows.map((r) => r.id)).toEqual(['eco-coins', 'eco-lantern']);
    const items = eco.economy ?? [];
    expect(items.filter((i) => i.kind === 'decision')).toHaveLength(eco.cards?.length ?? 0);
    expect(items.find((i) => i.rowId === 'eco-coins')).toMatchObject({ kind: 'currency', value: '20 per chest' });
    expect(items.find((i) => i.rowId === 'eco-lantern')?.value).toBeUndefined();
    expect(eco.rows.find((r) => r.id === 'eco-lantern')).toMatchObject({ subtitle: 'sink \u00B7 coins', basis: 'derived', quote: 'spent at the lantern-maker' });
    const area = buildL0(game()).areas.find((a) => a.id === 'economy');
    expect(area?.state).toBe('decision-only');
    expect(area?.note).toMatch(/2 items read from the decisions, 1 with a stated value/);
  });

  it('derives the Achievements area and room, an ungraded stage unknown, with L2 pages', () => {
    seed();
    const l0 = FloorL0Schema.parse(buildL0(game()));
    const area = l0.areas.find((a) => a.id === 'achievements');
    expect(area).toMatchObject({ group: 'story', state: 'partial' });
    expect(area?.metrics[0]).toMatchObject({ value: 2, breakdown: { proven: 0, 'wired, unproven': 1, 'not built': 1 } });
    const room = FloorL1Schema.parse(buildL1(game(), 'achievements'));
    expect(room.rows[0]).toMatchObject({ id: 'ACH_FIRST_LIGHT', block: 'story', trigger: 'lantern_lit', coverage: { icon: 'partial', conditions: 'done', difficulty: 'unknown', implemented: 'partial' } });
    expect(room.rows[1].coverage).toMatchObject({ icon: 'missing', implemented: 'missing' });
    expect(room.facts?.find((f) => /planned/.test(f.label))).toMatchObject({ value: '12', label: 'planned (decision tech.online)' });
    expect(storyL2Pages(game()).index.achievements?.ACH_BELLS).toEqual([{ kind: 'achievement', key: 'ACH_BELLS' }]);
  });
});

describe('dialogue, codex and missing rooms', () => {
  it('serves the dialogue lines from the voice store with written / recorded / cast coverage', () => {
    seed();
    db.exec(`CREATE TABLE voice_lines (gameId TEXT, questId TEXT, lineId TEXT, speaker TEXT, text TEXT, lineClass TEXT, beatId TEXT, beatTitle TEXT, questOrder INTEGER, lineOrder INTEGER, present INTEGER NOT NULL DEFAULT 1);
      CREATE TABLE voice_takes (gameId TEXT, questId TEXT, lineId TEXT, verdict TEXT);
      CREATE TABLE voice_voices (gameId TEXT, characterId TEXT, status TEXT);`);
    const ins = db.prepare('INSERT INTO voice_lines (gameId, questId, lineId, speaker, text, lineClass, beatId, beatTitle, questOrder, lineOrder) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    ins.run(G, 'q1', 'ines-hello', 'ines', 'Hello, cellar.', 'story', 'b1', 'Wake', 0, 0);
    ins.run(G, 'q1', 'ghost-boo', 'ghost', null, 'bark', 'b1', 'Wake', 0, 1);
    db.prepare('INSERT INTO voice_takes VALUES (?, ?, ?, ?)').run(G, 'q1', 'ines-hello', 'pending');
    db.prepare('INSERT INTO voice_voices VALUES (?, ?, ?)').run(G, 'ines', 'cast');
    const d = FloorL1Schema.parse(buildL1(game(), 'dialogue'));
    expect(d.rows).toHaveLength(2);
    expect(d.rows[0]).toMatchObject({ id: 'ines-hello', quest: 'q1', beat: 'Wake', speaker: 'ines', detail: { voiced: 'Recorded, not approved yet.' }, coverage: { written: 'done', voiced: 'partial', speakerCast: 'done' } });
    // The game has no folder to search, so a line without a take is not known to be unrecorded.
    expect(d.rows[1].coverage).toEqual({ written: 'missing', voiced: 'unknown', speakerCast: 'missing' });
    expect(d.rows[1].detail?.voiced).toMatch(/^Whether it is recorded is not known\. ./);
    expect(buildL0(game()).areas.some((a) => a.id === 'dialogue')).toBe(false);
  });

  it('a line id two quests use is two rows, each addressed by its quest; every other id stays as it is', () => {
    seed();
    db.exec(`CREATE TABLE voice_lines (gameId TEXT, questId TEXT, lineId TEXT, speaker TEXT, text TEXT, lineClass TEXT, beatId TEXT, beatTitle TEXT, questOrder INTEGER, lineOrder INTEGER, present INTEGER NOT NULL DEFAULT 1);
      INSERT INTO voice_lines VALUES ('${G}', 'q1', 'hello', 'ines', 'Hello.', 'story', 'b1', 'Wake', 0, 0, 1), ('${G}', 'q1', 'bye', 'ines', 'Bye.', 'story', 'b1', 'Wake', 0, 1, 1), ('${G}', 'q2', 'hello', 'odo', 'Hey.', 'story', 'b1', 'Leave', 1, 0, 1);`);
    expect(buildL1(game(), 'dialogue')?.rows.map((r) => [r.id, r.quest])).toEqual([['q1:hello', 'q1'], ['bye', 'q1'], ['q2:hello', 'q2']]);
  });

  it('folds a dialogue area into Quests: no tile of its own, its figures carried by Quests', () => {
    const area = (id: string, label: string, metric: string): FloorL0Area => ({ id, group: 'story', label, state: 'measured', metrics: [{ label: metric, value: 3 }] });
    const out = foldMergedAreas([area('quests', 'Quests', 'authored quests'), area('dialogue', 'Dialogue and voice', 'dialogue lines'), area('acts', 'Acts', 'acts')]);
    expect(out.map((a) => a.id)).toEqual(['quests', 'acts']);
    expect(out[0].metrics.map((m) => m.label)).toEqual(['authored quests', 'dialogue lines']);
    expect(foldMergedAreas([area('dialogue', 'Dialogue', 'lines')]).map((a) => a.id)).toEqual(['dialogue']);
  });

  it('notes the written share of the lore on the Codex area', () => {
    seed();
    const fx = floorFixture('rtai').lore;
    if (!fx) throw new Error('the rtai fixture carries lore');
    const lore = { ...fx };
    delete lore.game;
    must(setLore(G, wholeLore(lore), o()));
    const codex = FloorL0Schema.parse(buildL0(game())).areas.find((a) => a.id === 'codex');
    expect(codex?.state).toBe('measured');
    expect(codex?.note).toMatch(/^\d+% of details written \(\d+ of \d+/);
    expect(codex?.metrics[0].breakdown).toHaveProperty('characters');
  });

  it('leaves out a picture the game folder no longer holds and counts it in the note (never a 404)', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pof-test-gaps-'));
    try {
      fs.mkdirSync(path.join(root, 'art'));
      fs.writeFileSync(path.join(root, 'art', 'cellar.webp'), 'x');
      must(setProduction(G, { acts: [], characters: [], inventory: [{ id: 'districts', room: 'art', kind: 'environments', label: 'Districts', items: [
        { name: 'Cellar', state: 'done', image: { path: 'art/cellar.webp' } }, { name: 'Tower', state: 'todo', image: { path: 'art/gone.webp' } }] }] }, o()));
      const g = { ...game(), root };
      const area = FloorL0Schema.parse(buildL0(g)).areas.find((a) => a.id === 'districts');
      expect(area?.items?.map((i) => i.image)).toEqual(['art/cellar.webp', undefined]);
      expect(area?.note).toBe('1 of 2 picture files are gone from the game folder');
      expect(FloorL1Schema.parse(buildL1(g, 'districts')).rows.map((r) => r.image)).toEqual(['art/cellar.webp', undefined]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('answers null, not 404, for a room no source fills', async () => {
    seed();
    const r = await l1Build('no-such-room')(game());
    expect(r).toEqual({ ok: true, data: null });
  });
});

describe('the RTAI seed payloads', () => {
  it('parse against their contracts', () => {
    // The prototype folder is not in the repository, so the tracked fixture made from it stands in for its economy.
    const rows = floorFixture('rtai').l1.find((x) => x.node === 'economy')?.rows ?? [];
    expect(rows.length).toBeGreaterThan(0);
    const proto = fs.mkdtempSync(path.join(os.tmpdir(), 'floor-proto-'));
    let body: Record<string, unknown>;
    try {
      fs.mkdirSync(path.join(proto, 'data'));
      fs.writeFileSync(path.join(proto, 'data/l1.json'), JSON.stringify({ collections: { rtai: { economy: { rows } } } }));
      body = { acts: [], characters: [], inventory: [], ...economyPayload(proto) };
    } finally {
      fs.rmSync(proto, { recursive: true, force: true });
    }
    delete body.by;
    const parsed = ProductionBodySchema.superRefine(refineProduction).safeParse(body);
    expect(parsed.success, JSON.stringify(parsed.error?.issues)).toBe(true);
    expect(body.economy).toHaveLength(rows.length);
    expect(FloorStructureSchema.safeParse(structurePayload()).success).toBe(true);
    expect(buildSeed(DEFAULT_PROTO, { only: ['structure'] }).ops.map((x) => (x ? x.op : ''))).toEqual(['setStructure']);
    expect(typeof achievementsPayload).toBe('function');
  });
});
