/**
 * Server-only (fs, SQLite): one merge at a time into a game's checkout, over every Poof on this computer.
 *
 * The lock is SQLite's own exclusive lock on a small file in the OS temp dir, one file per real checkout folder (two
 * game ids, a junction or another database can all name the same folder). The system drops the lock when the process
 * that holds it ends, so a holder is judged by its process and never by age, and nothing has to be deleted or taken over.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openSqliteFile } from '@/lib/db';
import { UI_TIMEOUTS } from '@/lib/constants';
import { ok, err, type Result } from '@/types/result';

export const mergeLockDir = () => path.join(os.tmpdir(), 'poof-merge-locks');

/** The lock file of a checkout, by the folder it really is. */
export function mergeLockFile(folder: string): string {
  let real = path.resolve(folder);
  try { real = fs.realpathSync.native(real); } catch { /* a folder that is gone fails at its first git call */ }
  if (process.platform === 'win32') real = real.toLowerCase();
  return path.join(mergeLockDir(), `${createHash('sha256').update(real).digest('hex').slice(0, 24)}.lock`);
}

/** The lock, or null when someone holds it. Throws when the lock file can not be used at all. */
function tryLock(file: string): (() => void) | null {
  const db = openSqliteFile(file, { timeout: 0 });
  try {
    db.exec('BEGIN EXCLUSIVE');
  } catch (e) {
    db.close();
    if ((e as { code?: string }).code?.startsWith('SQLITE_BUSY')) return null;
    throw e;
  }
  return () => db.close();
}

const pause = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve) => {
  const end = () => { clearTimeout(timer); signal?.removeEventListener('abort', end); resolve(); };
  const timer = setTimeout(end, ms);
  signal?.addEventListener('abort', end, { once: true });
});

export interface MergeLockWait {
  /** Aborted = stop waiting. */
  signal?: AbortSignal;
  /** Called once when the turn is not free, and again (`false`) when the wait is over. */
  onWait?: (waiting: boolean) => void;
}

/** Waits for the folder's turn. Returns the release, or null when the wait was aborted. */
export async function takeMergeLock(folder: string, { signal, onWait }: MergeLockWait = {}): Promise<Result<(() => void) | null, string>> {
  let waiting = false;
  try {
    const file = mergeLockFile(folder);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    while (!signal?.aborted) {
      const release = tryLock(file);
      if (release) return ok(release);
      if (!waiting) { waiting = true; onWait?.(true); }
      await pause(UI_TIMEOUTS.mergeLockPoll, signal);
    }
    return ok(null);
  } catch (e) {
    return err(e instanceof Error ? e.message : 'the lock could not be taken');
  } finally {
    if (waiting) onWait?.(false);
  }
}
