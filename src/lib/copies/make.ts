/**
 * Server-only: makes one copy of the database with SQLite's own tools, never a file copy of a live database. It is
 * written under a temporary name, checked, and only then given a copy's name; a copy that fails is removed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import type Database from 'better-sqlite3';
import { err, ok, type Result } from '@/types/result';
import { logger } from '@/lib/logger';
import { checkedRows, isDamage, sealCopy, type Opener } from './check';
import { copiesDir, copyName, ensureCopiesDir, listCopies, removeInCopies } from './folder';
import { pruneCopies } from './prune';
import type { CopyOutcome, CopyReason } from './types';

/** All pages in one step: a few milliseconds for a small database, and no restarts from writes in between. */
const PAGES_PER_STEP = 100_000;

export interface MakeOptions {
  dbPath: string;
  reason: CopyReason;
  open: Opener;
  /** Make a copy even when nothing changed since the last one. */
  force?: boolean;
  /** Names pruning must leave. */
  hold?: readonly string[];
  now?: () => Date;
}

let serial = 0;
const tempName = (): string => `.tmp-${process.pid}-${Date.now()}-${++serial}.db`;

const quoteName = (name: string): string => `"${name.replace(/"/g, '""')}"`;

/** Compare saved data independently of SQLite's page layout and write counters. */
function sameContents(temp: string, previous: string, open: Opener): boolean {
  let current: Database.Database | undefined;
  let prior: Database.Database | undefined;
  try {
    const options = { readonly: true, fileMustExist: true };
    current = open(temp, options);
    prior = open(previous, options);
    for (const pragma of ['user_version', 'application_id']) {
      if (current.pragma(pragma, { simple: true }) !== prior.pragma(pragma, { simple: true })) return false;
    }

    const schema = 'SELECT type, name, tbl_name, sql FROM sqlite_schema ORDER BY type, name';
    const objects = current.prepare(schema).all() as { type: string; name: string }[];
    if (!isDeepStrictEqual(objects, prior.prepare(schema).all())) return false;

    for (const { type, name } of objects) {
      if (type !== 'table') continue;
      const table = quoteName(name);
      const columns = current.prepare(`SELECT * FROM ${table}`).columns();
      // Compare text byte-for-byte, irrespective of the column's collation.
      const values = columns.map(({ name }) => {
        const column = quoteName(name);
        return `typeof(${column}), CASE WHEN typeof(${column}) = 'text' THEN CAST(${column} AS BLOB) ELSE ${column} END`;
      }).join(', ');
      const order = Array.from({ length: columns.length * 2 }, (_, index) => index + 1).join(', ');
      const sql = `SELECT ${values} FROM ${table} ORDER BY ${order}`;
      const older = prior.prepare(sql).safeIntegers().raw().iterate();
      try {
        for (const row of current.prepare(sql).safeIntegers().raw().iterate()) {
          if (!isDeepStrictEqual(row, older.next().value)) return false;
        }
        if (!older.next().done) return false;
      } finally {
        older.return?.();
      }
    }
    return true;
  } catch {
    // When equality cannot be established, keep the checked new copy.
    return false;
  } finally {
    current?.close();
    prior?.close();
  }
}

/** Check the temporary file and give it a copy's name, or throw with the reason. */
function publish(temp: string, opts: MakeOptions): CopyOutcome {
  const { dbPath, reason, open } = opts;
  const { rows } = sealCopy(temp, open);
  if (rows === 0) return { made: false, why: 'empty' };
  if (!opts.force) {
    const lastGood = listCopies(dbPath)
      .map(({ name }) => path.join(copiesDir(dbPath), name))
      .find((file) => checkedRows(file, open) !== null);
    if (lastGood && sameContents(temp, lastGood, open)) return { made: false, why: 'unchanged' };
  }
  let at = (opts.now ?? (() => new Date()))();
  while (fs.existsSync(path.join(copiesDir(dbPath), copyName(at, reason)))) at = new Date(at.getTime() + 1);
  const name = copyName(at, reason);
  fs.renameSync(temp, path.join(copiesDir(dbPath), name));
  try {
    pruneCopies(dbPath, open, [name, ...(opts.hold ?? [])]);
  } catch (e) {
    logger.warn(`[copies] old copies were not tidied: ${e instanceof Error ? e.message : String(e)}`);
  }
  return { made: true, copy: { name, at: at.toISOString(), reason, bytes: fs.statSync(path.join(copiesDir(dbPath), name)).size } };
}

const failure = (e: unknown): string =>
  isDamage(e) || (e instanceof Error && e.message.startsWith('the copy failed its check'))
    ? `the database is damaged, so no copy was made (${(e as Error).message})`
    : `no copy was made: ${e instanceof Error ? e.message : String(e)}`;

function discard(dbPath: string, temp: string): void {
  for (const suffix of ['', '-wal', '-shm', '-journal']) removeInCopies(dbPath, `${path.basename(temp)}${suffix}`);
}

/** Temporary files a stopped process left behind. */
function sweepTemps(dbPath: string): void {
  for (const name of fs.readdirSync(copiesDir(dbPath))) {
    const m = /^\.tmp-\d+-(\d+)-\d+\.db/.exec(name);
    if (m && Date.now() - Number(m[1]) > 3_600_000) removeInCopies(dbPath, name);
  }
}

let queue: Promise<unknown> = Promise.resolve();

/** One copy at a time, by SQLite's online backup on a connection of its own. */
export function makeCopy(opts: MakeOptions): Promise<Result<CopyOutcome, string>> {
  const run = queue.then(async (): Promise<Result<CopyOutcome, string>> => {
    if (!fs.existsSync(opts.dbPath)) return err('there is no database yet, so there is nothing to copy');
    let temp: string | null = null;
    let source: Database.Database | null = null;
    try {
      temp = path.join(ensureCopiesDir(opts.dbPath), tempName());
      sweepTemps(opts.dbPath);
      source = opts.open(opts.dbPath, { readonly: true, fileMustExist: true });
      await source.backup(temp, { progress: () => PAGES_PER_STEP });
      source.close();
      source = null;
      return ok(publish(temp, opts));
    } catch (e) {
      return err(failure(e));
    } finally {
      source?.close();
      if (temp) discard(opts.dbPath, temp);
    }
  });
  queue = run.catch(() => undefined);
  return run;
}

/**
 * The same, at once, for the moments that cannot wait for a backup: before a schema change and before a restore, both
 * inside the synchronous opening of the database. `VACUUM INTO` is SQLite's own consistent snapshot, journal included.
 */
export function makeCopyNow(source: Database.Database, opts: MakeOptions): Result<CopyOutcome, string> {
  let temp: string | null = null;
  try {
    temp = path.join(ensureCopiesDir(opts.dbPath), tempName());
    source.prepare('VACUUM INTO ?').run(temp);
    return ok(publish(temp, opts));
  } catch (e) {
    return err(failure(e));
  } finally {
    if (temp) discard(opts.dbPath, temp);
  }
}
