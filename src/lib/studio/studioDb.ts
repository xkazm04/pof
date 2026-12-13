/**
 * Server-only accessor binding Studio persistence to the shared `getDb()` connection (the `audio-db-conn.ts`
 * precedent; `src/lib/db.ts` stays the only place a connection is opened). Spark game-cockpit Phase B, 2026-12-13.
 *
 * Tables (all append-or-update by id; no table is re-created per snapshot):
 *  - studio_threads   one row per (game_id, slug); `state` is the STORED state (`interrupted` is derived at read).
 *  - studio_messages  append-only transcript per thread (owner / assistant / system).
 *  - studio_cards     board cards; a removed card keeps its row with `removed_at` set (undo re-opens it).
 *  - studio_ops       append-only op log; `before_json`/`after_json` are the card's full state around the op,
 *                     captured BEFORE the effect (record-precedes-effect); `undone_at` marks an undone op.
 * Owners: threadStore.ts (threads, messages) and boardStore.ts (cards, ops). Nothing else writes these tables.
 */
import type Database from 'better-sqlite3';
import { getDb } from '@/lib/db';

let readyDb: Database.Database | null = null;

function createStudioTables(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS studio_threads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      game_id TEXT NOT NULL,
      slug TEXT NOT NULL,
      title TEXT NOT NULL,
      state TEXT NOT NULL,
      reason TEXT,
      branch TEXT NOT NULL,
      worktree TEXT,
      claude_session_id TEXT,
      execution_id TEXT,
      turn INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (game_id, slug)
    );
    CREATE TABLE IF NOT EXISTS studio_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      thread_id INTEGER NOT NULL REFERENCES studio_threads(id),
      role TEXT NOT NULL,
      text TEXT NOT NULL,
      turn INTEGER NOT NULL DEFAULT 0,
      at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_studio_messages_thread ON studio_messages(thread_id, id);
    CREATE TABLE IF NOT EXISTS studio_cards (
      id TEXT PRIMARY KEY,
      thread_id INTEGER NOT NULL REFERENCES studio_threads(id),
      view TEXT NOT NULL,
      params_json TEXT NOT NULL,
      title TEXT NOT NULL,
      caption TEXT,
      span INTEGER NOT NULL,
      ord INTEGER NOT NULL,
      pinned INTEGER NOT NULL DEFAULT 0,
      highlighted INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      removed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_studio_cards_thread ON studio_cards(thread_id, removed_at, ord);
    CREATE TABLE IF NOT EXISTS studio_ops (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      thread_id INTEGER NOT NULL REFERENCES studio_threads(id),
      kind TEXT NOT NULL,
      card_id TEXT,
      line TEXT NOT NULL,
      turn INTEGER NOT NULL,
      by TEXT NOT NULL,
      before_json TEXT,
      after_json TEXT,
      at TEXT NOT NULL,
      undone_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_studio_ops_thread ON studio_ops(thread_id, id);
  `);
}

export function getStudioDb(): Database.Database {
  const db = getDb();
  if (readyDb !== db) {
    createStudioTables(db);
    readyDb = db;
  }
  return db;
}
