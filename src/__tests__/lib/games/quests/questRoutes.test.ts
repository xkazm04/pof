/**
 * `/api/games/[gameId]/quests` + `./sync` (spark gta-quest-loop, WP2): the GET ledger is derived from the
 * quest folders on every read and writes nothing; the sync mirrors each folder into the stored `contracts`
 * rows (entity `gtai-<id>`, profile gtai, one row per step with the server's own verdict, what a step held
 * before, and the quest's state). Non-GTAI games have no ledger.
 *
 * Containment: DB and games root are one throwaway temp folder. The guard verdict is injected.
 */
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { NextRequest } from 'next/server';
import type { QuestVerdict } from '@/lib/games/gtai-quest/types';

const ROOT = vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-contracts-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/pof.db`;
  process.env.POF_GAMES_ROOT = dir;
  delete process.env.POF_OPERATOR_TOKEN;
  return dir;
});
const inject = vi.hoisted(() => ({ verdict: null as QuestVerdict | null }));
vi.mock('@/lib/games/gtai-quest/assess', () => ({
  assessQuest: (subject: string) => inject.verdict ?? { subject, guards: [], blockedBy: [], blocked: false },
}));
vi.mock('@/lib/games/gtai-quest/loadContext', () => ({
  loadQuestContext: () => ({ economy: null, voiceBibles: new Set(), cast: new Set(), ledger: [], judge: null }),
  loadProposals: () => [{ pathId: 'claude-A', title: 'The Jam' }],
  loadLedger: () => [],
}));

import { GET } from '@/app/api/games/[gameId]/quests/route';
import { POST as SYNC } from '@/app/api/games/[gameId]/quests/sync/route';
import { getDb } from '@/lib/db';
import { questPackage, verdict, writeQuest } from './questFixture';

const ctx = (gameId: string) => ({ params: Promise.resolve({ gameId }) });
const url = (gameId: string, sub = '') => `http://localhost/api/games/${gameId}/quests${sub}`;
const get = async (gameId = 'gtai') => GET(new NextRequest(url(gameId)), ctx(gameId));
const sync = async (body?: unknown, gameId = 'gtai', headers: Record<string, string> = {}) =>
  SYNC(new NextRequest(url(gameId, '/sync'), { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body), headers }), ctx(gameId));

const TABLES = ['catalog_entities', 'pipeline_artifacts', 'pipeline_artifact_revisions', 'catalog_lifecycle'] as const;
type Row = Record<string, string | null>;
/** The mirror's rows in one table; a database no sync ever touched has none. */
const rowsOf = (table: (typeof TABLES)[number]): Row[] => {
  if (!getDb().prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table)) return [];
  return getDb().prepare(`SELECT * FROM ${table} WHERE catalog_id = 'contracts' ORDER BY rowid`).all() as Row[];
};
const stepRow = (step: string) => rowsOf('pipeline_artifacts').find((r) => r.entity_id === 'gtai-fax-jam' && r.step === step)!;

beforeEach(() => {
  fs.rmSync(path.join(ROOT, 'games'), { recursive: true, force: true });
  for (const t of TABLES) if (rowsOf(t).length) getDb().prepare(`DELETE FROM ${t}`).run();
  inject.verdict = null;
});
afterAll(() => {
  try { getDb().close(); } catch { /* already closed */ }
  fs.rmSync(ROOT, { recursive: true, force: true });
});

describe('GET /api/games/[gameId]/quests', () => {
  it('returns the ledger with each quest\'s verdict and step acceptance, and writes nothing', async () => {
    writeQuest(ROOT, 'fax-jam', { selftest: 'succeeded', frame: true });
    writeQuest(ROOT, 'red-tape', { judge: false, runId: null }); // one council run on disk: fax-jam's is inferable
    inject.verdict = verdict('x', { economy: 'red' });
    const res = await get();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.count).toBe(2);
    expect(body.data.blocked).toBe(2);
    const fax = body.data.quests.find((q: { questId: string }) => q.questId === 'fax-jam');
    expect(fax.entityId).toBe('gtai-fax-jam');
    expect(fax.verdict.blockedBy).toEqual(['economy']);
    expect(fax.steps.map((s: { label: string; acceptance: { status: string } }) => [s.label, s.acceptance.status])).toEqual([
      ['Council', 'pass'], ['Plan', 'pass'], ['Guards', 'fail'], ['Package', 'pass'], ['In-game', 'pass'],
    ]);
    for (const t of TABLES) expect(rowsOf(t)).toEqual([]);
  });

  it('is GTAI-only', async () => {
    expect((await get('pof')).status).toBe(404);
  });
});

describe('POST /api/games/[gameId]/quests/sync', () => {
  it('mirrors each quest into a gtai entity and persists every step with the server verdict', async () => {
    writeQuest(ROOT, 'fax-jam', { art: false });
    inject.verdict = verdict('fax-jam');
    const res = await sync();
    expect(res.status).toBe(200);
    const { data } = await res.json();
    expect(data.synced).toHaveLength(1);
    expect(data.synced[0].steps.map((s: { status: string }) => s.status)).toEqual(['pass', 'pass', 'pass', 'pending', 'deferred']);

    const [row, ...others] = rowsOf('catalog_entities');
    expect(others).toEqual([]);
    expect(row).toMatchObject({ entity_id: 'gtai-fax-jam', source: 'ingest' });
    const entity = JSON.parse(row.data!);
    expect(entity).toMatchObject({ id: 'gtai-fax-jam', catalogId: 'contracts', name: 'Quest fax-jam', categoryPath: ['act1'], tags: ['act1', 'building'], lifecycle: 'planned' });
    expect(entity.provenance).toMatchObject({ kind: 'authored', canonProfile: 'gtai', authoredVia: 'intake' });
    expect(entity.data.snapshot).toMatchObject({ schema: 'pof.contractSnapshot/1', questId: 'fax-jam' });

    const pkg = stepRow('Package');
    expect(pkg).toMatchObject({ status: 'pending', tier: 'L2', ue_assets: '[]' });
    expect(pkg.reason).toMatch(/clerk-7/);
    expect(JSON.parse(pkg.data!)).toMatchObject({ package: { source: 'quest-folder', questId: 'fax-jam' }, _provenance: { engine: 'Code' } });
    expect(stepRow('Plan').reason).toBeNull();
    expect(rowsOf('pipeline_artifacts').map((r) => r.step)).toEqual(['Council', 'Plan', 'Guards', 'Package', 'In-game']);
    expect(rowsOf('catalog_lifecycle')).toMatchObject([{ entity_id: 'gtai-fax-jam', lifecycle: 'scaffolded', last_test_result: null, last_verified_at: null }]);
  });

  it('a re-sync after the art lands moves the verdict; a single quest can be targeted', async () => {
    writeQuest(ROOT, 'fax-jam', { art: false });
    inject.verdict = verdict('fax-jam');
    await sync({ questId: 'fax-jam' });
    writeQuest(ROOT, 'fax-jam');
    await sync({ questId: 'fax-jam' });
    expect(stepRow('Package').status).toBe('pass');
  });

  it('keeps what a step held before a change, newest 20, and archives nothing when the folder is unchanged', async () => {
    writeQuest(ROOT, 'fax-jam');
    await sync();
    await sync();
    expect(rowsOf('pipeline_artifact_revisions')).toEqual([]);
    for (let i = 0; i < 22; i++) {
      writeQuest(ROOT, 'fax-jam', { pkg: questPackage('fax-jam', { logline: `version ${i}` }) });
      await sync();
    }
    const kept = rowsOf('pipeline_artifact_revisions');
    expect(new Set(kept.map((r) => r.step))).toEqual(new Set(['Plan']));
    expect(kept.map((r) => JSON.parse(r.data!).plan.logline)).toEqual(Array.from({ length: 20 }, (_, i) => `version ${i + 1}`));
    expect(JSON.parse(stepRow('Plan').data!).plan.logline).toBe('version 21');
  });

  it('a passed run of the game makes the quest verified, and a failed step takes that away', async () => {
    const state = () => rowsOf('catalog_lifecycle')[0];
    writeQuest(ROOT, 'fax-jam');
    await sync();
    expect(state()).toMatchObject({ lifecycle: 'wired', last_test_result: null });
    writeQuest(ROOT, 'fax-jam', { selftest: 'succeeded', frame: true });
    await sync();
    const first = state();
    expect(first).toMatchObject({ lifecycle: 'verified', last_test_result: 'pass' });
    getDb().prepare("UPDATE catalog_lifecycle SET last_verified_at = '2026-11-02T00:00:00.000Z'").run();
    await sync();
    expect(state().last_verified_at).toBe('2026-11-02T00:00:00.000Z');
    inject.verdict = verdict('fax-jam', { economy: 'red' });
    await sync();
    expect(state()).toMatchObject({ lifecycle: 'failed', last_test_result: 'pass', last_verified_at: null });
  });

  it('refuses a bad or unknown questId, a non-GTAI game, and a cross-origin caller', async () => {
    expect((await sync({ questId: '../x' })).status).toBe(400);
    expect((await sync({ questId: 'nope' })).status).toBe(404);
    expect((await sync(undefined, 'pof')).status).toBe(404);
    expect((await sync(undefined, 'gtai', { origin: 'http://evil.example' })).status).toBe(403);
  });

  it('reports a mirror entity whose folder is gone as an orphan, without deleting it', async () => {
    writeQuest(ROOT, 'fax-jam');
    await sync();
    fs.rmSync(path.join(ROOT, 'games/gtai/quests/fax-jam'), { recursive: true });
    const { data } = await (await sync()).json();
    expect(data.orphans).toEqual(['gtai-fax-jam']);
    expect(rowsOf('catalog_entities').map((r) => r.entity_id)).toEqual(['gtai-fax-jam']);
  });
});
