/**
 * Server-only: what an inbox item that reached no one does to its thought. Both run inside the inbox's own transaction
 * (`writes.ts` `expireInbox` / `ackInbox`). Kept apart from `thoughtStore.ts`, which imports `writes.ts`.
 *
 *  - Expired unread, and no agent acted on the thought since it was queued: `interrupted`, so the owner can Resume.
 *  - Acked `failed`: `stuck` with the session's note.
 *
 * Only a thought that waits for the session moves (`running`, `applying`): a part in review is the owner's, and an
 * ended thought stays ended.
 */
import type Database from 'better-sqlite3';
import { looseObject } from '@/lib/floor/door';
import type { InboxRow, ThoughtRow } from '@/lib/game-status/statusDb';
import { boundedReason } from '@/lib/dispatch/apply';

function waitingThought(db: Database.Database, item: InboxRow): ThoughtRow | undefined {
  const id = looseObject(item.payload_json)?.thoughtId;
  if (typeof id !== 'string') return undefined;
  const row = db.prepare('SELECT * FROM gs_thoughts WHERE game_id = ? AND id = ?').get(item.game_id, id) as ThoughtRow | undefined;
  return row && row.worker === 'session' && (row.state === 'running' || row.state === 'applying') ? row : undefined;
}

function stop(db: Database.Database, row: ThoughtRow, at: string, state: 'stuck' | 'interrupted', reason: string, what: string): void {
  db.prepare('UPDATE gs_thoughts SET state = ?, reason = ?, updated_at = ? WHERE game_id = ? AND id = ?').run(state, reason, at, row.game_id, row.id);
  db.prepare(`UPDATE gs_work SET state = 'paused', note = ?, updated_at = ? WHERE game_id = ? AND id = ?`).run(reason, at, row.game_id, row.work_run_id);
  db.prepare(`INSERT INTO gs_history (game_id, at, who, kind, dimension, from_val, to_val, what)
    VALUES (?, ?, 'Poof', 'thought-part', NULL, ?, ?, ?)`).run(row.game_id, at, row.state, state, `${what}: ${row.title} (${reason})`);
}

/** The item expired: no session read it within `days`. */
export function thoughtNotRead(db: Database.Database, item: InboxRow, at: string, days: number): void {
  const row = waitingThought(db, item);
  // Anything that touched the thought after the item was queued (a part, a heartbeat) means someone is on it.
  if (!row || row.updated_at > item.created_at) return;
  stop(db, row, at, 'interrupted', `No session read it within ${days} days`, 'Thought interrupted, press Resume');
}

/** The session acked `failed`: it could not work what the item asked. */
export function thoughtNotWorked(db: Database.Database, item: InboxRow, at: string, note: string | undefined): void {
  const row = waitingThought(db, item);
  if (!row) return;
  stop(db, row, at, 'stuck', boundedReason('the session could not work it', note ?? ''), 'Thought stuck, it needs you');
  db.prepare(`UPDATE gs_thought_parts SET state = 'stuck', updated_at = ? WHERE game_id = ? AND thought_id = ? AND idx = ? AND state IN ('running', 'sent-back')`)
    .run(at, row.game_id, row.id, row.part_index);
}
