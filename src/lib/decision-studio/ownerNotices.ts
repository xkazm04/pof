/**
 * Server-only: what the owner did on a Studio question that asks the agent for no work - set it aside, took it up
 * again, saved marks or notes (`studio_notices`). The agent reads them in its inbox and settles them ("I read it").
 *
 * One pending notice per question. A newer change replaces the unread one under a NEW id and carries what it said, so
 * an agent settling what it read earlier can not settle what it has not seen. No page reads this table: a notice never
 * makes a question look like it waits for anyone.
 */
import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { readJsonCell } from '@/lib/db-utils';
import { logDamaged } from '@/lib/game-status/damaged';
import { getStudioDb, type NoticeRow } from './studioDb';

export const NOTICE_PREFIX = 'nt-';
const REPLACED = 'replaced by a newer change';
const NOTE_MAX = 2000;

const pendingOf = (db: Database.Database, explorationId: string) =>
  db.prepare(`SELECT * FROM studio_notices WHERE exploration_id = ? AND state = 'pending'`).get(explorationId) as NoticeRow | undefined;

/** Settle the unread notice of a question because something that says more now waits. Inside the caller's transaction. */
export function supersedeNotices(db: Database.Database, explorationId: string, at: string): void {
  db.prepare(`UPDATE studio_notices SET state = 'failed', settled_at = ?, note = ? WHERE exploration_id = ? AND state = 'pending'`)
    .run(at, REPLACED, explorationId);
}

/** Words of an unread pile, and the change they were said with: `parked`, `resumed`, or neither. */
export interface NoticeWords { note: string; with: string | null }

/** Stands where the owner's words were, so the agent asks rather than reads silence. */
const WORDS_NOT_READ: NoticeWords = { note: '(Poof: the words the owner sent here can not be read; ask the owner)', with: null };

/** A list of the notice. A damaged one is logged: the notice still tells the agent which question changed. */
function listOf<T>(row: NoticeRow, what: string, raw: string, otherwise: T[]): T[] {
  const list = readJsonCell(raw, true) as T[] | null;
  if (!list) logDamaged(row.game_id, `${what} of the notice`, row.id, raw);
  return list ?? otherwise;
}

export function noticeWords(row: NoticeRow | undefined): NoticeWords[] {
  return row?.words_json ? listOf(row, 'words', row.words_json, [WORDS_NOT_READ]) : [];
}

/** The options the notice is about. */
export const noticeOptions = (row: NoticeRow | undefined): string[] => (row ? listOf<string>(row, 'options', row.variant_ids, []) : []);

/** Queue one notice inside the caller's transaction, folding the unread one of the same question into it. */
export function queueNotice(
  db: Database.Database, gameId: string, explorationId: string, at: string,
  c: { change?: 'parked' | 'resumed'; variantIds: readonly string[]; note?: string },
): void {
  const old = pendingOf(db, explorationId);
  const ids = [...new Set([...noticeOptions(old), ...c.variantIds])];
  const change = c.change ?? old?.change ?? null;
  const words: NoticeWords[] = [...noticeWords(old), ...(c.note ? [{ note: c.note, with: change }] : [])];
  supersedeNotices(db, explorationId, at);
  db.prepare(`INSERT INTO studio_notices (id, game_id, exploration_id, change, variant_ids, since, words_json, created_at, state, settled_at, note)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', NULL, NULL)`)
    .run(`${NOTICE_PREFIX}${randomUUID().replace(/-/g, '').slice(0, 12)}`, gameId, explorationId, change, JSON.stringify(ids), old?.since ?? at, JSON.stringify(words), at);
}

/** Settle one notice. A settled one answers 409 and says why, so a replaced one sends the agent back to read. */
export function settleNotice(
  gameId: string, input: { id: string; state: 'done' | 'failed'; note?: string }, now: Date = new Date(),
): { ok: true } | { ok: false; error: string; status: 400 | 404 | 409 } {
  const note = input.note?.trim();
  if (note && note.length > NOTE_MAX) return { ok: false, error: `note is longer than ${NOTE_MAX} characters`, status: 400 };
  const db = getStudioDb();
  const row = db.prepare('SELECT * FROM studio_notices WHERE id = ? AND game_id = ?').get(input.id, gameId) as NoticeRow | undefined;
  if (!row) return { ok: false, error: `no item ${input.id} for ${gameId}`, status: 404 };
  if (row.state !== 'pending') {
    const why = row.note === REPLACED ? `${REPLACED}: read the inbox again` : `already settled: ${row.state}`;
    return { ok: false, error: `item ${input.id} is ${why}`, status: 409 };
  }
  db.prepare('UPDATE studio_notices SET state = ?, note = ?, settled_at = ? WHERE id = ?').run(input.state, note || null, now.toISOString(), input.id);
  return { ok: true };
}
