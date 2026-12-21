// @vitest-environment node
/**
 * Lane L1-TABLE: a room's row and the record page it opens say the same.
 *  - every production step of a catalog row has the state its page gives it (seeded with passed, open, blocked-looking
 *    and out-of-pipeline work, so the grades differ from row to row);
 *  - a page that states one state states its row's roll-up (inventory pictures, act beats, zones, sounds);
 *  - an enemy's checks are the ones on its page;
 *  - no text a row shows is written for a programmer.
 */
import Database from 'better-sqlite3';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seededEntities } from '@/lib/catalog/seed';
import { getCatalogPipeline } from '@/lib/catalog/pipeline-registry';
import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import { internalWords } from '@/lib/floor/read/internalWords';
import { buildL1 } from '@/lib/floor/read/l1';
import { catalogsOf } from '@/lib/floor/read/l0/catalogAreas';
import { buildL2Index, buildL2Page } from '@/lib/floor/read/l2';
import { normalizeState, rollupCoverage } from '@/lib/floor/states';
import type { FloorL1 } from '@/lib/floor/types';
import { indexRoom } from '@/components/floor/rooms/model/catalog';
import { setProduction } from '@/lib/game-status/productionWrites';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { REGISTERED_GAME_SHAPE } from '@/lib/games/registry';
import { deleteArtifact, upsertArtifact } from '@/lib/pipeline-artifacts-db';

const T0 = new Date('2026-12-21T10:00:00.000Z');
/** Pages built per room: every row of a room is graded by the same function, so a sample is enough. */
const SAMPLE = 12;
/** What a row shows. The raw text, the code name and the ids are read under Sources and by the search only. */
const SHOWN = ['name', 'subtitle', 'description', 'type', 'subtype', 'role', 'archetype', 'class', 'kind', 'group'] as const;

const db = new Database(':memory:');
const must = (r: { ok: boolean; error?: string }) => { if (!r.ok) throw new Error(r.error); };

function catalogGame(id: string): FloorGame {
  const r = floorGame(id, { now: T0, root: null, snapshot: null });
  if (!r.ok) throw new Error(r.error.error);
  return r.data;
}

function ownGame(): FloorGame {
  const id = 'lanternfall';
  must(setProduction(id, {
    acts: [{ id: 'one', label: 'Act 1', beats: [{ label: 'The harbour', state: 'done' }, { label: 'The fog', state: 'partial' }, { label: 'The bell', state: 'todo' }] }],
    inventory: [{ id: 'props', room: 'art', kind: 'props', label: 'Props', items: [
      { name: 'Lantern', state: 'done' }, { name: 'Pike', state: 'partial' }, { name: 'Net', state: 'todo' }, { name: 'Lost picture', state: 'done', image: { path: 'art/not-there.png' } },
    ] }],
  }, { db, now: T0 }));
  return { id, def: { id, title: 'Lanternfall', engine: { kind: 'web', root: null }, ...REGISTERED_GAME_SHAPE }, root: null, snapshot: buildSnapshot(id, T0, { db }), db, now: T0, dataIds: [id] };
}

const states = (list: unknown): string[] => (Array.isArray(list) ? list.map((x: { state?: string }) => normalizeState(x.state)) : []);

/** Every disagreement between the rows of one room and their pages, in words. */
function disagreements(game: FloorGame, l1: FloorL1, links: Record<string, { kind: string; key: string }[]>): { compared: number; wrong: string[] } {
  const wrong: string[] = [];
  let compared = 0;
  const room = indexRoom(l1);
  for (const d of room.entries.filter((x) => links[x.id]).slice(0, SAMPLE)) {
    const { kind, key } = links[d.id][0];
    const item = buildL2Page(game, kind, key)?.item as { state?: string; steps?: unknown; production?: unknown } | undefined;
    if (!item) { wrong.push(`${l1.node}/${d.id}: no page`); continue; }
    const row = room.steps.map((f) => normalizeState(d.row.coverage[f.key]));
    const listed = kind === 'quest' ? item.production : item.steps;
    const page = states(listed).slice(0, row.length);
    if (row.length && page.length) {
      compared++;
      if (page.join() !== row.join()) wrong.push(`${l1.node}/${d.id} steps: row ${row.join()} page ${page.join()}`);
    } else if (!row.length && item.state) {
      compared++;
      // A quest's beat page states the scene; its recordings have a column and a strip of their own.
      const own = l1.node === 'quests' ? normalizeState(d.row.coverage.quest) : rollupCoverage(d.states.filter((_, i) => room.measured[i]).map((x) => normalizeState(x)));
      if (normalizeState(item.state) !== own) wrong.push(`${l1.node}/${d.id}: row ${own} page ${item.state}`);
    }
  }
  return { compared, wrong };
}

/** What this file wrote: the files of one worker share a database, so it is taken out again. */
const written: [string, string, string][] = [];
const put = (catalogId: string, entityId: string, step: string, status: 'pass' | 'pending') => {
  upsertArtifact({ catalogId, entityId, step, data: {}, ueAssets: [], status, reason: 'lane L1-TABLE test', updatedAt: T0.toISOString() });
  written.push([catalogId, entityId, step]);
};

beforeAll(() => {
  for (const c of catalogsOf(catalogGame('pof'))) {
    const steps = getCatalogPipeline(c.catalogId)?.steps ?? [];
    seededEntities(c.catalogId).slice(0, 3).forEach((e, n) => steps.forEach((s, i) => {
      if (n < 2 && (i + n) % 3 !== 2) put(c.catalogId, e.id, s.label, (i + n) % 3 === 0 ? 'pass' : 'pending');
      if (n === 2 && i === 0) put(c.catalogId, e.id, 'Side work', 'pass');
    }));
  }
});
afterAll(() => { for (const w of written) deleteArtifact(...w); db.close(); });

describe.each(['pof', 'gtai'])('%s: a row and its page', (id) => {
  const game = catalogGame(id);
  it('state the same for every production step', () => {
    const index = buildL2Index(game);
    let compared = 0;
    const wrong: string[] = [];
    for (const [node, links] of Object.entries(index)) {
      const l1 = buildL1(game, node);
      if (!l1?.rows.length) continue;
      const r = disagreements(game, l1, links);
      compared += r.compared;
      wrong.push(...r.wrong);
    }
    expect(wrong).toEqual([]);
    expect(compared).toBeGreaterThan(id === 'pof' ? 60 : 20);
  }, 60_000);

  it('show nothing written for a programmer', () => {
    const found: string[] = [];
    for (const c of catalogsOf(game)) {
      const l1 = buildL1(game, c.catalogId);
      for (const f of [...(l1?.facets ?? []).map((x) => x.source), l1?.source ?? '']) if (/GET \/|_artifacts|_verdicts/.test(f)) found.push(`${c.catalogId} source: ${f}`);
      for (const r of l1?.rows ?? []) {
        for (const k of SHOWN) { const v = r[k]; const w = typeof v === 'string' ? internalWords(v) : []; if (w.length) found.push(`${c.catalogId}/${r.id} ${k}: ${w.join(' ')}`); }
      }
    }
    expect(found).toEqual([]);
  }, 60_000);
});

describe('a game with its own records', () => {
  it('a picture that is gone, a beat and a prop read the same in the row and on the page', () => {
    const game = ownGame();
    const index = buildL2Index(game);
    const props = buildL1(game, 'props');
    const wrong = props ? disagreements(game, props, index.props ?? {}) : null;
    expect(wrong).toEqual({ compared: 4, wrong: [] });
    expect(props?.rows.map((r) => r.coverage.art)).toEqual(['done', 'partial', 'missing', 'partial']);
  });

  it('an enemy page lists the checks its row is rolled from', () => {
    const r = floorGame('rtai');
    const l1 = r.ok ? buildL1(r.data, 'enemies') : null;
    if (!r.ok || !l1) return; // the game's folder is not on this machine
    const room = indexRoom(l1);
    for (const d of room.entries.slice(0, SAMPLE)) {
      const item = buildL2Page(r.data, 'enemy', d.id)?.item as { checks?: { items?: unknown } | unknown[]; coverage?: { checks?: unknown } } | undefined;
      const page = states(Array.isArray(item?.checks) ? item.checks : item?.coverage?.checks);
      expect(page.sort()).toEqual(room.steps.map((f) => String(normalizeState(d.row.coverage[f.key]))).sort());
    }
  });
});
