/**
 * Server-only: the project-status tables (the Floor Plan's data plane, `docs/architecture/project-status.md`).
 *
 * The accessor follows the `registeredDb.ts` precedent: the shared `getDb()` connection
 * (`src/lib/db.ts` is the only place a connection is made, `db-containment.test.ts`) plus a one-time schema per
 * live handle. Every table is keyed by `game_id`; a game "has a status" once its `gs_meta` row exists.
 *
 * `gs_history` is append-only, and the database enforces it: two triggers abort any UPDATE or DELETE on it, so a
 * code path that tried would fail its whole transaction instead of rewriting the record.
 *
 * Floor Plan v2 (2026-12-21): `gs_floor_structure`, `gs_lore` and `gs_survey` hold one agent-written document per
 * game (`floorWrites.ts`: `setStructure`, `setLore`, `setSurvey`); `gs_assets.media_json` holds a media file's facts.
 * `gs_combat` points at the result files of a game's combat tests (`combat.ts`).
 *
 * Upgrades run here, idempotently, on every fresh handle (each is a no-op once applied):
 *  - `gs_assets.media_json` is added when missing (a media file's facts, registered through `importAssets`);
 *  - `gs_inbox.dismissed_at` is added when missing: the owner took a failed click off the list (the row keeps its state and reason);
 *  - `gs_meta.launch_label` / `gs_meta.milestones_json` and `gs_work.thought_id` are added when `PRAGMA table_info`
 *    lacks them (`gs_thoughts` / `gs_thought_parts` are the thoughts' tables, `docs/architecture/dispatch.md`);
 *  - the eight-area rename (2026-12-17, `DIMENSION_RENAMES` / `RETIRED_DIMENSIONS`): decision rows move to the new
 *    id (a row already under the new id wins and the old one is deleted); problems, evidence and inbox items are
 *    rewritten to the current id (a retired id goes to its home). Rows for retired decisions stay in `gs_decisions`
 *    and are ignored. `gs_history` is never touched: the snapshot maps its ids on read.
 */
import type Database from 'better-sqlite3';
import { DIMENSION_RENAMES, RETIRED_DIMENSIONS } from '@pof-std/contracts';
import { addMissingColumns, beforeTableChange, tablesOf } from '@/lib/db-tables';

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
    -- A test of a quest (questEvidence.ts). Its own table: no reader of decision checks can meet one.
    CREATE TABLE IF NOT EXISTS gs_quest_evidence (
      game_id TEXT NOT NULL, quest TEXT NOT NULL, name TEXT NOT NULL, run_ref TEXT, checked TEXT, passed INTEGER NOT NULL, at TEXT NOT NULL,
      file_path TEXT, file_home TEXT, file_size INTEGER, file_mtime INTEGER, file_hash TEXT, file_commit TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_gs_quest_evidence ON gs_quest_evidence(game_id, quest, at);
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
    CREATE TABLE IF NOT EXISTS gs_thoughts (
      game_id TEXT NOT NULL,
      id TEXT NOT NULL,
      kind TEXT NOT NULL,
      text TEXT NOT NULL,
      title TEXT NOT NULL,
      room TEXT NOT NULL,
      state TEXT NOT NULL,
      part_index INTEGER NOT NULL,
      reason TEXT,
      branch TEXT,
      work_run_id TEXT NOT NULL,
      fitting INTEGER NOT NULL,
      recipe_json TEXT,
      session_id TEXT,
      worktree TEXT,
      turns INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      ended_at TEXT,
      pid INTEGER,
      pid_started_at INTEGER,
      PRIMARY KEY (game_id, id)
    );
    CREATE INDEX IF NOT EXISTS idx_gs_thoughts_game ON gs_thoughts(game_id, updated_at);
    CREATE TABLE IF NOT EXISTS gs_thought_parts (
      game_id TEXT NOT NULL,
      thought_id TEXT NOT NULL,
      idx INTEGER NOT NULL,
      part_id TEXT NOT NULL,
      title TEXT NOT NULL,
      gate TEXT NOT NULL,
      state TEXT NOT NULL,
      items_json TEXT NOT NULL,
      note TEXT,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (game_id, thought_id, idx)
    );
    CREATE TABLE IF NOT EXISTS gs_floor_structure (
      game_id TEXT PRIMARY KEY,
      body_json TEXT NOT NULL,
      by TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS gs_task_reports (
      game_id TEXT NOT NULL, work_id TEXT NOT NULL, text TEXT NOT NULL,
      PRIMARY KEY (game_id, work_id)
    );
    CREATE TABLE IF NOT EXISTS gs_looked (
      game_id TEXT NOT NULL, node TEXT NOT NULL, at TEXT NOT NULL, by TEXT NOT NULL, note TEXT,
      PRIMARY KEY (game_id, node)
    );
    CREATE TABLE IF NOT EXISTS gs_net_times (
      game_id TEXT NOT NULL, node TEXT NOT NULL, at TEXT NOT NULL,
      PRIMARY KEY (game_id, node)
    );
    CREATE TABLE IF NOT EXISTS gs_lore (
      game_id TEXT PRIMARY KEY,
      body_json TEXT NOT NULL,
      by TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS gs_survey (
      game_id TEXT PRIMARY KEY,
      body_json TEXT NOT NULL,
      by TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS gs_rules (
      game_id TEXT NOT NULL,
      id TEXT NOT NULL,
      seq INTEGER NOT NULL,
      body_json TEXT NOT NULL,
      by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      removed_at TEXT,
      removed_why TEXT,
      PRIMARY KEY (game_id, id)
    );
    CREATE TABLE IF NOT EXISTS gs_series_rules (
      series_id TEXT NOT NULL,
      id TEXT NOT NULL,
      since TEXT NOT NULL,
      seq INTEGER NOT NULL,
      body_json TEXT NOT NULL,
      by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (series_id, id)
    );
    CREATE TABLE IF NOT EXISTS gs_rule_departures (
      game_id TEXT NOT NULL,
      series_id TEXT NOT NULL,
      rule_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      by TEXT NOT NULL,
      at TEXT NOT NULL,
      PRIMARY KEY (game_id, series_id, rule_id)
    );
    CREATE TABLE IF NOT EXISTS gs_collections (
      game_id TEXT NOT NULL,
      id TEXT NOT NULL,
      label TEXT NOT NULL,
      one TEXT,
      plan_group TEXT NOT NULL,
      about TEXT,
      parts_json TEXT NOT NULL,
      by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (game_id, id)
    );
    CREATE TABLE IF NOT EXISTS gs_combat (
      game_id TEXT NOT NULL,
      id TEXT NOT NULL,
      title TEXT NOT NULL,
      file TEXT NOT NULL,
      note TEXT,
      by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      removed_at TEXT,
      removed_why TEXT,
      PRIMARY KEY (game_id, id)
    );
    CREATE TABLE IF NOT EXISTS gs_records (
      game_id TEXT NOT NULL,
      collection TEXT NOT NULL,
      id TEXT NOT NULL,
      seq INTEGER NOT NULL,
      name TEXT NOT NULL,
      body_json TEXT NOT NULL,
      by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      removed_at TEXT,
      removed_why TEXT,
      PRIMARY KEY (game_id, collection, id)
    );
    CREATE INDEX IF NOT EXISTS idx_gs_records_order ON gs_records(game_id, collection, seq);
    CREATE TABLE IF NOT EXISTS gs_record_history (
      revision INTEGER PRIMARY KEY AUTOINCREMENT,
      game_id TEXT NOT NULL,
      collection TEXT NOT NULL,
      id TEXT NOT NULL,
      who TEXT NOT NULL,
      at TEXT NOT NULL,
      reason TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_gs_record_history_game ON gs_record_history(game_id, revision);
    CREATE INDEX IF NOT EXISTS idx_gs_record_history_record ON gs_record_history(game_id, collection, id, revision);
  `);
  addMissingMetaColumns(db);
  addMissingWorkColumns(db);
  addMissingAssetColumns(db);
  addMissingThoughtColumns(db);
  addMissingInboxColumns(db);
  addMissingPrintColumns(db);
  migrateDimensionIds(db);
}

function addMissingMetaColumns(db: Database.Database): void {
  addMissingColumns(db, 'gs_meta', { launch_label: 'TEXT', milestones_json: 'TEXT' });
}

/** `gs_work.thought_id` (spark floor-plan-dispatch, 2026-12-19): the owner's thought a run works, when it is one. */
function addMissingWorkColumns(db: Database.Database): void {
  addMissingColumns(db, 'gs_work', { thought_id: 'TEXT' });
}

/** `gs_assets.media_json` (Floor Plan v2, 2026-12-21): a media file's facts (`AssetMediaSchema`), measured at ingest. `home` (2026-12-23): whose file it is. */
function addMissingAssetColumns(db: Database.Database): void {
  addMissingColumns(db, 'gs_assets', { media_json: 'TEXT', home: 'TEXT' });
}

/**
 * `gs_thoughts.pid` + `pid_started_at` (2026-12-23): the live agent session's process, so a restart can stop it.
 * `worker` (2026-12-23): `session` (the owner's own) or `poof` (the hidden run, which every older row is).
 * `records_json`: the records the owner handed over (`ThoughtRecordsSchema`); null for a thought about none.
 * `owner`: the Poof process that runs it (`@/lib/dispatch/thoughtDbOwner`).
 */
function addMissingThoughtColumns(db: Database.Database): void {
  addMissingColumns(db, 'gs_thoughts', { pid: 'INTEGER', pid_started_at: 'INTEGER', worker: "TEXT NOT NULL DEFAULT 'poof'", records_json: 'TEXT', owner: 'TEXT' });
}

/** `gs_inbox.dismissed_at` (2026-12-23): when the owner dismissed a click the agent could not apply. */
function addMissingInboxColumns(db: Database.Database): void {
  addMissingColumns(db, 'gs_inbox', { dismissed_at: 'TEXT' });
}

/**
 * What the file a row names was when the row was written (`@/lib/floor/read/fingerprint`), and the game's commit then.
 * Every column is nullable: a row from before reads "not known", never "unchanged".
 */
const PRINT_COLUMNS = { file_size: 'INTEGER', file_mtime: 'INTEGER', file_hash: 'TEXT', file_commit: 'TEXT' };
function addMissingPrintColumns(db: Database.Database): void {
  // `answer` (2026-12-28): the answer that stood when the check was recorded; null reads "not known" too.
  addMissingColumns(db, 'gs_evidence', { answer: 'TEXT', file_path: 'TEXT', file_home: 'TEXT', ...PRINT_COLUMNS });
  addMissingColumns(db, 'gs_assets', { file_at: 'TEXT', ...PRINT_COLUMNS });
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
  beforeTableChange(db);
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
  }).immediate();
}

/** The shared connection with the status tables in place. */
export const getStatusDb = tablesOf(ensureStatusTables);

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
  /** The answer that stood when the check was recorded, `NO_ANSWER` (`./proof`) when none did; null on an older row. */
  answer?: string | null;
  /** The file `run_ref` named when the check was written, and what it was then. */
  file_path?: string | null; file_home?: 'game' | 'poof' | null;
  file_size?: number | null; file_mtime?: number | null; file_hash?: string | null; file_commit?: string | null;
}
export interface AssetRow {
  game_id: string; id: string; name: string; category: string | null; stage: string | null; licence: string | null;
  source: string | null; tool: string | null; model: string | null; path: string | null; media_json: string | null;
  /** `game`: the file is in the game's folder; `poof`: Poof's own copy or reference; null: not known (an old row, or in neither). */
  home: 'game' | 'poof' | null;
  /** What the file was when the asset was imported, and when that was. */
  file_at?: string | null; file_size?: number | null; file_mtime?: number | null; file_hash?: string | null; file_commit?: string | null;
}
export interface HistoryRow {
  id: number; game_id: string; at: string; who: string; kind: string; dimension: string | null;
  from_val: string | null; to_val: string | null; what: string;
}
export interface InboxRow {
  id: string; game_id: string; created_at: string; kind: string; dimension: string | null; problem_id: string | null;
  payload_json: string; state: string; expires_at: string; settled_at: string | null; settled_note: string | null; dismissed_at: string | null;
}
export interface CollectionRow {
  game_id: string; id: string; label: string; one: string | null; plan_group: string; about: string | null; parts_json: string;
  by: string; created_at: string; updated_at: string;
}
export interface RecordRow {
  game_id: string; collection: string; id: string; seq: number; name: string; body_json: string; by: string;
  created_at: string; updated_at: string; removed_at: string | null; removed_why: string | null;
}
export interface ProductionRow { game_id: string; body_json: string; by: string; updated_at: string }
export interface WorkRow {
  game_id: string; id: string; title: string; by: string; state: string; room: string | null; note: string | null;
  started_at: string; updated_at: string; ended_at: string | null; thought_id: string | null;
}
export interface ThoughtRow {
  game_id: string; id: string; kind: string; text: string; title: string; room: string; state: string; part_index: number;
  reason: string | null; branch: string | null; work_run_id: string; fitting: number; recipe_json: string | null;
  session_id: string | null; worktree: string | null; turns: number; created_at: string; updated_at: string; ended_at: string | null;
  pid: number | null; pid_started_at: number | null;
  worker: 'session' | 'poof';
  records_json: string | null;
}
export interface ThoughtPartRow {
  game_id: string; thought_id: string; idx: number; part_id: string; title: string; gate: string; state: string;
  items_json: string; note: string | null; updated_at: string;
}
/** One JSON document per game: `gs_floor_structure` (`setStructure`), `gs_lore` (`setLore`), `gs_survey` (`setSurvey`). */
export interface FloorDocRow { game_id: string; body_json: string; by: string; updated_at: string }
export interface ViewRow {
  game_id: string; target: string; room_json: string | null; hall_json: string | null; by: string; updated_at: string;
}
