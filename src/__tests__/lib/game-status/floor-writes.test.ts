/**
 * The Floor Plan v2 write ops (`floorWrites.ts`): `setStructure`, `setLore`, `setSurvey` each validate against their
 * `@pof-std/contracts` format, replace the game's document in one transaction with one history line, are idempotent,
 * and change nothing when refused; `importAssets` stores a media file's facts (`media`) and refuses bad ones. The
 * prototype's approved RTAI lore and survey (the seed's inputs) pass the contracts as they are.
 * Every test runs on its own in-memory store at a fixed instant.
 */
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setStructure, setSurvey } from '@/lib/game-status/floorWrites';
import { setLore } from '@/lib/game-status/loreWrites';
import { importAssets } from '@/lib/game-status/writes';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { wholeLore } from '@/__tests__/helpers/wholeLore';
import { floorFixture } from '@/lib/floor/fixtures';

const G = 'lanternfall';
const T0 = new Date('2026-12-21T10:00:00.000Z');
const PROTO = path.resolve(__dirname, '../../../../.contest/prototypes/floorplan-v2-baseline/data');

let db: Database.Database;
beforeEach(() => { db = new Database(':memory:'); });
afterEach(() => { db.close(); });

const history = () => db.prepare('SELECT kind, who, what FROM gs_history WHERE game_id = ? ORDER BY id').all(G) as { kind: string; who: string; what: string }[];
const stored = (table: string) => db.prepare(`SELECT body_json, by FROM ${table} WHERE game_id = ?`).get(G) as { body_json: string; by: string } | undefined;

const structure = {
  groups: [{ id: 'story', label: 'Story', order: 0 }, { id: 'assets', label: 'Assets', order: 1 }],
  areas: [
    { id: 'acts', group: 'story', label: 'Acts', state: 'measured', lot: { x: 1, y: 0 } },
    { id: 'props', group: 'assets', label: 'Props', state: 'no-source', note: 'nothing counts props yet' },
  ],
  reason: 'The game has no equipment; props move next to the story.',
};

describe('setStructure', () => {
  it('stores the structure with one history line and is idempotent', () => {
    const r = setStructure(G, { ...structure, by: 'Claude Code' }, { db, now: T0 });
    expect(r.ok).toBe(true);
    expect(stored('gs_floor_structure')?.by).toBe('Claude Code');
    expect(history()).toEqual([expect.objectContaining({ kind: 'structure-set', what: expect.stringContaining('Floor structure set: 2 groups, 2 areas') })]);
    const again = setStructure(G, { ...structure, by: 'Claude Code' }, { db, now: T0 });
    expect(again.ok && again.data.changed).toBe(false);
    expect(history()).toHaveLength(1);
    // the snapshot still parses with the new history line
    expect(buildSnapshot(G, T0, { db })).not.toBeNull();
  });

  it('refuses an unknown group, the Hall lot and a missing reason, changing nothing', () => {
    const bad = setStructure(G, { ...structure, areas: [{ ...structure.areas[0], group: 'nope', lot: { x: 0, y: 0 } }] }, { db, now: T0 });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.status).toBe(400);
      expect(bad.error).toContain('unknown group "nope"');
      expect(bad.error).toContain('lot 0,0 is the Hall');
    }
    const noReason = setStructure(G, { groups: structure.groups, areas: [] }, { db, now: T0 });
    expect(noReason.ok).toBe(false);
    expect(stored('gs_floor_structure')).toBeUndefined();
    expect(history()).toHaveLength(0);
  });

  it('clears an override back to the derived default', () => {
    setStructure(G, structure, { db, now: T0 });
    const c = setStructure(G, { clear: true, reason: 'the owner wants the derived plan back' }, { db, now: T0 });
    expect(c.ok && c.data.cleared).toBe(true);
    expect(stored('gs_floor_structure')).toBeUndefined();
    expect(history().at(-1)?.what).toContain('back to the derived default');
    const noop = setStructure(G, { clear: true, reason: 'again' }, { db, now: T0 });
    expect(noop.ok && noop.data.changed).toBe(false);
  });
});

describe('setLore', () => {
  const lore = () => wholeLore(floorFixture('rtai').lore!);

  it('stores a pof.lore/1 document; by stays outside the document', () => {
    const doc = lore();
    expect(doc).toBeDefined();
    const r = setLore(G, { ...doc, game: G, by: 'Claude Code' }, { db, now: T0 });
    expect(r.ok).toBe(true);
    const row = stored('gs_lore');
    expect(row?.by).toBe('Claude Code');
    expect(JSON.parse(row?.body_json ?? '{}').by).toBeUndefined();
    expect(history()[0]).toEqual(expect.objectContaining({ kind: 'lore-set', what: expect.stringMatching(/^Lore set: \d+ characters/) }));
  });

  it('refuses a document for another game and a malformed one', () => {
    const other = setLore(G, { ...lore(), game: 'someone-else' }, { db, now: T0 });
    expect(other.ok).toBe(false);
    const broken = setLore(G, { asOf: 'yesterday' }, { db, now: T0 });
    expect(broken.ok).toBe(false);
    expect(stored('gs_lore')).toBeUndefined();
  });

  it('accepts the prototype lore.json once its schema key becomes format and its nulls are omitted', () => {
    const file = path.join(PROTO, 'lore.json');
    if (!fs.existsSync(file)) return; // the prototype is a local keeper, not in git
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'), (_k, v: unknown) => (v === null ? undefined : v)) as Record<string, unknown>;
    delete raw.schema;
    const r = setLore('rtai', { ...raw, format: 'pof.lore/1' }, { db, now: T0 });
    expect(r.ok ? 'ok' : r.error).toBe('ok');
  });
});

describe('setSurvey', () => {
  const item = { l1: 'districts-1', file: 'survey/yard.webp', widthM: 60, heightM: 70, pxPerM: 28, boundsM: [0, 0, 60, 70], scene: 'res://yard.tscn', capturedAt: '2026-12-21T13:08:31.886Z' };

  it('stores the captures when every file exists', () => {
    const r = setSurvey(G, { items: [item] }, { db, now: T0, fileExists: () => true });
    expect(r.ok).toBe(true);
    expect(history()[0].what).toBe('Survey set: 1 capture over 1 map row');
  });

  it('refuses a missing file and inverted bounds, changing nothing', () => {
    const missing = setSurvey(G, { items: [item] }, { db, now: T0, fileExists: () => false });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error).toContain('survey/yard.webp');
    const inverted = setSurvey(G, { items: [{ ...item, boundsM: [60, 0, 0, 70] }] }, { db, now: T0, fileExists: () => true });
    expect(inverted.ok).toBe(false);
    expect(stored('gs_survey')).toBeUndefined();
  });

  it('accepts the prototype survey.json with files rebased to survey/', () => {
    const file = path.join(PROTO, 'l2media/rtai/survey/survey.json');
    if (!fs.existsSync(file)) return;
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as { items: { file: string }[] };
    const items = raw.items.map((i) => ({ ...i, file: `survey/${path.basename(i.file)}` }));
    const r = setSurvey('rtai', { items }, { db, now: T0, fileExists: () => true });
    expect(r.ok ? 'ok' : r.error).toBe('ok');
  });
});

describe('importAssets media facts', () => {
  const clip = { id: 'media/character/rivet/claw.gif', name: 'Claw strike', path: 'media/character/rivet/claw.gif' };
  const media = { type: 'gif', for: { node: 'characters', id: 'rivet', stage: 'animation' }, basis: 'derived', from: 'rivet_strike.png row 2', frames: 3, w: 302, h: 320, bytes: 99206 };

  it('stores the facts and treats a change of facts as an update', () => {
    expect(importAssets(G, [{ ...clip, media }], { db, now: T0 }).ok).toBe(true);
    const row = db.prepare('SELECT media_json FROM gs_assets WHERE game_id = ? AND id = ?').get(G, clip.id) as { media_json: string };
    expect(JSON.parse(row.media_json)).toEqual(media);
    const same = importAssets(G, [{ ...clip, media }], { db, now: T0 });
    expect(same.ok && same.data.unchanged).toBe(1);
    const moved = importAssets(G, [{ ...clip, media: { ...media, frames: 4 } }], { db, now: T0 });
    expect(moved.ok && moved.data.updated).toBe(1);
  });

  it('refuses malformed facts', () => {
    const bad = importAssets(G, [{ ...clip, media: { ...media, type: 'hologram', peaks: [2] } }], { db, now: T0 });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toContain('assets.0.media');
  });
});
