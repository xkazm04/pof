// @vitest-environment jsdom
/** A room says what its tile says: every trouble of a game is named in the room it is about, by the server's own reads. */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const TMP = vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-troubles-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/db/pof.db`;
  return dir;
});

// One collection the store counts and can not list: the case no bad row can make by itself.
vi.mock('@/lib/game-status/records', async (orig) => {
  const real = await orig<typeof import('@/lib/game-status/records')>();
  return { ...real, listGameRecords: ((db, game, collection) => {
    if (collection === 'boats') return [];
    return real.listGameRecords(db, game, collection);
  }) as typeof real.listGameRecords };
});

import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import RoomPage from '@/components/floor/rooms/RoomPage';
import type { FloorSource } from '@/components/floor/data/floorSource';
import { placeBlockers } from '@/components/floor/plan/blockers';
import { failingChecks } from '@/components/floor/plan/broken';
import { roomPlan } from '@/components/floor/rooms/model/rail';
import { indexRoom } from '@/components/floor/rooms/model/catalog';
import { deriveView, initialView } from '@/components/floor/rooms/model/view';
import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import { buildHall } from '@/lib/floor/read/hall';
import { buildL0 } from '@/lib/floor/read/l0';
import { buildL1 } from '@/lib/floor/read/l1';
import { buildL2Index, buildL2Page } from '@/lib/floor/read/l2';
import { FloorHallSchema, FloorL0Schema, FloorL1Schema } from '@/lib/floor/types';
import { setRecords } from '@/lib/game-status/records';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { addEvidence, importAssets, openProblem, setMeta, writeDecision } from '@/lib/game-status/writes';
import { registerGame } from '@/lib/games/registered/registeredGames';

const G = 'salt-marsh', ROOT = path.join(TMP, 'games', G);
const ok = (r: { ok: boolean }) => expect(r).toMatchObject({ ok: true });
const read = (): FloorGame => { const g = floorGame(G); if (!g.ok) throw new Error(g.error.error); return g.data; };
const l0 = () => FloorL0Schema.parse(buildL0(read()));
const room = (id: string) => FloorL1Schema.parse(buildL1(read(), id));
const lost = async () => ({ ok: false as const, error: 'not read here' });
const source: FloorSource = {
  l0: async () => ({ ok: true, data: l0() }),
  l1: async (_g, r) => { const c = buildL1(read(), r); return { ok: true, data: c ? FloorL1Schema.parse(c) : null }; },
  l2Index: async () => ({ ok: true, data: buildL2Index(read()) }),
  l2: lost, lore: lost, story: lost, combat: lost,
  hall: async () => ({ ok: true, data: FloorHallSchema.parse(buildHall(read())) }),
  theme: async () => ({ ok: true, data: null }),
  mediaUrl: (_g, p) => p,
};

beforeAll(() => {
  fs.mkdirSync(path.join(ROOT, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'docs/tides.md'), 'x');
  fs.writeFileSync(path.join(ROOT, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id: G, title: 'Salt Marsh', engine: { kind: 'unity' } }));
  ok(registerGame(ROOT));
  ok(setMeta(G, { pitch: 'A marsh.' }));
  const done = { state: 'done' as const, proof: 'docs/tides.md' };
  ok(setRecords(G, {
    collection: 'tides', label: 'Tides', group: 'gameplay', parts: ['Design', 'In game'], by: 'agent',
    records: [...Array.from({ length: 24 }, (_, i) => ({ id: `t${i}`, name: `Tide ${i}`, ...(i === 6 ? { data: { nested: [{ mention: 'Near the caf\u00e9' }] } } : {}), parts: { Design: done } })), { id: 'neap', name: 'Neap tide' }],
  }));
  getStatusDb().prepare("UPDATE gs_records SET body_json = '[' WHERE game_id = ? AND id = 'neap'").run(G);
  ok(setRecords(G, { collection: 'boats', label: 'Boats', records: [{ id: 'skiff', name: 'Skiff' }, { id: 'ferry', name: 'Ferry' }], by: 'agent' }));
  ok(importAssets(G, [{ id: 'Assets/Art/gone.png', name: 'Lost one' }]));
  ok(writeDecision(G, { dimension: 'systems.save', action: 'propose', value: 'Three slots and an autosave.' }));
  ok(addEvidence(G, { dimension: 'systems.save', name: 'Load after quit', passed: false }));
  ok(openProblem(G, { id: 'p-save', kind: 'conflict', dimension: 'systems.save', severity: 'blocked', title: 'Saving drops the inventory', action: { who: 'you', what: 'Say what a save keeps', needsHuman: true, choices: [] } }));
  ok(openProblem(G, { id: 'p-input', kind: 'fps', dimension: 'play.input', severity: 'attention', title: 'The stick drifts' }));
});
afterAll(() => { getStatusDb().close(); fs.rmSync(TMP, { recursive: true, force: true }); });
afterEach(() => { cleanup(); window.localStorage.clear(); window.history.replaceState(null, '', '/'); });

async function open(id: string) {
  const view = render(<RoomPage source={source} gameId={G} room={id} onOpen={vi.fn()} onBack={vi.fn()} onRoom={vi.fn()} theme={null} />);
  await waitFor(() => expect(view.container.querySelector('[data-role="l1-mast"], [data-testid="room-empty"]')).not.toBeNull());
  return view.container;
}
const band = (c: HTMLElement) => c.querySelector<HTMLElement>('[data-role="l1-troubles"]');
/** The band's words, with its rest shown. */
function said(c: HTMLElement): string {
  const more = band(c)?.querySelector('button[aria-expanded="false"]');
  if (more) fireEvent.click(more);
  return band(c)?.textContent ?? '';
}
const times = (text: string, words: string) => text.split(words).length - 1;

describe('every trouble a tile names is named in its room', () => {
  it('walks every area of the game', async () => {
    const plan = l0(), rp = roomPlan(plan), placed = placeBlockers(plan, rp.sums);
    const seen = { damage: 0, fails: 0, problems: 0, alerts: 0, quiet: 0 };
    for (const sum of rp.sums) {
      const c = await open(sum.id), words = said(c);
      const damage = sum.area.damage, checks = failingChecks(sum), problems = placed.byRoom.get(sum.id) ?? [];
      if (damage) { seen.damage++; expect(words, sum.id).toContain(damage); }
      for (const name of checks.names) { seen.fails++; expect(words, sum.id).toContain(name); }
      for (const p of problems) { seen.problems++; expect(words, sum.id).toContain(p.title); if (p.asks) expect(words).toContain(p.name); }
      if (sum.area.metrics.some((m) => m.kind === 'alert')) { seen.alerts++; expect(words, sum.id).toContain('in neither folder'); }
      // What the band says is not said again under it.
      const body = (c.querySelector('[data-testid="floor-room"]')?.textContent ?? '').replace(words, '');
      if (damage) expect(times(body, damage), sum.id).toBe(0);
      if (!damage && !checks.count && !problems.length && !words) { seen.quiet++; expect(band(c)).toBeNull(); }
      cleanup();
    }
    expect(seen.damage).toBeGreaterThan(1);
    expect(seen.fails).toBeGreaterThan(0);
    expect(seen.problems).toBeGreaterThan(1);
    expect(seen.alerts).toBe(1);
    expect(seen.quiet).toBeGreaterThan(0);
  });

  it('a collection that can not be read says so, never zero records', async () => {
    const tile = l0().areas.find((a) => a.id === 'boats');
    expect(tile?.damage).toBe('Its 2 records could not be read. Nothing was deleted.');
    expect(room('boats').facts).toBeUndefined();
    const text = (await open('boats')).querySelector('[data-testid="floor-room"]')?.textContent ?? '';
    expect(times(text, 'Its 2 records could not be read. Nothing was deleted.')).toBe(1);
    expect(text).not.toMatch(/records\s*0\b|0\s*records|No matching|Build evidence/);
    expect(text).toContain('Not counted');
  });

  it('leads to the Hall, the decision and the check, and says which check on the decision card', async () => {
    const c = await open('saving');
    said(c);
    const hrefs = [...(band(c) as HTMLElement).querySelectorAll('a')].map((a) => decodeURIComponent(a.getAttribute('href') ?? ''));
    expect(hrefs.some((h) => h.includes('hall/operation:salt-marsh:gate:evidence-'))).toBe(true);
    expect(hrefs.some((h) => h.includes('hall/operation:salt-marsh:problem:p-save'))).toBe(true);
    expect(hrefs.some((h) => h.includes('hall/decision:salt-marsh:systems.save'))).toBe(true);
    expect(c.querySelector('[data-role="l1-decision"][data-key="systems.save"]')?.textContent).toContain('Check fails: Load after quit');
  });

  it('puts a damaged record first, marked, in the list a long library opens on, and links to it', async () => {
    const idx = indexRoom(room('tides')), d = deriveView(idx, initialView(idx, 'library'));
    expect([d.visible[0].id, d.visible[0].damaged, d.visible[0].unsure]).toEqual(['neap', true, false]);
    const c = await open('tides');
    const first = c.querySelector('[data-role="l1-table-row"]');
    expect(first?.getAttribute('data-damaged')).toBe('true');
    expect(first?.textContent).toContain('Can not be read');
    expect([...(band(c) as HTMLElement).querySelectorAll('a')].map((a) => a.textContent)).toContain('Open Neap tide');
  });
});

it('matches nested record text in the room search and announces the count', async () => {
  const c = await open('tides');
  const field = c.querySelector('input[type="search"]');
  expect(field).toBeTruthy();
  fireEvent.keyDown(window, { key: 'f' });
  expect(document.activeElement).toBe(field);
  fireEvent.change(field!, { target: { value: 'CAFE\u0301' } });
  expect(c.textContent).toContain('1 record matches');
  expect([...c.querySelectorAll('[data-role="l1-table-row"]')].map((row) => row.getAttribute('data-key'))).toHaveLength(1);
  expect(c.querySelector('[data-role="l1-table-row"]')?.textContent).toContain('Tide 6');
});

describe('is this record complete?', () => {
  it('tile, room figures, room filters and record page agree where a step was never reported for any record', async () => {
    const tile = l0().areas.find((a) => a.id === 'tides')?.metrics[0];
    expect(tile?.breakdown).toEqual({ partial: 24, unknown: 1 });
    const idx = indexRoom(room('tides'));
    expect(idx.measured).toEqual([true, false]);
    const counts = deriveView(idx, { ...initialView(idx, 'library'), show: 'all' }).counts;
    expect(counts).toEqual({ all: 25, gaps: 25, clear: 0, reported: 0, unknown: 0 });
    expect(idx.gaps).toBe(25);
    const page = buildL2Page(read(), 'pipeline', 'tides.t0');
    expect((page?.item as unknown as { state: string }).state).toBe('partial');
    // The unmeasured step is named once by the mast, not on every row.
    const c = await open('tides');
    expect(c.querySelectorAll('[data-role="l1-table-row"] [data-fname="In game"]')).toHaveLength(0);
  });
});
