/**
 * Server-only: the records the owner hands to a thought (`docs/architecture/dispatch.md`, "Records handed over").
 *
 * The page sends ids; the room is read again here and every id must be one of its rows now, else the whole thought is
 * refused. What is stored (name, what is open) comes from this read, never from the page. The read also says which
 * write reports on these records, so the worker is never sent to one that would replace more than it was given.
 */
import type { ThoughtRecords, ThoughtRecordsAsk, ThoughtReportWay } from '@pof-std/contracts';
import { openOn } from '@/lib/dispatch/recordOpen';
import { ASSET_ROOM } from '@/lib/floor/read/assetFiles';
import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import { buildL1 } from '@/lib/floor/read/l1';
import { ownRoom } from '@/lib/floor/read/ownRecords';
import type { FloorL1 } from '@/lib/floor/types';
import { err, ok, type Result } from '@/types/result';

const NAMED_MAX = 5;

type Way = { report: ThoughtReportWay; collection?: string; steps?: Record<string, string> };

/** The write that changes these rows' state, chosen in the order `buildL1` chooses the room's own source. */
function reportWay(game: FloorGame, room: string, shown: FloorL1, ids: readonly string[]): Way {
  const own = ownRoom(game, room);
  if (own) {
    const { id, parts } = own.collection;
    return { report: 'records', collection: id, ...(parts.length ? { steps: Object.fromEntries(parts.map((p) => [p.id, p.label.slice(0, 120)])) } : {}) };
  }
  if (room === ASSET_ROOM) return { report: 'assets' };
  const prod = game.snapshot?.production;
  if (!prod) return { report: 'none' };
  const all = (of: readonly { id: string }[] | undefined) => !!of?.length && ids.every((i) => of.some((x) => x.id === i));
  if (prod.inventory.some((g) => g.id === room)) return { report: 'inventory' };
  if (room === 'characters' && prod.characters.length) return { report: 'characters' };
  if (room === 'acts' && shown.kindHint === 'story' && prod.acts.length) return { report: 'acts' };
  if (room === 'achievements' && prod.achievements) return { report: 'achievements' };
  if (room === 'economy' && all(prod.economy)) return { report: 'economy' };
  return { report: 'none' };
}

/** What a thought about these records stores, or the sentence that refuses it. Reads only. */
export function readHandOver(gameId: string, ask: ThoughtRecordsAsk): Result<ThoughtRecords, string> {
  const game = floorGame(gameId);
  if (!game.ok) return err(game.error.error);
  const shown = buildL1(game.data, ask.room);
  if (!shown?.rows.length) return err(`there is no room "${ask.room}" with records in this game now; nothing was sent`);
  const rows = new Map(shown.rows.map((r) => [r.id, r]));
  const ids = ask.items.map((i) => i.id);
  const twice = ids.find((id, n) => ids.indexOf(id) !== n);
  if (twice !== undefined) return err(`the record ${JSON.stringify(twice)} is in the list twice; nothing was sent`);
  const gone = ask.items.filter((i) => !rows.has(i.id));
  if (gone.length) {
    const named = gone.slice(0, NAMED_MAX).map((i) => (i.name && i.name !== i.id ? `"${i.name}" (${i.id})` : `"${i.id}"`)).join(', ');
    const more = gone.length > NAMED_MAX ? ` and ${gone.length - NAMED_MAX} more` : '';
    return err(`not in ${shown.title} now: ${named}${more}. Take ${gone.length === 1 ? 'it' : 'them'} out of the list and send again; nothing was sent`);
  }
  return ok({
    room: ask.room, roomName: shown.title.slice(0, 120), ...(ask.filter ? { filter: ask.filter } : {}),
    ...reportWay(game.data, ask.room, shown, ids),
    items: ids.map((id) => {
      const row = rows.get(id)!;
      return { id, name: row.name.slice(0, 200) || id, open: openOn(row, shown.facets) };
    }),
  });
}
