/**
 * Decide -> Floor Plan (spark decide-to-floor-plan, WP1): the Studio's media per decision (`media.ts`), onboarding
 * completion (`completion.ts`) and the idempotent handoff (`floorPlanHandoff.ts` + its gated route), against the
 * per-worker test DB (`POF_DB_PATH`), never the owner's. Fresh game ids per test; the council runner is mocked.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { DEFAULT_DIMENSIONS } from '@pof-std/contracts';

vi.mock('@/lib/decision-studio/councilPort', () => ({
  startCouncilRun: vi.fn(), readCouncilRun: vi.fn(() => null), revealCouncilRun: vi.fn(), presetSeats: vi.fn(() => null),
}));

import { POST as handoffPOST } from '@/app/api/games/[gameId]/studio/handoff/route';
import { floorPlanUrl, hallUrl, studioFileUrl } from '@/lib/decision-studio/urls';
import { completionOf, isPastOnboarding } from '@/lib/decision-studio/completion';
import { exploreRoot } from '@/lib/decision-studio/fileArea';
import { HANDOFF_RECIPE, HANDOFF_WORK_TITLE, handOff } from '@/lib/decision-studio/floorPlanHandoff';
import { mediaOf, studioMedia } from '@/lib/decision-studio/media';
import { addRound, listRequests, openExploration, submit } from '@/lib/decision-studio/studio';
import type { Exploration } from '@/lib/decision-studio/types';
import { getDb } from '@/lib/db';
import { STATUS_GATE_HEADER } from '@/lib/game-status/gate';
import { logWork } from '@/lib/game-status/productionWrites';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { setMeta } from '@/lib/game-status/writes';

let n = 0;
const games: string[] = [];
const freshGame = () => {
  const g = `fp-${process.pid}-${Date.now().toString(36)}-${++n}`;
  games.push(g);
  return g;
};
afterAll(() => {
  for (const g of games) fs.rmSync(path.dirname(exploreRoot(g)), { recursive: true, force: true });
});
const T0 = new Date('2026-12-19T10:00:00.000Z');

function must<T>(r: { ok: true; data: T } | { ok: false; error: string }): T {
  if (!r.ok) throw new Error(r.error);
  return r.data;
}

/** A folder inside the game's file area (a legal copyFrom source) holding the given files. */
function source(gameId: string, name: string, files: Record<string, string>): string {
  const dir = path.join(exploreRoot(gameId), '_incoming', name);
  fs.mkdirSync(dir, { recursive: true });
  for (const [f, body] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), body);
  return dir;
}

function explored(gameId: string, dimension: string, blind = false): Exploration {
  must(setMeta(gameId, { pitch: 'A fortress under siege.' }, { now: T0 }));
  const ex = must(openExploration(gameId, dimension, 'Which look?', { now: T0 }));
  return must(addRound(gameId, ex.id, {
    direction: 'Three looks', by: 'council', blind,
    variants: [
      { kind: 'image', summary: 'Painted storm', copyFrom: [source(gameId, `${dimension}-A`, { 'notes.txt': 'x', 'key art.png': 'png' })], source: { seat: 's1', model: 'm1' }, recommended: true },
      { kind: 'spike', summary: 'Live sketch', copyFrom: [source(gameId, `${dimension}-B`, { 'index.html': '<!doctype html>', 'app.js': '' })], source: { seat: 's2', model: 'm2' } },
      { kind: 'text', summary: 'Plain words only' },
    ],
  }, { now: T0 }));
}

describe('studioMedia', () => {
  it('exploring: the newest round\'s variants with thumb / entry URLs in the page\'s encoding; blind rounds expose no source', () => {
    const g = freshGame();
    const ex = explored(g, 'look.art', true);
    const r = ex.rounds[0];
    const m = studioMedia(g);
    expect(m.format).toBe('pof.studio-media/1');
    const d = m.dimensions['look.art'];
    expect(d.state).toBe('exploring');
    expect(d.picked).toBeUndefined();
    expect(d.current?.n).toBe(1);
    expect(d.current?.roundId).toBe(r.id);
    const [a, b, c] = d.current!.variants;
    expect(a.thumb).toBe(studioFileUrl(g, ex.id, r.id, 'A/key art.png'));
    expect(a.thumb).toContain('key%20art.png');
    expect(a.recommended).toBe(true);
    expect(a.entry).toBeUndefined();
    expect(b.entry).toBe(studioFileUrl(g, ex.id, r.id, 'B/index.html'));
    expect(b.thumb).toBeUndefined();
    // No image: no thumb key at all (absent keys are omitted, never null).
    expect(c).toEqual({ variantId: c.variantId, label: 'C', kind: 'text', summary: 'Plain words only' });
    expect(JSON.stringify(m)).not.toMatch(/"source"|"seat"|m1|m2/);
  });

  it('picked: the picked variant with its round number, no current round; parked explorations are left out', () => {
    const g = freshGame();
    const ex = explored(g, 'look.art');
    must(submit(g, { explorationId: ex.id, verdicts: [], pickVariantId: ex.rounds[0].variants[0].id }, { now: T0 }));
    const d = studioMedia(g).dimensions['look.art'];
    expect(d.state).toBe('picked');
    expect(d.current).toBeUndefined();
    expect(d.picked).toMatchObject({ label: 'A', round: 1, kind: 'image' });
    expect(d.picked?.thumb).toMatch(/key%20art\.png$/);

    const parked = { ...ex, id: 'x-parked', dimension: 'look.ui', state: 'parked' as const };
    expect(mediaOf(g, [parked]).dimensions).toEqual({});
  });

  it('per dimension the newest exploration speaks', () => {
    const g = freshGame();
    const ex = explored(g, 'look.art');
    const newer: Exploration = { ...ex, id: 'x-new', rounds: [{ ...ex.rounds[0], n: 2, id: 'r-new' }] };
    const older: Exploration = { ...ex, state: 'picked', pickedVariantId: ex.rounds[0].variants[0].id };
    const d = mediaOf(g, [newer, older]).dimensions['look.art'];
    expect(d.explorationId).toBe('x-new');
    expect(d.current?.n).toBe(2);
  });
});

describe('completionOf', () => {
  const all = DEFAULT_DIMENSIONS.dimensions;
  const snapWith = (state: (id: string, i: number) => string) => ({
    dimensions: Object.fromEntries(all.map((d, i) => [d.id, { area: d.area, label: d.label, state: state(d.id, i) }])),
  });

  it('counts every default decision; settled = confirmed | locked | evidenced | na', () => {
    const states = ['confirmed', 'locked', 'evidenced', 'na', 'proposed', 'open', 'asked', 'blocked'];
    const c = completionOf(snapWith((_, i) => states[i % states.length]));
    expect(c.total).toBe(all.length);
    expect(c.total).toBe(65);
    const settled = all.filter((_, i) => i % states.length < 4).length;
    expect(c.settled).toBe(settled);
    expect(c.open).toHaveLength(all.length - settled);
    expect(c.open[0]).toEqual({ dimension: all[4].id, label: all[4].label, area: all[4].area, state: 'proposed' });
    expect(c.byArea.map((a) => a.area)).toEqual(DEFAULT_DIMENSIONS.areas.map((a) => a.id));
    expect(c.byArea.reduce((s, a) => s + a.total, 0)).toBe(65);
    expect(c.byArea.reduce((s, a) => s + a.settled, 0)).toBe(settled);
  });

  it('a decision missing from the snapshot is open; no snapshot means all open', () => {
    const c = completionOf({ dimensions: { 'vision.pitch': { area: 'vision', label: 'Pitch', state: 'confirmed' } } });
    expect(c.settled).toBe(1);
    expect(c.open).toHaveLength(64);
    expect(c.open.every((o) => o.state === 'open')).toBe(true);
    expect(completionOf(null)).toMatchObject({ total: 65, settled: 0 });
  });

  it('every decision settled: nothing open, every area complete', () => {
    const c = completionOf(snapWith(() => 'confirmed'));
    expect(c.open).toEqual([]);
    expect(c.byArea.every((a) => a.settled === a.total)).toBe(true);
  });

  it('isPastOnboarding: a phase past concept, or the fill run, says handed off', () => {
    expect(isPastOnboarding({ meta: { phase: 'concept' } })).toBe(false);
    expect(isPastOnboarding({ meta: {} })).toBe(false);
    expect(isPastOnboarding(null)).toBe(false);
    expect(isPastOnboarding({ meta: { phase: 'production' } })).toBe(true);
    expect(isPastOnboarding({ meta: { phase: 'concept' }, work: [{ title: HANDOFF_WORK_TITLE }] })).toBe(true);
  });
});

describe('handOff', () => {
  const workRows = (g: string) => getDb().prepare('SELECT * FROM gs_work WHERE game_id = ? AND title = ?').all(g, HANDOFF_WORK_TITLE) as { id: string; state: string; by: string }[];
  const historyCount = (g: string) => (getDb().prepare('SELECT count(*) AS c FROM gs_history WHERE game_id = ?').get(g) as { c: number }).c;

  it('first call: phase concept -> production, one planned fill run, one handoff request naming the recipe', () => {
    const g = freshGame();
    must(setMeta(g, { pitch: 'A fortress under siege.', phase: 'concept' }, { now: T0 }));
    const r = must(handOff(g, { now: T0 }));
    expect(r).toMatchObject({ floorPlanUrl: floorPlanUrl(g), phase: 'production' });
    expect(r.already).toBeUndefined();
    const snap = buildSnapshot(g);
    expect(snap?.meta.phase).toBe('production');
    const work = workRows(g);
    expect(work).toHaveLength(1);
    expect(work[0]).toMatchObject({ id: r.workId, state: 'planned', by: 'Claude Code' });
    const reqs = listRequests(g);
    expect(reqs).toHaveLength(1);
    expect(reqs[0].id).toBe(r.requestId);
    expect(reqs[0].direction).toContain(HANDOFF_RECIPE);
    expect(reqs[0].direction).toContain(r.workId as string);
  });

  it('second call writes nothing and answers already with the same refs', () => {
    const g = freshGame();
    must(setMeta(g, { pitch: 'p' }, { now: T0 }));
    const first = must(handOff(g, { now: T0 }));
    const before = historyCount(g);
    const again = must(handOff(g, { now: new Date('2026-12-19T11:00:00.000Z') }));
    expect(again).toEqual({ ...first, already: true });
    expect(historyCount(g)).toBe(before);
    expect(workRows(g)).toHaveLength(1);
    expect(listRequests(g, 'all')).toHaveLength(1);
  });

  it('keeps a phase past concept, and reuses a fill run the agent already logged', () => {
    const g = freshGame();
    must(setMeta(g, { pitch: 'p', phase: 'alpha' }, { now: T0 }));
    const w = must(logWork(g, { title: HANDOFF_WORK_TITLE, state: 'running' }, { now: T0 }));
    const r = must(handOff(g, { now: T0 }));
    expect(r.phase).toBe('alpha');
    expect(r.workId).toBe(w.id);
    expect(workRows(g)).toHaveLength(1);
    expect(buildSnapshot(g)?.meta.phase).toBe('alpha');
  });

  it('refuses a malformed game id', () => {
    expect(handOff('../x').ok).toBe(false);
  });
});

describe('POST /studio/handoff', () => {
  it('is human gated: without the page token it is refused and writes nothing', async () => {
    const before = (getDb().prepare(`SELECT count(*) AS c FROM studio_requests WHERE game_id = 'gtai' AND kind = 'handoff'`).get() as { c: number }).c;
    const r = await handoffPOST(new NextRequest('http://localhost/api/games/gtai/studio/handoff', {
      method: 'POST', headers: { 'Content-Type': 'application/json', [STATUS_GATE_HEADER]: 'forged' }, body: '{}',
    }), { params: Promise.resolve({ gameId: 'gtai' }) });
    expect(r.status).toBe(403);
    expect(((await r.json()) as { error: string }).error).toMatch(/Decision Studio/);
    const after = (getDb().prepare(`SELECT count(*) AS c FROM studio_requests WHERE game_id = 'gtai' AND kind = 'handoff'`).get() as { c: number }).c;
    expect(after).toBe(before);
  });
});

describe('the Studio links into the Floor Plan (/decide was deleted, 2026-12-21)', () => {
  it('the Floor Plan and the Hall come from the Floor Plan encoder, never /decide', () => {
    expect(floorPlanUrl('castra-clausa')).toBe('/layout?v=cockpit&g=castra-clausa');
    expect(hallUrl('castra-clausa')).toBe('/layout?v=cockpit&g=castra-clausa&at=hall');
    expect(hallUrl('castra-clausa', 'play.genre')).toBe('/layout?v=cockpit&g=castra-clausa&at=hall/decision:castra-clausa:play.genre');
    expect(hallUrl('rtai', 'look.art')).not.toContain('/decide');
  });
});
