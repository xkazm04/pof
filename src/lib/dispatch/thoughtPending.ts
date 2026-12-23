/**
 * Server-only: whether a session thought's last message is still waiting in the inbox. Kept light so a server reader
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
 * The owner may Resume a session thought that still reads `running` or `applying` once its session has read every
 * message: a session that read one and vanished is told again. `stuck` and `interrupted` resume on their own rule.
 */
export function canTellSessionAgain(db: Database.Database, row: Pick<ThoughtRow, 'game_id' | 'id' | 'worker' | 'state'>): boolean {
  return row.worker === 'session' && (row.state === 'running' || row.state === 'applying')
    && pendingThoughtItems(db, row.game_id, row.id).length === 0;
}
