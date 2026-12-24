/**
 * Server-only: which Poof process runs a thought (`gs_thoughts.owner`), so a second Poof on the same database leaves a
 * live one alone. The council's way (`ownedElsewhere`, `@/lib/council/runner`): the process id, is it alive, and a
 * bounded age. A thought has no fixed longest duration, so the age is that of the owner's last beat: a process id the
 * system gave out again stops counting `thoughtOwnerStale` after the dead owner's last beat.
 */
import type Database from 'better-sqlite3';
import { UI_TIMEOUTS } from '@/lib/constants';
import { pidAlive } from '@/lib/council/slots';
import { addMissingColumns } from '@/lib/db-utils';
import { getStatusDb } from '@/lib/game-status/statusDb';

export interface Holder {
  pid: number;
  /** Epoch ms the owning process started. */
  since: number;
  /** The port it was started on, when it was told one. */
  port?: string;
  /** Epoch ms it last said it still runs the thought. */
  beat: number;
}

let ready: Database.Database | null = null;

function ownerDb(): Database.Database {
  const db = getStatusDb();
  if (ready !== db) {
    addMissingColumns(db, 'gs_thoughts', { owner: 'TEXT' });
    ready = db;
  }
  return db;
}

const mine = (now: number): string => JSON.stringify({
  pid: process.pid, since: Math.round(Date.now() - process.uptime() * 1000),
  ...(process.env.PORT ? { port: process.env.PORT } : {}), beat: now,
} satisfies Holder);

/** The other live Poof that runs this thought, or null. */
export function heldElsewhere(gameId: string, thoughtId: string, now = Date.now()): Holder | null {
  const row = ownerDb().prepare('SELECT owner FROM gs_thoughts WHERE game_id = ? AND id = ?').get(gameId, thoughtId) as { owner: string | null } | undefined;
  if (!row?.owner) return null;
  let h: Holder;
  try { h = JSON.parse(row.owner) as Holder; } catch { return null; }
  if (!Number.isInteger(h.pid) || h.pid === process.pid || !(now - h.beat < UI_TIMEOUTS.thoughtOwnerStale)) return null;
  return pidAlive(h.pid) ? h : null;
}

/** Take the thought for this process; the holder instead when another live Poof has it. Look and write are one step. */
export function claimThought(gameId: string, thoughtId: string, now = Date.now()): Holder | null {
  const db = ownerDb();
  return db.transaction(() => {
    const other = heldElsewhere(gameId, thoughtId, now);
    if (!other) db.prepare('UPDATE gs_thoughts SET owner = ? WHERE game_id = ? AND id = ?').run(mine(now), gameId, thoughtId);
    return other;
  }).immediate();
}

export function beatThought(gameId: string, thoughtId: string, now = Date.now()): void {
  ownerDb().prepare("UPDATE gs_thoughts SET owner = ? WHERE game_id = ? AND id = ? AND json_extract(owner, '$.pid') = ?")
    .run(mine(now), gameId, thoughtId, process.pid);
}

export function releaseThought(gameId: string, thoughtId: string): void {
  ownerDb().prepare("UPDATE gs_thoughts SET owner = NULL WHERE game_id = ? AND id = ? AND json_extract(owner, '$.pid') = ?")
    .run(gameId, thoughtId, process.pid);
}

/** What the owner is told at the second Poof. */
export function heldWords(h: Holder): string {
  const started = new Date(h.since).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return `another Poof on this computer is working this thought (process ${h.pid}${h.port ? `, port ${h.port}` : ''}, started ${started}). `
    + 'Stop or resume it there, or close that Poof first';
}
