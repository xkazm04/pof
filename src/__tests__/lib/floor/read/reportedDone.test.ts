/** Work reported done with no proof that stands is its own state, counted the same on the tile, in the room and on the page. */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const TMP = vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-reported-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/db/pof.db`;
  return dir;
});

import { countWords, stepsStatus } from '@/components/floor/l2/recordStatus';
import { meterParts } from '@/components/floor/plan/bars';
import { summarize } from '@/components/floor/plan/summary';
import { compileSearch, indexRoom } from '@/components/floor/rooms/model/catalog';
import { nextGap, tallies } from '@/components/floor/rooms/model/gap';
import { progressOf, progressWords, reportedRecords } from '@/components/floor/rooms/model/progress';
import { deriveView, initialView } from '@/components/floor/rooms/model/view';
import { figuresOf } from '@/components/floor/rooms/roomFacts';
import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import { buildL0 } from '@/lib/floor/read/l0';
import { buildL1 } from '@/lib/floor/read/l1';
import { buildL2Page } from '@/lib/floor/read/l2';
import { finished, isGap, reportedCount, rollupCoverage } from '@/lib/floor/states';
import { FloorL0Schema, FloorL1Schema, FloorL2Schema } from '@/lib/floor/types';
import type { PipelineItem } from '@/lib/floor/model/l2/pipeline';
import { setRecords } from '@/lib/game-status/records';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { setMeta } from '@/lib/game-status/writes';
import { registerGame } from '@/lib/games/registered/registeredGames';

const G = 'reed-marsh', ROOT = path.join(TMP, 'games', G);
const read = (): FloorGame => { const g = floorGame(G); if (!g.ok) throw new Error(g.error.error); return g.data; };
const tile = (id: string) => { const l0 = FloorL0Schema.parse(buildL0(read())); return summarize(l0.areas.find((a) => a.id === id)!, l0.images); };
const room = (id: string) => FloorL1Schema.parse(buildL1(read(), id));
const page = (key: string) => FloorL2Schema.parse(buildL2Page(read(), 'pipeline', key)).item as unknown as PipelineItem;
const done = { state: 'done' as const }, proven = { state: 'done' as const, proof: 'docs/reeds.md' };

beforeAll(() => {
  fs.mkdirSync(path.join(ROOT, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'docs', 'reeds.md'), 'x');
  fs.writeFileSync(path.join(ROOT, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id: G, title: 'Reed Marsh', engine: { kind: 'unity' } }));
  expect(registerGame(ROOT)).toMatchObject({ ok: true });
  expect(setMeta(G, { pitch: 'A marsh.' })).toMatchObject({ ok: true });
  expect(setRecords(G, {
    collection: 'reeds', label: 'Reeds', parts: ['Design', 'Prefab'], by: 'agent',
    records: [
      { id: 'a', name: 'All proven', parts: { Design: proven, Prefab: proven } },
      { id: 'b', name: 'Half said', parts: { Design: proven, Prefab: done } },
      { id: 'c', name: 'All said', parts: { Design: done, Prefab: { state: 'done', proof: 'docs/nothing.md' } } },
      { id: 'd', name: 'Open', parts: { Design: done, Prefab: { state: 'todo' } } },
    ],
  })).toMatchObject({ ok: true });
  expect(setRecords(G, { collection: 'frogs', label: 'Frogs', records: [{ id: 'f', name: 'Frog', state: 'done' }], by: 'agent' })).toMatchObject({ ok: true });
});
afterAll(() => { getStatusDb().close(); fs.rmSync(TMP, { recursive: true, force: true }); });

describe('the roll-up', () => {
  it('is Done only when all of it is proven, Reported done when any of it is a word only', () => {
    expect(rollupCoverage(['done', 'done'])).toBe('done');
    expect(rollupCoverage(['done', 'reported', 'n/a'])).toBe('reported');
    expect(rollupCoverage(['reported', 'missing'])).toBe('partial');
    expect(rollupCoverage(['reported', 'unknown'])).toBe('unknown');
    expect(finished(['done', 'partial'])).toBeUndefined();
    expect(isGap('reported')).toBe(false);
    expect([reportedCount(0), reportedCount(2)]).toEqual(['', '2 reported done']);
  });
});

describe('tile, room and page agree', () => {
  it('the tile counts it apart from done and from the gaps, in words and in its bar', () => {
    const s = tile('reeds');
    expect(s.sub).toBe('1 of 4 done \u00b7 2 reported done');
    expect(s.progress).toMatchObject({ done: 1, reported: 2, partial: 1, todo: 0 });
    expect(meterParts(s).filter((p) => p.n).map((p) => [p.k, p.n])).toEqual([['done', 1], ['reported', 2], ['progress', 1]]);
    expect(tile('frogs').sub).toBe('0 of 1 done \u00b7 1 reported done');
  });

  it('the room shows the same count in its figures, filters, sort and next gap', () => {
    const l1 = room('reeds'), idx = indexRoom(l1);
    expect(l1.rows.map((r) => r.coverage)).toEqual([
      { design: 'done', prefab: 'done' }, { design: 'done', prefab: 'reported' }, { design: 'reported', prefab: 'reported' }, { design: 'reported', prefab: 'missing' },
    ]);
    expect(reportedRecords(idx)).toBe(2);
    expect(figuresOf({ home: l1, shown: l1, idx, dialogue: null, voice: null, lines: false, sum: tile('reeds') }))
      .toEqual([{ n: '4', label: 'entries' }, { n: '1', label: 'incomplete' }, { n: '2', label: 'reported done' }]);
    expect(idx.gaps).toBe(1);
    expect(tallies(idx)[1]).toMatchObject({ done: 1, reported: 2, missing: 1 });
    expect(nextGap(idx)).toMatchObject({ state: 'missing', count: 1, first: { id: 'd' } });
    const view = deriveView(idx, { ...initialView(idx, l1.kindHint), show: 'all' });
    expect(view.counts).toEqual({ all: 4, gaps: 1, clear: 1, reported: 2, unknown: 0 });
    const found = (q: string) => idx.entries.filter((d) => compileSearch(q, idx.fs)(d) >= 0).map((d) => d.id);
    expect(found('reported')).toEqual(['b', 'c', 'd']);
    expect(found('complete')).toEqual(['a']);
    expect(found('incomplete')).toEqual(['d']);
    expect(deriveView(idx, { ...view && initialView(idx, l1.kindHint), show: 'all', order: '@prefab' }).visible.map((d) => d.id)).toEqual(['d', 'b', 'c', 'a']);
    expect(progressWords(progressOf(['done', 'reported', 'reported']), ' done')).toBe('1 of 3 done, 2 reported done');
  });

  it('the page rolls a record up the same way and keeps the sentence that names the missing proof', () => {
    expect([page('reeds.a').state, page('reeds.b').state, page('reeds.c').state, page('reeds.d').state]).toEqual(['done', 'reported', 'reported', 'partial']);
    const b = page('reeds.b');
    expect(b.steps.map((s) => s.state)).toEqual(['done', 'reported']);
    expect(b.steps[1]).toMatchObject({ reason: 'No proof is named.', reported: { proven: false, words: expect.stringMatching(/^Reported by agent on /) } });
    const head = stepsStatus(b.steps, b.state);
    expect(head).toMatchObject({ state: 'reported', done: 1, of: 2, reported: 1 });
    expect(head.next).toBeUndefined();
    expect(countWords(head)).toBe('1 of 2 steps done, 1 reported done');
    expect(page('frogs.f').state).toBe('reported');
    expect(room('frogs').rows[0]).toMatchObject({ coverage: { state: 'reported' }, detail: { state: 'Reported done by agent. No proof is named.' } });
  });
});
