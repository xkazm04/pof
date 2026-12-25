/**
 * Server-only: does the restore the owner asked for, at the start of a process and before it opens the database
 * (`getDb`). The live files (database, -wal, -shm) are moved aside together, never deleted, and the copy takes their
 * place; if anything cannot be moved, everything moves back.
 *
 * A copy made before a device was removed still holds it as allowed, so every approval in the staged file ends first.
 * In a folder nothing may be deleted in, a waiting request is dropped and the database opens as it is; a swap already
 * cut off is finished there all the same.
 *
 * It returns quietly when the database may be opened, and throws only when it may not: a swap that was cut off and
 * cannot be put right, or another process swapping right now. Opening then would create an empty database.
 */
import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { logger } from '@/lib/logger';
import { UI_TIMEOUTS } from '@/lib/constants';
import { pidAlive } from '@/lib/council/slots';
import { checkedRows, healthOf, type Opener } from './check';
import { copiesDir, deletionRefusal, parseCopyName, removeInCopies } from './folder';
import { makeCopyNow } from './make';
import { clearMissing } from './missing';
import { clearPending, readPending, writePending, writeResult } from './pending';

const LOCK = 'restore.lock';
const STAGED = 'restoring.db';
const RELEASED = 'released';
const SUFFIXES = ['', '-wal', '-shm'];

/**
 * A lock counts while its process lives and it is young: a swap takes moments, and the system gives a dead process's id
 * to another program. One that cannot be deleted is written over instead.
 */
function takeLock(dbPath: string): void {
  const file = path.join(copiesDir(dbPath), LOCK);
  try {
    fs.writeFileSync(file, String(process.pid), { flag: 'wx' });
    return;
  } catch (e) {
    const held = fs.readFileSync(file, 'utf8');
    const owner = Number(held);
    const young = Date.now() - fs.statSync(file).mtimeMs < UI_TIMEOUTS.restoreLockStale;
    // An empty lock is one its owner is just writing.
    const theirs = young && held !== RELEASED && owner !== process.pid && (held === '' || pidAlive(owner));
    if (theirs) throw new Error(`Poof (process ${owner}) is restoring the database right now. Start this one again in a moment.`, { cause: e });
  }
  if (removeInCopies(dbPath, LOCK)) fs.writeFileSync(file, String(process.pid), { flag: 'wx' });
  else fs.writeFileSync(file, String(process.pid));
}

function dropLock(dbPath: string): void {
  if (!removeInCopies(dbPath, LOCK)) fs.writeFileSync(path.join(copiesDir(dbPath), LOCK), RELEASED);
}

/** A copy made before a device was removed holds it as allowed: end every approval in the file about to be restored. */
function endApprovals(file: string, open: Opener): boolean {
  const db = open(file, { fileMustExist: true });
  try {
    db.pragma('journal_mode = DELETE');
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'approved_devices'").get()) return false;
    return db.prepare('UPDATE approved_devices SET removed_at = ? WHERE removed_at IS NULL').run(Date.now()).changes > 0;
  } finally {
    db.close();
  }
}

/** Move back whatever is in `aside`, never over a file that is there. */
function moveBack(dbPath: string, aside: string): void {
  for (const suffix of SUFFIXES) {
    const from = path.join(aside, `${path.basename(dbPath)}${suffix}`);
    const to = `${dbPath}${suffix}`;
    if (fs.existsSync(from) && !fs.existsSync(to)) fs.renameSync(from, to);
  }
  try { fs.rmdirSync(aside); } catch { /* not empty or gone: it stays */ }
}

/** Windows refuses to rename a file SQLite has open; elsewhere the only sign of a holder is that it cannot be locked. */
function assertNotHeld(dbPath: string, open: Opener): void {
  if (process.platform === 'win32' || !fs.existsSync(dbPath) || healthOf(dbPath, open).state !== 'ok') return;
  const db = open(dbPath, { fileMustExist: true, timeout: 0 });
  try {
    db.pragma('locking_mode = EXCLUSIVE');
    db.exec('BEGIN EXCLUSIVE; COMMIT');
  } finally {
    db.close();
  }
}

/** A last copy of a database that is still whole, with what was written since the owner asked. */
function copyCurrent(dbPath: string, open: Opener, hold: string): void {
  if (healthOf(dbPath, open).state !== 'ok') return;
  let db: Database.Database | null = null;
  try {
    db = open(dbPath, { readonly: true, fileMustExist: true });
    const r = makeCopyNow(db, { dbPath, reason: 'before-restore', open, hold: [hold] });
    if (!r.ok) logger.warn(`[copies] before the restore: ${r.error}; the files are set aside all the same`);
  } finally {
    db?.close();
  }
}

export function applyPendingRestore(dbPath: string, open: Opener): void {
  const pending = readPending(dbPath);
  if (!pending) return;
  const refusal = deletionRefusal(copiesDir(dbPath));
  if (refusal && !pending.switching) {
    logger.warn(`[copies] the restore is not done: ${refusal}`);
    clearPending(dbPath);
    writeResult(dbPath, false, `Nothing was restored: Poof cannot tidy ${copiesDir(dbPath)} (${refusal}).`);
    return;
  }
  takeLock(dbPath);
  try {
    swap(dbPath, open);
  } finally {
    dropLock(dbPath);
  }
}

function swap(dbPath: string, open: Opener): void {
  const pending = readPending(dbPath);
  if (!pending) return;
  const staged = path.join(copiesDir(dbPath), STAGED);
  const done = (aside: string, devicesEnded?: boolean) => {
    const made = parseCopyName(pending.name)?.at;
    // This computer's own time, as the list of copies shows it.
    const at = made ? new Date(made).toLocaleString('en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : pending.name;
    writeResult(dbPath, true, `Restored the copy from ${at}. The files it replaced are kept in ${aside}.${devicesEnded ? ' Devices you had allowed must ask again.' : ''}`);
    clearPending(dbPath);
    clearMissing(dbPath);
    logger.info(`[copies] restored ${pending.name}; the replaced files are in ${aside}`);
  };
  if (pending.switching) {
    // The staged file is renamed into place last: gone with a database there means the swap was complete.
    if (!fs.existsSync(staged) && fs.existsSync(dbPath)) return done(pending.switching.aside, pending.switching.devicesEnded);
    moveBack(dbPath, pending.switching.aside);
    writePending(dbPath, { name: pending.name, askedAt: pending.askedAt });
  }
  const refuse = (why: string) => {
    for (const suffix of [...SUFFIXES, '-journal']) removeInCopies(dbPath, `${STAGED}${suffix}`);
    writeResult(dbPath, false, `Nothing was restored: ${why}`);
    clearPending(dbPath);
  };
  const source = path.join(copiesDir(dbPath), pending.name);
  if (!parseCopyName(pending.name) || checkedRows(source, open) === null) return refuse(`the copy ${pending.name} no longer passes its check.`);
  let devicesEnded = false;
  try {
    copyCurrent(dbPath, open, pending.name);
    fs.copyFileSync(source, staged);
    devicesEnded = endApprovals(staged, open);
    if (checkedRows(staged, open) === null) return refuse('the copy could not be written whole. Is the disk full?');
  } catch (e) {
    return refuse(`the copy could not be prepared (${(e as Error).message}).`);
  }
  const aside = path.join(path.dirname(path.resolve(dbPath)), 'set-aside', new Date().toISOString().replace(/[-:.]/g, ''));
  try {
    assertNotHeld(dbPath, open);
    fs.mkdirSync(aside, { recursive: true });
    writePending(dbPath, { name: pending.name, askedAt: pending.askedAt, switching: { aside, devicesEnded } });
    for (const suffix of SUFFIXES) {
      if (fs.existsSync(`${dbPath}${suffix}`)) fs.renameSync(`${dbPath}${suffix}`, path.join(aside, `${path.basename(dbPath)}${suffix}`));
    }
    fs.renameSync(staged, dbPath);
  } catch (e) {
    moveBack(dbPath, aside);
    // The request stays: the next start tries again, and the page can withdraw it.
    writePending(dbPath, { name: pending.name, askedAt: pending.askedAt });
    removeInCopies(dbPath, STAGED);
    writeResult(dbPath, false, 'Nothing was restored: another program holds the database, probably a second Poof. '
      + `Close every Poof and start it again. (${(e as NodeJS.ErrnoException).code ?? (e as Error).message})`);
    return;
  }
  done(aside, devicesEnded);
}
