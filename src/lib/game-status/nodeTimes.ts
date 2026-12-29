import type Database from 'better-sqlite3';
import { isDeepStrictEqual } from 'node:util';
import type { ProductionBodySchema } from '@pof-std/contracts';
import type { z } from 'zod';
import { LORE_SECTIONS } from '@/lib/game-status/loreChecks';

type ProductionBody = z.infer<typeof ProductionBodySchema>;
type Entry = { id: string };

function stamp(db: Database.Database, gameId: string, prefix: string, at: string,
  next: readonly Entry[], before: readonly Entry[], oldAt?: string) {
  const put = db.prepare(`INSERT INTO gs_net_times (game_id, node, at) VALUES (?, ?, ?)
    ON CONFLICT(game_id, node) DO UPDATE SET at = CASE WHEN ? THEN excluded.at ELSE gs_net_times.at END`);
  const remove = db.prepare('DELETE FROM gs_net_times WHERE game_id = ? AND node = ?');
  const old = new Map(before.map((row) => [row.id, row]));
  for (const row of next) {
    const changed = !isDeepStrictEqual(row, old.get(row.id));
    const time = changed ? at : oldAt;
    if (time) put.run(gameId, prefix + row.id, time, Number(changed));
    old.delete(row.id);
  }
  for (const id of old.keys()) remove.run(gameId, prefix + id);
}

/** Keep dates for individual entries of a document whose write time belongs to the whole document. */
export function stampLoreEntries(db: Database.Database, gameId: string, at: string, next: object, before?: object, oldAt?: string) {
  if (!before) db.prepare("DELETE FROM gs_net_times WHERE game_id = ? AND node LIKE 'lore:%'").run(gameId);
  for (const section of LORE_SECTIONS) {
    const entries = (obj?: object) => ((obj as Record<string, Entry[]> | undefined)?.[section] ?? []);
    stamp(db, gameId, 'lore:' + section + '/', at, entries(next), entries(before), oldAt);
  }
}

export function stampProductionEntries(db: Database.Database, gameId: string, at: string, next: ProductionBody, before?: ProductionBody) {
  stamp(db, gameId, 'act:', at, next.acts, before?.acts ?? []);
  stamp(db, gameId, 'character:', at, next.characters, before?.characters ?? []);
  stamp(db, gameId, 'achievement:', at, next.achievements?.items ?? [], before?.achievements?.items ?? []);
}
