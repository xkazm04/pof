/**
 * Server-only: where a record's link leads, and which of the game's own records lead to a page. One rule for the pages
 * (`./l2/linked`) and for the answer of a write (`@/lib/game-status/records`), so the two cannot disagree.
 *
 * `{ collection, id }` names a record of the game's own collections, or else a row of a room that has a page: the room
 * is the collection (`characters`, `acts`, `quests`, `achievements`, `asset-files`, an inventory group, a catalog),
 * and the id is the row's, or its name written as an id ("Rusty Lantern" -> `rusty-lantern`), or an asset file's name.
 */
import type { L2Link } from '@/lib/floor/model/l2Base';
import { partId } from '@/lib/game-status/recordShape';
import { ASSET_ROOM, assetFiles } from './assetFiles';
import { rowId, trunc } from './derive';
import { perRead, type FloorGame } from './game';
import { l2IndexWithNames } from './l2';
import { ownKey, ownRecords, ownRooms } from './ownRecords';

export interface LinkSpec { collection: string; id: string; why?: string }
/** `at`: the record the page is about, however many pages or rows lead to it. */
export interface Target { at: string; kind: string; key: string }

export const ownAt = (collection: string, id: string): string => `own\u0000${ownKey(collection, id)}`;
export const rowAt = (room: string, row: string): string => `row\u0000${room}\u0000${row}`;

export const ownIds = (game: FloorGame, collection: string): ReadonlySet<string> => perRead(game, `own-ids:${collection}`,
  () => new Set(ownRooms(game).some((x) => x.collection.id === collection) ? ownRecords(game, collection).map((r) => r.id) : []));

const pages = (game: FloorGame) => perRead(game, 'link-pages', () => l2IndexWithNames(game));

/** The rows of a room by what else a writer may call them: a name written as an id, an asset file's name. Two alike name neither. */
const aliases = (game: FloorGame, room: string): ReadonlyMap<string, string> => perRead(game, `link-aliases:${room}`, () => {
  const { index, names } = pages(game), rows = Object.keys(index[room] ?? {});
  const items = game.snapshot?.production?.inventory.find((g) => g.id === room)?.items;
  const named: [string, string | undefined][] = items
    ? items.map((x, i) => [rowId.inventory(room, i), x.name])
    // An asset file goes by its file name: its id holds a path, which a link's id can not.
    : room === ASSET_ROOM ? assetFiles(game).map((f) => [f.id, f.path.split('/').pop()]) : rows.map((id) => [id, names.get(room)?.get(id)]);
  const out = new Map<string, string>(), twice = new Set<string>();
  for (const [row, name] of named) {
    for (const k of new Set(name ? [name, partId(name)] : [])) {
      if (out.has(k) && out.get(k) !== row) twice.add(k);
      out.set(k, row);
    }
  }
  for (const k of twice) out.delete(k);
  return out;
});

export function linkTarget(game: FloorGame, l: LinkSpec): Target | undefined {
  if (ownIds(game, l.collection).has(l.id)) return { at: ownAt(l.collection, l.id), kind: 'pipeline', key: ownKey(l.collection, l.id) };
  const rows = pages(game).index[l.collection];
  if (!rows) return undefined;
  const row = [l.id, rowId.act(l.id), rowId.quest(l.id)].find((x) => rows[x]) ?? aliases(game, l.collection).get(l.id) ?? aliases(game, l.collection).get(partId(l.id));
  const page = row ? rows[row]?.[0] : undefined;
  return row && page ? { at: rowAt(l.collection, row), kind: page.kind, key: page.key } : undefined;
}

/** The game's own records that name each record, with the reason their writer gave. Worked out once a read. */
export const namedBy = (game: FloorGame): ReadonlyMap<string, L2Link[]> => perRead(game, 'named-by', () => {
  const out = new Map<string, L2Link[]>();
  for (const { collection: c } of ownRooms(game)) {
    for (const r of ownRecords(game, c.id)) {
      for (const l of r.links ?? []) {
        const to = linkTarget(game, l);
        if (!to) continue;
        const list = out.get(to.at) ?? [];
        out.set(to.at, list);
        list.push({ kind: 'pipeline', key: ownKey(c.id, r.id), desc: trunc(l.why, 600) ?? 'Names this record' });
      }
    }
  }
  return out;
});
