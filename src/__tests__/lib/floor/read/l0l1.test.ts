/**
 * The L0 and L1 read models (`@/lib/floor/read/l0`, `@/lib/floor/read/l1`) over a store written through the real doors
 * (`setMeta`, `setProduction`, `writeDecision`, `setLore`, `setStructure`) on an in-memory DB at a fixed instant:
 *  - the derived default structure parses `FloorL0Schema`, with honest states (decision-only areas carry no number,
 *    the codex is `no-source` until lore is written) and the Hall figures measured from the snapshot;
 *  - a `setStructure` override moves areas, keeps measured truth over a label, never gives an unmeasured area a
 *    number, and appends new data unplaced (stable lots);
 *  - every room the plan draws answers a parsed `FloorL1` or null, an unknown room is undefined (the route answers null);
 *  - economy items and the story L2 pages come from the same rows.
 */
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { FloorL0Schema, FloorL1Schema, FloorL2Schema } from '@/lib/floor/types';
import { buildL0 } from '@/lib/floor/read/l0';
import { buildL1 } from '@/lib/floor/read/l1';
import { storyL2Pages } from '@/lib/floor/read/l1/storyPages';
import type { FloorGame } from '@/lib/floor/read/game';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { setProduction } from '@/lib/game-status/productionWrites';
import { setMeta, writeDecision } from '@/lib/game-status/writes';
import { setLore, setStructure } from '@/lib/game-status/floorWrites';
import { REGISTERED_GAME_SHAPE } from '@/lib/games/registry';
import { floorFixture } from '@/lib/floor/fixtures';
import { GET as l0GET } from '@/app/api/games/[gameId]/floor/route';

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

function seed(): void {
  must(setMeta(G, { pitch: 'A lantern-lit mystery', engine: 'web', genre: 'mystery' }, o()));
  must(setProduction(G, {
    acts: [{ id: 'prologue', label: 'Prologue', beats: [{ label: 'Wake in the cellar', state: 'done' }, { label: 'Light the lantern', state: 'todo' }] }],
    characters: [{ id: 'ines', name: 'Ines', role: 'Player hero', acts: ['prologue'], facets: { visual: { items: [{ label: 'Portrait', state: 'done' }] }, animation: { items: [{ label: 'Walk', state: 'todo' }] } } }],
    inventory: [
      { id: 'districts', room: 'art', kind: 'environments', label: 'Districts', items: [{ name: 'Cellar', state: 'done', act: 'prologue' }, { name: 'Bell tower', state: 'todo' }] },
      { id: 'weapons', room: 'art', kind: 'weapons', label: 'Weapons', items: [{ name: 'Lantern (oil)', state: 'partial' }] },
    ],
    metrics: [{ id: 'fps', label: 'Frame rate', kind: 'perf', value: 58, unit: 'fps', target: 60, better: 'higher', at: '2026-12-20T10:00:00.000Z' }],
  }, o()));
  must(writeDecision(G, { dimension: 'systems.economy', action: 'propose', proposal: 'Coins from chests, spent at the lantern-maker.' }, o()));
}

function game(): FloorGame {
  return { id: G, def: { id: G, title: 'Lanternfall', engine: { kind: 'web', root: null }, ...REGISTERED_GAME_SHAPE }, root: null, snapshot: buildSnapshot(G, T0, { db }), db, now: T0, dataIds: [G] };
}

describe('L0: the derived default', () => {
  it('parses and carries honest states', () => {
    seed();
    const l0 = FloorL0Schema.parse(buildL0(game()));
    const st = Object.fromEntries(l0.areas.map((a) => [a.id, a.state]));
    expect(st).toMatchObject({ weapons: 'measured', districts: 'measured', acts: 'measured', characters: 'measured', tech: 'measured', vision: 'measured', economy: 'decision-only', codex: 'no-source', 'llm-cost': 'partial' });
    expect(l0.areas.find((a) => a.id === 'weapons')?.group).toBe('equipment');
    expect(l0.areas.find((a) => a.id === 'districts')?.group).toBe('story');
    for (const a of l0.areas.filter((x) => x.state === 'decision-only' || x.state === 'no-source')) expect(a.metrics).toEqual([]);
    expect(l0.structure).toEqual({ source: 'derived' });
    expect(l0.hall.pendingDecisions.state).toBe('measured');
    expect(l0.hall.workingAgents).toMatchObject({ state: 'measured', value: 0 });
  });

  it('a room without figures says how far its design is, and calls only settled decisions decided', () => {
    seed();
    const note = (id: string) => buildL0(game()).areas.find((a) => a.id === id)?.note;
    expect(note('saving')).toBe('Not decided yet; nothing counts it yet');
    expect(note('economy')).toBe('Proposed, not decided yet; nothing counts the economy yet');
    must(writeDecision(G, { dimension: 'systems.save', action: 'confirm', value: 'One slot.', by: 'you' }, o()));
    must(writeDecision(G, { dimension: 'systems.economy', action: 'confirm', value: 'Coins.', by: 'you' }, o()));
    expect(note('saving')).toBe('Decided on paper; nothing counts it yet');
    expect(note('economy')).toMatch(/^Decided on paper in part \(1 of \d\); nothing counts the economy yet$/);
  });

  it('a game with no snapshot says no-source for its decisions, never 0', () => {
    const g = { ...game(), snapshot: null };
    const l0 = FloorL0Schema.parse(buildL0(g));
    expect(l0.hall.pendingDecisions.state).toBe('no-source');
  });

  it('counts the codex once lore is written', () => {
    seed();
    const fx = floorFixture('rtai').lore;
    if (!fx) throw new Error('the rtai fixture carries lore');
    const lore = { ...fx };
    delete lore.game;
    must(setLore(G, lore, o()));
    const codex = FloorL0Schema.parse(buildL0(game())).areas.find((a) => a.id === 'codex');
    expect(codex?.state).toBe('measured');
    expect(codex?.metrics[0]).toMatchObject({ label: 'lore entries' });
  });
});

describe('L0: the agent override', () => {
  it('moves areas, keeps measured truth, gives no number to an unmeasured claim, appends new data unplaced', () => {
    seed();
    must(setStructure(G, {
      groups: [{ id: 'world', label: 'World', order: 0 }, { id: 'make', label: 'Making', order: 1 }],
      areas: [
        { id: 'districts', group: 'world', label: 'Places', state: 'proposed', lot: { x: 1, y: 0 } },
        { id: 'heat', group: 'world', label: 'Wanted / heat', state: 'proposed', note: 'a pursuit system the genre expects' },
        { id: 'photo', group: 'make', label: 'Photo mode', state: 'measured' },
      ],
      reason: 'Group the city by what the player sees.', by: 'Claude Code',
    }, o()));
    const l0 = FloorL0Schema.parse(buildL0(game()));
    expect(l0.structure).toMatchObject({ source: 'agent', by: 'Claude Code', reason: 'Group the city by what the player sees.' });
    expect(l0.groups.map((g) => g.id)).toEqual(['world', 'make']);
    const by = Object.fromEntries(l0.areas.map((a) => [a.id, a]));
    expect(by.districts).toMatchObject({ group: 'world', label: 'Places', state: 'measured', lot: { x: 1, y: 0 } });
    expect(by.heat).toMatchObject({ state: 'proposed', metrics: [] });
    expect(by.photo.state).toBe('no-source');
    expect(by.photo.note).toContain('nothing measures it');
    // data the override does not name: appended, unplaced, moved into a group the override has
    expect(by.weapons.lot).toBeUndefined();
    expect(['world', 'make']).toContain(by.weapons.group);
    expect(l0.areas.slice(0, 3).map((a) => a.id)).toEqual(['districts', 'heat', 'photo']);
  });
});

describe('L0: a claim about an area Poof has but cannot measure', () => {
  it('keeps the honest state and note; a label does not measure', () => {
    seed();
    must(setStructure(G, {
      groups: [{ id: 'world', label: 'World', order: 0 }],
      areas: [
        { id: 'codex', group: 'world', label: 'Lore', state: 'measured', note: 'all written' },
        { id: 'economy', group: 'world', label: 'Money', state: 'partial' },
        { id: 'districts', group: 'world', label: 'Places', state: 'proposed' },
      ],
      reason: 'Labels only.', by: 'Claude Code',
    }, o()));
    const by = Object.fromEntries(FloorL0Schema.parse(buildL0(game())).areas.map((a) => [a.id, a]));
    expect(by.codex).toMatchObject({ label: 'Lore', state: 'no-source', metrics: [] });
    expect(by.codex.note).not.toContain('all written');
    expect(by.economy).toMatchObject({ label: 'Money', state: 'decision-only', metrics: [] });
    expect(by.districts.state).toBe('measured');
  });
});

describe('L1 rooms', () => {
  it('answers a parsed collection or null for every room the plan draws, undefined for an unknown one', () => {
    seed();
    const g = game();
    const l0 = buildL0(g);
    for (const a of l0.areas) {
      const c = buildL1(g, a.id);
      expect(c, a.id).not.toBeUndefined();
      if (c) FloorL1Schema.parse(c);
    }
    expect(buildL1(g, 'codex')).toBeNull();
    expect(buildL1(g, 'nowhere')).toBeUndefined();
  });

  it('opens a room under the name the agent gave it on the plan', () => {
    seed();
    must(setStructure(G, { groups: [{ id: 'all', label: 'All', order: 0 }], areas: [{ id: 'llm-cost', group: 'all', label: 'AI spend', state: 'partial' }], reason: 'Plain names.', by: 'Claude Code' }, o()));
    expect(buildL1(game(), 'llm-cost')?.title).toBe('AI spend');
  });

  it('derives rows and coverage from the snapshot', () => {
    seed();
    const g = game();
    const districts = buildL1(g, 'districts');
    expect(districts?.rows.map((r) => [r.id, r.coverage.art])).toEqual([['districts-1', 'done'], ['districts-2', 'missing']]);
    expect(districts?.rows[0].coverage.inEngine).toBe('unknown');
    const chars = buildL1(g, 'characters');
    expect(chars?.rows[0].coverage).toMatchObject({ art: 'done', animations: 'missing', audio: 'unknown', lore: 'unknown' });
    const acts = buildL1(g, 'acts');
    expect(acts?.rows.map((r) => r.id)).toEqual(['act:prologue', 'beat:prologue:1', 'beat:prologue:2']);
    expect(acts?.rows[0].coverage.beats).toBe('partial');
    const tech = buildL1(g, 'tech');
    expect(tech?.cards?.[0]).toMatchObject({ title: 'Frame rate', state: 'misses' });
  });

  it('economy items and their L2 pages come from the same cards', () => {
    seed();
    const g = game();
    const eco = buildL1(g, 'economy');
    expect(eco?.economy?.some((e) => e.kind === 'decision' && e.decision === 'systems.economy')).toBe(true);
    const story = storyL2Pages(g);
    expect(story.pages.length).toBe(eco?.economy?.length);
    for (const p of story.pages) FloorL2Schema.parse(p);
    // A decision has one page, its `dimension` page: the old address still answers, but nothing lists it.
    expect(Object.keys(story.index.economy ?? {})).toEqual(eco?.economy?.filter((e) => e.kind !== 'decision').map((e) => e.rowId));
    expect(story.pages.find((p) => p.key === 'decision:systems.economy')?.item).toMatchObject({ item: 'decision', record: { decision: 'systems.economy' } });
  });
});

describe('the L0 route', () => {
  it('answers 404 in the envelope for an unknown game', async () => {
    const r = await l0GET(new NextRequest('http://localhost/api/games/no-such-game/floor'), { params: Promise.resolve({ gameId: 'no-such-game' }) });
    expect(r.status).toBe(404);
    expect(((await r.json()) as { success: boolean }).success).toBe(false);
  });
});
