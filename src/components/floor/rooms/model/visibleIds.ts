/**
 * The rows a room's list shows for an address, in the order it shows them: what the record page's previous/next walk.
 * Pure, and the same derivation the table itself runs (`readList` + `deriveView`), so the pager and the list cannot
 * disagree. Every page of the list is included, not only the one in view.
 */
import type { FloorL1 } from '@/lib/floor/types';
import { indexRoom, type RoomIndex } from './catalog';
import { readList } from './listUrl';
import { deriveView, initialView } from './view';

const kept = new WeakMap<FloorL1, RoomIndex>();

/** The collection's index, built once per collection object. */
export function roomIndex(collection: FloorL1): RoomIndex {
  const hit = kept.get(collection);
  if (hit) return hit;
  const idx = indexRoom(collection);
  kept.set(collection, idx);
  return idx;
}

/** `search` is `window.location.search`; an address with no list of this collection gives the room's default list. */
export function visibleRowIds(collection: FloorL1, search: string): string[] {
  const idx = roomIndex(collection);
  const view = readList(search, collection.node, initialView(idx, collection.kindHint));
  const { visible, patterns } = deriveView(idx, view);
  return (view.mode === 'patterns' ? patterns.flatMap(([, rows]) => rows) : visible).map((d) => d.id);
}
