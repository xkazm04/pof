/**
 * Server-only: how a part of Poof gets the shared connection with its own tables in place. A part writes one function
 * that makes its tables and gives it to `tablesOf`; what comes back is the only door to them.
 *
 *     export const getStoryDb = tablesOf(ensureStoryTables);
 *
 * The tables are made on the first use, not at the start: a part whose tables cannot be made fails alone.
 */
import type Database from 'better-sqlite3';
import { copyBeforeChange } from '@/lib/copies/beforeChange';
import { getDb, openSqliteFile } from '@/lib/db';

/** `ensure` must be repeatable: it runs once for every connection, and again after a transaction it first ran in. */
export function tablesOf(ensure: (db: Database.Database) => void): () => Database.Database {
  let ready: Database.Database | null = null;
  return () => {
    const db = getDb();
    if (ready !== db) {
      ensure(db);
      // Tables made inside a transaction go with it when it is rolled back, so then they are looked at again.
      if (!db.inTransaction) ready = db;
    }
    return db;
  };
}

/** Call it before a step of an upgrade that changes rows somebody wrote, or their columns: it keeps a safe copy. */
export function beforeTableChange(db: Database.Database): void {
  if (!db.memory) copyBeforeChange(db, openSqliteFile);
}

const SAFE_SQL_IDENT = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

function assertSqlIdentifier(ident: string, kind: string): void {
  if (!SAFE_SQL_IDENT.test(ident)) {
    throw new Error(`Invalid SQL identifier for ${kind}: "${ident}"`);
  }
}

/**
 * Add the columns a table from an older version does not have yet (name → declaration). Another process
 * may be doing the same on this file, so the missing ones are looked up again under the write lock
 * before they are added. With nothing missing it takes no lock; a table with rows gets a safe copy first.
 */
export function addMissingColumns(db: Database.Database, table: string, columns: Record<string, string>): void {
  assertSqlIdentifier(table, 'table');
  const missing = () => {
    const have = new Set((db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name));
    return Object.entries(columns).filter(([name]) => !have.has(name));
  };
  if (missing().length === 0) return;
  if (db.prepare(`SELECT 1 FROM ${table} LIMIT 1`).get()) beforeTableChange(db);
  db.transaction(() => {
    for (const [name, declaration] of missing()) {
      assertSqlIdentifier(name, 'column');
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${declaration}`);
    }
  }).immediate();
}
