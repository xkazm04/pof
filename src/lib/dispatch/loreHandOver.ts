/** Server-only: entries of the lore handed to a thought. Only an id and a fallback name come from the page. */
import type { Lore, ThoughtRecords, ThoughtRecordsAsk } from '@pof-std/contracts';
import { loreEntries } from '@/lib/dispatch/loreEntries';
import { notThereNow } from '@/lib/dispatch/handOverWords';
import { err, ok, type Result } from '@/types/result';

export const LORE_ROOM_NAME = 'Codex / lore';

export function readLoreHandOver(lore: Lore, ask: ThoughtRecordsAsk): Result<ThoughtRecords, string> {
  if (ask.step || ask.part) return err('an entry of the lore has no steps or parts; nothing was sent');
  const entry = loreEntries(lore);
  const read = ask.items.map((i) => ({ asked: i, entry: entry(i.id) }));
  const gone = read.filter((r) => !r.entry).map((r) => r.asked);
  if (gone.length) return err(notThereNow(LORE_ROOM_NAME, gone));
  const items = read.map((r) => ({
    id: r.asked.id, name: r.entry!.name.slice(0, 200) || r.asked.id,
    open: r.entry!.open.map((o) => o.slice(0, 160)).slice(0, 24),
  }));
  const [only] = read;
  return ok({
    room: ask.room, roomName: LORE_ROOM_NAME, report: 'lore', items,
    ...(read.length === 1 ? { page: { kind: only.entry!.type, key: only.entry!.id } } : {}),
  });
}
