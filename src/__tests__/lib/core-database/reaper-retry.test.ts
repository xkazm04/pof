/**
 * The first look at the harness history marks the runs of a dead process as interrupted, once per
 * process. When that one attempt failed (a locked database), nothing said so and it was never tried again.
 */
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pof-reaper-retry-'));
process.env.POF_DB_PATH = path.join(DIR, 'pof.db');
const { getDb } = await import('@/lib/db');
const { logger } = await import('@/lib/logger');
const runs = await import('@/lib/harness-runs-db');

beforeAll(() => {
  expect(runs.reapStrandedRuns()).toBe(0); // creates the table without using up the attempt of the first look
  getDb().prepare(`INSERT INTO harness_runs (run_id, project_name, project_path, status, started_at)
    VALUES ('stranded', 'P', 'C:/p', 'running', '2026-01-01T00:00:00.000Z')`).run();
  getDb().exec("CREATE TRIGGER locked BEFORE UPDATE ON harness_runs BEGIN SELECT RAISE(ABORT, 'database is locked'); END");
});
afterAll(() => {
  vi.restoreAllMocks();
  getDb().close();
  fs.rmSync(DIR, { recursive: true, force: true });
});

it('a failed attempt is logged, and the next look at the history tries again', () => {
  const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
  expect(runs.listRuns().map((r) => r.status)).toEqual(['running']);
  expect(warn.mock.calls.map((c) => c.map(String).join(' ')).filter((m) => m.includes('database is locked'))).toHaveLength(1);

  getDb().exec('DROP TRIGGER locked');
  expect(runs.listRuns().map((r) => r.status)).toEqual(['interrupted']);
});
