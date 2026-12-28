/**
 * Server-only: whether a session thought's last message is still waiting to be read. Kept light so a server reader
 * (the Hall) can ask the same question `resumeSessionThought` answers with.
 */
import type Database from 'better-sqlite3';
import type { ThoughtRow } from '@/lib/game-status/statusDb';

/** The pending inbox items of one thought (one at most, unless a row was written by hand). */
export function pendingThoughtItems(db: Database.Database, gameId: string, thoughtId: string): string[] {
  const rows = db.prepare(`SELECT id FROM gs_inbox WHERE game_id = ? AND state = 'pending' AND kind = 'thought'
    AND CASE WHEN json_valid(payload_json) THEN json_extract(payload_json, '$.thoughtId') END = ?`).all(gameId, thoughtId) as { id: string }[];
  return rows.map((r) => r.id);
}

/**
 * True while nobody has read the last message: it is pending, and nothing has touched the thought since it was queued. A
 * part or a heartbeat says that a session is on it, also when it forgot the ack (`thoughtUnread.ts` has the same rule).
 */
export function waitsUnread(db: Database.Database, row: Pick<ThoughtRow, 'game_id' | 'id' | 'worker' | 'updated_at'>): boolean {
  if (row.worker !== 'session') return false;
  const created = db.prepare('SELECT created_at FROM gs_inbox WHERE id = ?').pluck();
  return pendingThoughtItems(db, row.game_id, row.id).some((id) => (created.get(id) as string) >= row.updated_at);
}

/**
 * The owner may Resume a session thought that still reads `running` or `applying` once its session has read the last
 * message: a session that read it and vanished is told again. `stuck` and `interrupted` resume on their own rule.
 */
export function canTellSessionAgain(db: Database.Database, row: Pick<ThoughtRow, 'game_id' | 'id' | 'worker' | 'state' | 'updated_at'>): boolean {
  return row.worker === 'session' && (row.state === 'running' || row.state === 'applying') && !waitsUnread(db, row);
}
