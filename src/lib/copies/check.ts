/**
 * Server-only: asks SQLite whether a database file is whole. The opener is passed in: `src/lib/db.ts` is the only
 * place that constructs a connection.
 */
import fs from 'node:fs';
import type Database from 'better-sqlite3';
import type { DatabaseHealth } from './types';

export type Opener = (file: string, options?: Database.Options) => Database.Database;

/** SQLite's own codes for a broken file. Anything else (busy, no permission, a full disk) is not damage. */
export function isDamage(e: unknown): boolean {
  const code = (e as { code?: unknown } | null)?.code;
  return typeof code === 'string' && (code.startsWith('SQLITE_CORRUPT') || code === 'SQLITE_NOTADB');
}

const words = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** `ok`, or what is wrong, from a check of every page. */
function findings(db: Database.Database, pragma: 'quick_check' | 'integrity_check'): string {
  const rows = db.pragma(pragma) as Record<string, unknown>[];
  const said = rows.map((r) => String(Object.values(r)[0]));
  return said.length === 1 && said[0] === 'ok' ? 'ok' : said.slice(0, 3).join('; ') || 'the check answered nothing';
}

/** The state of the live database. Never writes to it, never throws. */
export function healthOf(file: string, open: Opener): DatabaseHealth {
  let lastWritten: string | undefined;
  try {
    let at = fs.statSync(file).mtimeMs;
    try { at = Math.max(at, fs.statSync(`${file}-wal`).mtimeMs); } catch { /* no journal */ }
    lastWritten = new Date(at).toISOString();
  } catch (e) {
    const missing = (e as NodeJS.ErrnoException).code === 'ENOENT';
    return missing ? { state: 'missing' } : { state: 'unreadable', said: words(e) };
  }
  let db: Database.Database | null = null;
  try {
    db = open(file, { readonly: true, fileMustExist: true });
    const said = findings(db, 'quick_check');
    return said === 'ok' ? { state: 'ok', lastWritten } : { state: 'damaged', said, lastWritten };
  } catch (e) {
    return { state: isDamage(e) ? 'damaged' : 'unreadable', said: words(e), lastWritten };
  } finally {
    db?.close();
  }
}

export function rowCount(db: Database.Database): number {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[];
  return tables.reduce((n, t) => n + (db.prepare(`SELECT COUNT(*) AS c FROM "${t.name.replace(/"/g, '""')}"`).get() as { c: number }).c, 0);
}

/** The rows of a copy that passes the full check, or null for one that does not. */
export function checkedRows(file: string, open: Opener): number | null {
  let db: Database.Database | null = null;
  try {
    db = open(file, { readonly: true, fileMustExist: true });
    return findings(db, 'integrity_check') === 'ok' ? rowCount(db) : null;
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

/** Turn a fresh copy into one self-contained file (no journal beside it), then check it in full. Throws on damage. */
export function sealCopy(file: string, open: Opener): { rows: number } {
  const db = open(file, { fileMustExist: true });
  try {
    db.pragma('journal_mode = DELETE');
    const said = findings(db, 'integrity_check');
    if (said !== 'ok') throw new Error(`the copy failed its check: ${said}`);
    return { rows: rowCount(db) };
  } finally {
    db.close();
  }
}
