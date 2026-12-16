/**
 * Server-only: the ONE table a registered game owns in PoF's DB (WP-H1). It records only WHERE a game lives —
 * `registered_games(id, root, added_at)`; everything else about the game is read from its `pof.game.json` on every
 * resolve (the game's repo owns the truth, so a renamed title or a new engine version needs no PoF write).
 *
 * The accessor follows the `audio-db-conn.ts` / `library-db-conn.ts` precedent: the shared `getDb()` connection
 * (`src/lib/db.ts` is the only place that constructs a connection) plus a one-time schema per live handle. The row functions take
 * the handle explicitly so they stay testable against any connection.
 */
import type Database from 'better-sqlite3';
import { getDb } from '@/lib/db';

export interface RegisteredGameRow {
  id: string;
  /** Absolute path of the game's own folder (the one holding `pof.game.json`), as registered. */
  root: string;
  /** ISO time of registration. */
  added_at: string;
}

export function createRegisteredGamesTable(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS registered_games (
      id TEXT PRIMARY KEY,
      root TEXT NOT NULL,
      added_at TEXT NOT NULL
    );
  `);
}

// Keyed on the live handle (the audio-db-conn rule) so a swapped connection re-runs the DDL.
let readyDb: Database.Database | null = null;

export function getRegisteredGamesDb(): Database.Database {
  const db = getDb();
  if (readyDb !== db) {
    createRegisteredGamesTable(db);
    readyDb = db;
  }
  return db;
}

/** Every registered row, oldest first (registration order is the listing order). */
export function listRegisteredRows(db: Database.Database): RegisteredGameRow[] {
  return db.prepare('SELECT id, root, added_at FROM registered_games ORDER BY added_at, rowid').all() as RegisteredGameRow[];
}

export function registeredRowById(db: Database.Database, id: string): RegisteredGameRow | null {
  return (db.prepare('SELECT id, root, added_at FROM registered_games WHERE id = ?').get(id) as RegisteredGameRow | undefined) ?? null;
}

export function insertRegisteredRow(db: Database.Database, row: RegisteredGameRow): void {
  db.prepare('INSERT INTO registered_games (id, root, added_at) VALUES (?, ?, ?)').run(row.id, row.root, row.added_at);
}
