/**
 * `FloorDirectory` (`@/lib/floor/model/directory`): the L2 index with each indexed row's name and picture and the room
 * titles, for the Desk's pager, Browse and links. It names rows from the rows' own sources (the catalog's entities, the
 * snapshot's inventory, characters and acts) without grading them; a room with no such cheap source is named from its
 * L1 collection. Names, titles and order are the room's own (`perf-index.test.ts` holds them equal to the L1).
 */
import type { DirectoryRow, FloorDirectory } from '@/lib/floor/model/directory';
import type { FloorL2Index } from '@/lib/floor/types';
import { rowId } from '../derive';
import type { FloorGame } from '../game';
import { buildL1 } from '../l1';
import { catalogLabel, catalogsOf } from '../l0/catalogAreas';
import { imagePath, snapshotAreas } from '../l0/snapshotAreas';
import { storedStructure } from '../l0/structure';
import { catalogEntities } from './catalog';
import { l2IndexWithNames } from './index';

interface Named { id: string; name?: string; image?: string }
interface Room { title?: string; rows: Named[] }

/** Rooms whose collection has a reader of its own before the catalog of the same id (`buildL1`): only it can say. */
const OWN_READER: ReadonlySet<string> = new Set(['characters', 'acts', 'tech', 'quests', 'dialogue', 'achievements', 'enemies', 'abilities', 'llm-cost']);

/** The room's rows by name, cheaply, or undefined when only its collection can say. */
function cheapRows(game: FloorGame, node: string): Named[] | undefined {
  const prod = game.snapshot?.production;
  const inv = prod?.inventory.find((i) => i.id === node);
  if (inv) return inv.items.map((it, i) => ({ id: rowId.inventory(inv.id, i), name: it.name, image: imagePath(game, it.image) }));
  if (node === 'characters' && prod?.characters.length) return prod.characters.map((c) => ({ id: c.id, name: c.name, image: imagePath(game, c.image) }));
  if (!OWN_READER.has(node) && catalogsOf(game).some((c) => c.catalogId === node)) return catalogEntities(node).map((e) => ({ id: e.id, name: e.name }));
  return undefined;
}

/** Room titles as the plan labels them: derived labels, the agent's structure on top. */
function titles(game: FloorGame): Map<string, string> {
  const out = new Map<string, string>();
  for (const a of snapshotAreas(game)) out.set(a.id, a.label);
  for (const c of catalogsOf(game)) if (!out.has(c.catalogId)) out.set(c.catalogId, catalogLabel(c));
  for (const a of storedStructure(game)?.structure.areas ?? []) if (out.has(a.id)) out.set(a.id, a.label);
  return out;
}

export function buildDirectory(game: FloorGame): FloorDirectory {
  const { index, names } = l2IndexWithNames(game);
  const title = titles(game);
  const out: FloorDirectory = { index, rooms: {}, rows: {} };
  for (const node of Object.keys(index)) {
    const cheap = cheapRows(game, node);
    const l1 = cheap ? undefined : buildL1(game, node);
    const room: Room = cheap ? { title: title.get(node), rows: cheap } : { title: l1?.title ?? title.get(node), rows: (l1?.rows ?? []).map((r) => ({ id: r.id, name: r.name, image: typeof r.image === 'string' ? r.image : undefined })) };
    if (room.title) out.rooms[node] = room.title;
    out.rows[node] = rowsOf(index[node], room.rows, names.get(node));
  }
  return out;
}

/** The indexed rows, in the room's row order, then the ones the room does not list (named by their page). */
function rowsOf(indexed: FloorL2Index[string], rows: readonly Named[], names: ReadonlyMap<string, string> | undefined): DirectoryRow[] {
  const left = new Set(Object.keys(indexed));
  const row = (id: string, name = names?.get(id), image?: string): DirectoryRow => (image ? [id, name ?? '', image] : name ? [id, name] : [id]);
  const out = rows.flatMap((r) => (left.delete(r.id) ? [row(r.id, r.name, r.image)] : []));
  for (const id of left) out.push(row(id));
  return out;
}
