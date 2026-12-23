/**
 * Stores that add a column to their own table had the same gap the bootstrap had: they looked, and then
 * altered, with nothing to stop a second process from altering in between.
 */
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pof-add-columns-'));
let n = 0;
afterEach(() => vi.restoreAllMocks());
afterAll(() => fs.rmSync(DIR, { recursive: true, force: true }));

/** Set the store up, take `column` away again, and let a rival add it just before the store does. */
async function raced(table: string, column: string, open: () => Promise<() => unknown>) {
  const file = path.join(DIR, `${n++}.db`);
  process.env.POF_DB_PATH = file;
  vi.resetModules();
  (await open())();
  const { getDb } = await import('@/lib/db');
  for (const t of getDb().prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = ?").all(table) as { name: string }[]) {
    getDb().exec(`DROP TRIGGER ${t.name}`);
  }
  getDb().exec(`ALTER TABLE ${table} DROP COLUMN ${column}`);
  getDb().close();

  vi.resetModules();
  const read = await open();
  let rival = 'never ran';
  const realExec = Database.prototype.exec;
  vi.spyOn(Database.prototype, 'exec').mockImplementation(function (this: Database.Database, sql: string) {
    if (rival === 'never ran' && sql.includes(`ALTER TABLE ${table} ADD COLUMN ${column}`)) {
      const other = new Database(file, { timeout: 0 });
      try { realExec.call(other, sql); rival = 'altered first'; } catch (e) { rival = (e as { code: string }).code; } finally { other.close(); }
    }
    return realExec.call(this, sql);
  });
  expect(read).not.toThrow();
  expect(rival).toBe('SQLITE_BUSY');
  vi.restoreAllMocks();
  (await import('@/lib/db')).getDb().close();
}

describe('a column that two processes add at the same moment', () => {
  it('run spend', () => raced('cli_spend', 'status', async () => {
    const m = await import('@/lib/cli-spend-db'); return () => m.getRecentSpend();
  }));
  it('harness runs', () => raced('harness_runs', 'gapped_areas', async () => {
    const m = await import('@/lib/harness-runs-db'); return () => m.listRuns();
  }));
  it('produced artifacts', () => raced('pipeline_artifacts', 'content_hash', async () => {
    const m = await import('@/lib/pipeline-artifacts-db'); return () => m.listArtifacts('x');
  }));
  it('playtest findings', () => raced('game_director_findings', 'repro_build_id', async () => {
    const m = await import('@/lib/game-director-db'); return () => m.listSessions();
  }));
  it('generated sounds', () => raced('audio_assets', 'favorite', async () => {
    const { getDb } = await import('@/lib/db');
    const m = await import('@/lib/audio-asset-db');
    return () => m.createAudioAssetDb(getDb());
  }));
  it('council outputs', () => raced('council_outputs', 'log', async () => {
    const m = await import('@/lib/council/councilDb'); return () => m.getCouncilDb();
  }));
  it('judge verdicts', () => raced('judge_verdicts', 'content_hash', async () => {
    const m = await import('@/lib/status/judge-verdicts-db'); return () => m.listVerdicts('x');
  }));
  it('game status', () => raced('gs_meta', 'launch_label', async () => {
    const m = await import('@/lib/game-status/statusDb'); return () => m.getStatusDb();
  }));
  it('story graphs', () => raced('story_graphs', 'unknown_kinds', async () => {
    const m = await import('@/lib/story/story-db-conn'); return () => m.getStoryDb();
  }));

  it('no store adds a column by hand: the shared helper looks again under the write lock', () => {
    // db.ts is the bootstrap: it upgrades the whole file under one lock of its own.
    const own = new Set(['db.ts', 'db-utils.ts']);
    const byHand = fs.globSync('**/*.ts', { cwd: 'src/lib' })
      .filter((f) => !own.has(f) && /ALTER TABLE .+ ADD COLUMN/.test(fs.readFileSync(path.join('src/lib', f), 'utf8').replace(/^\s*(\*|\/\/).*$/gm, '')));
    expect(byHand).toEqual([]);
  });
});
