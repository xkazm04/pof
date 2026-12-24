/**
 * Server-only: which copies to keep. Pruning runs only after a new good copy was added, so a database that can no
 * longer be copied never pushes a good copy out.
 *
 * Kept: the newest 3; the newest of each of the last 7 days that have one; the newest of each of 4 earlier weeks; the
 * newest 2 made before a restore and before a schema change; the one holding the most rows (an emptied database must
 * not age the full one away); and any name the caller holds on to.
 */
import path from 'node:path';
import { checkedRows, type Opener } from './check';
import { copiesDir, listCopies, removeInCopies } from './folder';
import type { CopyInfo } from './types';

const NEWEST = 3;
const DAYS = 7;
const WEEKS = 4;
const BEFORE = 2;

/** The Monday of the copy's week, as a date. */
function week(at: string): string {
  const d = new Date(at);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/** The names the rules keep, of `copies` given newest first. */
export function spread(copies: readonly CopyInfo[]): Set<string> {
  const keep = new Set<string>(copies.slice(0, NEWEST).map((c) => c.name));
  const days = new Map<string, CopyInfo>();
  for (const c of copies) if (!days.has(c.at.slice(0, 10))) days.set(c.at.slice(0, 10), c);
  const daily = [...days.values()].slice(0, DAYS);
  for (const c of daily) keep.add(c.name);
  const covered = new Set(daily.map((c) => week(c.at)));
  const weekly = new Map<string, CopyInfo>();
  for (const c of copies) if (!covered.has(week(c.at)) && !weekly.has(week(c.at))) weekly.set(week(c.at), c);
  for (const c of [...weekly.values()].slice(0, WEEKS)) keep.add(c.name);
  for (const reason of ['before-restore', 'before-migration'] as const) {
    for (const c of copies.filter((x) => x.reason === reason).slice(0, BEFORE)) keep.add(c.name);
  }
  return keep;
}

export function pruneCopies(dbPath: string, open: Opener, hold: readonly string[] = []): string[] {
  const copies = listCopies(dbPath);
  const keep = spread(copies);
  for (const name of hold) keep.add(name);
  if (copies.every((c) => keep.has(c.name))) return [];
  let fullest: { name: string; rows: number } | null = null;
  for (const c of copies) {
    const rows = checkedRows(path.join(copiesDir(dbPath), c.name), open);
    if (rows !== null && (!fullest || rows > fullest.rows)) fullest = { name: c.name, rows };
  }
  if (fullest) keep.add(fullest.name);
  return copies.filter((c) => !keep.has(c.name)).reverse().filter((c) => removeInCopies(dbPath, c.name)).map((c) => c.name);
}
