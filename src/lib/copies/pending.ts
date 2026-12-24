/** Server-only: the owner's request for a restore, and what came of the last one. Files of the copies folder. */
import { readJson, removeInCopies, writeJson } from './folder';
import type { PendingRestore, RestoreResult } from './types';

const PENDING = 'restore-pending.json';
const RESULT = 'restore-result.json';

export const readPending = (dbPath: string): PendingRestore | null => readJson<PendingRestore>(dbPath, PENDING);
export const writePending = (dbPath: string, p: PendingRestore): void => writeJson(dbPath, PENDING, p);
export const clearPending = (dbPath: string): void => { removeInCopies(dbPath, PENDING); };

export const readResult = (dbPath: string): RestoreResult | null => readJson<RestoreResult>(dbPath, RESULT);
export function writeResult(dbPath: string, ok: boolean, message: string): void {
  writeJson(dbPath, RESULT, { ok, message, at: new Date().toISOString() } satisfies RestoreResult);
}
