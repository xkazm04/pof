/**
 * Server-only: the handed-over records as the Hall shows them (`docs/architecture/dispatch.md`, "Records handed over"):
 * each as it was named then, with the address of its page now; one that is no longer in the room is named and `gone`.
 */
import { ThoughtRecordsSchema } from '@pof-std/contracts';
import { looseObject } from '@/lib/floor/door';
import { perRead, type FloorGame } from '@/lib/floor/read/game';
import { buildL1 } from '@/lib/floor/read/l1';
import { buildL2Index } from '@/lib/floor/read/l2';

export interface HandedItem { id: string; name: string; open: string[]; gone?: true; at?: { room: string; kind: string; key: string } }
export interface HandedView { roomName: string; filter?: string; items: HandedItem[] }

export function handedView(game: FloorGame, recordsJson: string | null | undefined): HandedView | undefined {
  const records = ThoughtRecordsSchema.safeParse(looseObject(recordsJson ?? null)).data;
  if (!records) return undefined;
  const { room, roomName, filter } = records;
  const now = perRead(game, `handed:${room}`, () => new Set(buildL1(game, room)?.rows.map((r) => r.id) ?? []));
  const pages = perRead(game, 'handed-pages', () => buildL2Index(game))[room] ?? {};
  // The dialogue lines are drawn inside Quests, so their pages are addressed there (`rooms/model/story`, `MERGED_ROOMS`).
  const host = room === 'dialogue' ? 'quests' : room;
  return {
    roomName, ...(filter ? { filter } : {}),
    items: records.items.map(({ id, name, open }): HandedItem => {
      if (!now.has(id)) return { id, name, open, gone: true };
      const page = pages[id]?.[0];
      return { id, name, open, ...(page ? { at: { room: host, kind: page.kind, key: page.key } } : {}) };
    }),
  };
}
