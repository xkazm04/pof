/**
 * Server-only: the ONE table a registered game owns in PoF's DB (WP-H1). It records only WHERE a game lives —
 * `registered_games(id, root, added_at, title)` (`title` is only the last one read, for a game that cannot be read); everything else about the game is read from its `pof.game.json` on every
 * resolve (the game's repo owns the truth, so a renamed title or a new engine version needs no PoF write).
 *
 * The accessor follows the `statusDb.ts` precedent: the shared `getDb()` connection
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
  /** The title last read from the manifest, so a game that cannot be read is still named. Null on a row never read since. */
  title?: string | null;
}

export function createRegisteredGamesTable(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS registered_games (
      id TEXT PRIMARY KEY,
      root TEXT NOT NULL,
      added_at TEXT NOT NULL,
      title TEXT
    );
  `);
  const columns = db.prepare('PRAGMA table_info(registered_games)').all() as { name: string }[];
  if (!columns.some((c) => c.name === 'title')) db.exec('ALTER TABLE registered_games ADD COLUMN title TEXT');
}

// Keyed on the live handle (the one-DDL-per-handle rule) so a swapped connection re-runs the DDL.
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
  return db.prepare('SELECT id, root, added_at, title FROM registered_games ORDER BY added_at, rowid').all() as RegisteredGameRow[];
}

export function registeredRowById(db: Database.Database, id: string): RegisteredGameRow | null {
  return (db.prepare('SELECT id, root, added_at, title FROM registered_games WHERE id = ?').get(id) as RegisteredGameRow | undefined) ?? null;
}

export function insertRegisteredRow(db: Database.Database, row: RegisteredGameRow): void {
  db.prepare('INSERT INTO registered_games (id, root, added_at, title) VALUES (?, ?, ?, ?)').run(row.id, row.root, row.added_at, row.title ?? null);
}

export function retitleRegisteredRow(db: Database.Database, id: string, title: string): void {
  db.prepare('UPDATE registered_games SET title = ? WHERE id = ?').run(title, id);
}

/** Point a game at another folder. The id and `added_at` never change. */
export function moveRegisteredRow(db: Database.Database, id: string, root: string, title: string): void {
  db.prepare('UPDATE registered_games SET root = ?, title = ? WHERE id = ?').run(root, title, id);
}
