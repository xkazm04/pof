/** Server-only: what the routes and the start hook do. Works when `getDb()` throws: it never calls it. */
import path from 'node:path';
import { openSqliteFile, holdRestoreForNextStart, resolveDbPath } from '@/lib/db';
import { err, ok, type Result } from '@/types/result';
import { checkedRows, healthOf } from './check';
import { copiesDir, deletionRefusal, listCopies } from './folder';
import { makeCopy } from './make';
import { clearPending, readPending, readResult, writePending } from './pending';
import type { CopiesStatus, CopyOutcome, CopyReason, PendingRestore } from './types';

export function copiesStatus(here: boolean, dbPath = resolveDbPath()): CopiesStatus {
  const copies = listCopies(dbPath);
  return {
    database: healthOf(dbPath, openSqliteFile),
    folder: copiesDir(dbPath),
    copies,
    lastGood: copies.find((c) => checkedRows(path.join(copiesDir(dbPath), c.name), openSqliteFile) !== null) ?? null,
    pending: readPending(dbPath),
    lastResult: readResult(dbPath),
    here,
  };
}

export function copyNow(reason: CopyReason = 'asked', dbPath = resolveDbPath()): Promise<Result<CopyOutcome, string>> {
  const pending = readPending(dbPath);
  return makeCopy({ dbPath, reason, open: openSqliteFile, hold: pending ? [pending.name] : [] });
}

/**
 * Record the owner's wish to restore `name`; the swap happens at the next start (`./apply`). A copy of what is there
 * now is made first when the database can still be copied.
 */
export async function requestRestore(name: unknown, dbPath = resolveDbPath()): Promise<Result<PendingRestore, string>> {
  const copy = listCopies(dbPath).find((c) => c.name === name);
  if (!copy) return err('there is no such copy');
  const refusal = deletionRefusal(copiesDir(dbPath));
  if (refusal) return err(`Nothing can be restored here: ${refusal} (${copiesDir(dbPath)})`);
  if (checkedRows(path.join(copiesDir(dbPath), copy.name), openSqliteFile) === null) return err('that copy does not pass its check, so it was not chosen');
  // A damaged database cannot be copied; its files are set aside at the restore either way.
  await makeCopy({ dbPath, reason: 'before-restore', open: openSqliteFile, hold: [copy.name] });
  holdRestoreForNextStart();
  const pending: PendingRestore = { name: copy.name, askedAt: new Date().toISOString() };
  writePending(dbPath, pending);
  return ok(pending);
}

export function cancelRestore(dbPath = resolveDbPath()): Result<null, string> {
  if (readPending(dbPath)?.switching) return err('the files are being swapped; start Poof again to finish');
  clearPending(dbPath);
  return ok(null);
}
