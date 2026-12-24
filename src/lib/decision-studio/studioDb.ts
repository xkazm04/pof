/**
 * Server-only: the Decision Studio tables (`pof.studio/1`, wire types in `./types.ts`).
 *
 * The accessor follows the `game-status/statusDb.ts` precedent: the shared `getDb()` connection
 * (`src/lib/db.ts` is the only place a connection is made, `db-containment.test.ts`) plus a one-time schema per live
 * handle. The Studio shares that connection with the project status on purpose: a pick writes the decision's answer
 * through `recordOwnerAction` inside the same transaction that marks the variant picked.
 *
 * Tables:
 *  - `studio_explorations` - one per decision exploration; at most one `exploring` row per (game, dimension)
 *    (a partial unique index enforces it).
 *  - `studio_rounds` - rounds of an exploration, numbered 1, 2, ... (unique per exploration).
 *  - `studio_variants` - the variants of a round, labelled A, B, ...; `source_json` is stored always and hidden by the
 *    service while the round is blind and nothing is picked.
 *  - `studio_requests` - "more" asks the chat agent serves (no council preset).
 *  - `studio_council_runs` - internal: a council run started for a round that does not exist yet; `syncRounds` turns a
 *    finished run into that round.
 *  - `studio_notes` - the history of the owner's exploration-level notes (the latest is `studio_explorations.owner_note`).
 *  - `studio_notices` - what the owner did on a question that asks for no work: set aside, taken up again, saved
 *    marks (`./ownerNotices.ts`). The agent reads and settles them; no page shows them.
 * Later columns (`PRAGMA table_info` + `ALTER`): `studio_variants.recommended`, `studio_explorations.owner_note`,
 * `pick_inbox_id`, `opened_by` and `picked_ids_json` (`./kept.ts`).
 */
import type Database from 'better-sqlite3';
import { getDb } from '@/lib/db';
import { addMissingColumns } from '@/lib/db-utils';

export function ensureStudioTables(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS studio_explorations (
      id TEXT PRIMARY KEY,
      game_id TEXT NOT NULL,
      dimension TEXT NOT NULL,
      question TEXT NOT NULL,
      state TEXT NOT NULL,
      picked_variant_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_studio_explorations_game ON studio_explorations(game_id, created_at);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_studio_explorations_one_open
      ON studio_explorations(game_id, dimension) WHERE state = 'exploring';
    CREATE TABLE IF NOT EXISTS studio_rounds (
      id TEXT PRIMARY KEY,
      exploration_id TEXT NOT NULL,
      n INTEGER NOT NULL,
      direction TEXT NOT NULL,
      council_run_id TEXT,
      by TEXT NOT NULL,
      blind INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (exploration_id, n)
    );
    CREATE TABLE IF NOT EXISTS studio_variants (
      id TEXT PRIMARY KEY,
      round_id TEXT NOT NULL,
      position INTEGER NOT NULL,
      label TEXT NOT NULL,
      kind TEXT NOT NULL,
      summary TEXT NOT NULL,
      body TEXT,
      files_json TEXT,
      source_json TEXT,
      verdict TEXT NOT NULL,
      note TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_studio_variants_round ON studio_variants(round_id, position);
    CREATE TABLE IF NOT EXISTS studio_requests (
      id TEXT PRIMARY KEY,
      game_id TEXT NOT NULL,
      exploration_id TEXT NOT NULL,
      direction TEXT NOT NULL,
      kind TEXT,
      state TEXT NOT NULL,
      created_at TEXT NOT NULL,
      settled_at TEXT,
      note TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_studio_requests_game ON studio_requests(game_id, state, created_at);
    CREATE TABLE IF NOT EXISTS studio_council_runs (
      run_id TEXT PRIMARY KEY,
      game_id TEXT NOT NULL,
      exploration_id TEXT NOT NULL,
      round_id TEXT NOT NULL,
      direction TEXT NOT NULL,
      blind INTEGER NOT NULL,
      state TEXT NOT NULL,
      note TEXT,
      created_at TEXT NOT NULL,
      settled_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_studio_council_runs_game ON studio_council_runs(game_id, state);
    CREATE TABLE IF NOT EXISTS studio_notes (
      id TEXT PRIMARY KEY,
      game_id TEXT NOT NULL,
      exploration_id TEXT NOT NULL,
      note TEXT NOT NULL,
      with_kind TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_studio_notes_exploration ON studio_notes(exploration_id, created_at);
    CREATE TABLE IF NOT EXISTS studio_notices (
      id TEXT PRIMARY KEY,
      game_id TEXT NOT NULL,
      exploration_id TEXT NOT NULL,
      change TEXT,
      variant_ids TEXT NOT NULL,
      since TEXT NOT NULL,
      created_at TEXT NOT NULL,
      state TEXT NOT NULL,
      settled_at TEXT,
      note TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_studio_notices_game ON studio_notices(game_id, state, created_at);
  `);
  // Columns added after the first schema (pof.studio/1 stays: both are optional on the wire).
  addMissingColumns(db, 'studio_variants', { recommended: 'INTEGER NOT NULL DEFAULT 0' });
  addMissingColumns(db, 'studio_explorations', { owner_note: 'TEXT', pick_inbox_id: 'TEXT', opened_by: 'TEXT', picked_ids_json: 'TEXT' });
  addMissingColumns(db, 'studio_notices', { words_json: 'TEXT' });
}

// Keyed on the live handle so a swapped connection re-runs the DDL.
let readyDb: Database.Database | null = null;

export function getStudioDb(): Database.Database {
  const db = getDb();
  if (readyDb !== db) {
    ensureStudioTables(db);
    readyDb = db;
  }
  return db;
}

export interface ExplorationRow {
  id: string;
  game_id: string;
  dimension: string;
  question: string;
  state: string;
  picked_variant_id: string | null;
  /** Set only when the question ended with more than one option kept: all their ids (`./kept.ts`). */
  picked_ids_json?: string | null;
  created_at: string;
  updated_at: string;
  owner_note: string | null;
  /** The status inbox item the pick wrote: how the inbox read finds what was picked. */
  pick_inbox_id?: string | null;
  /** Who asked, as the agent named itself. */
  opened_by?: string | null;
}

export interface RoundRow {
  id: string;
  exploration_id: string;
  n: number;
  direction: string;
  council_run_id: string | null;
  by: string;
  blind: number;
  created_at: string;
}

export interface VariantRow {
  id: string;
  round_id: string;
  position: number;
  label: string;
  kind: string;
  summary: string;
  body: string | null;
  files_json: string | null;
  source_json: string | null;
  verdict: string;
  note: string | null;
  recommended: number;
}

/** One exploration-level owner note, as sent with a submit (`with_kind`: pick, override, more or note). */
export interface NoteRow {
  id: string;
  game_id: string;
  exploration_id: string;
  note: string;
  with_kind: string;
  created_at: string;
}

export interface RequestRow {
  id: string;
  game_id: string;
  exploration_id: string;
  direction: string;
  kind: string | null;
  state: string;
  created_at: string;
  settled_at: string | null;
  note: string | null;
}

export interface NoticeRow {
  id: string;
  game_id: string;
  exploration_id: string;
  /** `parked` or `resumed`; null when only marks or words changed. */
  change: string | null;
  variant_ids: string;
  /** When the first change of this unread pile was made: the owner's words from then on belong to it. */
  since: string;
  /** The owner's words of this unread pile, each with the change it was said with (`ownerNotices.ts`). */
  words_json?: string | null;
  created_at: string;
  state: string;
  settled_at: string | null;
  note: string | null;
}

export interface CouncilRunRow {
  run_id: string;
  game_id: string;
  exploration_id: string;
  round_id: string;
  direction: string;
  blind: number;
  state: string;
  note: string | null;
  created_at: string;
  settled_at: string | null;
}
