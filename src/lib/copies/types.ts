/** What `/api/copies` answers, shared with the page. No server code here. */

export type CopyReason = 'start' | 'daily' | 'asked' | 'before-migration' | 'before-restore';

export interface CopyInfo {
  /** The file's name in the copies folder. */
  name: string;
  /** ISO time the copy was made. */
  at: string;
  reason: CopyReason;
  bytes: number;
}

export interface DatabaseHealth {
  /** `damaged`: SQLite itself says the file is broken. `unreadable`: it could not be opened for another reason. */
  state: 'ok' | 'damaged' | 'missing' | 'unreadable';
  /** What SQLite said, when not `ok`. */
  said?: string;
  /** ISO time the database (or its journal) was last written. */
  lastWritten?: string;
}

/** A restore the owner asked for, which happens at the next start. */
export interface PendingRestore {
  name: string;
  askedAt: string;
  /** Set while the files are being swapped, so a start that was cut off can be put right. */
  switching?: { aside: string; devicesEnded?: boolean };
}

export interface RestoreResult {
  ok: boolean;
  at: string;
  /** Plain words for the owner. */
  message: string;
}

/** The database was not there although copies of it are kept (`./missing`). */
export interface MissingDatabase {
  /** ISO time Poof found it missing. */
  at: string;
  /** The newest copy that passed its check then, or null. */
  copy: CopyInfo | null;
}

export interface CopiesStatus {
  database: DatabaseHealth;
  folder: string;
  /** Newest first. */
  copies: CopyInfo[];
  /** The newest copy that passes its check now, or null. */
  lastGood: CopyInfo | null;
  pending: PendingRestore | null;
  /** Set until the owner restores a copy or chooses to start empty. */
  missing?: MissingDatabase | null;
  lastResult: RestoreResult | null;
  /** True when this request came from the computer Poof runs on: only then can a restore be asked for. */
  here: boolean;
}

export interface CopyOutcome {
  /** False when nothing had changed since the last good copy, or there is nothing to keep yet. */
  made: boolean;
  why?: 'unchanged' | 'empty';
  copy?: CopyInfo;
}
