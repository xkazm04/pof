/**
 * The canon keeps two records of its own as JSON: which shipped rules it has offered, and the row each
 * adopt replaced. A damaged one threw inside the set-up, so no rule could be read at all, and with it
 * every produce prompt failed. A rule the owner deleted must still not come back.
 */
import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pof-canon-damaged-'));
process.env.POF_DB_PATH = path.join(DIR, 'pof.db');
const { getDb } = await import('@/lib/db');
const { logger } = await import('@/lib/logger');
type Rules = typeof import('@/lib/project-rules-db');
/** The store as a process that has just started sees it. */
async function restarted(): Promise<Rules> {
  vi.resetModules();
  vi.doMock('@/lib/db', async (original) => ({ ...(await original<typeof import('@/lib/db')>()), getDb,
    getSetting: (k: string) => getDb().prepare('SELECT value FROM settings WHERE key = ?').pluck().get(k) ?? null,
    setSetting: (k: string, v: string) => { getDb().prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(k, v); } }));
  vi.doMock('@/lib/logger', () => ({ logger }));
  return import('@/lib/project-rules-db');
}
let logged: string[] = [];
beforeEach(() => {
  logged = [];
  vi.spyOn(logger, 'error').mockImplementation((...args: unknown[]) => { logged.push(args.map(String).join(' ')); });
});
afterAll(() => {
  vi.restoreAllMocks();
  getDb().close();
  fs.rmSync(DIR, { recursive: true, force: true });
});

it('a damaged list of offered rules is reported, and neither stops the canon nor brings a deleted rule back', async () => {
  const first = await restarted();
  const rules = first.listRules();
  const { CANON_PROFILES, DEFAULT_CANON_PROFILE } = await import('@/lib/catalog/canon/profiles');
  const profile = Object.values(CANON_PROFILES).find((p) => p.id !== DEFAULT_CANON_PROFILE && p.seed.length > 0)!;
  const deleted = profile.seed[0].id;
  first.deleteRule(deleted);
  const damaged = getDb().prepare("UPDATE settings SET value = '[\"a' WHERE key LIKE '%canon%.' || ? || '.ids'").run(profile.id);
  expect(damaged.changes).toBe(1);

  const after = (await restarted()).listRules();
  expect(after.map((r) => r.id).sort()).toEqual(rules.map((r) => r.id).filter((id) => id !== deleted).sort());
  expect(logged.some((m) => m.includes(profile.id))).toBe(true);
});

it('an adopt whose replaced row can not be read is listed, and its undo is refused, not guessed', async () => {
  const rules = await restarted();
  const id = rules.listRules()[0].id;
  getDb().prepare("INSERT INTO project_rules_adopted (id, prior, offered_before) VALUES (?, '{bad', 1)").run(id);
  expect(rules.canonDrift().adopted.map((a) => [a.id, a.priorBody])).toEqual([[id, null]]);
  expect(rules.undoAdopt([id])).toEqual({ done: [], skipped: [{ id, reason: expect.stringContaining('can not be read') }] });
  expect(rules.listRules().some((r) => r.id === id)).toBe(true);
});
