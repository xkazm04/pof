import Database from 'better-sqlite3';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { logger } from '@/lib/logger';
import { startLogFile } from '@/lib/logFile';
import { watchReads } from '@/lib/db-changes';
import { applyPendingRestore } from '@/lib/copies/apply';
import { copyBeforeChange } from '@/lib/copies/beforeChange';
import { noteMissingDatabase } from '@/lib/copies/missing';
import { retireTables } from '@/lib/retired-tables';

// POF_DB_PATH overrides the SQLite location — used by the vitest containment floor, the
// Playwright e2e and the pof-mcp integration suite to run against a throwaway DB instead of
// the user's real ~/.pof/pof.db. Falls back to the default so normal runs are unchanged.
export function resolveDbPath(env: Readonly<Record<string, string | undefined>> = process.env): string {
  return env.POF_DB_PATH || path.join(os.homedir(), '.pof', 'pof.db');
}
const DB_PATH = resolveDbPath();
const DB_DIR = path.dirname(DB_PATH);
// Every server process imports this module at its start, so warnings and errors are kept from then on.
startLogFile(path.join(DB_DIR, 'logs', 'poof.log'));

// Raise it when adding a one-off step to `upgrade()`; the steps run once for each database, when its number is lower.
// Every module creates its own tables on first use, so nothing is created here.
// 7: the 16 tables of removed features are exported and dropped (`retired-tables.ts`).
const SCHEMA_VERSION = 7;

let db: Database.Database | null = null;

/** The only place a SQLite connection is constructed: the copies module opens its files through here too. */
export function openSqliteFile(file: string, options?: Database.Options): Database.Database {
  return new Database(file, options);
}

const restoreGate = globalThis as typeof globalThis & { __pofRestoreHeld?: boolean };

/** A process that has opened the database, or was just asked to restore, leaves the restore to the next start. */
export function holdRestoreForNextStart(): void {
  restoreGate.__pofRestoreHeld = true;
}

export function getDb(): Database.Database {
  if (db) return db;

  // Before the first open of this process (`@/lib/copies/apply`). It throws when opening would not be safe.
  if (!restoreGate.__pofRestoreHeld) {
    applyPendingRestore(DB_PATH, openSqliteFile);
    holdRestoreForNextStart();
  }

  if (!fs.existsSync(DB_DIR)) {
    fs.mkdirSync(DB_DIR, { recursive: true });
  }

  // A file that is gone where safe copies exist is made anew below, and that is written down first.
  noteMissingDatabase(DB_PATH, openSqliteFile);

  // Bootstrap into a LOCAL handle and publish the singleton only after EVERY
  // statement has succeeded. The connection used to be assigned first, so a throw
  // anywhere below cached a half-built connection: every later getDb() handed it
  // back and the app returned 500s ("no such table: X") at unrelated query sites for the
  // rest of the process. Nothing "retried next time" — the cache short-circuited
  // the retry. A failed bootstrap now closes the handle and leaves the singleton
  // null, so the next call re-attempts against the real state of the file.
  const conn = openSqliteFile(DB_PATH);
  try {
    bootstrap(conn);
  } catch (err) {
    try {
      conn.close();
    } catch {
      /* the handle is already unusable; the bootstrap error is the one that matters */
    }
    throw err;
  }

  watchReads(conn);
  db = conn;
  return db;
}

/**
 * Every statement the connection needs before it may be published as the shared
 * singleton. Takes the handle explicitly: it must NOT be reachable through the
 * module-level `db` until it has returned cleanly.
 */
function bootstrap(conn: Database.Database): void {
  // The pragma is a request: SQLite answers with the mode it actually applied and keeps
  // another one, silently, when WAL cannot be honoured (an in-memory store, some network
  // filesystems). Read the answer — a fallback changes reader/writer blocking and which
  // files make up the database, so it must be visible, not discovered at restore time.
  const journalMode = String(conn.pragma('journal_mode = WAL', { simple: true })).toLowerCase();
  if (journalMode !== 'wal') {
    logger.warn(`[db] journal_mode requested WAL but SQLite applied "${journalMode}" for ${DB_PATH}`);
  }
  // Every commit is on the disk before it is answered. This build of SQLite lowers that by itself for a file in WAL, and
  // then a power cut or a crash of the system loses the last answers the owner gave and saw saved; they are kept nowhere
  // else. It costs about half a millisecond a commit. The setting belongs to the connection, never to the file.
  conn.pragma('synchronous = FULL');
  // Enforce foreign keys for the whole shared connection (SQLite defaults them OFF, per
  // connection). Without this, declared `REFERENCES ... ON DELETE CASCADE` clauses are
  // decorative — deletes leak orphan child rows and inserts can reference nonexistent
  // parents — and whether they fire becomes non-deterministic based on which feature's
  // init happened to toggle the pragma first.
  conn.pragma('foreign_keys = ON');

  const isBehind = () => (conn.pragma('user_version', { simple: true }) as number) < SCHEMA_VERSION;
  if (!isBehind()) return;
  if (conn.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' LIMIT 1").get()) copyBeforeChange(conn, openSqliteFile);
  // Scripts and the command-line harness open this file too, so the upgrade holds the write lock from its first look
  // to the version stamp, and asks for the version again once it has the lock: whoever came second finds the work done.
  conn.transaction(() => { if (isBehind()) upgrade(conn); }).immediate();
}

/** The version is stamped only when every step is done; otherwise the next start tries again. */
function upgrade(conn: Database.Database): void {
  const retired = retireTables(conn, { dbPath: DB_PATH, open: openSqliteFile });
  if (!retired.ok) {
    logger.warn(`[db] tables of removed features stay for now: ${retired.error}`);
    return;
  }
  if (retired.data.file) logger.info(`[db] ${retired.data.rows} row(s) of removed features were saved in ${retired.data.file}, then their tables were dropped`);
  conn.pragma(`user_version = ${SCHEMA_VERSION}`);
}
