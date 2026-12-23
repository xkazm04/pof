/**
 * The dashboard's prompt scores need a count and the newest 20 outcomes per module. They read one row
 * per session ever recorded, prompt text pages included, from a table that only grows.
 */
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pof-quality-scores-'));
process.env.POF_DB_PATH = path.join(DIR, 'pof.db');
const { getDb } = await import('@/lib/db');
const { getAllPromptQualityScores, getPromptQualityScore } = await import('@/lib/session-analytics-db');

const MODULES = ['arpg-combat', 'animations', 'materials'] as const;
beforeAll(() => {
  const insert = getDb().prepare(`INSERT INTO session_analytics (module_id, session_key, prompt, prompt_preview, success, completed_at)
    VALUES (?, 'k', 'p', 'p', ?, ?)`);
  MODULES.forEach((m, k) => {
    for (let i = 0; i < 100; i++) insert.run(m, i % (k + 2) === 0 ? 1 : 0, new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString());
  });
});
afterAll(() => {
  getDb().close();
  fs.rmSync(DIR, { recursive: true, force: true });
});

it('reads a bounded number of rows per module, and scores each module as the single read does', () => {
  let rowsRead = 0;
  const statement = Object.getPrototypeOf(getDb().prepare('SELECT 1')) as Database.Statement;
  const all = statement.all;
  const spy = vi.spyOn(statement, 'all').mockImplementation(function (this: Database.Statement, ...args: unknown[]) {
    const rows = all.apply(this, args);
    rowsRead += rows.length;
    return rows;
  });
  const scores = getAllPromptQualityScores();
  spy.mockRestore();

  expect(rowsRead).toBeLessThanOrEqual(MODULES.length * 21);
  expect(scores).toHaveLength(MODULES.length);
  for (const s of scores) expect(s).toEqual(getPromptQualityScore(s.moduleId));
});

it('finds the newest outcomes in an index, without opening the rows that hold the prompts', () => {
  const plan = getDb().prepare('EXPLAIN QUERY PLAN SELECT success FROM session_analytics WHERE module_id = ? ORDER BY completed_at DESC LIMIT 20')
    .all('arpg-combat') as { detail: string }[];
  expect(plan.map((p) => p.detail).join('; ')).toContain('COVERING INDEX');
});
