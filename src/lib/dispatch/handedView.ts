/**
 * Server-only: the handed-over records as the Hall shows them (`docs/architecture/dispatch.md`, "Records handed over"):
 * each as it was named then, with the address of its page now; one that is no longer in the room is named and `gone`.
 */
import { ThoughtRecordsSchema } from '@pof-std/contracts';
import { looseObject } from '@/lib/floor/door';
import { drawnIn } from '@/lib/floor/mergedRooms';
import { perRead, type FloorGame } from '@/lib/floor/read/game';
import { buildL1 } from '@/lib/floor/read/l1';
import { buildL2Index } from '@/lib/floor/read/l2';

export interface HandedItem {
  id: string; name: string; open: string[]; gone?: true; at?: { room: string; kind: string; key: string };
  /** A thought about one step of the record: its name, and how the address spells it. */
  step?: { slug: string; name: string };
  /** And about one part of it. */
  part?: { type: string; id: string; name: string };
}
export interface HandedView { roomName: string; filter?: string; items: HandedItem[] }

export function handedView(game: FloorGame, recordsJson: string | null | undefined): HandedView | undefined {
  const records = ThoughtRecordsSchema.safeParse(looseObject(recordsJson ?? null)).data;
  if (!records) return undefined;
  const { room, roomName, filter } = records;
  const now = perRead(game, `handed:${room}`, () => new Set(buildL1(game, room)?.rows.map((r) => r.id) ?? []));
  const pages = perRead(game, 'handed-pages', () => buildL2Index(game))[room] ?? {};
  const host = drawnIn(room);
  return {
    roomName, ...(filter ? { filter } : {}),
    items: records.items.map(({ id, name, open }): HandedItem => {
      if (!now.has(id)) return { id, name, open, gone: true };
      // The page the owner was on when the thought was about one record; else the record's first.
      const seen = records.page;
      const page = pages[id]?.find((p) => p.kind === seen?.kind && p.key === seen.key) ?? pages[id]?.[0];
      const part = records.part && { type: records.part.type, id: records.part.id, name: records.part.name };
      return { id, name, open, ...(records.step ? { step: records.step } : {}), ...(part ? { part } : {}), ...(page ? { at: { room: host, kind: page.kind, key: page.key } } : {}) };
    }),
  };
}
