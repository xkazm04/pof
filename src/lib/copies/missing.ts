/**
 * Server-only: the database that is not there. On a new computer it is made and nothing is said. Where safe copies
 * exist, Poof has run before, so an empty file would look like everything was lost: that it was missing is written down
 * (`copies/missing.json`) before the new one is made, and the start page says it until the owner restores or chooses to
 * start empty. Nothing is deleted; a journal left without its database is set aside.
 */
import fs from 'node:fs';
import path from 'node:path';
import { logger } from '@/lib/logger';
import { checkedRows, type Opener } from './check';
import { copiesDir, listCopies, readJson, removeInCopies, writeJson } from './folder';
import type { MissingDatabase } from './types';

const FILE = 'missing.json';

export const readMissing = (dbPath: string): MissingDatabase | null => readJson<MissingDatabase>(dbPath, FILE);

export function clearMissing(dbPath: string): void {
  if (!removeInCopies(dbPath, FILE) && readMissing(dbPath)) writeJson(dbPath, FILE, null);
}

/** A journal of the lost file, out of the way of the new one, which would otherwise discard it. */
function setJournalAside(dbPath: string): void {
  const left = ['-wal', '-shm'].filter((s) => fs.existsSync(`${dbPath}${s}`));
  if (!left.length) return;
  const aside = path.join(path.dirname(path.resolve(dbPath)), 'set-aside', new Date().toISOString().replace(/[-:.]/g, ''));
  fs.mkdirSync(aside, { recursive: true });
  for (const s of left) fs.renameSync(`${dbPath}${s}`, path.join(aside, `${path.basename(dbPath)}${s}`));
}

/** Call before the database is opened. Does nothing when the file is there. Never throws. */
export function noteMissingDatabase(dbPath: string, open: Opener): void {
  if (fs.existsSync(dbPath)) return;
  try {
    const copies = listCopies(dbPath);
    if (!copies.length) return;
    setJournalAside(dbPath);
    const copy = copies.find((c) => checkedRows(path.join(copiesDir(dbPath), c.name), open) !== null) ?? null;
    writeJson(dbPath, FILE, { at: new Date().toISOString(), copy } satisfies MissingDatabase);
    logger.warn(`[copies] ${dbPath} was missing and an empty one was made; ${copy ? `the newest good copy is ${copy.name}` : 'no copy passes its check'}`);
  } catch (e) {
    logger.warn(`[copies] the missing database could not be noted: ${e instanceof Error ? e.message : String(e)}`);
  }
}
