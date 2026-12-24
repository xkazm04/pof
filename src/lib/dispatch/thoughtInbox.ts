/**
 * Server-only: what a session thought's worker is told (`docs/architecture/dispatch.md`). The owner's own Claude Code
 * session is never started by Poof; it learns of a thought the way it learns of every click, through the inbox
 * (`gs_inbox`, kind `thought`), which `poof_inbox` and the hook deliver.
 *
 * One pending item per thought: a newer one supersedes it. Nothing is lost by that, because every item sends the
 * session to the same full brief, built from the thought as it is now. Items of different thoughts, and the owner's
 * other clicks, are never touched.
 */
import type Database from 'better-sqlite3';
import { ThoughtRecordsSchema, type ThoughtClick, type ThoughtEvent, type ThoughtWorker } from '@pof-std/contracts';
import { queueClick } from '@/lib/game-status/writes';
import { pendingThoughtItems } from '@/lib/dispatch/thoughtPending';
import { aboutRecords } from '@/lib/dispatch/recordOpen';
import { looseObject } from '@/lib/floor/door';

/** Queue one item for a `session` thought, inside the caller's transaction; a `poof` thought gets none. */
export function queueThought(
  db: Database.Database, row: { game_id: string; id: string; worker: ThoughtWorker; records_json?: string | null }, at: string,
  event: ThoughtEvent, applied: string, note?: string,
): void {
  if (row.worker !== 'session') return;
  // Every item carries the records: a newer one supersedes the unread one that named them.
  const records = ThoughtRecordsSchema.safeParse(looseObject(row.records_json ?? null)).data;
  const said = records ? `${applied.slice(0, 250)} (${aboutRecords(records.items.length, records.roomName)})` : applied;
  const payload: ThoughtClick = { thoughtId: row.id, event, applied: said.slice(0, 400), ...(note ? { note } : {}), ...(records ? { records } : {}) };
  queueClick(db, row.game_id, at, { kind: 'thought', payload: { ...payload }, superseded: pendingThoughtItems(db, row.game_id, row.id) });
}
