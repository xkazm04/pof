/**
 * Server-only: makes one copy of the database with SQLite's own tools, never a file copy of a live database. It is
 * written under a temporary name, checked, and only then given a copy's name; a copy that fails is removed.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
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

const digest = (file: string): string => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

/** Check the temporary file and give it a copy's name, or throw with the reason. */
function publish(temp: string, opts: MakeOptions): CopyOutcome {
  const { dbPath, reason, open } = opts;
  const { rows } = sealCopy(temp, open);
  if (rows === 0) return { made: false, why: 'empty' };
  const newest = listCopies(dbPath)[0];
  if (!opts.force && newest) {
    const file = path.join(copiesDir(dbPath), newest.name);
    if (digest(file) === digest(temp) && checkedRows(file, open) !== null) return { made: false, why: 'unchanged' };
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
