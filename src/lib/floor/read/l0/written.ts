/**
 * Server-only: the history lines that belong to no decision (lore, records, assets, the plan's structure, work logged, a
 * quest's test...). The Hall and a decision's page read the lines of a decision only, so without this nobody sees who
 * replaced the lore and when. The owner's own clicks and Poof's own lines are not an agent's writing. The same words by
 * the same writer are one line, with how often.
 */
import { DECIDED_BY_OWNER } from '@pof-std/contracts';
import type { FloorL0 } from '@/lib/floor/types';
import { hasTable, type FloorGame } from '../game';

export const WRITTEN_SHOWN = 50;
/** What Poof writes under its own names (the thought runner and the inbox expiry). */
const POOF = ['Poof', 'poof-runner'];

interface Row { id: number; at: string; who: string; what: string; times: number; total: number }

export function writtenByAgents(game: FloorGame): FloorL0['written'] {
  if (!hasTable(game.db, 'gs_history')) return undefined;
  // `at` of a group is the newest line's: SQLite takes the bare columns from the row of the one `max()`.
  const rows = game.db.prepare(
    `SELECT max(id) AS id, at, who, what, count(*) AS times, count(*) OVER () AS total FROM gs_history
     WHERE game_id = ? AND dimension IS NULL AND who NOT IN (?, ?, ?)
     GROUP BY who, what ORDER BY id DESC LIMIT ?`,
  ).all(game.id, DECIDED_BY_OWNER, ...POOF, WRITTEN_SHOWN) as Row[];
  if (!rows.length) return undefined;
  return {
    newest: rows[0].id,
    more: rows[0].total - rows.length,
    lines: rows.map((r) => ({ at: r.at.slice(0, 40), who: r.who.slice(0, 600) || 'not named', what: r.what.slice(0, 4000) || 'a change with no words', times: r.times })),
  };
}
