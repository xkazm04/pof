/**
 * Which record the open page is, as a thought names it: the room and row id the server reads (`thoughtRecords.ts`).
 * A page's `kind:key` is not always its row's id (an act's quest map, a quest's page, a production record), so the
 * directory answers it. Pure.
 */
import { openOn } from '@/lib/dispatch/recordOpen';
import { partsOfPage } from '@/lib/floor/parts';
import { drawnIn } from '@/lib/floor/mergedRooms';
import type { FloorL1, FloorL2 } from '@/lib/floor/types';
import type { RecordTarget } from '../thoughts/thoughtMemory';
import type { Directory } from './directory';

/**
 * `null` = this page is no record of a room: a design decision (spoken to in the Hall), a page no row opens (the game's
 * graphics), or a directory not read yet. `collection` is the address room's rows, when the page holds them.
 */
export function recordTarget(dir: Directory | null, collection: FloorL1 | null, page: FloorL2, room: string, kind: string, key: string): RecordTarget | null {
  if (!dir || kind === 'dimension') return null;
  const own = dir.entries.filter((e) => e.kind === kind && e.key === key);
  // The address's room first, then a room drawn inside it, then wherever the record is listed (a link from Find).
  const entry = own.find((e) => e.room === room) ?? own.find((e) => drawnIn(e.room) === room) ?? own[0];
  if (!entry) return null;
  const rows = collection?.node === entry.room ? collection : null;
  const row = rows?.rows.find((r) => r.id === entry.rowId);
  if (rows && !row) return null;
  const title = (page.item as { title?: unknown }).title;
  const name = row?.name || (entry.name !== entry.key ? entry.name : typeof title === 'string' ? title : entry.name);
  const steps = (page.item as { steps?: { name?: unknown }[] }).steps ?? [];
  const parts = partsOfPage(page.item);
  return {
    room: entry.room, roomName: dir.rooms[entry.room] ?? rows?.title ?? entry.room,
    id: entry.rowId, name, open: row && rows ? openOn(row, rows.facets) : [],
    page: { kind, key },
    ...(parts.length ? { parts } : {}),
    steps: kind === 'pipeline' ? steps.flatMap((x) => (typeof x.name === 'string' ? [x.name] : [])) : [],
  };
}
