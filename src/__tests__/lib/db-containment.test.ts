/**
 * The test suite must not be able to reach the operator's real database.
 *
 * `src/lib/db.ts` resolves `POF_DB_PATH || ~/.pof/pof.db`, and the override used to be
 * per-suite opt-in — so every suite that forgot it wrote into `~/.pof/pof.db`. That is not a
 * hypothetical: measured on the live DB on 2026-08-19, 344 of 817 `pipeline_artifacts` (42%),
 * 114 `judge_verdicts`, 255 `judge_verdict_history` and 383 `pipeline_artifact_revisions` rows
 * belonged to synthetic harness entities, the newest stamped by a `npm run validate` run.
 *
 * This file deliberately sets NO `vi.hoisted` override of its own. It is the proof that the
 * floor in `vitest.config.ts` (`test.env.POF_DB_PATH`, applied before a worker loads a single
 * module, so no import order can race it) is actually in force — remove that line and this
 * suite goes red instead of quietly writing to the operator's data.
 */
import { describe, it, expect } from 'vitest';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import Database from 'better-sqlite3';
import { getDb } from '@/lib/db';
import { createThought } from '@/lib/dispatch/thoughtStore';

const REAL_DB = path.join(os.homedir(), '.pof', 'pof.db');

/** Unique per run so a stale row from an earlier run can never make this pass by luck. */
const GAME = `test-containment-${process.pid}-${Date.now()}`;
const TABLES = ['gs_thoughts', 'gs_work', 'gs_history'];

/** Rows of the marker game in the REAL database, read-only. `null` = cannot look. */
function realDbRowsFor(gameId: string): number | null {
  if (!fs.existsSync(REAL_DB)) return null;
  let db: Database.Database | null = null;
  try {
    db = new Database(REAL_DB, { readonly: true, fileMustExist: true });
    let total = 0;
    for (const table of TABLES) {
      const exists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table);
      if (exists) total += (db.prepare(`SELECT count(*) AS c FROM ${table} WHERE game_id = ?`).get(gameId) as { c: number }).c;
    }
    return total;
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

describe('test DB containment', () => {
  it('resolves the app database to a throwaway file, never ~/.pof/pof.db', () => {
    expect(process.env.POF_DB_PATH, 'vitest.config.ts must set test.env.POF_DB_PATH').toBeTruthy();
    // `.name` is the file better-sqlite3 actually opened — the resolved truth, not the intent.
    const opened = path.resolve(getDb().name);
    expect(opened).not.toBe(path.resolve(REAL_DB));
    expect(opened.startsWith(path.resolve(os.tmpdir()))).toBe(true);
  });

  it('a write through a real store lands in the test DB and NOT in the real one', () => {
    expect(createThought(GAME, { kind: 'quest', text: 'containment probe' }).ok).toBe(true);
    // The write really happened, otherwise the assertion below would pass vacuously.
    expect(getDb().prepare('SELECT count(*) AS c FROM gs_thoughts WHERE game_id = ?').get(GAME)).toEqual({ c: 1 });
    const leaked = realDbRowsFor(GAME);
    // `null`: the real DB could not be read at all (none on this machine), so there is nothing to assert.
    if (leaked !== null) expect(leaked).toBe(0);
  });

  it('src/lib/db.ts is the ONLY place app code constructs a SQLite connection', () => {
    // The floor above only reaches code that goes through `getDb()`. A private
    // `new Database(...)` resolves its own path and walks straight past it — which is how
    // the whole audio stack leaked every fixture into ~/.pof/pof.db (see
    // audio-db-containment.test.ts). A new table goes through `getDb()` plus a schema guard
    // (`library-db-conn.ts`, `audio-db-conn.ts`), never a second connection.
    const root = path.resolve(__dirname, '..', '..');
    const sites: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const abs = path.join(dir, e.name);
        if (e.isDirectory()) {
          if (abs !== path.join(root, '__tests__')) walk(abs);
        } else if (/\.tsx?$/.test(e.name) && fs.readFileSync(abs, 'utf8').includes('new Database(')) {
          sites.push(path.relative(path.dirname(root), abs).split(path.sep).join('/'));
        }
      }
    };
    walk(root);
    expect(sites).toEqual(['src/lib/db.ts']);
  });
});
