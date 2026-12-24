/**
 * Server-only: what waits for the owner about a quest, as the Hall's own reader says it: a thought that was handed the
 * quest's record and waits for the owner. A decision is about a subject, not a quest, so none is matched.
 */
import { trunc } from '../derive';
import { hasTable, type FloorGame } from '../game';
import { buildOperations } from '../hall/operations';
import { rowKey, type Draft } from './draft';
import { quoted } from './words';

export function addWaiting(game: FloorGame, drafts: readonly Draft[]): void {
  // The Hall's operations are the whole queue: not read when no thought names a record.
  if (!hasTable(game.db, 'gs_thoughts') || !game.db.prepare('SELECT 1 FROM gs_thoughts WHERE game_id = ? AND records_json IS NOT NULL LIMIT 1').get(game.id)) return;
  const by = new Map(drafts.flatMap((d) => d.rows.map((k) => [k, d] as const)));
  for (const op of buildOperations(game).operations) {
    if (op.kind !== 'thought-recipe' || !op.open || op.needs === 'none') continue;
    const handed = op.handed as { items: { at?: { room: string }; id: string }[] } | undefined;
    for (const item of handed?.items ?? []) {
      const d = item.at && by.get(rowKey(item.at.room, item.id));
      if (d && !d.you) d.you = { say: trunc(`Your thought ${quoted(String(op.title))} waits for you. ${op.waitingOn ?? ''}`.trim(), 600) as string, hall: { kind: 'operation', id: op.id } };
    }
  }
}
