/**
 * One built L2 page before it is wrapped as `FloorL2`: its key within its kind, the L1 row it opens from, and the item.
 * Every family builder (`character.ts`, `zone.ts`, `arms.ts`, `questmap.ts`, `graphics.ts`) answers a list of these.
 */
import { FloorL2ItemSchema, type FloorL2Item, type L2Kind } from '@/lib/floor/types';
import { parseWith } from '@/lib/floor/door';
import type { FloorGame } from '../game';
import { indexMedia, registeredMedia, type MediaIndex } from './media';

export interface L2Entry {
  kind: L2Kind;
  key: string;
  /** The L1 row (`node` = area id, `id` = row id) that opens it; absent for the game-level graphics page. */
  from?: { node: string; id: string };
  item: FloorL2Item;
}

export interface L2Ctx {
  game: FloorGame;
  media: MediaIndex;
}

export function l2Ctx(game: FloorGame): L2Ctx {
  return { game, media: indexMedia(registeredMedia(game)) };
}

/** Title-case an id (`claw_1` -> `Claw 1`). */
export const titleOf = (id: string): string => id.replace(/[_-]+/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase()).trim();

/**
 * A built page through the read-model schema: the typed item, or a throw naming the page and the issues (the route
 * answers 500, never a partial page). Builders assemble plain objects and pass them here instead of casting.
 */
export function asItem(what: string, value: object): FloorL2Item {
  const r = parseWith(FloorL2ItemSchema, value);
  if (!r.ok) throw new Error(`L2 page ${what} failed its schema: ${r.error}`);
  return r.data;
}
