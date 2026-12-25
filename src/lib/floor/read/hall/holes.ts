/**
 * Server-only: the story holes only the owner can close, counted for one line of the Hall. A hole a live thought is
 * about is with an agent and does not wait. No lore, or lore that can not be read: no number, never a 0 (lore that can
 * not be read is said by the Hall's `loreUnread`).
 */
import { THOUGHT_ENDED, ThoughtRecordsSchema, type ThoughtState } from '@pof-std/contracts';
import { looseObject } from '@/lib/floor/door';
import { OWNER_HOLES } from '@/lib/floor/loreEntry';
import { hasTable, type FloorGame } from '@/lib/floor/read/game';
import { storedLore } from '@/lib/floor/read/sources';
import type { FloorHall } from '@/lib/floor/types';

/** The keys of the lore that a thought not yet ended was handed. */
function inThoughts(game: FloorGame): Set<string> {
  const out = new Set<string>();
  if (!hasTable(game.db, 'gs_thoughts')) return out;
  const rows = game.db.prepare('SELECT state, records_json FROM gs_thoughts WHERE game_id = ? AND records_json IS NOT NULL').all(game.id) as { state: ThoughtState; records_json: string }[];
  for (const row of rows) {
    if (THOUGHT_ENDED.has(row.state)) continue;
    const records = ThoughtRecordsSchema.safeParse(looseObject(row.records_json)).data;
    if (records?.report === 'lore') for (const i of records.items) out.add(i.id);
  }
  return out;
}

export function buildHoles(game: FloorGame): FloorHall['holes'] {
  const open = storedLore(game)?.lore.gaps.filter((g) => OWNER_HOLES.has(g.kind)) ?? [];
  if (!open.length) return undefined;
  const taken = inThoughts(game);
  const waiting = open.filter((g) => !taken.has(`hole:${g.id}`));
  return { waiting: waiting.length, withAgent: open.length - waiting.length, ...(waiting.length === 1 ? { only: waiting[0].id } : {}) };
}
