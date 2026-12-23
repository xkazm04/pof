/**
 * A stored progress blob that no longer parses reads as empty. The save that follows used to write
 * that emptiness over the damaged text without a word, so what a person could still have recovered
 * by hand was gone two seconds after the app opened. The text is now kept first, and said out loud.
 */
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pof-progress-damaged-'));
process.env.POF_DB_PATH = path.join(DIR, 'pof.db');
const { getDb } = await import('@/lib/db');
const { logger } = await import('@/lib/logger');
const { saveProgress, markComplete, readProgress, progressRowId } = await import('@/lib/project-progress-db');

afterEach(() => vi.restoreAllMocks());
afterAll(() => {
  getDb().close();
  fs.rmSync(DIR, { recursive: true, force: true });
});

/** What the store kept of this record: the raw text, per column. */
function kept(projectId: string): { column_name: string; raw: string }[] {
  const table = getDb().prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'project_progress_damaged'").get();
  if (!table) return [];
  return getDb().prepare('SELECT column_name, raw FROM project_progress_damaged WHERE project_id = ? ORDER BY id')
    .all(projectId) as { column_name: string; raw: string }[];
}

const TRUNCATED = '{"arpg-combat":{"ac-1":true,"ac-2":tr';
function seedDamaged(projectPath: string): string {
  const id = progressRowId(projectPath);
  getDb().prepare('INSERT INTO project_progress (project_id, checklist_json, health_json) VALUES (?, ?, ?)')
    .run(id, TRUNCATED, '{"arpg-combat":{"score":3}}');
  return id;
}

describe('a damaged progress record', () => {
  it('is kept word for word before a save writes over it', () => {
    const error = vi.spyOn(logger, 'error').mockImplementation(() => {});
    const id = seedDamaged('C:/x/save');
    saveProgress('C:/x/save', { checklistProgress: { 'arpg-combat': { 'ac-9': true } } });

    expect(kept(id)).toEqual([{ column_name: 'checklist_json', raw: TRUNCATED }]);
    expect(error.mock.calls.map((c) => String(c[0])).some((m) => m.includes('checklist_json'))).toBe(true);
    expect(readProgress('C:/x/save').moduleHealth).toEqual({ 'arpg-combat': { score: 3 } });
  });

  it('is kept by the command-line mark as well, and only once', () => {
    vi.spyOn(logger, 'error').mockImplementation(() => {});
    const id = seedDamaged('C:/x/mark');
    markComplete('C:/x/mark', 'arpg-combat', 'ac-9', 1_000);
    markComplete('C:/x/mark', 'arpg-combat', 'ac-10', 2_000);
    expect(kept(id)).toHaveLength(1);
  });

  it('keeps nothing for a healthy record', () => {
    const id = progressRowId('C:/x/ok');
    saveProgress('C:/x/ok', { checklistProgress: { 'arpg-combat': { 'ac-1': true } } });
    saveProgress('C:/x/ok', { checklistProgress: { 'arpg-combat': { 'ac-2': true } } });
    expect(kept(id)).toEqual([]);
  });
});
