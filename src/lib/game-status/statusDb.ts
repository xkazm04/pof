/**
 * Server-only: the project-status tables (the Floor Plan's data plane, `docs/architecture/project-status.md`).
 *
 * The accessor follows the `audio-db-conn.ts` / `registeredDb.ts` precedent: the shared `getDb()` connection
 * (`src/lib/db.ts` is the only place a connection is made, `db-containment.test.ts`) plus a one-time schema per
 * live handle. Every table is keyed by `game_id`; a game "has a status" once its `gs_meta` row exists.
 *
 * `gs_history` is append-only, and the database enforces it: two triggers abort any UPDATE or DELETE on it, so a
 * code path that tried would fail its whole transaction instead of rewriting the record.
 *
 * Upgrades run here, idempotently, on every fresh handle (each is a no-op once applied):
 *  - `gs_meta.launch_label` / `gs_meta.milestones_json` are added when `PRAGMA table_info` lacks them;
 *  - the eight-area rename (2026-12-17, `DIMENSION_RENAMES` / `RETIRED_DIMENSIONS`): decision rows move to the new
 *    id (a row already under the new id wins and the old one is deleted); problems, evidence and inbox items are
 *    rewritten to the current id (a retired id goes to its home). Rows for retired decisions stay in `gs_decisions`
 *    and are ignored. `gs_history` is never touched: the snapshot maps its ids on read.
 */
import type Database from 'better-sqlite3';
import { DIMENSION_RENAMES, RETIRED_DIMENSIONS } from '@pof-std/contracts';
import { getDb } from '@/lib/db';

export function ensureStatusTables(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS gs_meta (
      game_id TEXT PRIMARY KEY,
      pitch TEXT,
      genre TEXT,
      engine TEXT,
      phase TEXT,
      launch_at TEXT,
      onboarded_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS gs_decisions (
      game_id TEXT NOT NULL,
      dimension TEXT NOT NULL,
      state TEXT NOT NULL,
      answer TEXT,
      proposal TEXT,
      reason TEXT,
      source TEXT,
      decided_by TEXT,
      decided_at TEXT,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (game_id, dimension)
    );
    CREATE TABLE IF NOT EXISTS gs_problems (
      game_id TEXT NOT NULL,
      id TEXT NOT NULL,
      kind TEXT NOT NULL,
      dimension TEXT NOT NULL,
      severity TEXT NOT NULL,
      title TEXT NOT NULL,
      detail TEXT,
      cause TEXT,
      owner TEXT,
      action_json TEXT,
      opened_at TEXT NOT NULL,
      status TEXT NOT NULL,
      fixed_at TEXT,
      PRIMARY KEY (game_id, id)
    );
    CREATE TABLE IF NOT EXISTS gs_evidence (
      game_id TEXT NOT NULL,
      dimension TEXT NOT NULL,
      name TEXT NOT NULL,
      run_ref TEXT,
      checked TEXT,
      passed INTEGER NOT NULL,
      at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_gs_evidence_dim ON gs_evidence(game_id, dimension, at);
    CREATE TABLE IF NOT EXISTS gs_assets (
      game_id TEXT NOT NULL,
      id TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT,
      stage TEXT,
      licence TEXT,
      source TEXT,
      tool TEXT,
      model TEXT,
      path TEXT,
      PRIMARY KEY (game_id, id)
    );
    CREATE TABLE IF NOT EXISTS gs_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      game_id TEXT NOT NULL,
      at TEXT NOT NULL,
      who TEXT NOT NULL,
      kind TEXT NOT NULL,
      dimension TEXT,
      from_val TEXT,
      to_val TEXT,
      what TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_gs_history_game ON gs_history(game_id, id);
    CREATE TRIGGER IF NOT EXISTS gs_history_no_update BEFORE UPDATE ON gs_history
      BEGIN SELECT RAISE(ABORT, 'gs_history is append-only'); END;
    CREATE TRIGGER IF NOT EXISTS gs_history_no_delete BEFORE DELETE ON gs_history
      BEGIN SELECT RAISE(ABORT, 'gs_history is append-only'); END;
    CREATE TABLE IF NOT EXISTS gs_inbox (
      id TEXT PRIMARY KEY,
      game_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      kind TEXT NOT NULL,
      dimension TEXT,
      problem_id TEXT,
      payload_json TEXT NOT NULL,
      state TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      settled_at TEXT,
      settled_note TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_gs_inbox_game_state ON gs_inbox(game_id, state, created_at);
    CREATE TABLE IF NOT EXISTS gs_views (
      game_id TEXT NOT NULL,
      target TEXT NOT NULL,
      room_json TEXT,
      hall_json TEXT,
      by TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (game_id, target)
    );
    CREATE TABLE IF NOT EXISTS gs_production (
      game_id TEXT PRIMARY KEY,
      body_json TEXT NOT NULL,
      by TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS gs_work (
      game_id TEXT NOT NULL,
      id TEXT NOT NULL,
      title TEXT NOT NULL,
      by TEXT NOT NULL,
      state TEXT NOT NULL,
      room TEXT,
      note TEXT,
      started_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      ended_at TEXT,
      PRIMARY KEY (game_id, id)
    );
    CREATE INDEX IF NOT EXISTS idx_gs_work_game ON gs_work(game_id, updated_at);
  `);
  addMissingMetaColumns(db);
  migrateDimensionIds(db);
}

function addMissingMetaColumns(db: Database.Database): void {
  const cols = new Set((db.prepare('PRAGMA table_info(gs_meta)').all() as { name: string }[]).map((c) => c.name));
  if (!cols.has('launch_label')) db.exec('ALTER TABLE gs_meta ADD COLUMN launch_label TEXT');
  if (!cols.has('milestones_json')) db.exec('ALTER TABLE gs_meta ADD COLUMN milestones_json TEXT');
}

/** Old id -> current id, for every rename and every retired decision (a retired id goes to its home). */
const ID_MOVES: readonly (readonly [string, string])[] = [
  ...Object.entries(DIMENSION_RENAMES),
  ...Object.entries(RETIRED_DIMENSIONS),
];

/** The rename migration (module doc). One transaction; a second run finds nothing to move. */
function migrateDimensionIds(db: Database.Database): void {
  const olds = ID_MOVES.map(([o]) => o);
  const marks = olds.map(() => '?').join(', ');
  const pending = (db.prepare(`
    SELECT (SELECT count(*) FROM gs_decisions WHERE dimension IN (${Object.keys(DIMENSION_RENAMES).map(() => '?').join(', ')}))
         + (SELECT count(*) FROM gs_problems WHERE dimension IN (${marks}))
         + (SELECT count(*) FROM gs_evidence WHERE dimension IN (${marks}))
         + (SELECT count(*) FROM gs_inbox WHERE dimension IN (${marks})) AS n`)
    .get(...Object.keys(DIMENSION_RENAMES), ...olds, ...olds, ...olds) as { n: number }).n;
  if (pending === 0) return;
  db.transaction(() => {
    for (const [from, to] of Object.entries(DIMENSION_RENAMES)) {
      // A row already under the new id is the newer truth: keep it, drop the old one.
      db.prepare(`DELETE FROM gs_decisions WHERE dimension = ? AND game_id IN (SELECT game_id FROM gs_decisions WHERE dimension = ?)`).run(from, to);
      db.prepare('UPDATE gs_decisions SET dimension = ? WHERE dimension = ?').run(to, from);
    }
    for (const [from, to] of ID_MOVES) {
      for (const table of ['gs_problems', 'gs_evidence', 'gs_inbox']) {
        db.prepare(`UPDATE ${table} SET dimension = ? WHERE dimension = ?`).run(to, from);
      }
    }
  })();
}

// Keyed on the live handle (the audio-db-conn rule) so a swapped connection re-runs the DDL.
let readyDb: Database.Database | null = null;

/** The shared connection with the status tables in place. */
export function getStatusDb(): Database.Database {
  const db = getDb();
  if (readyDb !== db) {
    ensureStatusTables(db);
    readyDb = db;
  }
  return db;
}

/* ------------------------------------------------------------ row shapes (snake_case, as stored) */

export interface MetaRow {
  game_id: string; pitch: string | null; genre: string | null; engine: string | null; phase: string | null;
  launch_at: string | null; launch_label: string | null; milestones_json: string | null; onboarded_at: string; updated_at: string;
}
export interface DecisionRow {
  game_id: string; dimension: string; state: string; answer: string | null; proposal: string | null; reason: string | null;
  source: string | null; decided_by: string | null; decided_at: string | null; updated_at: string;
}
export interface ProblemRow {
  game_id: string; id: string; kind: string; dimension: string; severity: string; title: string; detail: string | null;
  cause: string | null; owner: string | null; action_json: string | null; opened_at: string; status: string; fixed_at: string | null;
}
export interface EvidenceRow {
  game_id: string; dimension: string; name: string; run_ref: string | null; checked: string | null; passed: number; at: string;
}
export interface AssetRow {
  game_id: string; id: string; name: string; category: string | null; stage: string | null; licence: string | null;
  source: string | null; tool: string | null; model: string | null; path: string | null;
}
export interface HistoryRow {
  id: number; game_id: string; at: string; who: string; kind: string; dimension: string | null;
  from_val: string | null; to_val: string | null; what: string;
}
export interface InboxRow {
  id: string; game_id: string; created_at: string; kind: string; dimension: string | null; problem_id: string | null;
  payload_json: string; state: string; expires_at: string; settled_at: string | null; settled_note: string | null;
}
export interface ProductionRow { game_id: string; body_json: string; by: string; updated_at: string }
export interface WorkRow {
  game_id: string; id: string; title: string; by: string; state: string; room: string | null; note: string | null;
  started_at: string; updated_at: string; ended_at: string | null;
}
export interface ViewRow {
  game_id: string; target: string; room_json: string | null; hall_json: string | null; by: string; updated_at: string;
}
