/**
 * What the pager walks: the list the reader came from. The room's rows in the order its table shows them for this
 * address (search, filters, sort, coverage choice), whatever their kind; a record that list does not show (opened from
 * Find or a link) walks the room's own order. Pure. A row that opens several pages is one stop: its first page, or the
 * open one.
 */
import type { FloorL1 } from '@/lib/floor/types';
import { visibleRowIds } from '../rooms/model/visibleIds';
import { peersOf, type DirEntry, type Directory } from './directory';

export interface Pages { list: DirEntry[]; at: number }
const NONE: Pages = { list: [], at: -1 };

export function pagesOf(dir: Directory | null, collection: FloorL1 | null, search: string, room: string, kind: string, key: string): Pages {
  if (!dir) return NONE;
  const byRow = new Map<string, DirEntry[]>();
  for (const e of dir.entries) if (e.room === room) byRow.set(e.rowId, [...(byRow.get(e.rowId) ?? []), e]);
  const stops = (rows: readonly string[]): Pages => {
    const seen = new Set<string>();
    const list: DirEntry[] = [];
    let at = -1;
    for (const id of rows) {
      const own = byRow.get(id);
      if (!own) continue;
      const open = own.find((e) => e.kind === kind && e.key === key);
      const e = open ?? own[0];
      const name = `${e.kind}:${e.key}`;
      if (seen.has(name)) continue;
      seen.add(name);
      if (open) at = list.length;
      list.push(e);
    }
    return { list, at };
  };
  if (collection) {
    const shown = stops(visibleRowIds(collection, search));
    if (shown.at >= 0) return shown;
    const all = stops(collection.rows.map((r) => r.id));
    if (all.at >= 0) return all;
  }
  const list = peersOf(dir, room, kind, key);
  return { list, at: list.findIndex((e) => e.key === key) };
}
