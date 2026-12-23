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
import type { ThoughtClick, ThoughtEvent, ThoughtWorker } from '@pof-std/contracts';
import { queueClick } from '@/lib/game-status/writes';

/** Queue one item for a `session` thought, inside the caller's transaction; a `poof` thought gets none. */
export function queueThought(
  db: Database.Database, row: { game_id: string; id: string; worker: ThoughtWorker }, at: string,
  event: ThoughtEvent, applied: string, note?: string,
): void {
  if (row.worker !== 'session') return;
  const pending = db.prepare(`SELECT id FROM gs_inbox WHERE game_id = ? AND state = 'pending' AND kind = 'thought'
    AND CASE WHEN json_valid(payload_json) THEN json_extract(payload_json, '$.thoughtId') END = ?`).all(row.game_id, row.id) as { id: string }[];
  const payload: ThoughtClick = { thoughtId: row.id, event, applied: applied.slice(0, 400), ...(note ? { note } : {}) };
  queueClick(db, row.game_id, at, { kind: 'thought', payload: { ...payload }, superseded: pending.map((p) => p.id) });
}
