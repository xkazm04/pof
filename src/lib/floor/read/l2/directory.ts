/**
 * `FloorDirectory` (`@/lib/floor/model/directory`): the L2 index with each indexed row's name and picture and the room
 * titles, for the Desk's pager, Browse and links. It names rows from the rows' own sources (the catalog's entities, the
 * snapshot's inventory, characters and acts) without grading them; a room with no such cheap source is named from its
 * L1 collection. Names, titles and order are the room's own (`perf-index.test.ts` holds them equal to the L1).
 */
import type { DirectoryRow, FloorDirectory } from '@/lib/floor/model/directory';
import type { FloorL2Index } from '@/lib/floor/types';
import { catalogLabel } from '@/lib/records/vocabulary';
import { rowId } from '../derive';
import type { FloorGame } from '../game';
import { buildL1 } from '../l1';
import { displayName } from './noteWords';
import { l2Ctx, type L2Entry } from './entry';
import { graphicsPages } from './graphics';
import { recordName } from '../recordName';
import { derivedAreas } from '../l0';
import { ownRecords, ownRoom } from '../ownRecords';
import { recordPicture } from '../l1/ownRecords';
import { rowPicture } from '../l1/pictures';
import { applyStructure, storedStructure } from '../l0/structure';
import { arr, catalogEntities, catalogsOf, obj } from './catalog';
import { l2IndexWithNames } from './index';
import { questDocs } from './quest';

interface Named { id: string; name?: string; image?: string }
interface Room { title?: string; rows: Named[] }

const STORY_ROOMS: ReadonlySet<string> = new Set(['economy', 'achievements']);
/** Rooms whose collection has a reader of its own before the catalog of the same id (`buildL1`), in a game with its own records. */
const OWN_READER: ReadonlySet<string> = new Set(['characters', 'acts', 'tech', 'quests', 'dialogue', 'achievements', 'enemies', 'abilities', 'llm-cost']);

/** The room's rows by name, cheaply, or undefined when only its collection can say. */
function cheapRows(game: FloorGame, node: string, catalogs: ReadonlySet<string>): Named[] | undefined {
  const mine = ownRoom(game, node);
  if (mine) return ownRecords(game, mine.collection.id).map((r) => ({ id: r.id, name: r.name, image: recordPicture(game, r).image }));
  const prod = game.snapshot?.production;
  const inv = prod?.inventory.find((i) => i.id === node);
  if (inv) return inv.items.map((it, i) => ({ id: rowId.inventory(inv.id, i), name: displayName(it.name), image: rowPicture(game, it.image).image }));
  if (node === 'characters' && prod?.characters.length) return prod.characters.map((c) => ({ id: c.id, name: c.name, image: rowPicture(game, c.image).image }));
  const own = OWN_READER.has(node) && (!!game.snapshot || questDocs(game).length > 0);
  if (!own && catalogs.has(node)) return catalogEntities(node).map((e) => ({ id: e.id, name: recordName(node, e) }));
  return undefined;
}

/** Room titles as the plan labels them; a catalog the plan folds into another room keeps its catalog's label. */
function titles(game: FloorGame, cats: ReturnType<typeof catalogsOf>): Map<string, string> {
  const out = new Map(cats.map((c) => [c.catalogId, catalogLabel(c.catalogId)]));
  for (const a of applyStructure(derivedAreas(game), storedStructure(game)).areas) out.set(a.id, a.label);
  return out;
}

export function buildDirectory(game: FloorGame): FloorDirectory {
  const { index, names } = l2IndexWithNames(game);
  // Counting every catalog's entities is what makes this list dear, so it is read once.
  const cats = catalogsOf(game);
  const title = titles(game, cats);
  const catalogs = new Set(cats.map((c) => c.catalogId));
  const out: FloorDirectory = { index, rooms: {}, rows: {} };
  for (const node of Object.keys(index)) {
    // The story rooms' rows are named by the index already, in the room's order.
    const cheap = STORY_ROOMS.has(node) ? [...(names.get(node) ?? [])].map(([id, name]) => ({ id, name })) : cheapRows(game, node, catalogs);
    const l1 = cheap ? undefined : buildL1(game, node);
    const room: Room = cheap ? { title: title.get(node), rows: cheap } : { title: l1?.title ?? title.get(node), rows: (l1?.rows ?? []).map((r) => ({ id: r.id, name: r.name, image: typeof r.image === 'string' ? r.image : undefined })) };
    if (room.title) out.rooms[node] = room.title;
    out.rows[node] = rowsOf(index[node], room.rows, (id) => names.get(node)?.get(id) ?? game.snapshot?.dimensions[id]?.label);
  }
  if (graphicsPages(l2Ctx(game)).some((p) => p.item.kind === 'graphics' && hasPictures(p.item))) out.graphics = true;
  return out;
}

/** A theme alone makes no picture page: the door to Graphics opens only on pictures. */
const hasPictures = (g: Extract<L2Entry['item'], { kind: 'graphics' }>): boolean =>
  [obj(g.current)?.items, obj(g.artStyle)?.media, obj(g.settings)?.items, obj(g.alternatives)?.items].some((x) => arr(x).length > 0);

/** The indexed rows, in the room's row order, then the ones the room does not list (named by their page; a decision by its card's title). */
function rowsOf(indexed: FloorL2Index[string], rows: readonly Named[], nameOf: (id: string) => string | undefined): DirectoryRow[] {
  const left = new Set(Object.keys(indexed));
  const row = (id: string, name = nameOf(id), image?: string): DirectoryRow => (image ? [id, name ?? '', image] : name ? [id, name] : [id]);
  const out = rows.flatMap((r) => (left.delete(r.id) ? [row(r.id, r.name, r.image)] : []));
  for (const id of left) out.push(row(id));
  return out;
}
