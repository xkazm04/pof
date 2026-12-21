/**
 * Whose entries a catalog room shows. The catalogs are one set for every game (a row names the world it was made for,
 * never the games that show it), so a game that borrows a catalog must not present its rows as its own progress. One
 * fact for the plan and the room: `sharedRows` counts, `lib/floor/sharedNote` words it.
 */
import { seededEntities } from '@/lib/catalog/seed';
import { GAMES, isBuiltInGameId } from '@/lib/games/registry';
import { gameOfEntitySafe } from '@/lib/games/scope';
import type { FloorShared } from '@/lib/floor/sharedNote';
import type { FloorGame } from '../game';

/** The rows of `catalogId` made for another game; absent when the game owns every catalog, or every row is its own. */
export function sharedRows(game: FloorGame, catalogId: string): FloorShared | undefined {
  if (game.def.manifest === 'all') return undefined;
  const rows = seededEntities(catalogId), from = new Map<string, number>();
  let entries = 0;
  for (const e of rows) {
    // A placeholder the pipeline keeps for its own checks belongs to no game: it is no borrowed entry.
    if (e.tags?.includes('fixture')) continue;
    const owner = gameOfEntitySafe(e);
    if (owner === game.def.id) continue;
    entries++;
    if (isBuiltInGameId(owner)) from.set(GAMES[owner].title, (from.get(GAMES[owner].title) ?? 0) + 1);
  }
  if (!entries) return undefined;
  const madeFor = [...from].sort((a, b) => b[1] - a[1]).map(([t]) => t);
  return { entries, of: rows.length, madeFor };
}
