/**
 * The L2 read models (`@/lib/floor/read/l2`) over a store written through the real doors (`setMeta`, `setProduction`,
 * `importAssets` with media facts, `setLore`, `setSurvey`), on an in-memory DB at a fixed instant. Every page parses
 * `FloorL2Schema`; the index names only pages that exist; stages keep their place with honest states (unknown is not
 * missing); questmaps draw no edge no source states; registered media and survey captures land on their row.
 */
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FloorL2IndexSchema, FloorL2Schema, type FloorL2, type Stage } from '@/lib/floor/types';
import { buildL2Index, buildL2Page } from '@/lib/floor/read/l2';
import { buildDirectory } from '@/lib/floor/read/l2/directory';
import type { FloorGame } from '@/lib/floor/read/game';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { setProduction } from '@/lib/game-status/productionWrites';
import { importAssets, setMeta } from '@/lib/game-status/writes';
import { setLore, setSurvey } from '@/lib/game-status/floorWrites';
import { REGISTERED_GAME_SHAPE } from '@/lib/games/registry';
import { floorFixture } from '@/lib/floor/fixtures';

const G = 'lanternfall';
const T0 = new Date('2026-12-21T10:00:00.000Z');
let db: Database.Database;
beforeEach(() => { db = new Database(':memory:'); });
afterEach(() => { db.close(); });

function must<T>(r: { ok: true; data: T } | { ok: false; error: string }): T {
  if (!r.ok) throw new Error(r.error);
  return r.data;
}

function seed(): void {
  const o = { db, now: T0 };
  must(setMeta(G, { pitch: 'A lantern-lit mystery', engine: 'web' }, o));
  must(setProduction(G, {
    acts: [
      { id: 'prologue', label: 'Prologue', beats: [{ label: 'Wake in the cellar', state: 'done' }, { label: 'Light the lantern', state: 'todo' }] },
      { id: 'act-1', label: 'Act 1', beats: [] },
    ],
    characters: [
      { id: 'ines', name: 'Ines', role: 'Player hero', acts: ['prologue'], facets: { visual: { items: [{ label: 'Portrait', state: 'done' }] }, animation: { items: [{ label: 'Walk', state: 'todo' }] } } },
      { id: 'warden', name: 'The Warden', role: 'Boss of act 1', acts: ['act-1'], facets: {} },
    ],
    inventory: [
      { id: 'districts', room: 'art', kind: 'environments', label: 'Districts', items: [{ name: 'Cellar', state: 'done', act: 'prologue', note: 'the opening room' }, { name: 'Bell tower', state: 'todo' }] },
      { id: 'weapons', room: 'art', kind: 'weapons', label: 'Weapons', items: [{ name: 'Lantern (oil)', state: 'partial' }] },
    ],
  }, o));
  must(importAssets(G, [
    { id: 'media/character/ines/walk.gif', name: 'Walk cycle', media: { type: 'gif', basis: 'derived', from: 'sheets/ines_walk.png', for: { node: 'characters', id: 'ines', stage: 'animation' }, bytes: 2048, frames: 8 } },
    { id: 'media/zone/cellar.webp', name: 'Cellar capture', media: { type: 'image', basis: 'real', from: 'captures/cellar.png', for: { node: 'districts', id: 'districts-1' }, bytes: 900 } },
    { id: 'media/voice/ines-1.ogg', name: 'TEMP line', media: { type: 'audio', basis: 'real', from: 'audio/ines-1.ogg', temp: true, text: 'Who lit this?', for: { node: 'characters', id: 'ines', stage: 'voice' }, bytes: 512 } },
  ], { ...o, by: 'Claude Code' }));
  const fx = floorFixture('rtai').lore;
  if (!fx) throw new Error('the rtai fixture carries lore');
  const lore = { ...fx };
  delete lore.game;
  lore.characters = lore.characters.slice(0, 1).map((c) => ({ ...c, id: 'ines', l1: { node: 'characters', id: 'ines' } }));
  lore.places = lore.places.slice(0, 1).map((p) => ({ ...p, l1: { node: 'districts', id: 'districts-1' } }));
  must(setLore(G, lore, o));
  must(setSurvey(G, { items: [{ l1: 'districts-1', file: 'survey/cellar.webp', widthM: 20, heightM: 10, pxPerM: 10, boundsM: [0, 0, 20, 10], scene: 'res://cellar.tscn', capturedAt: '2026-12-20T10:00:00.000Z' }] }, { ...o, fileExists: () => true }));
}

function game(): FloorGame {
  const snapshot = buildSnapshot(G, T0, { db });
  return { id: G, def: { id: G, title: 'Lanternfall', engine: { kind: 'web', root: null }, ...REGISTERED_GAME_SHAPE }, root: null, snapshot, db, now: T0, dataIds: [G] };
}

const page = (kind: string, key: string): FloorL2 => {
  const p = buildL2Page(game(), kind, key);
  if (!p) throw new Error(`no page ${kind}/${key}`);
  return FloorL2Schema.parse(p);
};
const stageOf = (p: FloorL2, key: string): Stage => {
  const pipeline = 'pipeline' in p.item && Array.isArray(p.item.pipeline) ? (p.item.pipeline as Stage[]) : [];
  const s = pipeline.find((x) => x.key === key);
  if (!s) throw new Error(`no stage ${key}`);
  return s;
};

describe('L2 read models', () => {
  it('indexes every page an L1 row opens, and every indexed page parses', () => {
    seed();
    const index = FloorL2IndexSchema.parse(buildL2Index(game()));
    // economy: the story pages (one per decision card of the economy room, `l1/storyPages.ts`) merge into the index.
    // Other families add rooms of their own (each has its own test); the loop below opens every page of all of them.
    expect(Object.keys(index)).toEqual(expect.arrayContaining(['acts', 'characters', 'districts', 'economy', 'weapons']));
    expect(index.acts['act:prologue']).toEqual([{ kind: 'questmap', key: 'act:prologue' }]);
    expect(index.districts['districts-2']).toEqual([{ kind: 'zone', key: 'districts-2' }]);
    for (const rows of Object.values(index)) for (const list of Object.values(rows)) for (const x of list) expect(page(x.kind, x.key).key).toBe(x.key);
  });

  it('keeps every character stage in place with honest states and registered media', () => {
    seed();
    const ines = page('character', 'ines');
    expect(ines.item.kind).toBe('character');
    expect(stageOf(ines, 'lore').state).toBe('done');
    expect(stageOf(ines, 'lore').bullets?.length).toBeGreaterThan(0);
    expect(stageOf(ines, 'animation').media?.[0]).toMatchObject({ type: 'gif', path: 'media/character/ines/walk.gif', basis: 'derived', frames: 8 });
    const voice = stageOf(ines, 'voice');
    expect(voice.state).toBe('partial');
    expect(voice.media?.[0]).toMatchObject({ type: 'audio', temp: true, text: 'Who lit this?' });
    const warden = page('character', 'warden');
    expect(warden.item.kind === 'character' && warden.item.header.type).toBe('boss');
    expect(stageOf(warden, 'lore').state).toBe('unknown');
    expect(stageOf(warden, 'concept').state).toBe('unknown');
  });

  it('measures a zone from its survey captures and leaves unmeasured counts without a value', () => {
    seed();
    const z = page('zone', 'districts-1');
    if (z.item.kind !== 'zone') throw new Error('not a zone');
    expect(z.item.size).toMatchObject({ value: [20, 10], unit: 'm' });
    expect(z.item.survey?.[0].file).toBe('survey/cellar.webp');
    expect(z.item.media?.map((m) => m.path)).toEqual(['media/zone/cellar.webp']);
    expect(z.item.counts.enemies.value).toBeUndefined();
    const planned = page('zone', 'districts-2');
    if (planned.item.kind !== 'zone') throw new Error('not a zone');
    expect(planned.item.size.value).toBeUndefined();
    expect(planned.item.absent).toBeTruthy();
  });

  it('draws no questmap edge that no source states', () => {
    seed();
    const q = page('questmap', 'act:prologue');
    if (q.item.kind !== 'questmap') throw new Error('not a questmap');
    expect(q.item.nodes.map((n) => n.id)).toEqual(['beat:prologue:1', 'beat:prologue:2']);
    expect(q.item.edges).toEqual([]);
    expect(q.item.unlinked).toEqual(['beat:prologue:1', 'beat:prologue:2']);
    expect(q.item.nextAct).toBe('act:act-1');
    expect(page('questmap', 'act:act-1').item.kind).toBe('questmap');
  });

  it('builds a weapon page with unknown (not missing) stages when nothing is registered', () => {
    seed();
    const w = page('weapon', 'weapons-1');
    expect(stageOf(w, 'stats').state).toBe('unknown');
    expect(stageOf(w, 'attack').state).toBe('unknown');
  });

  it('answers null for an unknown kind or key, and an empty graphics page for a game without a theme or media', () => {
    seed();
    expect(buildL2Page(game(), 'nope', 'x')).toBeNull();
    expect(buildL2Page(game(), 'zone', 'districts-9')).toBeNull();
    const page = buildL2Page(game(), 'graphics', '_game');
    expect(page?.item).toMatchObject({ kind: 'graphics', current: { items: [] }, alternatives: { items: [] } });
    expect(buildDirectory(game()).graphics).toBeUndefined();
  });
});
